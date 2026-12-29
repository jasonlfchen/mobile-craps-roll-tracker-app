"""The weekly digest, Sunday: what was merged, what the alerts and workflows did, and what may be waiting on
the owner. It only reads and prints (harness/README.md, "Scheduled reports").
"""

from datetime import datetime, timedelta

from github_read import REPO, TIME, Report, flag, moment, number, optional, text

DAYS = 7
FAILED = ("failure", "timed_out", "startup_failure")
# GitHub returns no more runs than this for one search, without saying so.
MOST_RUNS = 1000
# What main requires before a merge. Keep it the same as .github/rulesets/main.json: the installed script
# can't read that file. A test compares the two.
REQUIRED_CHECKS = ("checks", "CodeQL")


def pick_merged(item):
    pull = item.get("pull_request")
    return {
        "number": number(item["number"]),
        "title": text(item["title"]),
        "merged": (optional(moment, pull["merged_at"]) if pull is not None else None) or "",
    }


def pick_alert(item):
    return {
        "opened": moment(item["created_at"]),
        "fixed": optional(moment, item["fixed_at"]) or "",
        "dismissed": optional(moment, item["dismissed_at"] or item.get("auto_dismissed_at")) or "",
        "open": text(item["state"]) == "open",
    }


def pick_run(item):
    start, end = (datetime.strptime(item[at], TIME) for at in ("run_started_at", "updated_at"))
    return {
        "workflow": text(item["path"]).split("@")[0].split("/")[-1].split(".")[0],
        "event": text(item["event"]),
        "conclusion": optional(text, item["conclusion"]),
        "created": moment(item["created_at"]),
        "seconds": (end - start).total_seconds(),
    }


def pick_pull(item):
    return {
        "number": number(item["number"]),
        "title": text(item["title"]),
        "draft": flag(item["draft"]),
        "sha": text(item["head"]["sha"]),
    }


def pick_check(item):
    done = text(item["status"]) == "completed"
    return text(item["name"]), text(item["conclusion"]) if done else "running"


def merged_pulls(report):
    print("\nMerged in the last 7 days")
    # GitHub lists pull requests as issues too, and this list can start at a date.
    since = report.since(DAYS)
    url = REPO + f"issues?state=closed&since={since}&per_page=100"
    issues, all_issues = report.read("merged pull requests", url, pick_merged)
    merged = [issue for issue in issues if issue["merged"] >= since]
    for pull in merged:
        print(f"- #{pull['number']} {pull['title']}")
    if all_issues and not merged:
        print("None.")


def alerts(report):
    print("\nAlerts in the last 7 days")
    since = report.since(DAYS)
    for name, path in (("Dependabot", "dependabot/alerts?"), ("CodeQL", "code-scanning/alerts?tool_name=CodeQL&")):
        found, all_found = report.read(f"{name} alerts", REPO + path + "per_page=100", pick_alert)
        # Counting only some of them would give wrong numbers.
        if all_found:
            opened, fixed, dismissed = (
                sum(alert[event] >= since for alert in found) for event in ("opened", "fixed", "dismissed")
            )
            still = sum(alert["open"] for alert in found)
            print(f"- {name}: {opened} opened, {fixed} fixed, {dismissed} dismissed; {still} open now")


def duration(seconds):
    minutes, seconds = divmod(round(seconds), 60)
    hours, minutes = divmod(minutes, 60)
    return f"{hours}h {minutes}m" if hours else f"{minutes}m {seconds}s"


def summary(runs):
    """Passed, failed, cancelled, and how long the passed and failed runs took."""
    ended = [run["conclusion"] for run in runs]
    failed = sum(ended.count(conclusion) for conclusion in FAILED)
    times = [run["seconds"] for run in runs if run["conclusion"] in ("success", *FAILED)]
    return ended.count("success"), failed, ended.count("cancelled"), times


def workflows(report):
    print("\nWorkflows on main in the last 7 days, compared with the week before")
    url = REPO + f"actions/runs?branch=main&created=%3E%3D{report.since(2 * DAYS)}&per_page=100"
    runs, all_runs = report.read("workflow runs", url, pick_run, key="workflow_runs")
    if not all_runs:
        return
    if len(runs) >= MOST_RUNS:
        report.problem(f"some workflow runs: GitHub lists at most {MOST_RUNS}")
    by_workflow = {}
    for run in runs:
        # A fork's branch can be called main too.
        if run["event"] != "pull_request":
            by_workflow.setdefault(run["workflow"], []).append(run)
    for name, both_weeks in sorted(by_workflow.items()):
        week = [run for run in both_weeks if run["created"] >= report.since(DAYS)]
        passed, failed, cancelled, times = summary(week)
        print(f"- {name}: {passed} passed, {failed} failed, {cancelled} cancelled")
        if times:
            print(f"  average {duration(sum(times) / len(times))}, slowest {duration(max(times))}")
        before = [run for run in both_weeks if run["created"] < report.since(DAYS)]
        if not before:
            print("  no runs the week before")
            continue
        old_passed, old_failed, old_cancelled, old_times = summary(before)
        change = f"{passed - old_passed:+} passed, {failed - old_failed:+} failed, {cancelled - old_cancelled:+} cancelled"
        if times and old_times:
            difference = sum(times) / len(times) - sum(old_times) / len(old_times)
            change += f", average {'-' if difference < 0 else '+'}{duration(abs(difference))}"
        print(f"  change: {change}")
    if not by_workflow:
        print("None.")
    nightly(report, by_workflow.get("ui-tests", []))


def nightly(report, runs):
    print("\nNightly UI run, by UTC date")
    for days in range(DAYS - 1, -1, -1):
        date = report.now - timedelta(days=days)
        results = [
            run["conclusion"] or "still running"
            for run in runs
            if run["event"] == "schedule" and run["created"][:10] == f"{date:%Y-%m-%d}"
        ]
        print(f"- {date:%a %d %b}: {', '.join(results) or ('did not run' if days else 'not started yet')}")


def check_status(checks):
    """What was seen under the name of each required check, and of any other check that didn't pass. The
    ruleset also says which app a check must come from. That isn't looked up, so this doesn't claim that
    main's rules are met."""
    others = {name for name, result in checks if result not in ("success", "neutral", "skipped")}
    seen = []
    for name in (*REQUIRED_CHECKS, *sorted(others - set(REQUIRED_CHECKS))):
        results = sorted({result for found, result in checks if found == name}) or ["missing"]
        words = [{"success": "passed", "failure": "failed"}.get(result, result) for result in results]
        seen.append(f"{name}: {' and '.join(words)}")
    return ", ".join(seen)


def open_pulls(report):
    print("\nOpen pull requests, may be waiting on you")
    pulls, all_pulls = report.read("open pull requests", REPO + "pulls?state=open&per_page=100", pick_pull)
    for pull in pulls:
        url = REPO + f"commits/{pull['sha']}/check-runs?per_page=100"
        checks, all_checks = report.read(f"checks of #{pull['number']}", url, pick_check, key="check_runs")
        status = check_status(checks) if all_checks else "checks not read"
        print(f"- #{pull['number']} {pull['title']} ({'draft, ' if pull['draft'] else ''}{status})")
    if all_pulls and not pulls:
        print("None.")


def main():
    report = Report("Weekly digest")
    merged_pulls(report)
    alerts(report)
    workflows(report)
    open_pulls(report)
    print('\nNot in this report: the numbers in #44, and the board\'s "Needs owner" column, which this kind of')
    print("token can't read.\n")
    report.finish()


if __name__ == "__main__":
    main()
