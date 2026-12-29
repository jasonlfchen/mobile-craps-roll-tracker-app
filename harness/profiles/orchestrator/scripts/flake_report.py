"""The flake report, Friday: which UI tests failed or passed only on a retry in the last two weeks, grouped by
error, and which jobs gave no result. It reads the logs of the ui-tests jobs, because a green run doesn't say
that a test needed a retry. It only reads and prints (harness/README.md, "Scheduled reports").

What makes a failure worth an issue is in harness/scheduled-runs.md. A log that can't be understood makes the
report incomplete: it must never read as "nothing failed".
"""

import re
import time
from collections import Counter
from datetime import datetime

from github_read import REPO, TIME, Report, Unreadable, get_log, moment, number, optional, text
from weekly_digest import MOST_RUNS

# Two weeks, so that an error that comes once a week is seen twice.
DAYS = 14
# GitHub gives up on finding a runner after about 15 minutes.
NO_RUNNER_SECONDS = 600
ENDED = {"success": "passed", "failure": "failed", "cancelled": "cancelled", "timed_out": "timed out", "skipped": ""}
LONGEST = 200
TRUSTED = ("jasonlfchen", "jasonlfchen-hermes")
KEYS = ("<!-- harness-key: flake:", "<!-- harness-key: ci:ui-tests:")
NO_REASON = "the job stopped before the reason was printed"
ODD = "it has a test result that can't be understood"
# Seconds to wait before reading a list again that changed while it was read.
SETTLE = 5

# The lines of Playwright's list reporter. A test is "file:line:column › group › title @tag".
TEST = r"\S+:\d+:\d+ › .+"
START = re.compile(r"Running (\d+) tests? using ")
MARK = re.compile(rf"  ([✓✘]) +(\d+) ({TEST}?)(?: \(retry #(\d+)\))? \([\d.]+(?:ms|s|m|h|d)\)")
# A skipped test has a number too, but no duration.
SKIP = re.compile(rf"  - +(\d+) {TEST}")
# The dot reporter, which CI used until Dec 25, 2026, prints a character for each try and no names:
# · passed, ° skipped, × failed and will be retried, ± passed on a retry, F or T failed for good.
DOTS = re.compile(r"[·°×±FT]+")
# How a line of them starts, also with other text after it. F and T alone could start a word.
DOTTED = re.compile(r"[FT]*(?:[·°×±]|[FT]$)")
# How a line of the list reporter starts, or a test's name anywhere in it, whatever else has changed.
RESULT = re.compile(r"  [✓✘]|.*\S:\d+:\d+ › ")
# What GitHub prints when a step fails or is stopped.
STOPPED = "##[error]"
BLOCK = re.compile(rf"  \d+\) ({TEST})")
RETRY = re.compile(r"    Retry #\d+")
# How the first line of an error starts, or what it says if Playwright itself ended the test.
ERROR = re.compile(r"    (?:\w*Error(?: \[\w+\])?: .+|.*\btimeout of \d+ms\b.*)")
CODE = re.compile(r" +> +\d+ \|(.*)")
# Playwright can also print "interrupted". That is left out: no log in CI has had it, and without it the
# totals don't add up, so the report says that it can't read the log.
TOTAL = re.compile(r"  (\d+) (failed|flaky|skipped|did not run|passed)(?: \(.*\))?")
LISTED = re.compile(rf"    ({TEST})")
# What differs between two cases of the same error: device IDs and numbers.
VARIES = re.compile(r"\b[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}\b|\d+")


def pick_run(item):
    return {
        "id": number(item["id"]),
        "created": moment(item["created_at"]),
        "ended": optional(text, item["conclusion"]),
    }


def pick_job(item):
    done = text(item["status"]) == "completed"
    if type(item["steps"]) is not list:
        raise TypeError
    return {
        "id": number(item["id"]),
        "run": number(item["run_id"]),
        "platform": text(item["name"]),
        # KeyError if GitHub ends a job in a way this report doesn't know.
        "ended": (item["conclusion"], ENDED[item["conclusion"]]) if done else None,
        "created": moment(item["created_at"]),
        "started": moment(item["started_at"]) if done else optional(moment, item["started_at"]),
        "completed": moment(item["completed_at"]) if done else None,
        "has_steps": bool(item["steps"]),
    }


def author_of(item):
    """GitHub names no user if the account was deleted."""
    return "" if item["user"] is None else text(item["user"]["login"])


def pick_issue(item):
    return {
        "number": number(item["number"]),
        "title": text(item["title"]),
        "body": optional(text, item["body"]) or "",
        "closed": text(item["state"]) == "closed",
        "author": author_of(item),
        # GitHub lists pull requests as issues too.
        "is_pull": item.get("pull_request") is not None,
        "comments": number(item["comments"]),
    }


def pick_comment(item):
    return author_of(item), optional(text, item["body"]) or ""


def identity_of(test):
    """What stays the same when a test moves: its file, and its groups and title without the tags. Tests in two
    files can have the same groups and title."""
    place, name = test.split(" › ", 1)
    return re.sub(r":\d+:\d+$", "", place), re.sub(r"(?: @\S+)+$", "", name)


def errors_in(block):
    """The first error of each failed try, with the line of test code that failed."""
    tries = [[]]
    for line in block:
        if RETRY.fullmatch(line):
            tries.append([])
        elif line:
            tries[-1].append(line)
    if not all(lines and ERROR.fullmatch(lines[0]) for lines in tries):
        raise Unreadable("it has an error block without an error")
    codes = [next((code[1].strip() for code in map(CODE.fullmatch, lines) if code), "") for lines in tries]
    return [(lines[0].strip(), code) for lines, code in zip(tries, codes)]


def tests_in(lines, has_totals):
    """The tests that ran, by the mark of each try: (how many tries failed, whether the last one passed).
    Also whether the marks name the tests. Dots have no names and can be glued to other text, so they count
    only if there are totals to compare them with."""
    marks, tests = {}, {}
    numbers = [int(skipped[1]) for skipped in map(SKIP.fullmatch, lines) if skipped]
    for mark in filter(None, map(MARK.fullmatch, lines)):
        numbers.append(int(mark[2]))
        marks.setdefault(mark[3], []).append((mark[1], int(mark[4] or 0)))
    for test, tries in marks.items():
        results = "".join(result for result, _ in tries)
        if not re.fullmatch("✘*✓|✘+", results) or [retry for _, retry in tries] != list(range(len(tries))):
            raise Unreadable("the marks of a test contradict each other")
        tests[test] = (results.count("✘"), "✓" in results)
    # Playwright numbers the tries. CI runs one test at a time, so none is still running before the last one.
    if sorted(numbers) != list(range(1, len(numbers) + 1)):
        raise Unreadable("a test result is missing")
    if numbers or not has_totals:
        return tests, bool(numbers)

    dots = "".join(filter(DOTS.fullmatch, lines))
    if not re.fullmatch(r"(?:[·°]|×+±|×*[FT])*×*", dots):
        raise Unreadable("the marks of a test contradict each other")
    for place, tries in enumerate(re.findall(r"×*[·°±FT]|×+", dots)):
        if tries != "°":
            tests[place] = (len(re.findall("[×FT]", tries)), tries[-1] in "·±")
    return tests, False


def read_log(lines):
    """What a job's log says: whether its tests started, its totals, and its failed and flaky tests. Raises
    Unreadable if the parts of the log contradict each other."""
    lines = [re.sub(r" ─+$", "", line).rstrip() for line in lines]
    if not any(lines):
        raise Unreadable("it is empty")
    starts = [place for place, line in enumerate(lines) if START.match(line)]
    if not starts and any(DOTTED.match(line) or TOTAL.fullmatch(line) or RESULT.match(line) for line in lines):
        raise Unreadable("it has test results, but no start of the tests")
    if len(starts) > 1:
        raise Unreadable("its tests started more than once")
    log = {"started": bool(starts), "totals": Counter(), "tests": []}
    if not starts:
        return log

    blocks, listed = [], {}
    block = word = None
    odd = False
    for line in lines[starts[0] + 1 :]:
        header, total, test = (kind.fullmatch(line) for kind in (BLOCK, TOTAL, LISTED))
        if header:
            block = []
            blocks.append((header[1], block))
        elif block is not None and (not line or line.startswith("    ")):
            block.append(line)
        else:
            block = None
        if total:
            word = total[2]
            log["totals"][word] += int(total[1])
        elif word and test:
            listed.setdefault(word, []).append(test[1])
        else:
            word = None
            if block is None and RESULT.match(line) and not (MARK.fullmatch(line) or SKIP.fullmatch(line)):
                odd = True

    expected = int(START.match(lines[starts[0]])[1])
    ran, log["named"] = tests_in(lines[starts[0] + 1 :], bool(log["totals"]))
    marked = {test: result for test, result in ran.items() if result[0]}
    if not log["totals"]:
        if odd:
            raise Unreadable(ODD)
        if not any(line.startswith(STOPPED) for line in lines[starts[0] + 1 :]):
            raise Unreadable("it stops before the tests ended")
        for test, (_, passed) in marked.items():
            reason = [(NO_REASON, "")]
            log["tests"].append({"test": test, "id": identity_of(test), "failed": not passed, "errors": reason})
        return log
    if sum(log["totals"].values()) != expected:
        raise Unreadable(f"its totals don't add up to {expected} tests")
    for word in ("failed", "flaky"):
        if not len(listed.get(word, [])) == len(set(listed.get(word, []))) == log["totals"][word]:
            raise Unreadable(f"it doesn't list each {word} test")
    tests = [(test, word) for word in ("failed", "flaky") for test in listed.get(word, [])]
    found = {test: [] for test, _ in tests}
    for header, block in blocks:
        # A block's header can go on with the step that failed. One title can be the start of another, so the
        # block belongs to the longest one that fits.
        owners = [test for test in found if header == test or header.startswith(test + " › ")]
        if not owners:
            raise Unreadable("it has an error block for a test that it doesn't list")
        found[max(owners, key=len)].append(block)
    told = {}
    for test, word in tests:
        if len(found[test]) != 1:
            raise Unreadable(f"it has {len(found[test])} blocks with an error, not 1, for a {word} test")
        errors = errors_in(found[test][0])
        told[test] = (len(errors), word == "flaky")
        log["tests"].append({"test": test, "id": identity_of(test), "failed": word == "failed", "errors": errors})
    if odd:
        raise Unreadable(ODD)
    agree = told == marked if log["named"] else sorted(told.values()) == sorted(marked.values())
    if not agree or len([test for test, (failed, _) in ran.items() if not failed]) != log["totals"]["passed"]:
        raise Unreadable("its marks and its totals don't agree")
    return log


def result_of(job):
    """Why the job has no full result, or None if it has one, and what its log says."""
    nothing = {"tests": []}
    if not job["ended"]:
        return "still running", nothing
    conclusion, ended = job["ended"]
    if not job["has_steps"] and conclusion != "success":
        start, end = (datetime.strptime(job[at], TIME) for at in ("created", "completed"))
        waited = (end - start).total_seconds() >= NO_RUNNER_SECONDS
        return "no runner" if waited else f"{ended} before it started", nothing
    log = read_log(get_log(job["id"]))
    totals = log["totals"] if log["started"] else Counter()
    if conclusion == "success":
        if not totals["passed"] + totals["flaky"]:
            raise Unreadable("the job passed, but its log shows no tests")
        if totals["failed"]:
            raise Unreadable("the job passed, but its log has failed tests")
    if not log["started"]:
        return f"{ended} before the tests started", log
    if not totals:
        if conclusion == "failure":
            raise Unreadable("the tests started, but there are no totals")
        unknown = "" if log["named"] else ", its log names no results, so failures can be missing"
        return f"{ended} during the tests{unknown}", log
    if totals["did not run"]:
        return f"{ended} during the tests", log
    if conclusion == "failure" and not totals["failed"]:
        return "failed, but none of its tests did", log
    return None, log


def read_all(report, source, url, pick, key):
    """Like report.read(), but each item once, and complete only if GitHub's own count says so on every page.
    A run or job that starts between two pages changes the count, so the list is then read again."""
    for tries_left in (2, 1, 0):
        counts = []
        items, complete = report.read(source, url, pick, key=key, counts=counts)
        items = list({item["id"]: item for item in items}.values())
        if not complete or all(count == len(items) for count in counts):
            return items, complete
        if tries_left:
            time.sleep(SETTLE)
    report.problem(f"some {source}: GitHub's own count isn't the {len(items)} that it lists")
    return items, False


def read_jobs(report):
    """Every job of the last two weeks, once, and the runs that ended without any job."""
    url = REPO + f"actions/workflows/ui-tests.yml/runs?created=%3E%3D{report.since(DAYS)}&per_page=100"
    runs, _ = read_all(report, "UI test runs", url, pick_run, key="workflow_runs")
    if len(runs) >= MOST_RUNS:
        report.problem(f"some UI test runs: GitHub lists at most {MOST_RUNS}")
    jobs, empty = {}, []
    for run in runs:
        url = REPO + f"actions/runs/{run['id']}/jobs?filter=all&per_page=100"
        found, all_found = read_all(report, f"jobs of run {run['id']}", url, pick_job, key="jobs")
        if all_found and not found and run["ended"]:
            empty.append(run)
        for job in sorted(found, key=lambda job: job["id"]):
            # Rerunning one job of a run lists the others again, under a new number but with the old start.
            if not job["ended"] or job["ended"][0] != "skipped":
                jobs.setdefault((job["run"], job["platform"], job["started"] or job["id"]), job)
    return sorted(jobs.values(), key=lambda job: job["started"] or job["created"]), empty


def read_issues(report):
    """The issues on flaky tests, each with all its text by the owner or the harness, and whether that is
    everything. Text by anyone else doesn't count: it could hide a failure. A comment deleted while they are
    read makes GitHub's count too high, so they are then read again. A new one does no harm."""
    for tries_left in (2, 1, 0):
        issues, complete = report.read("issues", REPO + "issues?state=all&per_page=100", pick_issue)
        # GitHub lists the newest first and doesn't say how many there are. #1 is a pull request, which nobody
        # can delete.
        if complete and all(issue["number"] != 1 for issue in issues):
            report.problem("some issues: the list doesn't go back to #1")
            complete = False
        matching, missing = [], []
        for issue in issues:
            if issue["is_pull"] or issue["author"] not in TRUSTED or not issue["body"].startswith(KEYS):
                continue
            source = f"comments on #{issue['number']}"
            url = REPO + f"issues/{issue['number']}/comments?per_page=100"
            comments, all_comments = report.read(source, url, pick_comment)
            complete = complete and all_comments
            if len(comments) < issue["comments"]:
                missing.append(f"some {source}: GitHub counts more than the {len(comments)} that it lists")
            texts = [issue["title"], issue["body"], *(body for author, body in comments if author in TRUSTED)]
            matching.append({**issue, "text": " ".join(" ".join(texts).split())})
        if not complete or not missing:
            return matching, complete
        if tries_left:
            time.sleep(SETTLE)
    for problem in missing:
        report.problem(problem)
    return matching, False


def quoted(name):
    """Finds a test's whole title in double quotes or backticks. The groups it is in, a number such as "1.2 " and
    its tags can be there or not. One title can be part of another, so without quotes nobody can tell which
    test is meant. That doesn't count: a failure must not be hidden behind the issue of another test."""
    *groups, title = name.split(" › ")
    before = ""
    for group in groups:
        before = f"(?:{before}{re.escape(group)} › )?"
    title = re.escape(re.sub(r"^\d+(?:\.\d+)* ", "", title))
    whole = rf"{before}(?:\d+(?:\.\d+)* )?{title}(?: @\S+)*"
    return re.compile(rf'"{whole}"|“{whole}”|`{whole}`')


def mentions(issues, name, platform):
    """The issues that name this test, unless their title names only the other platform."""
    title = quoted(name)
    found = []
    for issue in issues:
        platforms = set(re.findall(r"\b(android|ios)\b", issue["title"].lower()))
        if title.search(issue["text"]) and (not platforms or platform in platforms):
            found.append(issue)
    return found


def day(at):
    return f"{datetime.strptime(at, TIME):%d %b}"


def cut(line):
    return line if len(line) <= LONGEST else line[: LONGEST - 3] + "..."


def group_failures(failures):
    """Failures of the same platform with the same error at the same line of test code. A test whose reason
    isn't known shares its error with no other test."""
    groups = {}
    for failure in failures:
        for error, code in failure["errors"]:
            same = (failure["platform"], VARIES.sub("#", error), code, failure["id"] if error == NO_REASON else "")
            # Two tries of a test in one job count once. Only its full name tells it from all others there.
            case = {**failure, "error": error, "code": code}
            groups.setdefault(same, {})[(failure["job"], failure["test"])] = case
    groups = [sorted(group.values(), key=lambda failure: failure["at"]) for group in groups.values()]
    groups.sort(key=lambda group: group[-1]["at"], reverse=True)
    groups.sort(key=lambda group: len({failure["job"] for failure in group}), reverse=True)
    return groups


def is_worth_an_issue(group, failures):
    """The rule in harness/scheduled-runs.md."""
    if len({failure["job"] for failure in group}) > 1 or any(failure["failed"] for failure in group):
        return True
    tests = {failure["id"] for failure in group}
    return any(len({failure["job"] for failure in failures if failure["id"] == test}) > 1 for test in tests)


def print_group(group, tests):
    last = group[-1]
    jobs = len({failure["job"] for failure in group})
    print(f"- {last['platform']}, {jobs} job{'s' if jobs > 1 else ''}, last {day(last['at'])}: {cut(last['error'])}")
    if last["code"]:
        print(f"  [{cut(last['code'])}]")
    for line in tests:
        print(f"    {line}")


def print_failures(failures, issues, all_issues):
    worth, known, once = [], [], []
    names = Counter(name for _, name in {failure["id"] for failure in failures})
    for group in group_failures(failures):
        by_test = {}
        for failure in group:
            by_test.setdefault(failure["id"], []).append(failure)
        mentioned = {test: mentions(issues, test[1], group[0]["platform"]) for test in by_test}
        is_known = any(not issue["closed"] for found in mentioned.values() for issue in found)
        tests = []
        for test, cases in sorted(by_test.items(), key=lambda item: -len(item[1])):
            file, name = test
            shown = f"{name} ({file})" if names[name] > 1 else name
            failed = sum(case["failed"] for case in cases)
            results = [f"{failed} failed"] * bool(failed)
            results += [f"{len(cases) - failed} passed on a retry"] * (len(cases) > failed)
            numbers = [f"#{issue['number']}" + (" (closed)" if issue["closed"] else "") for issue in mentioned[test]]
            seen = f", mentioned in {', '.join(numbers)}" if numbers else ", no issue" if is_known else ""
            if not all_issues:
                seen += ", issues not checked" if not numbers else ", other issues not checked"
            tests.append(f"{shown}: {', '.join(results)}, run {cases[-1]['run']}{seen}")
        kind = known if is_known else worth if is_worth_an_issue(group, failures) else once
        kind.append((group, tests))
    not_mentioned = "not mentioned in an open issue" if all_issues else "issues not checked"
    for heading, groups in (
        (f"Worth a ticket, {not_mentioned}", worth),
        ("An open issue mentions a test, check that it is the same problem", known),
        ("Seen once, no ticket yet", once),
    ):
        if groups:
            print(f"\n{heading}: {len(groups)}")
            for group in groups:
                print_group(*group)


def main():
    report = Report("Flake report")
    print()
    full, partial, failures = Counter(), {}, []
    jobs, empty = read_jobs(report)
    for run in sorted(empty, key=lambda run: run["created"]):
        why = f"the run had no jobs ({run['ended']})"
        partial.setdefault(("no platform", why), []).append((run["created"], run["id"]))
    for job in jobs:
        try:
            why, log = result_of(job)
        except Unreadable as error:
            report.problem(f"log of the {job['platform']} job of run {job['run']}, job {job['id']}: {error}")
            continue
        at = job["started"] or job["created"]
        if why:
            partial.setdefault((job["platform"], why), []).append((at, job["run"]))
        else:
            full[job["platform"]] += 1
        case = {"platform": job["platform"], "job": job["id"], "run": job["run"], "at": at}
        failures += [{**test, **case} for test in log["tests"]]
    issues, all_issues = read_issues(report)
    if not report.complete:
        print()

    print("UI test jobs with a full result")
    for platform, jobs in sorted(full.items()):
        print(f"- {platform}: {jobs}")
    if report.complete and not full:
        print("None.")
    if partial:
        print("\nJobs without a full result, not counted as failures")
        for (platform, why), jobs in sorted(partial.items(), key=lambda item: -len(item[1])):
            print(f"- {platform}, {why}: {len(jobs)}, last {day(jobs[-1][0])}, run {jobs[-1][1]}")
    print_failures(failures, issues, all_issues)
    if not report.complete:
        print("\nNot everything was read, so there can be more failures than this report shows.\n")
    elif full and not failures:
        print(f"\nNo test failed or needed a retry{' in the results that were read' if partial else ''}.\n")
    else:
        print()
    report.finish()


if __name__ == "__main__":
    main()
