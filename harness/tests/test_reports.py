"""Tests for the scheduled reports, with canned GitHub replies: no network and no real token.
Run from the repo root: python3 -m unittest discover -s harness/tests
"""

import contextlib
import copy
import email.message
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

SCRIPTS = Path(__file__).resolve().parents[1] / "profiles" / "orchestrator" / "scripts"
# Hermes copies the scripts folder as it is, so the tests leave no compiled files in it.
sys.dont_write_bytecode = True
sys.path.insert(0, str(SCRIPTS))

import flake_report  # noqa: E402
import github_read  # noqa: E402
import security_check  # noqa: E402
import weekly_digest  # noqa: E402

NOW = datetime(2026, 12, 28, 18, 0, tzinfo=timezone.utc)
TOKEN = "made_up_for_this_test"
WEB = "https://github.com/jasonlfchen/mobile-craps-roll-tracker-app/"
KEY = "<!-- harness-key: npm:domutils:test/wdio/package-lock.json -->"
# Where GitHub keeps logs, and the part of such an address that works like a password.
STORE = "https://productionresultssa7.blob.core.windows.net/logs/"
SECRET = "made_up_signature"


def ago(days):
    return f"{NOW - timedelta(days=days):%Y-%m-%dT%H:%M:%SZ}"


def alert(number=30, created=10, **fields):
    return {
        "number": number,
        "state": "open",
        "created_at": ago(created),
        "fixed_at": None,
        "dismissed_at": None,
        "auto_dismissed_at": None,
        "dependency": {
            "package": {"ecosystem": "npm", "name": "domutils"},
            "manifest_path": "test/wdio/package-lock.json",
            "scope": "development",
        },
        "security_vulnerability": {"severity": "high", "first_patched_version": {"identifier": "4.1.0"}},
        **fields,
    }


def issue(number=8, body=KEY + "\nOne work item.", **fields):
    owner = {"login": "jasonlfchen"}
    return {"number": number, "state": "open", "title": "An issue", "body": body, "user": owner, **fields}


def pull(number=50, body="Refs #8", merged=1, **fields):
    merged_at = None if merged is None else ago(merged)
    fields.setdefault("created_at", ago(max(10, merged or 0)))
    return issue(number, body, state="closed", pull_request={"merged_at": merged_at}, **fields)


def run(name="checks", created=1.0, conclusion="success", minutes=2, event="push"):
    start = NOW - timedelta(days=created)
    return {
        "path": f".github/workflows/{name}.yml",
        "event": event,
        "status": "completed" if conclusion else "in_progress",
        "conclusion": conclusion,
        "created_at": ago(created),
        "run_started_at": ago(created),
        "updated_at": f"{start + timedelta(minutes=minutes):%Y-%m-%dT%H:%M:%SZ}",
    }


def check(name="checks", conclusion="success"):
    return {"name": name, "status": "completed" if conclusion else "in_progress", "conclusion": conclusion}


class Reply(io.BytesIO):
    def __init__(self, data, *links):
        super().__init__(json.dumps(data).encode())
        self.headers = email.message.Message()
        for link in links:
            self.headers["Link"] = link


def http_error(code, **headers):
    error = urllib.error.HTTPError(github_read.API, code, "", email.message.Message(), io.BytesIO())
    for name, value in headers.items():
        error.headers[name] = value
    return error


def log_reply(body, length=None):
    """A log as GitHub's storage sends it. length is what the reply says its length is."""
    reply = Reply([])
    reply.truncate(0)
    reply.write(body)
    reply.seek(0)
    reply.headers["Content-Length"] = str(len(body) if length is None else length)
    return reply


def broken(item, paths):
    """Copies of the item, each with one field missing or of a wrong kind. "a.b" is b inside a."""
    for path in paths.split():
        for odd in (None, {"odd": 1}):
            changed = copy.deepcopy(item)
            *parents, name = path.split(".")
            place = changed
            for parent in parents:
                place = place[parent]
            if odd is None:
                del place[name]
            else:
                place[name] = odd
            yield path, changed


class ReportTest(unittest.TestCase):
    """Runs a report against self.replies: what each address answers, by the part after the repo."""

    def setUp(self):
        self.requests = []
        self.replies = {
            "rollout": [{"number": 97, "merged_at": ago(30), "base": {"ref": "main"},
                         "head": {"ref": "harness/44-trust-measures", "repo": {"html_url": WEB.rstrip("/")}}}],
            "issues/comments": [],
            "issues": [issue()],
            "dependabot/alerts": [alert()],
            "code-scanning/alerts": [],
            "code-scanning/analyses": [{"created_at": ago(1)}],
            "secret-scanning/alerts": [],
            "security-advisories": [],
            "actions/runs": {"workflow_runs": [run()]},
            "pulls": [{"number": 60, "title": "Open", "draft": False, "head": {"sha": "abc"}}],
            "commits/abc/check-runs": {"check_runs": [check(), check("CodeQL")]},
        }
        self.sleep = mock.Mock()
        for patch in (
            mock.patch.object(urllib.request, "urlopen", self.answer),
            mock.patch.object(github_read, "now", lambda: NOW),
            mock.patch.object(github_read, "waits", list(github_read.waits)),
            mock.patch.object(github_read.time, "sleep", self.sleep),
            mock.patch.dict(os.environ, {"CRAPS_REPORT_TOKEN": TOKEN}),
        ):
            patch.start()
            self.addCleanup(patch.stop)

    def answer(self, request, timeout):
        self.requests.append(request)
        path = request.full_url.replace(github_read.REPO, "").split("?")[0]
        if path == "pulls" and "head=jasonlfchen%3Aharness%2F44-trust-measures" in request.full_url:
            path = "rollout"
        if path == "issues/comments" and "&page=2" in request.full_url:
            path = "second page"
        elif path.endswith("/comments") and "&page=2" in request.full_url:
            path += " page 2"
        reply = self.replies[path]
        if isinstance(reply, Exception):
            raise reply
        return reply if isinstance(reply, Reply) else Reply(reply)

    def add_log(self, job_id, reply):
        """GitHub answers a request for a log with a temporary address, and that one with the log."""
        self.replies[f"actions/jobs/{job_id}/logs"] = http_error(302, Location=f"{STORE}{job_id}?sig={SECRET}")
        self.replies[f"{STORE}{job_id}"] = reply

    def run_report(self, script):
        """What the report prints, errors included, and whether it succeeded."""
        out = io.StringIO()
        ok = True
        with contextlib.redirect_stdout(out):
            try:
                script.main()
            except SystemExit as stop:
                ok = False
                print(stop)
        self.assertNotIn(TOKEN, out.getvalue())
        self.assertEqual(ok, out.getvalue().endswith("\nEnd of report\n"))
        self.assertEqual(ok, "End of report" in out.getvalue())
        return out.getvalue(), ok

    def assert_unexpected(self, script, place, replies, source):
        """Each of these replies makes the report incomplete, naming the source, and never reads as "None."."""
        for reply in replies:
            with self.subTest(place=place, reply=reply), mock.patch.dict(self.replies, {place: reply}):
                text, ok = self.run_report(script)
                self.assertFalse(ok)
                self.assertIn(f"NOT READ: {source}: unexpected reply", text)
                self.assertNotRegex(text, rf"unexpected reply.*\nNone")


class SecurityCheckTest(ReportTest):
    def assert_under_alert(self, expected, complete=True):
        """What the report prints between the only Dependabot alert and the next section."""
        text, ok = self.run_report(security_check)
        self.assertEqual(ok, complete)
        self.assertEqual(text.split("- #30 ")[1].split("\n", 1)[1].split("\nOpen CodeQL alerts\n")[0], expected)

    def test_normal(self):
        self.replies["dependabot/alerts"] = [
            alert(30),
            alert(31, created=3, security_vulnerability={"severity": "low", "first_patched_version": None}),
        ]
        self.replies["code-scanning/alerts"] = [
            {
                "number": 5,
                "created_at": ago(1),
                "rule": {"id": "js/regex-injection", "severity": "error", "security_severity_level": "high"},
                "most_recent_instance": {"location": {"path": "scripts/release-lib.ts"}},
            }
        ]
        text, ok = self.run_report(security_check)
        self.assertTrue(ok)
        place = "domutils in test/wdio/package-lock.json, dev"
        self.assertIn(f"- #30 high: {place}, fixed in 4.1.0, opened 2026-12-18, issue #8\n", text)
        self.assertIn(f"- #31 low: {place}, no fixed version, opened 2026-12-25, issue #8, NEW\n", text)
        self.assertIn("- #5 high: js/regex-injection in scripts/release-lib.ts, NEW\n", text)
        self.assertIn("Last analysis of main: 2026-12-27\n", text)

    def test_no_alerts(self):
        self.replies["dependabot/alerts"] = []
        text, ok = self.run_report(security_check)
        self.assertTrue(ok)
        self.assertEqual(text.count("None.\n"), 3)
        # An empty list of drafts can also mean that the token may not see them.
        self.assertIn("Draft security advisories\nNone visible to this token.\n", text)

    def test_only_an_issue_that_starts_with_the_key_matches(self):
        self.replies["issues"] = [issue(7, "Not " + KEY), issue(9, None), pull(10, KEY, merged=None)]
        self.assertIn(", no issue\n", self.run_report(security_check)[0])
        self.replies["issues"] = [issue(8, state="closed")]
        self.assertIn(", issue #8 (closed)\n", self.run_report(security_check)[0])

    def test_still_open_after_merge(self):
        self.replies["issues"] = [
            issue(),
            pull(56, merged=5),
            pull(55),
            pull(52, "Refs #80"),
            pull(53, merged=None),
        ]
        self.assert_under_alert("  TO CHECK: still open after the merge of #55, #56\n")

    def test_alert_opened_after_the_merge_is_not_still_open(self):
        self.replies["issues"] = [issue(), pull(50, merged=2)]
        self.replies["dependabot/alerts"] = [alert(created=1)]
        self.assert_under_alert("")

    def test_a_merge_counts_however_long_ago_and_whoever_opened_it(self):
        self.replies["issues"] = [issue(), pull(50, merged=30, user={"login": "dependabot[bot]"})]
        self.replies["dependabot/alerts"] = [alert(created=40)]
        self.assert_under_alert("  TO CHECK: still open after the merge of #50\n")

    def test_a_merge_less_than_an_hour_ago_is_too_early(self):
        early = "  #50 was merged less than an hour ago, too early to tell\n"
        late = "  TO CHECK: still open after the merge of #50\n"
        for minutes, state, expected in ((59, "open", early), (59, "closed", early), (60, "open", late), (61, "open", late)):
            with self.subTest(minutes=minutes, state=state):
                self.replies["issues"] = [issue(state=state), pull(50, merged=minutes / 1440)]
                self.assert_under_alert(expected)
        self.replies["issues"] = [issue(), pull(51, merged=59 / 1440), pull(50, merged=61 / 1440)]
        self.assert_under_alert(late)
        self.replies["issues"] = [issue(), pull(49, merged=20 / 1440), pull(50, merged=10 / 1440)]
        self.assert_under_alert(early)

    def test_no_open_issue(self):
        mark = "  TO CHECK: no open issue, so no merge can be matched to it\n"
        closed = issue(7, state="closed")
        for issues, expected in (
            ([], mark),
            ([closed], mark),
            ([closed, issue()], ""),
            ([closed, pull(50, "Fixes #7")], mark),
            ([closed, pull(50, "Refs #7")], "  TO CHECK: still open after the merge of #50\n"),
            # Anyone can open an issue with the key, and that must not hide the mark.
            ([issue(user={"login": "stranger"}), pull(50)], mark),
            ([issue(user=None), pull(50)], mark),
        ):
            with self.subTest(issues=issues):
                self.replies["issues"] = issues
                self.assert_under_alert(expected)

    def test_issues_not_read_or_only_in_part(self):
        page = github_read.API + "page2"
        self.replies[page] = http_error(403)
        merged = "  TO CHECK: still open after the merge of #50\n"
        for issues, expected in (
            (http_error(403), ""),
            (Reply([], f'<{page}>; rel="next"'), ""),
            (Reply([issue(state="closed")], f'<{page}>; rel="next"'), ""),
            (Reply([issue(), pull(50)], f'<{page}>; rel="next"'), merged),
            ([{}], ""),
            ([issue(), pull(50), {}], merged),
        ):
            with self.subTest(expected=expected):
                self.replies["issues"] = issues
                self.assert_under_alert(expected, complete=False)

    def test_dependabot_alerts_not_read(self):
        self.replies["dependabot/alerts"] = http_error(403)
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("alerts\nNOT READ: Dependabot alerts: HTTP 403\n\nOpen CodeQL alerts\n", text)

    def test_every_open_codeql_alert_is_marked(self):
        place = {"location": {"path": "a.ts"}}
        rule = {"id": "js/x", "severity": "error"}
        alerts = [
            {"number": number, "created_at": ago(created), "rule": rule, "most_recent_instance": place}
            for number, created in ((5, 1), (4, 30))
        ]
        self.replies["code-scanning/alerts"] = alerts
        text, ok = self.run_report(security_check)
        self.assertTrue(ok)
        mark = "  TO CHECK: still open on main\n"
        self.assertIn(f"- #5 error: js/x in a.ts, NEW\n{mark}- #4 error: js/x in a.ts\n{mark}Last analysis", text)
        # One that can't be read doesn't hide the mark of the other.
        self.replies["code-scanning/alerts"] = [alerts[0], {}]
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn(f"- #5 error: js/x in a.ts, NEW\n{mark}Last analysis", text)

    def test_codeql_alerts_not_read(self):
        self.replies["code-scanning/alerts"] = http_error(403)
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("alerts\nNOT READ: CodeQL alerts: HTTP 403\nLast analysis", text)

    def test_old_or_missing_codeql_analysis(self):
        self.replies["code-scanning/analyses"] = [{"created_at": ago(9)}]
        self.assertIn("2026-12-19, OLDER THAN 8 DAYS\n", self.run_report(security_check)[0])
        self.replies["code-scanning/analyses"] = []
        self.assertIn("NONE FOUND\n", self.run_report(security_check)[0])

    def test_private_findings_show_only_number_and_link(self):
        # GitHub is asked to hide the secret. Even if it didn't, the report must not print it.
        self.replies["secret-scanning/alerts"] = [
            {"number": 1, "created_at": ago(9), "html_url": "https://github.com/x/1", "secret": "the-secret"}
        ]
        self.replies["security-advisories"] = [
            {"ghsa_id": "GHSA-1", "created_at": ago(9), "html_url": "https://github.com/x/2", "summary": "the-hole"}
        ]
        text, ok = self.run_report(security_check)
        self.assertTrue(ok)
        self.assertIn("- #1 https://github.com/x/1\n", text)
        self.assertIn("- GHSA-1 https://github.com/x/2\n", text)
        self.assertNotIn("the-secret", text)
        self.assertNotIn("the-hole", text)
        self.assertTrue(any("hide_secret=true" in r.full_url for r in self.requests))


class WeeklyDigestTest(ReportTest):
    def test_merged_pulls(self):
        self.replies["issues"] = [
            issue(8, state="closed", title="Not a pull request"),
            pull(50, title="Merged this week"),
            pull(51, merged=8, title="Merged earlier"),
            pull(52, merged=None, title="Closed only"),
        ]
        text, ok = self.run_report(weekly_digest)
        self.assertTrue(ok)
        self.assertIn("Merged in the last 7 days\n- #50 Merged this week\n\n", text)

    def test_alerts(self):
        self.replies["dependabot/alerts"] = [
            alert(created=20),
            alert(created=1),
            alert(created=20, state="fixed", fixed_at=ago(2)),
            alert(created=20, state="fixed", fixed_at=ago(9)),
            alert(created=2, state="auto_dismissed", auto_dismissed_at=ago(2)),
        ]
        text, ok = self.run_report(weekly_digest)
        self.assertTrue(ok)
        self.assertIn("- Dependabot: 2 opened, 1 fixed, 1 dismissed; 2 open now\n", text)
        self.assertIn("- CodeQL: 0 opened, 0 fixed, 0 dismissed; 0 open now\n", text)

    def test_workflows(self):
        self.replies["actions/runs"]["workflow_runs"] = [
            run(minutes=1),
            run(minutes=4, conclusion="failure"),
            run(minutes=90, conclusion="cancelled"),
            run(minutes=90, conclusion=None),
            run(minutes=90, event="pull_request"),
            run(created=8, minutes=3),
            run(created=9, minutes=3),
            run("codeql", minutes=65),
        ]
        text, ok = self.run_report(weekly_digest)
        self.assertTrue(ok)
        self.assertIn(
            "- checks: 1 passed, 1 failed, 1 cancelled\n"
            "  average 2m 30s, slowest 4m 0s\n"
            "  change: -1 passed, +1 failed, +1 cancelled, average -0m 30s\n"
            "- codeql: 1 passed, 0 failed, 0 cancelled\n"
            "  average 1h 5m, slowest 1h 5m\n"
            "  no runs the week before\n",
            text,
        )

    def test_nightly(self):
        self.replies["actions/runs"]["workflow_runs"] = [
            run("ui-tests", created=1, conclusion="failure", event="schedule"),
            run("ui-tests", created=2, event="schedule"),
            run("ui-tests", created=3),
        ]
        text = self.run_report(weekly_digest)[0]
        self.assertIn("- Fri 25 Dec: did not run\n- Sat 26 Dec: success\n- Sun 27 Dec: failure\n", text)
        self.assertIn("- Mon 28 Dec: not started yet\n", text)

    def test_more_runs_than_github_lists(self):
        with mock.patch.object(weekly_digest, "MOST_RUNS", 1):
            text, ok = self.run_report(weekly_digest)
        self.assertFalse(ok)
        self.assertIn("NOT READ: some workflow runs", text)

    def test_open_pulls(self):
        codeql = check("CodeQL")
        for checks, expected in (
            ([check(), codeql], "checks: passed, CodeQL: passed"),
            ([check(), codeql, check("extra", "skipped")], "checks: passed, CodeQL: passed"),
            ([check(), codeql, check("extra", "failure")], "checks: passed, CodeQL: passed, extra: failed"),
            ([check(conclusion=None), check("CodeQL", "failure")], "checks: running, CodeQL: failed"),
            ([check(conclusion="skipped"), codeql], "checks: skipped, CodeQL: passed"),
            ([check(), check(conclusion="failure"), codeql], "checks: failed and passed, CodeQL: passed"),
            ([check()], "checks: passed, CodeQL: missing"),
            ([], "checks: missing, CodeQL: missing"),
        ):
            with self.subTest(expected=expected):
                self.replies["commits/abc/check-runs"] = {"check_runs": checks}
                self.assertIn(f"- #60 Open ({expected})\n", self.run_report(weekly_digest)[0])
        self.replies["pulls"][0]["draft"] = True
        self.assertIn("- #60 Open (draft, checks: missing", self.run_report(weekly_digest)[0])

    def test_required_checks_are_those_of_the_ruleset(self):
        rules = json.loads((SCRIPTS.parents[3] / ".github" / "rulesets" / "main.json").read_text())["rules"]
        parameters = {rule["type"]: rule.get("parameters") for rule in rules}
        names = [c["context"] for c in parameters["required_status_checks"]["required_status_checks"]]
        names += [tool["tool"] for tool in parameters["code_scanning"]["code_scanning_tools"]]
        self.assertEqual(sorted(weekly_digest.REQUIRED_CHECKS), sorted(names))

    def test_unexpected_replies(self):
        for place, key, source in (
            ("issues", None, "merged pull requests"),
            ("dependabot/alerts", None, "Dependabot alerts"),
            ("code-scanning/alerts", None, "CodeQL alerts"),
            ("actions/runs", "workflow_runs", "workflow runs"),
            ("pulls", None, "open pull requests"),
            ("commits/abc/check-runs", "check_runs", "checks of #60"),
        ):
            replies = [{}, {"message": "Hi"}, "text", None, 5]
            replies += [{key: None}, {key: {}}, {key: [None]}, []] if key else [[None], ["x"]]
            self.assert_unexpected(weekly_digest, place, replies, source)

    def test_odd_fields(self):
        for place, key, item, paths, source in (
            ("issues", None, pull(), "number title created_at pull_request.merged_at", "merged pull requests"),
            ("dependabot/alerts", None, alert(), "created_at fixed_at dismissed_at state", "Dependabot alerts"),
            (
                "actions/runs",
                "workflow_runs",
                run(),
                "path event conclusion created_at run_started_at updated_at",
                "workflow runs",
            ),
            ("pulls", None, self.replies["pulls"][0], "number title draft head head.sha", "open pull requests"),
            ("commits/abc/check-runs", "check_runs", check(), "name status conclusion", "checks of #60"),
        ):
            for path, changed in broken(item, paths):
                with self.subTest(place=place, path=path):
                    self.assert_unexpected(weekly_digest, place, ({key: [changed]} if key else [changed],), source)

    def test_alerts_read_only_in_part_are_not_counted(self):
        self.replies["dependabot/alerts"] = Reply([alert()], f'<{github_read.API}page2>; rel="next"')
        self.replies[github_read.API + "page2"] = http_error(403)
        text, ok = self.run_report(weekly_digest)
        self.assertFalse(ok)
        self.assertIn("NOT READ: the rest of Dependabot alerts: HTTP 403\n- CodeQL: ", text)

    def test_each_unreadable_source_fails_the_report(self):
        for source in ("issues", "dependabot/alerts", "actions/runs", "pulls", "commits/abc/check-runs"):
            with mock.patch.dict(self.replies, {source: http_error(403)}):
                text, ok = self.run_report(weekly_digest)
            self.assertFalse(ok, source)
            self.assertIn(": HTTP 403\n", text)


def conversation(n, body, days=1, thread="issues/44", author="jasonlfchen-hermes"):
    return {"id": n, "html_url": f"{WEB}{thread}#issuecomment-{n}", "user": {"login": author},
            "issue_url": github_read.REPO + "issues/" + thread.split("/")[1], "body": body,
            "created_at": ago(days), "updated_at": ago(days)}


def event(n, payload="about=plan result=changed", kind="decision", evidence=None, **kwargs):
    link = evidence or f"{WEB}issues/44#issuecomment-{1000 + n}"
    return conversation(n, f"[harness] [harness-log v1] type={kind} id=a{n} evidence={link} {payload}", **kwargs)


def correction(n, original, action="void", **kwargs):
    kwargs.setdefault("thread", original["html_url"].removeprefix(WEB).split("#")[0])
    return event(n, f"target={original['html_url']} requested-by=owner reason=duplicate action={action}",
                 "amendment", **kwargs)


def same_id(row, ident):
    return dict(row, body=row["body"].replace(f" id=a{row['id']} ", f" id=a{ident} "))


class TrustTest(ReportTest):
    def digest(self, rows):
        self.replies["issues/comments"] = rows
        output, ok = self.run_report(weekly_digest)
        self.assertTrue(ok, output)
        return output

    def test_adjacent_utc_weeks_and_trusted_metadata(self):
        rows = [event(1, days=7), event(2, "about=plan result=agreed", days=14, author="jasonlfchen"),
                event(3, days=15), event(4, days=0), event(5, author="jasonlfchen-hermes-fake"),
                event(6, "about=tier result=agreed"), conversation(7, "ordinary discussion")]
        output = self.digest(rows)
        self.assertIn("overall: 1/2 (50.0%) vs 0/1 (0.0%); change +50.0 percentage points", output)
        self.assertIn("plan: 1/1 (100.0%) vs 0/1 (0.0%); change +100.0 percentage points", output)
        self.assertIn("priority: no recorded decisions vs no recorded decisions; change unavailable", output)
        for i, row in enumerate(rows):
            self.assertEqual(row["html_url"] in output, i in (0, 1, 5))

    def test_record_allows_one_optional_final_lf_or_crlf(self):
        for ending in ("", "\n", "\r\n"):
            with self.subTest(ending=ending):
                row = event(1)
                row["body"] += ending
                output = self.digest([row])
                self.assertIn("overall: 1/1 (100.0%)", output)
                self.assertNotIn("Malformed record:", output)

    def test_strict_single_line_no_terminal_text_or_requests_from_evidence(self):
        valid = event(1)["body"]
        bad = [valid.replace(a, b) for a, b in ((" id=", "\nid="), (" id=", "\tid="), ("a1", "é"),
               ("a1", "a" * 33), ("changed", "maybe"), ("v1", "v2"), (WEB, "https://example.org/"),
               ("about=plan result=changed", "result=changed about=plan"), (" id=", "  id="))]
        bad.extend(valid + suffix for suffix in (
            "\x1b[31mSECRET", " other=1", "\r", "\n\n", "\r\n\r\n", "\n\r\n", "\r\n\n",
            " ", " \n", "\t\r\n", "\x00\n", "\r\nSECRET\n", "\n" + valid))
        edited = dict(event(99), updated_at=ago(0))
        output = self.digest([conversation(i, b) for i, b in enumerate(bad, 1)] + [edited])
        self.assertEqual(output.count("Malformed record:"), len(bad))
        self.assertIn("Edited, ignored: " + edited["html_url"], output)
        self.assertIn("overall: no recorded decisions", output)
        self.assertNotIn("SECRET", output)
        self.assertNotIn("\x1b", output)
        self.assertTrue(all(r.full_url.startswith(github_read.REPO) for r in self.requests))

    def test_conflicting_thread_ids_and_duplicate_decisions(self):
        duplicate = event(2)
        duplicate["body"] = duplicate["body"].replace("id=a2", "id=a1")
        output = self.digest([event(1), duplicate, event(3), event(4, evidence=WEB + "issues/44#issuecomment-1003")])
        self.assertIn("Conflicting ID:", output)
        self.assertIn("Duplicate or conflicting records:", output)
        self.assertIn("overall: no recorded decisions", output)

    def test_exact_void_repairs_only_one_duplicate_at_a_time(self):
        first = event(1, days=8)
        second, third = same_id(event(2), 1), same_id(event(3), 1)
        repair = correction(4, second)
        for rows in ([first, second, repair], [first, second, third, repair, correction(5, third)]):
            output = self.digest(rows)
            self.assertNotIn("Conflicting ID:", output)
            self.assertIn("overall: no recorded decisions vs 1/1 (100.0%); change unavailable " + first["html_url"], output)
        output = self.digest([first, second, third, repair])
        self.assertIn("Conflicting ID: " + first["html_url"] + " " + third["html_url"], output)
        self.assertIn("overall: no recorded decisions vs no recorded decisions", output)

    def test_replacement_resolves_event_identity_without_changing_id_evidence_or_week(self):
        first = event(1, days=8)
        other = event(2, evidence=WEB + "issues/44#issuecomment-1001")
        change = correction(3, first, "replace about=tier result=agreed")
        output = self.digest([first, other, change])
        self.assertIn("tier: no recorded decisions vs 0/1 (0.0%)", output)
        self.assertIn("plan: 1/1 (100.0%)", output)
        collision = event(4, "about=tier result=changed", evidence=WEB + "issues/44#issuecomment-1001")
        self.assertIn("Duplicate or conflicting records:", self.digest([first, change, collision]))
        self.assertIn("Conflicting ID:", self.digest([first, change, same_id(other, 1)]))

    def test_invalid_repairs_cannot_restore_a_duplicate(self):
        first, copy = event(1), same_id(event(2), 1)
        void = correction(3, copy)
        for bad in ([correction(3, copy, thread="issues/45")], [correction(3, copy, days=2)],
                    [correction(3, copy, author="stranger")], [dict(void, updated_at=ago(0))],
                    [same_id(void, 1)], [void, same_id(correction(4, first), 3)],
                    [correction(3, copy, "replace about=plan")],
                    [dict(void, body=void["body"].replace("requested-by=owner", "requested-by=other"))]):
            with self.subTest(rows=bad):
                output = self.digest([first, copy, *bad])
                self.assertIn("Conflicting ID:", output)
                self.assertIn("overall: no recorded decisions vs no recorded decisions", output)
                if bad[0]["user"]["login"] != "stranger":
                    self.assertIn("Amendment: " + bad[0]["html_url"] + " original: " + copy["html_url"], output)

    def test_ambiguous_correction_links_the_older_id_collision(self):
        old = event(1, days=18)
        original = event(2, days=2)
        bad = same_id(correction(3, original), 1)
        earlier = event(4, days=19)
        self.replies["issues/44/comments"] = [old, earlier]
        output = self.digest([original, bad, correction(5, earlier)])
        self.assertIn("Conflicting ID: " + old["html_url"] + " " + bad["html_url"], output)
        self.assertIn("Unresolved amendment: " + bad["html_url"], output)
        self.assertIn("overall: 1/1", output)

    def test_cross_thread_void_and_unsafe_target_are_unresolved(self):
        original = event(1)
        cross = correction(2, original, thread="issues/45")
        unsafe = correction(3, original)
        unsafe["body"] = unsafe["body"].replace(original["html_url"], "https://example.org/SECRET")
        output = self.digest([original, cross, unsafe])
        self.assertIn("Unresolved amendment: " + cross["html_url"] + " " + original["html_url"], output)
        self.assertIn("Amendment: " + unsafe["html_url"] + "\n", output)
        self.assertNotIn("SECRET", output)
        self.assertIn("overall: 1/1", output)

    def test_latest_distinct_review_uses_original_order_even_after_correction(self):
        self.replies["issues"] = [pull(10)]
        for earlier, later in (("cleared", "not-cleared"), ("not-cleared", "cleared")):
            first = event(9, "result=" + earlier, "review", thread="pull/10", days=3)
            last = event(10, "result=" + later, "review", thread="pull/10", days=3)
            edit = correction(11, first, "replace result=" + later)
            for changes, verdict, source in [([], later, last), ([edit], later, last),
                    ([correction(12, last, "replace result=" + earlier)], earlier, last),
                    ([correction(12, last)], earlier, first)]:
                output = self.digest([last, first, *changes])
                self.assertIn(f"Review recorded: {verdict} " + source["html_url"], output)
                self.assertNotIn("Review not recorded:", output)
                self.assertNotIn("Duplicate or conflicting records:", output)

    def test_conflicting_review_ids_are_not_missing(self):
        self.replies["issues"] = [pull(10, created_at=ago(25)), pull(11)]
        first = event(1, "result=cleared", "review", thread="pull/10", days=20)
        last = same_id(event(2, "result=not-cleared", "review", thread="pull/10", days=18), 1)
        self.replies["issues/10/comments"] = [first, last]
        output = self.digest([])
        self.assertIn("Conflicting ID: " + first["html_url"] + " " + last["html_url"], output)
        self.assertNotIn("Review not recorded: " + WEB + "pull/10", output)
        self.assertIn("Review not recorded: " + WEB + "pull/11", output)

    def test_ignored_old_corrections_warn_only_for_relevant_targets(self):
        self.replies["issues"] = [pull(10, created_at=ago(28))]
        receipt = event(1, "result=cleared", "review", days=25, thread="pull/10")
        unrelated = event(2, days=25, thread="pull/10")
        stale = dict(correction(3, unrelated, days=20), updated_at=ago(1))
        void = correction(4, receipt, days=20)
        for label, ignored in (("Edited, ignored:", dict(void, updated_at=ago(1))),
                               ("Malformed record:", dict(void, body=void["body"] + " ")),
                               ("Malformed record:", dict(void, body=void["body"].replace("id=a4", "id=")))):
            with self.subTest(ignored=ignored):
                self.replies["issues/10/comments"] = [receipt, unrelated, stale, ignored]
                output = self.digest([stale, ignored] if label == "Edited, ignored:" else [stale])
                self.assertIn(label + " " + ignored["html_url"] + " " + receipt["html_url"], output)
                self.assertIn("Review recorded: cleared " + receipt["html_url"], output)
                self.assertNotIn(stale["html_url"], output)
                self.assertNotIn("Amendment:", output)

    def test_conflicting_plan_decisions_are_not_missing(self):
        marker = "[harness] Plan approved: " + WEB + "issues/44#issuecomment-100"
        approval = conversation(1, marker, days=3)
        first = event(2, evidence=approval["html_url"])
        second = event(3, "about=plan result=agreed", evidence=approval["html_url"])
        output = self.digest([approval, first, second])
        self.assertIn("Duplicate or conflicting records: " + first["html_url"] + " " + second["html_url"], output)
        self.assertNotIn("Plan decision not recorded:", output)
        self.assertIn("overall: no recorded decisions", output)

    def test_only_current_week_amendments_are_listed(self):
        decision = event(1, days=10)
        previous = correction(2, decision, "replace about=plan result=agreed", days=8)
        current = correction(3, event(4, days=9), days=7)
        output = self.digest([decision, previous, event(4, days=9), current])
        self.assertIn("Amendment: " + current["html_url"], output)
        self.assertNotIn("Amendment: " + previous["html_url"], output)
        self.assertIn("plan: no recorded decisions vs 0/1 (0.0%); change unavailable " + decision["html_url"] +
                      " " + previous["html_url"], output)

    def test_warnings_only_for_reporting_weeks_or_relevant_older_evidence(self):
        stale = [conversation(1, "[harness] [harness-log bad", days=15),
                 dict(event(2, days=20), updated_at=ago(1)), event(3, days=21),
                 same_id(event(4, days=19), 3), correction(5, event(99), days=16),
                 conversation(6, "[harness] Plan approved: bad", days=20)]
        old = dict(event(7, days=20), updated_at=ago(2))
        recent = correction(8, old)
        previous = conversation(9, "[harness] [harness-log bad", days=14)
        self.replies["issues/44/comments"] = [*stale, old, recent, previous]
        output = self.digest([stale[1], old, recent, previous])
        for row in stale:
            self.assertNotIn(row["html_url"], output)
        self.assertIn("Malformed record: " + previous["html_url"], output)
        self.assertIn("Edited, ignored: " + old["html_url"], output)
        self.assertIn("Unresolved amendment: " + recent["html_url"] + " " + old["html_url"], output)

    def test_findings_across_pages(self):
        categories = "tests break-code reviewer ci local-ios orchestrator owner none unknown".split()
        rows = [event(i, "severity=high first=" + value, "finding") for i, value in enumerate(categories, 1)]
        self.replies["second page"] = rows[1:]
        output = self.digest(Reply(rows[:1], '<https://api.github.com/repositories/123/issues/comments?page=2>; rel="next"'))
        self.assertTrue(self.requests[-1].full_url.startswith(github_read.REPO + "issues/comments?"))
        for category, row in zip(categories, rows):
            self.assertIn(f"- {category}: 1 vs 0; change +1 " + row["html_url"], output)

    def test_latest_valid_amendment_preserves_week_and_links(self):
        def change(n, target, action):
            return event(n, f"target={target['html_url']} requested-by=owner reason=classification action={action}",
                         "amendment")

        old, voided, ancient = event(1, days=8), event(2, days=9), event(3, days=25)
        latest = change(10, old, "replace about=level result=agreed")
        changes = [latest, change(9, old, "void"), change(11, voided, "void"), change(12, ancient, "void"),
                   change(13, event(5), "void"), change(14, old, "replace result=cleared")]
        self.replies["issues/44/comments"] = [ancient, old, voided, *changes]
        output = self.digest([old, voided, *changes])
        self.assertIn("level: no recorded decisions vs 0/1 (0.0%); change unavailable " + old["html_url"] +
                      " " + latest["html_url"], output)
        self.assertIn("plan: no recorded decisions vs no recorded decisions", output)
        self.assertIn("Unresolved amendment:", output)
        self.assertIn("Invalid replacement:", output)
        for row in changes:
            self.assertIn("Amendment: " + row["html_url"] + " original: " + row["body"].split("target=")[1].split()[0], output)

    def test_coverage_is_separate_from_findings_and_seven_day_display(self):
        self.replies["issues"] = [pull(10), pull(11, merged=8, title="Older merge")]
        marker = "[harness] Plan approved: " + WEB + "issues/44#issuecomment-100"
        approval = conversation(1, marker)
        output = self.digest([approval, conversation(2, marker), event(3, evidence=approval["html_url"]),
                              event(4, "result=cleared", "review", thread="pull/10")])
        self.assertIn("Review not recorded: " + WEB + "pull/11", output)
        self.assertNotIn("Older merge", output)
        self.assertNotIn("Review not recorded: " + WEB + "pull/10", output)
        self.assertIn("Plan decision not recorded: " + WEB + "issues/44#issuecomment-2", output)
        self.assertNotIn("Plan decision not recorded: " + approval["html_url"], output)

    def test_rollout_boundary(self):
        self.replies["rollout"][0]["merged_at"] = ago(3)
        self.replies["issues"] = [pull(97, merged=3), pull(5, merged=4)]
        output = self.digest([event(1, days=3), event(2, days=4)])
        self.assertIn("(partial)", output)
        self.assertIn("overall: 1/1 (100.0%) vs unavailable; change unavailable", output)
        self.assertNotIn("Review not recorded", output)
        self.assertEqual(self.comment_reads(), [f"issues/comments?since={ago(3 + 1/86400)}&per_page=100&page=1"])

    def comment_reads(self):
        return [r.full_url.removeprefix(github_read.REPO) for r in self.requests if "/comments?" in r.full_url]

    def test_lower_bound_inclusive_and_unrelated_history_excluded(self):
        self.replies["issues"] = [pull(10, merged=14, created_at=ago(14)), pull(11, merged=15, created_at=ago(20)),
                                  pull(12, merged=0, created_at=ago(20)), pull(13, merged=7)]
        old = dict(event(1, days=20), updated_at=ago(2))
        late = correction(5, old, days=0)
        edited = dict(correction(6, event(50), days=16), updated_at=ago(1))
        output = self.digest([old, same_id(event(2, days=14), 1), event(3, days=0), late, edited])
        since = ago(14 + 1/86400)
        self.assertIn(f"issues?state=closed&since={since}&per_page=100", self.requests[0].full_url)
        self.assertEqual(self.comment_reads(), [f"issues/comments?since={since}&per_page=100&page=1"])
        self.assertIn("overall: no recorded decisions vs 1/1", output)
        self.assertNotIn("Edited, ignored:", output)
        self.assertIn("Merged in the last 7 days\n- #13 An issue\n\n", output)
        self.assertIn("Review not recorded: " + WEB + "pull/10", output)
        self.assertEqual(output.count("Review not recorded:"), 2)

    def test_old_review_and_late_corrections_share_one_paginated_thread(self):
        self.replies["issues"] = [pull(10, created_at=ago(40))]
        receipt = event(1, "result=not-cleared", "review", days=30, thread="pull/10")
        former = correction(2, receipt, days=20)
        later = correction(3, receipt, "replace result=cleared")
        decision = event(4, days=25, thread="pull/10")
        recent = correction(5, decision, "replace about=plan result=agreed", days=8)
        self.replies["issues/10/comments"] = Reply([receipt, former], f'<{github_read.REPO}issues/10/comments?page=2>; rel=next')
        self.replies["issues/10/comments page 2"] = [decision, later, recent]
        output = self.digest([later, recent])
        self.assertEqual(self.comment_reads()[1:], [f"issues/10/comments?since={ago(30 + 1/86400)}&per_page=100&page={n}"
                                                    for n in (1, 2)])
        self.assertIn("Review recorded: cleared " + receipt["html_url"] + " " + later["html_url"], output)
        self.assertIn("overall: no recorded decisions vs no recorded decisions", output)
        self.assertNotIn("Unresolved amendment:", output)
        self.assertNotIn("Conflicting ID:", output)

    def test_old_void_still_applies_when_later_replacement_is_invalid(self):
        self.replies["issues"] = [pull(10, created_at=ago(32))]
        first = event(1, "result=cleared", "review", days=29, thread="pull/10")
        last = event(2, "result=not-cleared", "review", days=25, thread="pull/10")
        self.replies["issues/10/comments"] = [first, last, correction(3, last, days=17)]
        output = self.digest([correction(4, last, "replace about=tier result=changed")])
        self.assertIn("Invalid replacement:", output)
        self.assertIn("Review recorded: cleared " + first["html_url"], output)

    def test_only_missing_same_thread_target_needs_an_older_read(self):
        old = event(1, days=25)
        recent = event(2, days=3, thread="issues/45")
        absent = correction(3, event(99))
        self.replies["issues/44/comments"] = [old]
        output = self.digest([recent, correction(4, recent), correction(5, old), absent,
                              correction(6, old, thread="issues/46"), correction(7, old, author="stranger")])
        self.assertEqual(len(self.comment_reads()), 2)
        self.assertTrue(self.comment_reads()[1].startswith("issues/44/comments?"))
        self.assertIn("Unresolved amendment: " + absent["html_url"], output)
        self.assertNotIn("Unresolved amendment: " + correction(5, old)["html_url"], output)
        self.assertTrue(all(r.get_method() == "GET" and r.full_url.startswith(github_read.REPO) for r in self.requests))

    def assert_trust_unread(self):
        output, ok = self.run_report(weekly_digest)
        self.assertFalse(ok)
        self.assertIn("NOT READ:", output)
        for label in ("overall:", "percentage points", "Review not recorded:", "Plan decision not recorded:"):
            self.assertNotIn(label, output)
        return output

    def test_incomplete_supplement_or_inconsistent_overlap_withholds_all_measures(self):
        self.replies["issues"] = [pull(10, created_at=ago(35))]
        row = event(1, thread="pull/10")
        self.replies["issues/comments"] = [row, conversation(2, "[harness] Plan approved: " + row["html_url"])]
        next_link = f'<{github_read.REPO}issues/10/comments?page=2>; rel=next'
        for reply, second in [(http_error(403), None), ({}, None), ([{}], None), ([event(3)], None),
                              ([dict(row, body="different")], None), ([dict(row, user={"login": "jasonlfchen"})], None),
                              (Reply([row], next_link), []), (Reply([row], next_link), [row]),
                              (Reply([row], next_link), http_error(404)), (Reply([row], next_link.replace("=2", "=3")), None)]:
            with self.subTest(reply=reply, second=second):
                self.replies["issues/10/comments"] = reply
                self.replies["issues/10/comments page 2"] = second
                self.assertIn("NOT READ: trust comments", self.assert_trust_unread())

    def test_shared_budget_stops_before_another_thread(self):
        self.replies["issues"] = [pull(n, created_at=ago(20)) for n in (10, 11)]
        self.replies["issues/10/comments"] = []
        self.replies["issues/11/comments"] = []
        with mock.patch.object(github_read, "PAGE_LIMIT", 2):
            self.assertIn("more than 2 pages", self.assert_trust_unread())
        self.assertEqual(len(self.comment_reads()), 2)

    def test_incomplete_merge_metadata_cannot_establish_which_threads_to_read(self):
        for bad in (http_error(403), [pull(created_at="bad")], [pull(0)], [pull(created_at=ago(0))]):
            with self.subTest(bad=bad):
                self.replies["issues"] = bad
                self.assertIn("NOT READ: merged pull requests", self.assert_trust_unread())

    def test_incomplete_history_never_reports_totals_or_gaps(self):
        self.replies["issues"] = [pull()]
        self.replies["second page"] = http_error(403)
        for path, reply in [("rollout", []), ("rollout", [{}]), ("issues/comments", [event(1), {}]),
                            ("issues/comments", http_error(401)), ("issues/comments", {}),
                            ("issues/comments", Reply([event(1)], f'<{github_read.REPO}issues/comments?page=2>; rel=next')),
                            ("issues/comments", Reply([event(1)], f'<{github_read.REPO}issues/comments?page=3>; rel=next'))]:
            with mock.patch.dict(self.replies, {path: reply}):
                output, ok = self.run_report(weekly_digest)
                self.assertFalse(ok)
                self.assertIn("NOT READ: trust", output)
                self.assertNotIn("overall:", output)
                self.assertNotIn("Review not recorded", output)
        with mock.patch.object(github_read, "PAGE_LIMIT", 1):
            self.replies["issues/comments"] = Reply([event(1)], f'<{github_read.REPO}issues/comments?page=2>; rel=next')
            output, ok = self.run_report(weekly_digest)
            self.assertFalse(ok)
            self.assertIn("more than 1 pages", output)
            self.assertNotIn("overall:", output)


class ReadingTest(ReportTest):
    """What both reports share, shown with the security check."""

    def test_several_pages(self):
        second = github_read.API + "repositories/1/dependabot/alerts?after=a,b"
        self.replies[second.split("?")[0]] = [alert(26)]
        for links in (
            [f'<{second}>; rel="next"'],
            [f"<{second}>; rel=next"],
            [f"<{second}>;rel = next"],
            [f'  <{second}>  ;  REL="Next"  '],
            [f'<{second}>; title="a, b; \\"c\\""; rel="next"'],
            [f'<{second}>; rel="last next"'],
            [f'<https://example.com/>; rel="prev", <{second}>; rel="next"'],
            ['<https://example.com/>; rel="prev"', f'<{second}>; rel="next"'],
            ['</repositories/1/dependabot/alerts?after=a,b>; rel="next"'],
        ):
            with self.subTest(links=links):
                self.replies["dependabot/alerts"] = Reply([alert(30)], *links)
                text, ok = self.run_report(security_check)
                self.assertTrue(ok)
                self.assertIn("- #30 high", text)
                self.assertIn("- #26 high", text)

    def test_last_page(self):
        for links in (
            [],
            ['<https://example.com/>; rel="prev", <https://example.com/>; rel="first"'],
            ['<https://example.com/>; title="rel=next"; rel="nextish"'],
            ['<https://example.com/>; rel="prev"; rel="next"'],
        ):
            with self.subTest(links=links):
                self.replies["dependabot/alerts"] = Reply([alert()], *links)
                self.assertTrue(self.run_report(security_check)[1])

    def test_a_link_header_that_cannot_be_understood(self):
        for link in ("next", '<https://api.github.com/x; rel="next"', '<https://api.github.com/x> rel="next"', '<x>; rel="next'):
            with self.subTest(link=link):
                self.replies["dependabot/alerts"] = Reply([alert()], link)
                text, ok = self.run_report(security_check)
                self.assertFalse(ok)
                self.assertIn("NOT READ: the rest of Dependabot alerts: can't tell if there is a next page\n", text)
                self.assertIn("- #30 high", text)

    def test_a_malformed_next_address(self):
        self.replies["dependabot/alerts"] = Reply([alert()], '<https://[x>; rel="next"')
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("NOT READ: the rest of Dependabot alerts: the address of the next page is malformed\n", text)

    def test_a_later_page_that_fails_keeps_what_was_read(self):
        self.replies["dependabot/alerts"] = Reply([alert()], f'<{github_read.API}page2>; rel="next"')
        self.replies[github_read.API + "page2"] = http_error(403)
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("NOT READ: the rest of Dependabot alerts: HTTP 403\n", text)
        self.assertIn("- #30 high", text)

    def test_page_limit_is_reported(self):
        self.replies["dependabot/alerts"] = Reply([alert()], f'<{github_read.REPO}dependabot/alerts>; rel="next"')
        with mock.patch.object(github_read, "PAGE_LIMIT", 1):
            text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("NOT READ: the rest of Dependabot alerts: there are more than 1 pages\n", text)
        self.assertIn("- #30 high", text)

    def test_unexpected_replies(self):
        for place, source in (
            ("issues", "issues and pull requests"),
            ("dependabot/alerts", "Dependabot alerts"),
            ("code-scanning/alerts", "CodeQL alerts"),
            ("code-scanning/analyses", "CodeQL analyses"),
            ("secret-scanning/alerts", "secret scanning alerts"),
            ("security-advisories", "draft advisories"),
        ):
            self.assert_unexpected(security_check, place, ({}, {"message": "Hi"}, "text", None, 5, [None], ["x"]), source)

    def test_odd_fields(self):
        code_alert = {
            "number": 5,
            "created_at": ago(1),
            "rule": {"id": "js/x", "severity": "error"},
            "most_recent_instance": {"location": {"path": "a.ts"}},
        }
        for place, item, paths, source in (
            ("issues", pull(), "number body state user user.login pull_request.merged_at", "issues and pull requests"),
            (
                "dependabot/alerts",
                alert(),
                "number created_at dependency dependency.package dependency.package.ecosystem dependency.package.name "
                "dependency.manifest_path dependency.scope security_vulnerability security_vulnerability.severity "
                "security_vulnerability.first_patched_version security_vulnerability.first_patched_version.identifier",
                "Dependabot alerts",
            ),
            (
                "code-scanning/alerts",
                code_alert,
                "number created_at rule rule.id rule.severity most_recent_instance.location.path",
                "CodeQL alerts",
            ),
            ("code-scanning/analyses", {"created_at": ago(1)}, "created_at", "CodeQL analyses"),
            (
                "secret-scanning/alerts",
                {"number": 1, "created_at": ago(9), "html_url": "x"},
                "number created_at html_url",
                "secret scanning alerts",
            ),
            (
                "security-advisories",
                {"ghsa_id": "GHSA-1", "created_at": ago(9), "html_url": "x"},
                "ghsa_id created_at html_url",
                "draft advisories",
            ),
        ):
            for path, changed in broken(item, paths):
                with self.subTest(path=path):
                    self.assert_unexpected(security_check, place, ([changed],), source)

    def test_one_odd_item_does_not_hide_the_others(self):
        self.replies["dependabot/alerts"] = [alert(30), alert(29, created_at="yesterday"), alert(26)]
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("NOT READ: Dependabot alerts: unexpected reply, 1 left out\n", text)
        self.assertIn("- #30 high", text)
        self.assertIn("- #26 high", text)

    def test_issues_read_only_in_part_are_not_reported_as_no_issue(self):
        self.replies["issues"] = Reply([issue(7, "")], f'<{github_read.API}page2>; rel="next"')
        self.replies[github_read.API + "page2"] = http_error(403)
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("issue not checked\n", text)

    def test_401(self):
        self.replies = dict.fromkeys(self.replies, http_error(401))
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("NOT READ: Dependabot alerts: HTTP 401\n", text)
        self.assertNotIn("None.", text)
        self.sleep.assert_not_called()

    def test_404_means_that_nobody_may_be_looking(self):
        self.replies["secret-scanning/alerts"] = http_error(404)
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        reason = "HTTP 404, this is off or the token can't see this repo"
        self.assertIn(f"NOT READ: secret scanning alerts: {reason}\n\nDraft", text)

    def test_unreadable_issues_are_not_reported_as_no_issue(self):
        self.replies["issues"] = http_error(403)
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("issue not checked\n", text)

    def test_no_network(self):
        self.replies = dict.fromkeys(self.replies, urllib.error.URLError(OSError("no route")))
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("NOT READ: Dependabot alerts: no connection (OSError)\n", text)
        # About 2 minutes for the whole report, not for each source.
        self.assertEqual(sum(call.args[0] for call in self.sleep.call_args_list), 120)

    def test_network_that_comes_back(self):
        replies = iter([urllib.error.URLError("down"), http_error(502), Reply([alert()])])
        answer = self.answer

        def flaky(request, timeout):
            if "dependabot" in request.full_url:
                self.replies["dependabot/alerts"] = next(replies)
            return answer(request, timeout)

        with mock.patch.object(urllib.request, "urlopen", flaky):
            text, ok = self.run_report(security_check)
        self.assertTrue(ok)
        self.assertIn("- #30 high", text)

    def test_reply_that_is_not_json(self):
        self.replies["dependabot/alerts"] = reply = Reply([])
        reply.write(b"<html>")
        reply.seek(0)
        text, ok = self.run_report(security_check)
        self.assertFalse(ok)
        self.assertIn("NOT READ: Dependabot alerts: the reply isn't JSON\n", text)

    def test_terminal_escape_codes_and_line_breaks(self):
        nasty = alert()
        nasty["dependency"]["package"]["name"] = "a\x1b[2J\x1b]0;x\x07\x9b1m\u202eb\nEnd of report\rc\u2028d"
        self.replies["dependabot/alerts"] = [nasty]
        self.replies["code-scanning/alerts"] = http_error(500)
        out = io.StringIO()
        with contextlib.redirect_stdout(out), self.assertRaises(SystemExit):
            security_check.main()
        for line in out.getvalue().split("\n"):
            self.assertTrue(line.isprintable(), line)
            self.assertNotEqual(line, "End of report")

    def test_a_missing_or_broken_token_is_never_sent_or_shown(self):
        for value in ("", "broken token\n"):
            with mock.patch.dict(os.environ, {"CRAPS_REPORT_TOKEN": value}):
                text, ok = self.run_report(security_check)
            self.assertFalse(ok)
            self.assertIn("CRAPS_REPORT_TOKEN is missing or isn't a token\n", text)
            self.assertNotIn("broken", text)
        self.assertEqual(self.requests, [])


class LogTest(ReportTest):
    def assert_refused(self, reason):
        with self.assertRaises(github_read.Unreadable) as caught:
            github_read.get_log(1)
        self.assertEqual(str(caught.exception), reason)
        self.assertNotIn(SECRET, str(caught.exception))

    def test_lines(self):
        self.add_log(
            1,
            log_reply(
                "\ufeff2026-12-28T10:00:00.1234567Z First\n"
                "2026-12-28T10:00:01.1234567Z   \x1b[31m✘\x1b[39m  two\x1b]0;x\x07\r\n"
                "\n"
                "no time\u2028here".encode()
            ),
        )
        self.assertEqual(github_read.get_log(1), ["First", "  ✘  two ]0;x ", "", "no time here"])

    def test_the_token_goes_only_to_github(self):
        self.add_log(1, log_reply(b"text"))
        github_read.get_log(1)
        api, store = self.requests
        self.assertEqual(api.full_url, github_read.REPO + "actions/jobs/1/logs")
        self.assertEqual(api.get_header("Authorization"), f"Bearer {TOKEN}")
        self.assertEqual(store.full_url, f"{STORE}1?sig={SECRET}")
        self.assertEqual(store.header_items(), [])
        self.assertEqual({api.get_method(), store.get_method()}, {"GET"})

    def test_other_addresses_are_refused(self):
        for address in (
            "https://example.com/",
            "http://productionresultssa7.blob.core.windows.net/x",
            "https://productionresultssa7.blob.core.windows.net.example.com/x",
            "https://productionresultssa7.blob.core.windows.net@example.com/x",
            "https://productionresultssa7.blob.core.windows.net:80/x",
            "https://productionresultssa.blob.core.windows.net/x",
            "https://otherresultssa7.blob.core.windows.net/x",
            "https://productionresultssa7xblob.core.windows.net/x",
            f"{STORE}1 x",
            f"{STORE}\u00e9",
            github_read.API,
            "/logs/1",
            "",
        ):
            with self.subTest(address=address):
                self.requests.clear()
                self.replies["actions/jobs/1/logs"] = http_error(302, Location=address)
                self.assert_refused("refused an address that isn't where GitHub keeps logs")
                self.assertEqual(len(self.requests), 1)

    def test_no_address(self):
        for reply in (http_error(302), log_reply(b"text")):
            self.replies["actions/jobs/1/logs"] = reply
            self.assert_refused("refused an address that isn't where GitHub keeps logs")

    def test_a_second_redirect_is_refused(self):
        self.add_log(1, http_error(302, Location=f"{STORE}2"))
        self.assert_refused("HTTP 302")
        self.assertEqual(len(self.requests), 2)

    def test_errors(self):
        for code in (403, 410):
            self.replies["actions/jobs/1/logs"] = http_error(code)
            self.assert_refused(f"HTTP {code}")
            self.add_log(1, http_error(code))
            self.assert_refused(f"HTTP {code}")
        self.sleep.assert_not_called()

    def test_size_limit(self):
        with mock.patch.object(github_read, "LOG_LIMIT", 1_000_000):
            self.add_log(1, log_reply(b"x" * 1_000_000))
            self.assertEqual(len(github_read.get_log(1)[0]), 1_000_000)
            self.add_log(1, log_reply(b"x" * 1_000_001))
            self.assert_refused("the log is over 1 MB")

    def test_a_log_that_stops_too_early(self):
        self.add_log(1, log_reply(b"text", length=5))
        with mock.patch.object(github_read, "waits", []):
            self.assert_refused("no connection (IncompleteRead)")


class ReadOnlyTest(ReportTest):
    def test_every_request_is_a_get_to_github(self):
        self.replies["actions/workflows/ui-tests.yml/runs"] = {
            "total_count": 1,
            "workflow_runs": [{"id": 1, "created_at": ago(1), "conclusion": "success"}]
        }
        times = dict.fromkeys(("created_at", "started_at", "completed_at"), ago(1))
        job = {"id": 1, "run_id": 1, "name": "ios", "status": "completed", "conclusion": "success", "steps": [{}]}
        self.replies["actions/runs/1/jobs"] = {"total_count": 1, "jobs": [{**job, **times}]}
        text = "Running 1 test using 1 worker\n  ✓  1 a.ts:1:1 › Form › opens (2.0s)\n  1 passed (2.0s)\n"
        self.add_log(1, log_reply(text.encode()))
        by_owner = {"user": {"login": "jasonlfchen"}, "comments": 0}
        self.replies["issues"] = [issue(body="<!-- harness-key: flake:x -->", **by_owner), pull(1, **by_owner)]
        self.replies["issues/8/comments"] = []
        for script in (security_check, weekly_digest, flake_report):
            self.requests.clear()
            text, ok = self.run_report(script)
            self.assertTrue(ok, text)
            self.assertGreaterEqual(len(self.requests), 5)
            for request in self.requests:
                self.assertEqual(request.get_method(), "GET")
                self.assertIsNone(request.data)
                if script is flake_report and request.full_url.startswith(STORE):
                    self.assertEqual(request.header_items(), [])
                else:
                    self.assertTrue(request.full_url.startswith("https://api.github.com/"), request.full_url)

    def test_next_page_elsewhere_is_refused(self):
        for elsewhere in ("https://example.com/", "https://api.github.com.example.com/", "http://api.github.com/"):
            self.requests.clear()
            self.replies["dependabot/alerts"] = Reply([alert()], f"<{elsewhere}>; rel=next")
            text, ok = self.run_report(security_check)
            self.assertFalse(ok)
            self.assertIn("refused an address outside api.github.com\n", text)
            self.assertFalse([r for r in self.requests if r.full_url == elsewhere])

    def test_redirects_are_refused(self):
        handlers = [h for h in urllib.request._opener.handlers if isinstance(h, urllib.request.HTTPRedirectHandler)]
        self.assertEqual([type(h) for h in handlers], [github_read.NoRedirect])
        request = urllib.request.Request(github_read.API)
        self.assertIsNone(handlers[0].redirect_request(request, None, 302, "", {}, "https://example.com/"))


class StatusLineTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.profile = Path(folder.name)
        (self.profile / "scripts").mkdir()
        shutil.copy(SCRIPTS / "report_status.sh", self.profile / "scripts")

    def save(self, job, days, ending):
        """Save a report as Hermes does, and return when it was saved."""
        saved = time.time() - days * 86400
        folder = self.profile / "cron" / "output" / job
        folder.mkdir(parents=True, exist_ok=True)
        file = folder / time.strftime("%Y-%m-%d_%H-%M-%S.md", time.localtime(saved))
        file.write_text(f"# Cron Job: {job}\n\n---\n\nTHE REPORT\n{ending}\n")
        os.utime(file, (saved, saved))
        return time.localtime(saved)

    def line(self):
        script = self.profile / "scripts" / "report_status.sh"
        done = subprocess.run(["bash", script], capture_output=True, text=True, check=True)
        self.assertEqual(done.stderr, "")
        self.assertNotIn("THE REPORT", done.stdout)
        # As "sh" runs it. Only then does "set -e" also stop inside $(...), when grep finds nothing.
        strict = subprocess.run(["bash", "--posix", script], capture_output=True, text=True, check=True)
        self.assertEqual((strict.stdout, strict.stderr), (done.stdout, ""))
        return done.stdout

    def test_no_report_yet(self):
        self.assertEqual(
            self.line(), "Harness reports: security no report yet | digest no report yet | flakes no report yet\n"
        )

    def test_ok_and_failed(self):
        ok = self.save("craps-security-check", 1, "End of report")
        failed = self.save("craps-weekly-digest", 2, "NOT READ: Dependabot alerts: HTTP 401")
        flakes = self.save("craps-flake-report", 3, "End of report")
        self.assertEqual(
            self.line(),
            time.strftime("Harness reports: security %a %H:%M ok", ok)
            + time.strftime(" | digest %a %H:%M FAILED", failed)
            + time.strftime(" | flakes %a %H:%M ok\n", flakes),
        )

    def test_the_newest_report_counts(self):
        self.save("craps-security-check", 3, "End of report")
        self.save("craps-security-check", 1, "NOT READ: Dependabot alerts: HTTP 401")
        self.save("craps-weekly-digest", 3, "NOT READ: Dependabot alerts: HTTP 401")
        self.save("craps-weekly-digest", 1, "End of report")
        self.save("craps-flake-report", 3, "End of report")
        self.save("craps-flake-report", 1, "NOT READ: UI test runs: HTTP 401")
        self.assertRegex(
            self.line(), r"security \w+ [\d:]+ FAILED \| digest \w+ [\d:]+ ok \| flakes \w+ [\d:]+ FAILED\n"
        )

    def test_number_to_check(self):
        mark = "  TO CHECK: still open on main\n"
        # Neither of these starts a line with the mark.
        others = "- #30 high: a  TO CHECK: b in c\n    TO CHECK: d\n"
        for marks, number in ((0, ""), (1, ", 1 to check"), (2, ", 2 to check")):
            for ending, result in (("End of report", "ok"), ("NOT READ: CodeQL alerts: HTTP 401", "FAILED")):
                with self.subTest(marks=marks, result=result):
                    self.save("craps-security-check", 2, mark * 3 + "End of report")
                    saved = self.save("craps-security-check", 1, others + mark * marks + ending)
                    self.assertEqual(
                        self.line(),
                        time.strftime(f"Harness reports: security %a %H:%M {result}{number}", saved)
                        + " | digest no report yet | flakes no report yet\n",
                    )

    def test_no_number_when_overdue(self):
        self.save("craps-security-check", 6, "  TO CHECK: still open on main\nEnd of report")
        self.assertRegex(self.line(), r"security OVERDUE, last \w+ \d+ \w+ \| digest")

    def test_overdue_after_5_and_8_days(self):
        self.save("craps-security-check", 4.9, "End of report")
        self.save("craps-weekly-digest", 7.9, "End of report")
        self.save("craps-flake-report", 7.9, "End of report")
        self.assertRegex(self.line(), r"security .* ok \| digest .* ok \| flakes .* ok\n")
        shutil.rmtree(self.profile / "cron")
        security = self.save("craps-security-check", 5.1, "End of report")
        digest = self.save("craps-weekly-digest", 8.1, "End of report")
        flakes = self.save("craps-flake-report", 8.1, "End of report")
        self.assertEqual(
            self.line(),
            time.strftime("Harness reports: security OVERDUE, last %a %d %b", security)
            + time.strftime(" | digest OVERDUE, last %a %d %b", digest)
            + time.strftime(" | flakes OVERDUE, last %a %d %b\n", flakes),
        )


class JobsTest(unittest.TestCase):
    def test_shipped_jobs_start_a_script_and_no_agent(self):
        jobs = json.loads((SCRIPTS.parent / "cron" / "jobs.json").read_text())["jobs"]
        self.assertEqual(
            [job["id"] for job in jobs], ["craps-security-check", "craps-weekly-digest", "craps-flake-report"]
        )
        status_line = (SCRIPTS / "report_status.sh").read_text()
        for job in jobs:
            self.assertIs(job["no_agent"], True)
            self.assertTrue((SCRIPTS / job["script"]).is_file())
            self.assertIn(f" {job['id']} ", status_line)


if __name__ == "__main__":
    unittest.main()
