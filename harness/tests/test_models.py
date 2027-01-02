"""Tests for the model switch, with a fake hermes: no real profile is read or changed.
Run from the repo root: python3 -m unittest discover -s harness/tests
"""

import contextlib
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import models  # noqa: E402

CLAUDE = ("anthropic", "claude-opus-5-6")
SONNET = ("anthropic", "claude-sonnet-5-6")
ASTRA = ("openai-codex", "gpt-6.3-astra")
SETTINGS = """[models]
astra = openai-codex gpt-6.3-astra
claude = anthropic claude-opus-5-6
sonnet = anthropic claude-sonnet-5-6

[roles]
orchestrator = claude
planner = claude
builder = astra
reviewer = claude
"""


class ModelsTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        self.live = {"orchestrator": CLAUDE, "planner": CLAUDE, "builder": CLAUDE, "reviewer": ASTRA}
        for role in self.live:
            (self.home / "profiles" / f"craps-{role}").mkdir(parents=True)
        self.sets = []  # Every "config set", as (role, key, value).
        self.fail_on = None  # The "config set" that fails.
        self.fail_read_back = False  # Every "config get" after a "config set" fails.
        self.ignore_sets = False
        for patch in (
            mock.patch.object(models, "HERMES", self.home),
            mock.patch.object(models.subprocess, "run", self.hermes),
        ):
            patch.start()
            self.addCleanup(patch.stop)

    def hermes(self, command, **options):
        program, flag, profile, config, action, *rest = command
        self.assertEqual((program, flag, config), ("hermes", "-p", "config"))
        role = profile[len("craps-") :]
        if action == "get":
            self.assertEqual(rest, ["model", "--json"])
            if self.fail_read_back and self.sets:
                return subprocess.CompletedProcess(command, 1, "", "no such luck")
            reply = self.live[role]
            if isinstance(reply, tuple):
                reply = json.dumps(dict(zip(("provider", "default"), reply)))
            return subprocess.CompletedProcess(command, 0, reply, "")
        self.assertEqual(action, "set")
        key, value = rest
        self.sets.append((role, key, value))
        if self.fail_on == (role, key):
            return subprocess.CompletedProcess(command, 1, "", "no such luck")
        if not self.ignore_sets:
            provider, model = self.live[role]
            self.live[role] = {"model.provider": (value, model), "model.default": (provider, value)}[key]
        return subprocess.CompletedProcess(command, 0, "", "")

    def write(self, text=SETTINGS):
        (self.home / "craps-models.ini").write_text(text, encoding="utf-8")

    def remove_profile(self, role):
        (self.home / "profiles" / f"craps-{role}").rmdir()
        del self.live[role]

    def run_script(self, *args):
        """(exit code, everything printed)"""
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = models.main(list(args))
        return code, out.getvalue()

    def assert_refused(self, reason, text=SETTINGS):
        self.write(text)
        before = dict(self.live)
        code, out = self.run_script("--apply")
        self.assertEqual(code, 1, out)
        self.assertIn(reason, out)
        self.assertNotIn("partly done", out)
        self.assertEqual(self.sets, [])
        # Without --apply the file still fails, and the live models are still shown.
        code, out = self.run_script()
        self.assertEqual(code, 1, out)
        self.assertIn(reason, out)
        self.assertEqual((self.sets, self.live), ([], before))
        return out

    def test_apply_sets_only_what_differs(self):
        self.write()
        code, out = self.run_script("--apply")
        self.assertEqual(code, 0, out)
        self.assertEqual(
            self.sets,
            [
                ("builder", "model.provider", "openai-codex"),
                ("builder", "model.default", "gpt-6.3-astra"),
                ("reviewer", "model.provider", "anthropic"),
                ("reviewer", "model.default", "claude-opus-5-6"),
            ],
        )
        self.assertRegex(out, r"builder +openai-codex gpt-6.3-astra +openai-codex gpt-6.3-astra")
        self.sets.clear()
        self.assertEqual(self.run_script("--apply")[0], 0)
        self.assertEqual(self.sets, [])

    def test_shows_a_difference_and_changes_nothing(self):
        self.write()
        code, out = self.run_script()
        self.assertEqual(code, 1, out)
        self.assertRegex(out, r"builder +openai-codex gpt-6.3-astra +anthropic claude-opus-5-6")
        self.assertIn("builder doesn't use the wanted model", out)
        self.assertNotIn("planner doesn't", out)
        self.assertEqual(self.sets, [])

    def test_shows_a_different_model_of_the_wanted_vendor(self):
        self.live.update(builder=ASTRA, reviewer=SONNET)
        self.write()
        code, out = self.run_script()
        self.assertEqual(code, 1, out)
        self.assertIn("reviewer doesn't use the wanted model", out)
        self.assertNotIn("builder doesn't", out)
        self.assertEqual(self.sets, [])

    def test_passes_when_the_live_models_match(self):
        self.write(SETTINGS.replace("builder = astra\nreviewer = claude", "builder = claude\nreviewer = astra"))
        self.assertEqual(self.run_script()[0], 0)

    def test_planner_and_orchestrator_may_use_either_vendor(self):
        self.write(SETTINGS.replace("orchestrator = claude\nplanner = claude", "orchestrator = astra\nplanner = astra"))
        self.assertEqual(self.run_script("--apply")[0], 0)
        self.assertEqual((self.live["orchestrator"], self.live["planner"]), (ASTRA, ASTRA))

    def test_same_model_is_refused_and_nothing_is_written(self):
        reason = "craps-models.ini: The builder and the reviewer must use different models"
        out = self.assert_refused(reason, SETTINGS.replace("builder = astra", "builder = claude"))
        self.assertRegex(out, r"builder +- +anthropic claude-opus-5-6")
        # A second name for the same model is no better.
        other = SETTINGS.replace("[roles]", "other = anthropic claude-opus-5-6\n[roles]")
        self.assert_refused(reason, other.replace("builder = astra", "builder = other"))

    def test_two_models_of_one_vendor_pass_with_a_note(self):
        for builder, reviewer in (("claude", "sonnet"), ("sonnet", "claude")):
            with self.subTest(builder=builder):
                roles = f"builder = {builder}\nreviewer = {reviewer}"
                self.write(SETTINGS.replace("builder = astra\nreviewer = claude", roles))
                for args in (["--apply"], []):
                    code, out = self.run_script(*args)
                    self.assertEqual(code, 0, out)
                    self.assertIn("different vendors are preferred", out)
                wanted = {"claude": CLAUDE, "sonnet": SONNET}
                self.assertEqual((self.live["builder"], self.live["reviewer"]), (wanted[builder], wanted[reviewer]))

    def test_missing_or_unknown_names_are_refused(self):
        for reason, old, new in (
            ("must name exactly", "planner = claude\n", ""),
            ("must name exactly", "planner = claude\n", "planner = claude\ntester = claude\n"),
            ('uses "opus"', "planner = claude", "planner = opus"),
            ("no section 'models'", "[models]", "[model]"),
            ("no section 'roles'", "[roles]", "[role]"),
            ("Could not read", "planner = claude", "planner"),
        ):
            with self.subTest(new=new or "no planner"):
                self.assert_refused(reason, SETTINGS.replace(old, new))

    def test_other_providers_are_refused(self):
        for line in ("openrouter gpt-6.3-astra", "openai-codex", "openai-codex gpt-6.3-astra extra"):
            with self.subTest(line=line):
                self.assert_refused('"astra" needs a provider', SETTINGS.replace("openai-codex gpt-6.3-astra", line))

    def test_a_model_of_another_provider_is_refused(self):
        for name, pair, wrong in (
            ("astra", ASTRA, "openai-codex claude-opus-5-6"),
            ("claude", CLAUDE, "anthropic gpt-6.3-astra"),
            ("astra", ASTRA, "openai-codex other"),
        ):
            with self.subTest(wrong=wrong):
                text = SETTINGS.replace(" ".join(pair), wrong)
                self.assert_refused(f'"{name}" is not a supported pair: {wrong}', text)

    def test_a_live_model_of_another_provider_fails_until_apply_repairs_it(self):
        for role, wrong in (
            ("builder", ("openai-codex", "claude-opus-5-6")),
            ("reviewer", ("anthropic", "gpt-6.3-astra")),
            ("planner", ("anthropic", "gpt-6.3-astra")),
        ):
            with self.subTest(role=role):
                self.live.update(builder=ASTRA, reviewer=CLAUDE, planner=CLAUDE)
                valid = dict(self.live)
                self.live[role] = wrong
                (self.home / "craps-models.ini").unlink(missing_ok=True)
                self.sets.clear()
                code, out = self.run_script()
                self.assertEqual(code, 1, out)
                self.assertIn(f"Live: {role} is not a supported pair: {' '.join(wrong)}", out)
                self.assertEqual(self.sets, [])
                self.write()
                code, out = self.run_script("--apply")
                self.assertEqual(code, 0, out)
                self.assertEqual((self.live, len(self.sets)), (valid, 1))

    def test_no_settings_file(self):
        code, out = self.run_script()
        self.assertEqual(code, 0, out)
        self.assertRegex(out, r"reviewer +- +openai-codex gpt-6.3-astra")
        self.assertNotIn("NOTE", out)
        code, out = self.run_script("--apply")
        self.assertEqual(code, 1, out)
        self.assertIn("harness/README.md", out)
        self.assertEqual(self.sets, [])

    def test_live_builder_and_reviewer_need_different_supported_models(self):
        for reviewer, reason in (
            (CLAUDE, "Live: The builder and the reviewer must use different models"),
            (("openrouter", "claude-opus-5-6"), "Live: reviewer is not a supported pair: openrouter claude-opus-5-6"),
        ):
            with self.subTest(reviewer=reviewer):
                self.live["reviewer"] = reviewer
                code, out = self.run_script()
                self.assertEqual(code, 1, out)
                self.assertIn(reason, out)

    def test_a_missing_planner_or_orchestrator_is_skipped(self):
        self.remove_profile("orchestrator")
        self.remove_profile("planner")
        self.write()
        code, out = self.run_script("--apply")
        self.assertEqual(code, 0, out)
        self.assertRegex(out, r"planner .*not installed")
        self.assertEqual({role for role, _, _ in self.sets}, {"builder", "reviewer"})

    def test_a_missing_builder_or_reviewer_is_refused(self):
        for role in ("reviewer", "builder"):
            with self.subTest(role=role):
                self.remove_profile(role)
                self.assert_refused(f"craps-{role} is not installed")

    def test_a_failed_command_stops_it(self):
        self.write()
        self.fail_on = ("builder", "model.default")
        code, out = self.run_script("--apply")
        self.assertEqual(code, 1, out)
        self.assertIn("no such luck", out)
        self.assertEqual([key for _, key, _ in self.sets], ["model.provider", "model.default"])

    def test_a_failed_write_leaves_a_partial_switch_that_apply_can_finish_or_undo(self):
        old = dict(self.live)
        steps = [(role, key) for role in ("builder", "reviewer") for key in ("model.provider", "model.default")]
        # The builder and the reviewer after each failed step. After the third, both are on Astra.
        left = [
            (CLAUDE, ASTRA),
            (("openai-codex", "claude-opus-5-6"), ASTRA),
            (ASTRA, ASTRA),
            (ASTRA, ("anthropic", "gpt-6.3-astra")),
        ]
        undo = SETTINGS.replace("builder = astra\nreviewer = claude", "builder = claude\nreviewer = astra")
        finished = {**old, "builder": ASTRA, "reviewer": CLAUDE}
        for number, (step, state) in enumerate(zip(steps, left), 1):
            for text, recovered in ((SETTINGS, finished), (undo, old)):
                with self.subTest(step=step, recovered=recovered):
                    self.live = dict(old)
                    self.write()
                    self.sets.clear()
                    self.fail_on = step
                    code, out = self.run_script("--apply")
                    self.assertEqual(code, 1, out)
                    self.assertIn("no such luck", out)
                    self.assertIn("may be only partly done", out)
                    self.assertEqual([(role, key) for role, key, _ in self.sets], steps[:number])
                    self.assertEqual(self.live, {**old, "builder": state[0], "reviewer": state[1]})
                    # The check before a hand-off fails too, and writes nothing.
                    code, out = self.run_script()
                    self.assertEqual(code, 1, out)
                    self.assertEqual(len(self.sets), number)
                    self.fail_on = None
                    self.write(text)
                    code, out = self.run_script("--apply")
                    self.assertEqual(code, 0, out)
                    self.assertNotIn("partly done", out)
                    self.assertEqual(self.live, recovered)

    def test_a_switch_that_stops_between_two_allowed_pairs_fails(self):
        # From Opus and Astra to Sonnet and Opus. The builder is done, the reviewer isn't: Sonnet and Astra.
        self.write(SETTINGS.replace("builder = astra", "builder = sonnet"))
        self.fail_on = ("reviewer", "model.provider")
        code, out = self.run_script("--apply")
        self.assertEqual(code, 1, out)
        self.assertIn("may be only partly done", out)
        self.assertEqual((self.live["builder"], self.live["reviewer"]), (SONNET, ASTRA))
        code, out = self.run_script()
        self.assertEqual(code, 1, out)
        self.assertIn("reviewer doesn't use the wanted model", out)

    def test_a_failed_read_back_fails(self):
        self.write()
        self.fail_read_back = True
        code, out = self.run_script("--apply")
        self.assertEqual(code, 1, out)
        self.assertIn("no such luck", out)
        self.assertIn("may be only partly done", out)
        self.assertIn("Don't hand off any work", out)
        self.assertIn("run --apply again, or put the old roles back", out)
        self.assertEqual(len(self.sets), 4)

    def test_a_write_that_did_not_land_fails(self):
        self.write()
        self.ignore_sets = True
        code, out = self.run_script("--apply")
        self.assertEqual(code, 1, out)
        self.assertIn("builder doesn't use the wanted model", out)
        self.assertIn("may be only partly done", out)

    def test_an_odd_reply_is_refused(self):
        for reply in ("not json", '"claude-opus-5-6"', '{"provider": "anthropic"}'):
            with self.subTest(reply=reply):
                self.live["planner"] = reply
                self.assert_refused("Could not read the model of craps-planner")

    def test_no_hermes(self):
        with mock.patch.object(models.subprocess, "run", side_effect=FileNotFoundError("hermes")):
            code, out = self.run_script()
        self.assertEqual(code, 1, out)
        self.assertIn("Could not run hermes", out)


if __name__ == "__main__":
    unittest.main()
