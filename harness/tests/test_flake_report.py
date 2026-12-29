"""Tests for the flake report, with short made-up logs: no network and no real token.
Run from the repo root: python3 -m unittest discover -s harness/tests
"""

import contextlib
import io
import re
import unittest
import urllib.error
import urllib.request
from datetime import timedelta
from unittest import mock

from test_reports import NOW, Reply, ReportTest, ago, broken, http_error, log_reply, pull

import flake_report
import github_read

FLAKE_KEY = "<!-- harness-key: flake:mobilewright:made-up -->\n"
TAP = "LocatorError: no matching element found after 20000ms|await this.button.tap();"
SEE = "ExpectError: Expected element to be visible, but it was not|await expect(row).toBeVisible();"


def minutes_after(days, minutes):
    return f"{NOW - timedelta(days=days) + timedelta(minutes=minutes):%Y-%m-%dT%H:%M:%SZ}"


def job(job_id, name="ios", conclusion="success", run_id=None, days=1, minutes=40, steps=1, **fields):
    return {
        "id": job_id,
        "run_id": run_id or job_id,
        "name": name,
        "status": "completed" if conclusion else "in_progress",
        "conclusion": conclusion,
        "created_at": ago(days),
        "started_at": ago(days),
        "completed_at": minutes_after(days, minutes) if conclusion else None,
        "steps": [{}] * steps,
        **fields,
    }


def pad(line):
    """Playwright fills a title up to 100 characters."""
    return line + " " + "─" * max(0, 99 - len(line))


def log(*tests, totals=True):
    """A job's log. Each test is its title, then the "error|line of code" of each try that failed: one for a
    test that passed on its retry, two for one that failed."""
    lines, blocks, listed = [f"Running {len(tests)} tests using 1 worker", ""], [], {1: [], 2: []}
    number = 0
    for place, (title, *errors) in enumerate(tests, 1):
        test = f"tests/made-up.spec.ts:{place}:3 › {title}"
        for attempt in range(2 if errors else 1):
            number += 1
            retry = f" (retry #{attempt})" if attempt else ""
            lines.append(f"  {'✘' if attempt < len(errors) else '✓'}  {number:2} {test}{retry} (1.2s)")
        if not errors:
            continue
        listed[len(errors)].append(pad(f"    {test}"))
        blocks.append(pad(f"  {len(blocks) + 1}) {test} › Open the form › locator.tap()"))
        for attempt, error in enumerate(errors):
            message, code = error.split("|")
            blocks += ["", pad(f"    Retry #{attempt}"), ""] if attempt else [""]
            blocks += [f"    {message}", "", "      10 |   {", f"    > 11 |     {code}", "         |     ^", ""]
            blocks += ["        at Screen.open (/made-up/screen.ts:11:5)", "", "    Error Context: made-up.md", ""]
    if totals:
        lines += ["", *blocks, "  Slow test file: tests/made-up.spec.ts (8.5m)"]
        lines += [f"  {len(listed[2])} failed", *listed[2]] if listed[2] else []
        lines += [f"  {len(listed[1])} flaky", *listed[1]] if listed[1] else []
        passed = sum(not errors for _, *errors in tests)
        lines += [f"  {passed} passed (3.4m)"] if passed else []
    else:
        lines += ["##[error]The operation was canceled."]
    return "\n".join(f"2026-12-27T10:00:00.1234567Z {line}" for line in ["Installing", *lines, "Cleaning up"])


def with_dots(text, dots):
    """The same log from Playwright's dot reporter: one character for each try instead of a line."""
    text = re.sub(r"(?m)^\S+   [✓✘] .*\n", "", text)
    return re.sub(r"(?m)^(\S+ Running .*)$", rf"\1\n{dots}", text)


class FlakeReportTest(ReportTest):
    def setUp(self):
        super().setUp()
        self.no_issues()
        self.jobs()

    def no_issues(self):
        """Only the first pull request, which the list of issues always ends with."""
        self.replies["issues"] = [pull(1, user={"login": "jasonlfchen"}, comments=0)]

    def jobs(self, *jobs):
        """What GitHub lists: (job, its log or the reply to a request for it)."""
        runs = {listed["run_id"]: listed for listed, _ in jobs}
        self.replies["actions/workflows/ui-tests.yml/runs"] = {
            "total_count": len(runs),
            "workflow_runs": [
                {"id": run_id, "created_at": ago(1), "conclusion": listed["conclusion"]}
                for run_id, listed in runs.items()
            ],
        }
        for run_id in runs:
            of_run = [listed for listed, _ in jobs if listed["run_id"] == run_id]
            self.replies[f"actions/runs/{run_id}/jobs"] = {"total_count": len(of_run), "jobs": of_run}
        for listed, text in jobs:
            self.add_log(listed["id"], log_reply(text.encode()) if isinstance(text, str) else text)

    def issue(self, number, text="", title="A flaky test", comments=(), state="open", by="jasonlfchen", key=FLAKE_KEY):
        listed = {"number": number, "title": title, "body": key + text, "state": state, "user": {"login": by}}
        self.replies["issues"].append({**listed, "comments": len(comments)})
        self.replies[f"issues/{number}/comments"] = [
            {"user": {"login": login}, "body": body} for login, body in comments
        ]

    def report(self, ok=True):
        # A canned reply can be read once, so each report needs its jobs set up again.
        text, done = self.run_report(flake_report)
        self.assertEqual(done, ok, text)
        return text

    def assert_not_read(self, reason):
        text = self.report(ok=False)
        self.assertRegex(text, f"NOT READ: .*{reason}")
        self.assertNotIn("No test failed", text)
        self.assertNotIn("None.", text)
        self.assertIn("there can be more failures than this report shows", text)
        return text


class OutcomeTest(FlakeReportTest):
    def test_no_runs(self):
        self.assertIn("UI test jobs with a full result\nNone.\n", self.report())

    def test_all_passed(self):
        self.jobs((job(1), log(["Form › opens"], ["Form › closes"])))
        text = self.report()
        self.assertIn("UI test jobs with a full result\n- ios: 1\n\nNo test failed or needed a retry.\n", text)

    def test_failed_and_flaky(self):
        self.jobs(
            (
                job(1, "android", "failure"),
                log(["Form › opens @smoke @critical", SEE, SEE], ["Form › closes", TAP], ["Form › saves"]),
            )
        )
        text = self.report()
        self.assertIn("- android: 1\n\nWorth a ticket, not mentioned in an open issue: 1\n", text)
        self.assertIn(
            "- android, 1 job, last 27 Dec: ExpectError: Expected element to be visible, but it was not\n"
            "  [await expect(row).toBeVisible();]\n"
            "    Form › opens: 1 failed, run 1\n",
            text,
        )
        self.assertIn(
            "Seen once, no ticket yet: 1\n"
            "- android, 1 job, last 27 Dec: LocatorError: no matching element found after 20000ms\n"
            "  [await this.button.tap();]\n"
            "    Form › closes: 1 passed on a retry, run 1\n",
            text,
        )
        self.assertNotIn("saves", text)
        self.assertNotIn("No test failed", text)

    def test_a_green_job_with_a_retry_is_not_clean(self):
        self.jobs((job(1), log(["Form › opens", TAP], ["Form › closes"])))
        text = self.report()
        self.assertIn("Form › opens: 1 passed on a retry", text)
        self.assertNotIn("No test failed", text)

    def test_cancelled_partway(self):
        for conclusion, word in (("cancelled", "cancelled"), ("timed_out", "timed out")):
            tests = log(["Form › opens", TAP, TAP], ["Form › closes", TAP], ["Form › saves"], totals=False)
            self.jobs((job(1, conclusion=conclusion), tests))
            text = self.report()
            no_reason = "last 27 Dec: the job stopped before the reason was printed\n"
            self.assertIn(f"- ios, {word} during the tests: 1, last 27 Dec, run 1\n", text)
            self.assertIn(f"{no_reason}    Form › opens: 1 failed", text)
            self.assertIn(f"{no_reason}    Form › closes: 1 passed on a retry", text)
            self.assertNotIn("saves", text)

    def test_the_dot_reporter(self):
        # CI used it until Dec 25, 2026. It names the tests only at the end.
        text = log(["Form › opens", SEE, SEE], ["Form › closes", TAP], ["Form › saves"])
        self.jobs((job(1, conclusion="failure"), with_dots(text, "×F×±·")))
        text = self.report()
        self.assertIn("Form › opens: 1 failed", text)
        self.assertIn("Form › closes: 1 passed on a retry", text)
        self.jobs((job(1), with_dots(log(["Form › opens"], ["Form › closes"]), "··")))
        self.assertIn("No test failed or needed a retry.", self.report())

    def test_cancelled_without_a_named_result(self):
        # Dots can be glued to other output, and GitHub can lose them, so nobody can tell what these tests did.
        text = log(["Form › opens"], ["Form › closes"], totals=False)
        marks = re.compile(r"(?m)^\S+   ✓ .*\n")
        stamp = "2026-12-27T10:00:00.1234567Z "
        no_result = marks.sub("", text)
        self.assertNotIn("✓", no_result)
        keyring = (
            "2026/12/27 08:37:17.732924 [VERBOSE] no remote token: timed out after 3s reading credentials; "
            "the OS keyring may be locked (unlock it, or use --insecure-storage)"
        )
        unknown = ", its log names no results, so failures can be missing"
        for name, tests, why in (
            ("a list before its first result", no_result, unknown),
            ("a list with other output", no_result.replace("##[", f"{keyring}\n{stamp}##["), unknown),
            ("no output", re.sub(r"(?m)^(\S+ Running .*\n)\S+ \n", r"\1", no_result), unknown),
            *(
                (dots, with_dots(text, dots.replace("\n", f"\n{stamp}")), unknown)
                for dots in (
                    *("·", "°", "F", "×±·T", "··×", "±·"),
                    *(f"F{keyring}", f"{keyring}F", "×2026/12/27", "ConnectingF to it", "F·F to it"),
                    "·\n##[error]an annotation\nFconnecting",
                )
            ),
            ("one in a list", marks.sub("", text, count=1).replace("✓   2", "✓   1"), ""),
            ("one skipped in a list", marks.sub("", text.replace("✓   1", "-   1").replace("opens (1.2s)", "opens")), ""),
        ):
            for conclusion, word in (("cancelled", "cancelled"), ("timed_out", "timed out")):
                with self.subTest(name=name, conclusion=conclusion):
                    self.jobs((job(1, conclusion=conclusion), tests), (job(2, "android"), log(["Form › opens"])))
                    report = self.report()
                    self.assertIn(f"- ios, {word} during the tests{why}: 1, last 27 Dec, run 1\n", report)
                    self.assertIn("\nNo test failed or needed a retry in the results that were read.\n", report)

    def test_the_closing_line_is_plain_only_if_every_job_has_a_full_result(self):
        plain, limited = "a retry.\n", "a retry in the results that were read.\n"
        passed = log(["Form › opens"])
        for other, text, closing in (
            (job(2, "android"), passed, plain),
            (job(2, "android", conclusion="failure"), passed, limited),
            (job(2, "android", conclusion=None), "", limited),
        ):
            with self.subTest(conclusion=other["conclusion"]):
                self.jobs((job(1), passed), (other, text))
                self.assertIn(f"\nNo test failed or needed {closing}", self.report())

    def test_a_skipped_test_in_a_cancelled_log(self):
        text = log(["Form › opens"], ["Form › closes", TAP], totals=False)
        text = text.replace("✓   1", "-   1").replace("opens (1.2s)", "opens")
        self.jobs((job(1, conclusion="cancelled"), text))
        text = self.report()
        self.assertIn("Form › closes: 1 passed on a retry", text)
        self.assertNotIn("opens", text)

    def test_every_kind_of_error(self):
        for error in (
            "Error: WebSocket connection closed (code=1006)",
            "AssertionError [ERR_ASSERTION]: 1 == 2",
            "Test timeout of 90000ms exceeded.",
            'Test timeout of 90000ms exceeded while running "beforeEach" hook.',
            'Tearing down "device" exceeded the test timeout of 90000ms.',
            '"beforeAll" hook timeout of 90000ms exceeded.',
            'Fixture "device" timeout of 90000ms exceeded during setup.',
        ):
            with self.subTest(error=error):
                self.jobs((job(1), log(["Form › opens", f"{error}|start();"])))
                self.assertIn(f"last 27 Dec: {error}\n", self.report())

    def test_unknown_reasons_are_not_the_same_error(self):
        self.jobs(
            (job(1, conclusion="cancelled"), log(["Form › opens", TAP], totals=False)),
            (job(2, conclusion="cancelled"), log(["Form › closes", TAP], totals=False)),
        )
        self.assertIn("Seen once, no ticket yet: 2\n", self.report())

    def test_jobs_without_a_result(self):
        for listed, text, why in (
            (job(1, conclusion="cancelled", steps=0, minutes=10), "", "no runner"),
            (job(1, conclusion="cancelled", steps=0, minutes=9.9), "", "cancelled before it started"),
            (job(1, conclusion="cancelled", steps=0, minutes=-1), "", "cancelled before it started"),
            (job(1, conclusion="cancelled"), "Installing", "cancelled before the tests started"),
            (job(1, conclusion="failure"), "Metro did not start", "failed before the tests started"),
            (job(1, conclusion=None), "", "still running"),
            (job(1, conclusion=None, steps=0, started_at=None), "", "still running"),
            (job(1, conclusion="failure"), log(["Form › opens"]), "failed, but none of its tests did"),
            (
                job(1, conclusion="failure"),
                "Running 3 tests using 1 worker\n  ✓  1 a.ts:1:1 › Form › opens (1s)\n  2 did not run\n  1 passed (3s)",
                "failed during the tests",
            ),
        ):
            with self.subTest(why=why):
                self.jobs((listed, text))
                text = self.report()
                self.assertIn(
                    "UI test jobs with a full result\nNone.\n\nJobs without a full result, not counted as failures\n"
                    f"- ios, {why}: 1, last 27 Dec, run 1\n",
                    text,
                )
                self.assertNotIn("No test failed", text)

    def test_skipped_jobs_are_left_out(self):
        self.jobs((job(1, "android"), log(["Form › opens"])), (job(2, conclusion="skipped", run_id=1, steps=0), ""))
        self.assertNotIn("ios", self.report())

    def test_a_run_without_jobs_is_listed(self):
        self.jobs((job(1, conclusion="failure"), ""))
        self.replies["actions/runs/1/jobs"] = {"total_count": 0, "jobs": []}
        self.assertIn("- no platform, the run had no jobs (failure): 1, last 27 Dec, run 1\n", self.report())

    def test_a_rerun_lists_the_other_jobs_again(self):
        # Rerunning iOS lists Android under a new number, with its old start.
        android = log(["Form › opens", TAP])
        self.jobs(
            (job(5, "android", run_id=1, created_at=ago(0.5)), http_error(404)),
            (job(1, "android"), android),
            (job(2, run_id=1, conclusion="cancelled", steps=0, minutes=15), ""),
            (job(4, run_id=1, days=0.5), log(["Form › opens"])),
        )
        text = self.report()
        self.assertIn("full result\n- android: 1\n- ios: 1\n", text)
        self.assertIn("- ios, no runner: 1", text)
        self.assertIn("- android, 1 job, ", text)


class GroupTest(FlakeReportTest):
    def heading(self):
        """The heading that the only error is under."""
        text = self.report()
        found = [name for name in ("Worth a ticket", "An open issue mentions", "Seen once") if name in text]
        self.assertEqual(len(found), 1, text)
        return found[0]

    def test_the_same_error_in_two_jobs(self):
        self.jobs((job(1), log(["Form › opens", TAP])), (job(2), log(["Form › closes", TAP])))
        text = self.report()
        self.assertIn("Worth a ticket, not mentioned in an open issue: 1\n- ios, 2 jobs, ", text)

    def test_the_same_error_twice_in_one_job(self):
        self.jobs((job(1), log(["Form › opens", TAP], ["Form › closes", TAP])))
        self.assertEqual(self.heading(), "Seen once")

    def test_two_tries_in_one_job_count_as_one_job(self):
        self.jobs((job(1, conclusion="failure"), log(["Form › opens", TAP, TAP])))
        text = self.report()
        self.assertIn("- ios, 1 job, ", text)
        self.assertIn("Form › opens: 1 failed, run 1\n", text)

    def two_files(self, *errors, totals=True):
        """A log with two tests of the same name, in two files. Playwright allows that only across files."""
        text = log(*(["Form › opens", *of_test] for of_test in errors), totals=totals)
        self.assertIn("made-up.spec.ts:2:3", text)
        return text.replace("made-up.spec.ts:2:3", "other.spec.ts:2:3")

    def test_two_files_with_the_same_title(self):
        # Neither may hide the other, whether they ended the same way or not.
        failed, retried = "1 failed", "1 passed on a retry"
        for errors, conclusion, first, second in (
            (([TAP, TAP], [TAP, TAP]), "failure", failed, failed),
            (([TAP], [TAP]), "success", retried, retried),
            (([TAP, TAP], [TAP]), "failure", failed, retried),
        ):
            for totals in (True, False):
                with self.subTest(first=first, second=second, totals=totals):
                    text = self.two_files(*errors, totals=totals)
                    self.jobs((job(1, conclusion=conclusion if totals else "cancelled"), text))
                    text = self.report()
                    # Two tests whose reasons aren't known don't share an error.
                    self.assertEqual(text.count("- ios, 1 job, "), 1 if totals else 2)
                    self.assertIn(f"    Form › opens (tests/made-up.spec.ts): {first}, run 1\n", text)
                    self.assertIn(f"    Form › opens (tests/other.spec.ts): {second}, run 1\n", text)

    def test_two_files_with_the_same_title_are_not_one_test_in_two_jobs(self):
        first, second = self.two_files([TAP], []), self.two_files([], [SEE])
        self.jobs((job(1), first), (job(2), second))
        self.assertIn("Seen once, no ticket yet: 2\n", self.report())

    def test_a_test_that_moved_in_its_file_is_the_same(self):
        # Its place and its tags change between commits.
        for error, expected in (
            (TAP, "ticket, not mentioned in an open issue: 1\n- ios, 2 jobs, "),
            (SEE, "ticket, not mentioned in an open issue: 2\n"),
        ):
            with self.subTest(error=error):
                moved = log(["Form › opens @smoke", error]).replace("spec.ts:1:3", "spec.ts:70:5")
                self.jobs((job(1), log(["Form › opens", TAP])), (job(2), moved))
                text = self.report()
                self.assertIn(expected, text)
                self.assertNotIn("made-up.spec.ts", text)
                if error == TAP:
                    self.assertIn("    Form › opens: 2 passed on a retry, run 2\n", text)

    def test_two_tries_with_different_errors(self):
        self.jobs((job(1, conclusion="failure"), log(["Form › opens", TAP, SEE])))
        self.assertIn("Worth a ticket, not mentioned in an open issue: 2\n", self.report())

    def test_the_same_error_on_two_platforms_is_two(self):
        self.jobs((job(1), log(["Form › opens", TAP])), (job(2, "android"), log(["Form › closes", TAP])))
        self.assertIn("Seen once, no ticket yet: 2\n", self.report())

    def test_the_same_error_at_another_line_of_code_is_another(self):
        other = TAP.replace("button", "link")
        self.jobs((job(1), log(["Form › opens", TAP])), (job(2), log(["Form › closes", other])))
        self.assertIn("Seen once, no ticket yet: 2\n", self.report())

    def test_a_test_that_failed_outright(self):
        self.jobs((job(1, conclusion="failure"), log(["Form › opens", TAP, TAP])))
        self.assertEqual(self.heading(), "Worth a ticket")
        self.jobs((job(1), log(["Form › opens", TAP])))
        self.assertEqual(self.heading(), "Seen once")

    def test_a_test_that_failed_in_two_jobs_with_different_errors(self):
        self.jobs((job(1), log(["Form › opens", TAP])), (job(2), log(["Form › opens", SEE])))
        self.assertIn("Worth a ticket, not mentioned in an open issue: 2\n", self.report())
        self.jobs((job(1), log(["Form › opens", TAP])), (job(2), log(["Form › closes", SEE])))
        self.assertIn("Seen once, no ticket yet: 2\n", self.report())

    def test_numbers_and_device_ids_do_not_split_a_group(self):
        first = "RpcError: device 0A1B2C3D-0000-4444-8888-0123456789AB not ready after 500ms|start();"
        second = "RpcError: device FFFFFFFF-1111-4444-9999-BA9876543210 not ready after 20000ms|start();"
        self.jobs((job(1, days=3), log(["Form › opens", first])), (job(2), log(["Form › closes", second])))
        text = self.report()
        self.assertIn("- ios, 2 jobs, last 27 Dec: RpcError: device FFFFFFFF", text)
        self.assertIn("Form › opens: 1 passed on a retry, run 1\n", text)
        self.assertIn("Form › closes: 1 passed on a retry, run 2\n", text)

    def test_a_long_error_is_cut(self):
        self.jobs((job(1), log(["Form › opens", f"Error: {'x' * 300}|{'y' * 300}"])))
        text = self.report()
        self.assertIn(f": Error: {'x' * 190}...\n  [{'y' * 197}...]\n", text)


class TitleTest(FlakeReportTest):
    LONG = "Stats › collapses and expands all sections with 10 rolls logged @regression"
    SHORT = "Stats › collapses and expands all sections @smoke"

    def test_padded_titles(self):
        # A short title is padded, a long one isn't. Both must be found among the errors.
        self.assertTrue(pad("    tests/made-up.spec.ts:1:3 › Form › opens").endswith("───"))
        self.jobs((job(1), log(["Form › opens", TAP], [f"Form › {'long ' * 20}title", SEE])))
        self.assertIn("Seen once, no ticket yet: 2\n", self.report())

    def test_a_title_that_starts_another(self):
        self.jobs((job(1), log([self.LONG, TAP], [self.SHORT, SEE])))
        text = self.report()
        self.assertRegex(text, r"LocatorError.*\n.*\n    Stats › collapses and expands all sections with 10 rolls logged: ")
        self.assertRegex(text, r"ExpectError.*\n.*\n    Stats › collapses and expands all sections: ")

    # Two tests made by one loop are at the same place, and a block's title can go on with a step.
    PATHS = log(["Form › opens", TAP], ["Form › opens › twice", SEE]).replace("spec.ts:2:3", "spec.ts:1:3")

    def test_a_path_that_starts_another(self):
        self.jobs((job(1), self.PATHS))
        text = self.report()
        self.assertRegex(text, r"LocatorError.*\n.*\n    Form › opens: ")
        self.assertRegex(text, r"ExpectError.*\n.*\n    Form › opens › twice: ")

    def test_a_path_that_starts_another_and_lost_its_error(self):
        # It must not get the error of the longer path.
        own = pad("  1) tests/made-up.spec.ts:1:3 › Form › opens › Open the form › locator.tap()")
        self.assertEqual(self.PATHS.count(own), 1)
        other = pad("  1) tests/other.spec.ts:9:3 › Other › closes")
        self.jobs((job(1), self.PATHS.replace(own, other)))
        self.assert_not_read("an error block for a test that it doesn't list")

    def test_an_issue_that_names_only_the_longer_title(self):
        for name, mentioned in ((self.LONG, True), (self.SHORT, False)):
            self.no_issues()
            self.issue(30, 'The test "collapses and expands all sections with 10 rolls logged" fails.')
            both = [[title, TAP] if title == name else [title] for title in (self.LONG, self.SHORT)]
            # The other title may be in no log of these two weeks.
            for tests in (both, [[name, TAP]]):
                self.jobs((job(1), log(*tests)))
                self.assertEqual("mentioned in #30" in self.report(), mentioned, tests)


class IssueTest(FlakeReportTest):
    def setUp(self):
        super().setUp()
        self.jobs((job(1), log(["Form › 1.2 Opens with a tap", TAP])))

    def assert_not_mentioned(self):
        text = self.report()
        self.assertNotIn("mentioned in #", text)
        self.assertIn("Seen once, no ticket yet: 1\n", text)

    def test_open(self):
        self.issue(30, '"Opens with\na tap" fails.')
        text = self.report()
        self.assertIn("An open issue mentions a test, check that it is the same problem: 1\n", text)
        self.assertIn("Form › 1.2 Opens with a tap: 1 passed on a retry, run 1, mentioned in #30\n", text)

    def test_other_tests_with_the_error_have_no_issue(self):
        self.issue(30, '"Opens with a tap"')
        self.jobs((job(1), log(["Form › 1.2 Opens with a tap", TAP], ["Form › closes", TAP])))
        self.assertIn("Form › closes: 1 passed on a retry, run 1, no issue\n", self.report())

    def test_in_a_comment(self):
        self.issue(30, comments=[("jasonlfchen-hermes", 'Also "1.2 Opens with a tap".')])
        self.assertIn("mentioned in #30\n", self.report())

    def test_ways_to_write_a_title(self):
        for said, mentioned in (
            ('the first spec, "Opens with a tap", failed', True),
            ("“1.2 Opens with a tap”", True),
            ("`Form › 1.2 Opens with a tap @smoke @critical`", True),
            ('"Form › Opens with a tap"', True),
            # Each of these can be about another test, so the failure must stay under "not mentioned".
            ('"Opens with a tap and closes"', False),
            ('"Opens with a tap, then closes"', False),
            ('"Opens with a tap › closes"', False),
            ('"Never Opens with a tap"', False),
            ('"Opens with a tap\' end"', False),
            ('"Other form › Opens with a tap"', False),
            ("Opens with a tap and closes", False),
            ("Opens with a tap", False),
        ):
            with self.subTest(said=said):
                self.no_issues()
                self.issue(30, said)
                self.jobs((job(1), log(["Form › 1.2 Opens with a tap", TAP])))
                self.assertEqual("mentioned in #30" in self.report(), mentioned)

    def test_closed(self):
        self.issue(30, '"Opens with a tap"', state="closed", key="<!-- harness-key: ci:ui-tests:x -->\n")
        text = self.report()
        self.assertIn("Seen once, no ticket yet: 1\n", text)
        self.assertIn("mentioned in #30 (closed)\n", text)

    def test_platform_in_the_title(self):
        self.issue(30, '"Opens with a tap"', title="Android UI tests: a lost tap")
        self.assert_not_mentioned()
        self.no_issues()
        for number, title in ((31, "iOS UI tests: a lost tap"), (32, "Lost taps on iOS and Android")):
            self.issue(number, '"Opens with a tap"', title=title)
        self.jobs((job(1), log(["Form › 1.2 Opens with a tap", TAP])))
        self.assertIn("mentioned in #31, #32\n", self.report())

    def test_text_by_a_stranger_does_not_count(self):
        self.issue(30, comments=[("stranger", '"Opens with a tap"')])
        self.issue(31, '"Opens with a tap"', by="stranger")
        self.replies["issues"].append({**self.replies["issues"][-1], "number": 32, "user": None})
        self.assert_not_mentioned()

    def test_other_issues_do_not_count(self):
        self.issue(30, '"Opens with a tap"', key="")
        by_owner = {"user": {"login": "jasonlfchen"}, "comments": 0}
        self.replies["issues"].append(pull(50, FLAKE_KEY + '"Opens with a tap"', **by_owner))
        self.assert_not_mentioned()

    def test_a_comment_that_is_missing(self):
        # GitHub counts 101 comments, but the reply with the first 100 lost its link to the next page.
        self.issue(30, comments=[("jasonlfchen", "Hi")] * 100)
        self.replies["issues"][-1]["comments"] = 101
        text = self.assert_not_read("some comments on #30: GitHub counts more than the 100 that it lists")
        self.assertIn("1 passed on a retry, run 1, issues not checked\n", text)

    def test_comments_that_change_while_they_are_read(self):
        self.issue(30, comments=[("jasonlfchen", '"Opens with a tap"')])
        listed = self.replies["issues"][-1]
        # A new comment isn't in the count yet.
        listed["comments"] = 0
        self.assertIn("mentioned in #30\n", self.report())
        # A deleted one still is. Reading again settles it.
        listed["comments"] = 2
        self.sleep.side_effect = lambda seconds: listed.update(comments=1)
        self.jobs((job(1), log(["Form › 1.2 Opens with a tap", TAP])))
        self.assertIn("mentioned in #30\n", self.report())

    def test_a_list_of_issues_that_stops_too_early(self):
        self.issue(30, '"Opens with a tap"')
        del self.replies["issues"][0]
        text = self.assert_not_read("some issues: the list doesn't go back to #1")
        self.assertIn("mentioned in #30, other issues not checked\n", text)

    def test_issues_that_cannot_be_read(self):
        for place in ("issues", "issues/30/comments"):
            self.no_issues()
            self.issue(30, comments=[("jasonlfchen", '"Opens with a tap"')])
            self.replies[place] = http_error(403)
            self.jobs((job(1, conclusion="failure"), log(["Form › 1.2 Opens with a tap", TAP, TAP])))
            text = self.assert_not_read("HTTP 403")
            self.assertIn("Worth a ticket, issues not checked: 1\n", text)
            self.assertIn("Form › 1.2 Opens with a tap: 1 failed, run 1, issues not checked\n", text)
            self.assertNotIn("not mentioned", text)


class NotReadTest(FlakeReportTest):
    """What must never look like "nothing failed"."""

    FLAKY = log(["Form › opens", TAP], ["Form › closes"])
    FAILED = log(["Form › opens", TAP, TAP], ["Form › closes"])

    def test_logs_that_cannot_be_fetched(self):
        for code in (403, 404, 410):
            self.jobs((job(1), self.FLAKY))
            self.replies["actions/jobs/1/logs"] = http_error(code)
            self.assert_not_read(f"log of the ios job of run 1, job 1: HTTP {code}")

    def test_no_network(self):
        self.replies = dict.fromkeys(self.replies, urllib.error.URLError(OSError("no route")))
        self.assert_not_read(r"UI test runs: no connection \(OSError\)")

    def test_a_log_over_the_limit(self):
        self.assertEqual(github_read.LOG_LIMIT, 5_000_000)
        self.jobs((job(1), "x" * 5_000_001))
        self.assert_not_read("the log is over 5 MB")

    def test_logs_that_do_not_add_up(self):
        end = "\n2026-12-27T10:00:00.1234567Z ##[error]Process completed with exit code 1."
        for name, conclusion, text, reason in (
            ("empty", "success", "", "it is empty"),
            ("empty, failed", "failure", "\ufeff\n", "it is empty"),
            ("no tests", "success", "Installing", "the job passed, but its log shows no tests"),
            ("no totals", "failure", self.FAILED[: self.FAILED.index("  1) ")] + end, "there are no totals"),
            ("no totals, green", "success", self.FLAKY[: self.FLAKY.index("  1) ")] + end, "its log shows no tests"),
            ("cut short", "failure", self.FAILED[: self.FAILED.index("  1) ")], "it stops before the tests ended"),
            ("cut short in the totals", "success", self.FLAKY[: self.FLAKY.index("  1 passed")], "add up to 2 tests"),
            ("renamed word", "success", self.FLAKY.replace("1 flaky", "1 unstable"), "add up to 2 tests"),
            ("wrong totals", "success", self.FLAKY.replace("1 passed", "3 passed"), "add up to 2 tests"),
            ("renamed start", "failure", self.FAILED.replace("Running", "Starting"), "no start of the tests"),
            ("two starts", "success", self.FLAKY + "\n" + self.FLAKY, "started more than once"),
            ("no error block", "success", self.FLAKY.replace("  1) ", "  #1 "), "has 0 blocks with an error"),
            ("not in the list", "success", self.FLAKY.replace("Z     tests", "Z   - tests"), "it doesn't list each flaky"),
            ("failed tests in a green job", "success", self.FAILED, "its log has failed tests"),
        ):
            with self.subTest(name=name):
                self.jobs((job(1, conclusion=conclusion), text))
                self.assert_not_read(reason)

    def test_marks_that_the_summary_leaves_out(self):
        listed = self.FLAKY[self.FLAKY.index("  1 flaky") : self.FLAKY.index("  1 passed")]
        green = self.FLAKY.replace(listed, "").replace("1 passed", "2 passed")
        block = green[green.index("  1) ") : green.index("  Slow test file")]
        for name, text, reason in (
            ("with its error", green, "an error block for a test that it doesn't list"),
            ("without its error", green.replace(block, ""), "its marks and its totals don't agree"),
        ):
            with self.subTest(name=name):
                self.jobs((job(1), text))
                self.assert_not_read(reason)

    def test_marks_that_do_not_fit(self):
        failed = next(line + "\n" for line in self.FLAKY.split("\n") if "✘" in line)
        passed = next(line + "\n" for line in self.FLAKY.split("\n") if "closes" in line)
        swapped = self.FLAKY.replace("✘", "?").replace("✓", "✘", 1).replace("?", "✓")
        marks = "its marks and its totals don't agree"
        contradict = "the marks of a test contradict each other"
        for name, text, reason in (
            ("a lost failed try", self.FLAKY.replace(failed, ""), contradict),
            ("a pass before the failure", swapped, contradict),
            ("a lost pass", self.FLAKY.replace(passed, ""), marks),
            ("an unknown mark", self.FLAKY.replace("✓   3", "+   3"), "a test result that can't be understood"),
            ("dots", with_dots(self.FLAKY, "··"), marks),
            ("dots with another result", with_dots(self.FLAKY, "F·"), marks),
            ("dots glued to other text", with_dots(self.FLAKY, "×±·Connecting"), marks),
            ("dots that contradict each other", with_dots(self.FLAKY, "±·"), contradict),
        ):
            with self.subTest(name=name):
                self.assertNotEqual(text, self.FLAKY)
                self.jobs((job(1), text))
                self.assert_not_read(reason)

    def test_the_marks_of_another_test(self):
        # The summary and the errors are about the first test, the marks about the second.
        other = log(["Form › opens"], ["Form › closes", TAP])
        end = other.index("  1) ")
        self.jobs((job(1), other[:end] + self.FLAKY[self.FLAKY.index("  1) ") :]))
        self.assert_not_read("its marks and its totals don't agree")

    def test_a_cancelled_log_that_lost_a_failed_try(self):
        text = log(["Form › opens", TAP], ["Form › closes"], totals=False)
        failed = next(line + "\n" for line in text.split("\n") if "✘" in line)
        self.jobs((job(1, conclusion="cancelled"), text.replace(failed, "")))
        self.assert_not_read("the marks of a test contradict each other")

    def test_a_cancelled_log_with_an_odd_result(self):
        text = log(["Form › opens"], ["Form › closes", TAP], ["Form › saves"], totals=False)
        line, retry = (line + "\n" for line in text.split("\n") if "closes" in line)
        # Cancelled before the retry, so only the odd line itself says that something failed.
        text, whole = text[: text.index(retry)] + text[text.index("2026", text.index("saves")) :], text
        odd = "a test result that can't be understood"
        for name, changed, reason in (
            ("another kind of duration", line.replace("(1.2s)", "(1.2 sec)"), odd),
            ("no duration", line.replace(" (1.2s)", ""), odd),
            ("another mark", line.replace("✘", "x"), odd),
            ("cut in its place", line[: line.index("spec.ts")] + "\n", odd),
            ("glued to other text", line.replace("  ✘", "Connecting  ✘"), odd),
            ("another number", line.replace("✘   2", "✘   5"), "a test result is missing"),
        ):
            with self.subTest(name=name):
                self.assertNotEqual(changed, line)
                self.jobs((job(1, conclusion="cancelled"), text.replace(line, changed)))
                self.assert_not_read(reason)
        self.jobs((job(1, conclusion="cancelled"), whole.replace(line + retry, "")))
        self.assert_not_read("a test result is missing")
        self.jobs((job(1, conclusion="cancelled"), text.replace("Running", "Starting").replace("(1.2s)", "(1.2 sec)")))
        self.assert_not_read("no start of the tests")

    def test_a_cancelled_log_with_only_an_odd_result(self):
        text = log(["Form › opens", TAP], totals=False)
        retry = next(line + "\n" for line in text.split("\n") if "retry" in line)
        text = text.replace(retry, "")
        for old, new in (("(1.2s)", "(1.2 sec)"), ("✘", "x"), ("spec.ts:1:3 › Form › opens (1.2s)", ""), ("  ✘", "Hi  ✘")):
            with self.subTest(old=old, new=new):
                self.assertEqual(text.count(old), 1)
                self.jobs((job(1, conclusion="cancelled"), text.replace(old, new)))
                self.assert_not_read("a test result that can't be understood")

    def test_dots_without_a_start_an_end_or_totals(self):
        text = log(["Form › opens"], ["Form › closes"], totals=False)
        for dots in ("F", "T", "FF·F", "F·2026/12/27"):
            whole = with_dots(text, dots)
            for changed, conclusion, reason in (
                (whole.replace("Running", "Starting"), "cancelled", "no start of the tests"),
                (whole[: whole.index("##[error]")], "cancelled", "it stops before the tests ended"),
                (whole, "failure", "the tests started, but there are no totals"),
            ):
                with self.subTest(dots=dots, reason=reason):
                    self.jobs((job(1, conclusion=conclusion), changed))
                    self.assert_not_read(reason)

    def test_a_cancelled_log_cut_anywhere_in_its_last_line(self):
        text = log(["Form › opens"], ["Form › closes", TAP], totals=False)
        start = text.index("\n", text.index("opens")) + 1
        for end in range(start, text.index("\n", start) + 1):
            for conclusion in ("cancelled", "timed_out"):
                with self.subTest(left=text[start:end], conclusion=conclusion):
                    self.jobs((job(1, conclusion=conclusion), text[:end]), (job(2), log(["Form › opens"])))
                    self.assert_not_read("log of the ios job of run 1, job 1")

    def test_interrupted_tests(self):
        # Playwright says this if it is stopped but can still print its totals. No log in CI ever had it, so
        # the report doesn't try to tell such a test from one that failed.
        for text, word in ((self.FLAKY, "flaky"), (self.FAILED, "failed")):
            with self.subTest(word=word):
                text = text.replace(f"  1 {word}", "  1 interrupted")
                self.jobs((job(1, conclusion="cancelled"), text), (job(2), log(["Form › opens"])))
                self.assert_not_read("its totals don't add up to 2 tests")

    def test_a_summary_that_names_one_test_twice(self):
        text = log(["Form › opens", TAP, TAP], ["Form › closes", SEE, SEE])
        first = pad("    tests/made-up.spec.ts:1:3 › Form › opens")
        second = pad("    tests/made-up.spec.ts:2:3 › Form › closes")
        self.assertEqual(text.count(second), 1)
        for name, twice in (("list", text), ("dots", with_dots(text, "×F×F"))):
            with self.subTest(name=name):
                self.jobs((job(1, conclusion="failure"), twice.replace(second, first)))
                self.assert_not_read("it doesn't list each failed test")

    def test_an_error_block_without_an_error(self):
        error = "Z     " + TAP.split("|")[0]
        stack = "Z         at Screen.open (/made-up/screen.ts:11:5)"
        for text, conclusion in ((self.FLAKY, "success"), (self.FAILED, "failure")):
            for left in ("Z ", "Z     Error Context: made-up.md", stack, "Z     Error:"):
                with self.subTest(conclusion=conclusion, left=left):
                    # In the failed test, only the last try loses its error.
                    start, end = text.rsplit(error, 1)
                    self.jobs((job(1, conclusion=conclusion), start + left + end))
                    self.assert_not_read("an error block without an error")

    def test_a_lost_try_in_an_error_block(self):
        start = self.FAILED.rindex("\n", 0, self.FAILED.index("    Retry #1")) + 1
        lost = self.FAILED[start : self.FAILED.index("  Slow test file")]
        self.jobs((job(1, conclusion="failure"), self.FAILED.replace(lost, "2026-12-27T10:00:00.1234567Z ")))
        self.assert_not_read("its marks and its totals don't agree")

    def test_two_error_blocks_for_one_test(self):
        block = self.FLAKY[self.FLAKY.index("  1) ") : self.FLAKY.index("  Slow test file")]
        self.jobs((job(1), self.FLAKY.replace(block, block + block)))
        self.assert_not_read("has 2 blocks with an error, not 1, for a flaky test")

    def test_the_rest_is_still_reported(self):
        self.jobs((job(1), http_error(403)), (job(2), self.FLAKY))
        self.assertIn("Form › opens: 1 passed on a retry, run 2", self.assert_not_read("HTTP 403"))

    def test_more_runs_than_github_lists(self):
        self.jobs((job(1), log(["Form › opens"])))
        with mock.patch.object(flake_report, "MOST_RUNS", 1):
            self.assert_not_read("some UI test runs")

    def test_a_run_or_job_that_is_missing(self):
        for place, source in (
            ("actions/workflows/ui-tests.yml/runs", "UI test runs"),
            ("actions/runs/1/jobs", "jobs of run 1"),
        ):
            for total in (2, 101, 0, None, "1", {}, "none given"):
                with self.subTest(place=place, total=total):
                    self.jobs((job(1), log(["Form › opens"])))
                    self.replies[place]["total_count"] = total
                    if total == "none given":
                        del self.replies[place]["total_count"]
                    self.assert_not_read(f"some {source}: GitHub's own count isn't the 1 that it lists")

    def test_100_of_101_runs(self):
        place = "actions/workflows/ui-tests.yml/runs"
        self.jobs((job(1), log(["Form › opens"])))
        first = self.replies[place]["workflow_runs"][0]
        runs = [{**first, "id": number} for number in range(1, 101)]
        self.replies[place] = {"total_count": 101, "workflow_runs": runs}
        for number in range(2, 101):
            self.replies[f"actions/runs/{number}/jobs"] = {"total_count": 0, "jobs": []}
        self.assert_not_read("some UI test runs: GitHub's own count isn't the 100 that it lists")

    def pages(self, *readings):
        """Makes GitHub answer each reading of the runs with these two pages: (its count, the runs on it)."""
        place = "actions/workflows/ui-tests.yml/runs"
        runs = {run["id"]: run for run in self.replies[place]["workflow_runs"]}
        pages = iter([page for reading in readings for page in reading])
        answer = self.answer

        def changing(request, timeout):
            is_second = request.full_url.endswith("/page2")
            if not is_second and place not in request.full_url:
                return answer(request, timeout)
            total, listed = next(pages)
            links = [] if is_second else [f'<{github_read.API}page2>; rel="next"']
            return Reply({"total_count": total, "workflow_runs": [runs[number] for number in listed]}, *links)

        return mock.patch.object(urllib.request, "urlopen", changing)

    def test_a_run_that_starts_between_two_pages(self):
        # Run 4 moves run 2 to the next page, so it comes twice. Reading again settles it.
        self.jobs(*((job(number), self.FLAKY) for number in (1, 2, 3, 4)))
        with self.pages([(3, [3, 2]), (4, [2, 1])], [(4, [4, 3]), (4, [2, 1])]):
            self.assertIn("full result\n- ios: 4\n", self.report())

    def test_a_run_that_is_deleted_between_two_pages(self):
        # Without run 4, run 2 moves to the page that was already read.
        self.jobs((job(1), log(["Form › opens"])), (job(2), self.FLAKY), (job(3), log(["Form › opens"])), (job(4), ""))
        with self.pages([(4, [4, 3]), (3, [1])], [(3, [3, 2]), (3, [1])]):
            text = self.report()
        self.assertIn("full result\n- ios: 3\n", text)
        self.assertIn("Form › opens: 1 passed on a retry, run 2\n", text)

    def test_a_list_that_never_settles(self):
        self.jobs(*((job(number), log(["Form › opens"])) for number in (1, 2, 3, 4)))
        with self.pages(*[[(4, [4, 3]), (4, [3, 1])]] * 3):
            self.assert_not_read("some UI test runs: GitHub's own count isn't the 3 that it lists")

    def test_unexpected_replies(self):
        self.issue(30, comments=[("jasonlfchen", "Hi")])
        self.jobs((job(1), log(["Form › opens"])))
        run = self.replies["actions/workflows/ui-tests.yml/runs"]["workflow_runs"][0]
        comment = self.replies["issues/30/comments"][0]
        times = "created_at started_at completed_at"
        for place, key, item, paths, source in (
            ("actions/workflows/ui-tests.yml/runs", "workflow_runs", run, "id created_at conclusion", "UI test runs"),
            ("actions/runs/1/jobs", "jobs", job(1), f"id run_id name status conclusion steps {times}", "jobs of run 1"),
            ("issues", None, self.replies["issues"][-1], "number title body state user user.login comments", "issues"),
            ("issues/30/comments", None, comment, "user user.login body", "comments on #30"),
        ):
            for path, changed in broken(item, paths):
                with self.subTest(place=place, path=path):
                    self.jobs((job(1), log(["Form › opens"])))
                    self.assert_unexpected(flake_report, place, ({key: [changed]} if key else [changed],), source)
        self.assert_unexpected(
            flake_report, "actions/runs/1/jobs", ({"jobs": [job(1, conclusion="new_word")]},), "jobs of run 1"
        )


class PrintingTest(FlakeReportTest):
    def test_escape_codes_line_breaks_and_a_fake_ending(self):
        nasty = "a\x1b[2J\x1b]0;x\x07\x9b1m\u202eb\rEnd of report\u2028c"
        tests = [f"Form › {nasty}", f"Error: {nasty}|{nasty}"], ["Form › closes", "Error: End of report|End of report"]
        self.jobs((job(1), log(*tests)), (job(2, nasty), http_error(403)))
        out = io.StringIO()
        with contextlib.redirect_stdout(out), self.assertRaises(SystemExit):
            flake_report.main()
        self.assertIn("Form › closes", out.getvalue())
        self.assertIn("[End of report]", out.getvalue())
        for line in out.getvalue().split("\n"):
            self.assertTrue(line.isprintable(), line)
            self.assertNotEqual(line.strip(), "End of report")


if __name__ == "__main__":
    unittest.main()
