"""The weekly digest, Sunday: what was merged, what the alerts and workflows did, and what may be waiting on
the owner. It only reads and prints (harness/README.md, "Scheduled reports").
"""

import json
import re
from datetime import datetime, timedelta
from urllib.parse import parse_qs, urlsplit

import github_read as gh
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
    created = utc(item["created_at"]) if pull is not None else ""
    merged = (optional(utc, pull["merged_at"]) if pull is not None else None) or ""
    if number(item["number"]) < 1 or (merged and created > merged):
        raise ValueError
    return {
        "number": item["number"],
        "title": text(item["title"]),
        "created": created,
        "merged": merged,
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


def just_before(start):
    # GitHub's since filter is exclusive and timestamps have second precision.
    return (datetime.strptime(start, TIME) - timedelta(seconds=1)).strftime(TIME)


def merged_pulls(report):
    print("\nMerged in the last 7 days")
    # GitHub lists pull requests as issues too, and this list can start at a date.
    since = report.since(DAYS)
    url = REPO + f"issues?state=closed&since={just_before(report.since(2 * DAYS))}&per_page=100"
    issues, all_issues = report.read("merged pull requests", url, pick_merged)
    merged = [issue for issue in issues if since <= issue["merged"] < report.since(0)]
    for pull in merged:
        print(f"- #{pull['number']} {pull['title']}")
    if all_issues and not merged:
        print("None.")
    return issues if all_issues else None


WEB = REPO.replace(gh.API + "repos/", "https://github.com/")
BRANCH = "harness/44-trust-measures"
SUBJECTS = ("plan", "priority", "tier", "level")
CATCHES = ("tests", "break-code", "reviewer", "ci", "local-ios", "orchestrator", "owner", "none", "unknown")
COMMENT = re.escape(WEB) + r"(?:issues|pull)/[1-9][0-9]*#issuecomment-[1-9][0-9]*"
LINK = rf"(?:{COMMENT}|{re.escape(WEB)}commit/[0-9a-f]{{40}})"
MARKER = "[harness] Plan approved:"
PREFIX = "[harness] [harness-log"
HEADER = re.compile(re.escape(PREFIX) + rf" v1\] type=([a-z]+) id=([A-Za-z0-9_-]{{1,32}}) evidence=({LINK}) (.+)")
PAYLOAD = {
    "decision": rf"about=({'|'.join(SUBJECTS)}) result=(agreed|changed)",
    "finding": rf"severity=(critical|high|medium|low) first=({'|'.join(CATCHES)})",
    "review": r"result=(cleared|not-cleared)",
    "amendment": rf"target=({COMMENT}) requested-by=owner reason=(?:classification|attribution|duplicate|invalid) "
                 r"action=(?:void|replace (.+))",
}


def utc(value):
    if datetime.strptime(value, TIME).strftime(TIME) != value:
        raise ValueError
    return value


def rollout(item):
    if (item["head"]["ref"] != BRANCH or item["head"]["repo"]["html_url"] != WEB.rstrip("/")
            or item["base"]["ref"] != "main" or number(item["number"]) < 1):
        raise ValueError
    return optional(utc, item["merged_at"]), item["number"]


def comment(item):
    ident, url = number(item["id"]), text(item["html_url"])
    if not re.fullmatch(COMMENT, url) or not url.endswith(f"#issuecomment-{ident}"):
        raise ValueError
    thread = url.split("#")[0]
    if item["issue_url"] != REPO + "issues/" + thread.rsplit("/", 1)[1]:
        raise ValueError
    created, updated = utc(item["created_at"]), utc(item["updated_at"])
    if updated < created:
        raise ValueError
    body = text(item["body"])
    if text(item["user"]["login"]) not in gh.TRUSTED:
        body = ""
    return (created, ident), url, thread, body, created != updated


def comment_pages(start, budget, thread=None):
    # get() normalizes controls (including newlines) to spaces. Validate the original
    # body instead; only validated permalinks and fixed labels reach the terminal.
    path = "issues" if thread is None else "issues/" + thread.rsplit("/", 1)[1]
    base = REPO + f"{path}/comments?since={just_before(start)}&per_page=100"
    seen = set()
    for page, _ in enumerate(budget, 1):
        url = base + f"&page={page}"
        data, links = gh.fetch(url, lambda r: (json.loads(r.read()), ", ".join(r.headers.get_all("Link") or [])))
        if not isinstance(data, list) or len(data) > 100 or (page > 1 and not data):
            raise gh.Unreadable("unexpected page")
        for item in data:
            row = comment(item)
            ident = row[0][1]
            if thread is not None and row[2] != thread:
                raise gh.Unreadable("unexpected comment thread")
            if ident in seen:
                raise gh.Unreadable("repeated comment across pages")
            seen.add(ident)
            yield row, (item["user"]["login"], item["updated_at"], item["body"])
        following = gh.next_page(url, links)
        if not following:
            return
        # GitHub may use /repositories/<numeric ID>/ in Link. Check the page
        # number, but construct the next request from our own fixed repo URL.
        if (not data or not following.startswith(gh.API)
                or parse_qs(urlsplit(following).query).get("page") != [str(page + 1)]):
            raise gh.Unreadable("missing page")
    raise gh.Unreadable(f"more than {gh.PAGE_LIMIT} pages")


def record_header(body):
    return HEADER.fullmatch(re.sub(r"\r?\n\Z", "", body))


def conversations(start, before, end, merged):
    # Share one page allowance across the repository and all selected threads.
    budget = iter(range(gh.PAGE_LIMIT))
    lower = max(start, before)
    copies, rows = {}, {}

    def read(since, thread=None):
        for row, metadata in comment_pages(since, budget, thread):
            (created, ident), url = row[:2]
            if copies.setdefault(ident, (row, metadata)) != (row, metadata):
                raise gh.Unreadable("inconsistent copies of a comment")
            # since applies to updates, not creation. Old edits aren't new events.
            if since <= created < end:
                rows[url] = row

    read(lower)
    if start < lower:
        threads = {link for link, created in merged.items() if created < lower}
        for _, _, thread, body, edited in rows.values():
            header = record_header(body)
            if edited or not header or header[1] != "amendment":
                continue
            change = re.fullmatch(PAYLOAD["amendment"], header[4])
            # The target is only a lookup key. Request the posting thread from
            # validated GitHub metadata, never an address from comment text.
            if change and change[1].split("#")[0] == thread and change[1] not in rows:
                threads.add(thread)
        for thread in sorted(threads):
            read(start, thread)
    return sorted(rows.values())


def records(rows, start, end, week, before, merged):
    originals, approvals, ids, amendments = {}, {}, {}, []
    relevant, warnings = set(), []
    for order, url, thread, body, edited in rows:
        created = order[0]
        if not start <= created < end or not body.startswith((PREFIX, MARKER)):
            continue
        if created >= before or (thread in merged and body.startswith(PREFIX + " v1] type=review ")):
            relevant.add(url)
        # An ignored older correction can still target a relevant receipt. Keep
        # its validated target for warning selection without reviving stale records.
        warning_links = (url,)
        if body.startswith(PREFIX + " v1] type=amendment "):
            target = re.search(rf" target=({COMMENT})(?= |$)", body)
            if target:
                warning_links = (url, target[1])
                if created >= before:
                    relevant.add(target[1])
            if created >= week:
                links = ("original:", target[1]) if target else ()
                print("Amendment:", url, *links)
        if edited:
            warnings.append(("Edited, ignored:", *warning_links))
            continue
        if body.startswith(MARKER):
            if re.match(re.escape(MARKER) + rf" {LINK}(?=\s|$|\.(?:\s|$))", body):
                approvals[url] = created
            else:
                warnings.append(("Malformed approval:", url))
            continue
        header = record_header(body)
        if not header or header[1] not in PAYLOAD:
            warnings.append(("Malformed record:", *warning_links))
            continue
        kind, key, evidence, payload = header.groups()
        match = re.fullmatch(PAYLOAD[kind], payload)
        if not match or (kind == "review" and not thread.startswith(WEB + "pull/")):
            warnings.append(("Malformed record:", *warning_links))
            continue
        ids.setdefault((thread, key), []).append(url)
        if kind == "amendment":
            target, replacement = match.groups()
            amendments.append((order, url, thread, key, target, replacement))
        else:
            originals[url] = (order, kind, evidence, match.groups(), thread, key)

    # Only the correction's own ID must be unique here. The permalink identifies
    # its target even when several originals share an ID. Rows are in creation
    # order, with numeric comment ID breaking ties, so the last valid change wins.
    changes, ambiguous = {}, set()
    for order, url, thread, key, target, replacement in amendments:
        original = originals.get(target)
        if len(ids[thread, key]) > 1 and (thread, key) not in ambiguous:
            warnings.append(("Conflicting ID:", *ids[thread, key]))
            ambiguous.add((thread, key))
        if len(ids[thread, key]) != 1 or not original or original[4] != thread or original[0] >= order:
            warnings.append(("Unresolved amendment:", url, target))
            continue
        match = re.fullmatch(PAYLOAD[original[1]], replacement) if replacement else None
        if replacement and not match:
            warnings.append(("Invalid replacement:", url, target))
            continue
        changes[target] = (match.groups() if match else None, url)

    survivors, by_id, by_event = {}, {}, {}
    for url, (order, kind, evidence, values, thread, ident) in originals.items():
        values, correction = changes.get(url, (values, ""))
        if values is None:
            continue
        by_id.setdefault((thread, ident), []).append(url)
        if kind == "review":
            key = kind, thread
        else:
            # One piece of evidence can establish several distinct problems.
            key = kind, evidence, values[0] if kind == "decision" else ident
            by_event.setdefault(key, []).append(url)
        survivors[url] = (key, order[0], values, (url + " " + correction).strip())

    conflicts = set()
    for label, groups in (("Conflicting ID:", by_id), ("Duplicate or conflicting records:", by_event)):
        for urls in groups.values():
            if len(urls) > 1:
                conflicts.update(urls)
                if relevant.intersection(urls):
                    print(label, *(survivors[url][3] for url in urls))
    for label, *links in warnings:
        if relevant.intersection(links):
            print(label, *links)

    events, disputed = {}, set()
    for url, (key, created, values, links) in survivors.items():
        if url in conflicts:
            disputed.add(key)
            continue
        # The latest surviving review wins in original order, not correction order.
        events[key] = (created, values, links)
    return events, approvals, disputed


def measures(events, start, before, middle, end):
    windows = ((middle, end), (before, middle))
    for name, (left, right) in zip(("Current", "Previous"), windows):
        status = "unavailable" if right <= start else "partial" if left < start else "full"
        print(f"{name}: {left} to {right} ({status})")
    for label in ("overall", *SUBJECTS, *CATCHES):
        decision = label not in CATCHES
        results, links, counts = [], [], []
        for left, right in windows:
            if right <= start:
                results.append("unavailable")
                continue
            found = []
            for key, (when, values, source) in events.items():
                kind = key[0]
                if not left <= when < right:
                    continue
                if ((kind == "decision" and label in ("overall", values[0])) or
                        (kind == "finding" and label == values[1])):
                    found.append(values[-1])
                    links.append(source)
            if not decision:
                counts.append(len(found))
                results.append(str(len(found)))
            elif found:
                changed = found.count("changed")
                counts.append(100 * changed / len(found))
                results.append(f"{changed}/{len(found)} ({counts[-1]:.1f}%)")
            else:
                results.append("no recorded decisions")
        delta = "unavailable"
        if len(counts) == 2:
            difference = counts[0] - counts[1]
            delta = f"{difference:+.1f} percentage points" if decision else f"{difference:+}"
        print(f"- {label}: {results[0]} vs {results[1]}; change {delta}", *links)


def trust(report, issues):
    print("\nTrust measures: changed / recorded decisions and first catches (UTC)")
    if issues is None:
        report.problem("trust measures: incomplete merged pull requests")
        return
    url = REPO + "pulls?state=closed&base=main&head=jasonlfchen%3Aharness%2F44-trust-measures&per_page=100"
    pulls, complete = report.read("trust rollout", url, rollout)
    merged = [row for row in pulls if row[0]]
    end, week, before = (report.since(days) for days in (0, DAYS, 2 * DAYS))
    if not complete:
        return
    if len(merged) != 1 or merged[0][0] >= end:
        report.problem("trust rollout: no unique verified merge")
        return
    start, number_merged = merged[0]
    merged_links = {WEB + f"pull/{issue['number']}": issue["created"] for issue in issues
                    if max(before, start) <= issue["merged"] < end and issue["number"] != number_merged}
    try:
        rows = conversations(start, before, end, merged_links)
    except gh.Unreadable as error:
        report.problem(f"trust comments: {error}")
        return
    except (AttributeError, LookupError, TypeError, ValueError, OverflowError, RecursionError):
        report.problem("trust comments: unexpected reply")
        return
    events, approvals, disputed = records(rows, start, end, week, before, merged_links)
    measures(events, start, before, week, end)
    for link, created in approvals.items():
        key = "decision", link, "plan"
        if created >= before and key not in events and key not in disputed:
            print("Plan decision not recorded:", link)
    for link in merged_links:
        key = "review", link
        if key in events:
            _, (verdict,), sources = events[key]
            print("Review recorded:", verdict, sources)
        elif key not in disputed:
            print("Review not recorded:", link)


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
    issues = merged_pulls(report)
    alerts(report)
    workflows(report)
    open_pulls(report)
    trust(report, issues)
    print('\nNot in this report: deferred #44 measures and the board\'s "Needs owner" column, which this kind of')
    print("token can't read.\n")
    report.finish()


if __name__ == "__main__":
    main()
