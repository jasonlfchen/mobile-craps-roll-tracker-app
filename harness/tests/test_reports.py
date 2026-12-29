"""Tests for the scheduled reports, with canned GitHub replies: no network and no real token.
Run from the repo root: python3 -m unittest discover -s harness/tests
"""

import contextlib
import copy
import email.message
import io
import json
import os
import sys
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

import github_read  # noqa: E402
import security_check  # noqa: E402

NOW = datetime(2026, 12, 28, 18, 0, tzinfo=timezone.utc)
TOKEN = "made_up_for_this_test"
KEY = "<!-- harness-key: npm:domutils:test/wdio/package-lock.json -->"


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
    return {"number": number, "state": "open", "title": "An issue", "body": body, **fields}


def pull(number=50, body="Refs #8", merged=1, **fields):
    merged_at = None if merged is None else ago(merged)
    return issue(number, body, state="closed", pull_request={"merged_at": merged_at}, **fields)


class Reply(io.BytesIO):
    def __init__(self, data, *links):
        super().__init__(json.dumps(data).encode())
        self.headers = email.message.Message()
        for link in links:
            self.headers["Link"] = link


def http_error(code):
    return urllib.error.HTTPError(github_read.API, code, "", email.message.Message(), io.BytesIO())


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
            "issues": [issue()],
            "dependabot/alerts": [alert()],
            "code-scanning/alerts": [],
            "code-scanning/analyses": [{"created_at": ago(1)}],
            "secret-scanning/alerts": [],
            "security-advisories": [],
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
        reply = self.replies[request.full_url.replace(github_read.REPO, "").split("?")[0]]
        if isinstance(reply, Exception):
            raise reply
        return reply if isinstance(reply, Reply) else Reply(reply)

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
            pull(50),
            pull(51, merged=5),
            pull(52, "Refs #80"),
            pull(53, merged=None),
        ]
        text, ok = self.run_report(security_check)
        self.assertTrue(ok)
        self.assertIn("  Still open after #50 was merged.", text)
        self.assertEqual(text.count("Still open after"), 1)

    def test_alert_opened_after_the_merge_is_not_still_open(self):
        self.replies["issues"] = [issue(), pull(50, merged=2)]
        self.replies["dependabot/alerts"] = [alert(created=1)]
        self.assertNotIn("Still open after", self.run_report(security_check)[0])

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
            ("issues", pull(), "number body state pull_request.merged_at", "issues and pull requests"),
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


class ReadOnlyTest(ReportTest):
    def test_every_request_is_a_get_to_github(self):
        for script in (security_check,):
            self.requests.clear()
            self.assertTrue(self.run_report(script)[1])
            self.assertGreaterEqual(len(self.requests), 5)
            for request in self.requests:
                self.assertEqual(request.get_method(), "GET")
                self.assertIsNone(request.data)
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


if __name__ == "__main__":
    unittest.main()
