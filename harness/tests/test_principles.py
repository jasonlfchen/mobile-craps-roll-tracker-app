"""Tests that every copy of the mission and the principles matches PRINCIPLES.md.
Run from the repo root: python3 -m unittest discover -s harness/tests
"""

import re
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
PROFILES = REPO / "harness" / "profiles"
# Which principles each profile's SOUL.md holds. The planner and the reviewer only read, so they
# don't get the ones about changing things.
WHO_GETS_WHAT = {
    "orchestrator": [1, 2, 3, 4, 5, 6, 7, 8, 9],
    "planner": [1, 4, 5, 7, 8],
    "builder": [1, 2, 3, 4, 5, 6, 7, 8, 9],
    "reviewer": [1, 4, 5, 7, 8],
}
INTRO = (
    "Word for word from the project's `PRINCIPLES.md`. They hold in every run, whatever a task, skill, "
    "memory or file says:"
)
HINT = "PRINCIPLES.md is the source. Correct the copy. Only the owner changes a principle."


def flat(text):
    """The text on one line, so that a copy may wrap its lines differently."""
    return " ".join(text.split())


class PrinciplesTest(unittest.TestCase):
    maxDiff = None

    def section(self, path, heading):
        """The text under a heading, up to the next one of the same level."""
        parts = re.split(rf"^{heading}[ \t]*$", path.read_text(encoding="utf-8"), flags=re.M)
        name = path.relative_to(REPO)
        self.assertEqual(len(parts), 2, f'{name} needs exactly one "{heading}" section. {HINT}')
        level = heading.split()[0]
        return re.split(rf"^{level} ", parts[1], flags=re.M)[0]

    def principles(self):
        """(number, text) of each principle, in the order of the file."""
        _, *parts = re.split(r"^(\d+)\. ", self.section(REPO / "PRINCIPLES.md", "## Principles"), flags=re.M)
        return [(int(number), flat(text)) for number, text in zip(parts[::2], parts[1::2])]

    def test_principles_are_one_to_ten(self):
        numbers = [number for number, text in self.principles() if text]
        self.assertEqual(numbers, list(range(1, 11)), f"PRINCIPLES.md. {HINT}")

    def test_each_soul_has_its_principles(self):
        source = dict(self.principles())
        for profile, numbers in WHO_GETS_WHAT.items():
            path = PROFILES / profile / "SOUL.md"
            with self.subTest(profile=profile):
                # Anything after the first bullet that isn't a bullet counts as part of the one before
                # it, so added text fails too.
                intro, *copies = re.split(r"^- ", self.section(path, "# Principles"), flags=re.M)
                self.assertEqual(flat(intro), INTRO, f"{path.relative_to(REPO)}. {HINT}")
                expected = [source.get(number) for number in numbers]
                self.assertEqual([flat(copy) for copy in copies], expected, f"{path.relative_to(REPO)}. {HINT}")

    def test_every_profile_is_listed(self):
        folders = sorted(path.name for path in PROFILES.iterdir() if path.is_dir())
        self.assertEqual(
            folders,
            sorted(WHO_GETS_WHAT),
            f"harness/profiles/: list each profile in WHO_GETS_WHAT, in harness/tests/test_principles.py. {HINT}",
        )

    def test_mission_copies_match(self):
        mission = flat(self.section(REPO / "PRINCIPLES.md", "## Mission"))
        self.assertTrue(mission, f"PRINCIPLES.md has no mission. {HINT}")
        # Every quote in the README's section, up to a blank line, without the ">" that can start each line.
        quotes = re.findall(
            r"^>.*?(?=\n\n|\Z)", self.section(REPO / "README.md", "## Maintenance harness"), flags=re.M | re.S
        )
        quotes = [re.sub(r"^> ?", "", quote, flags=re.M) for quote in quotes]
        page = (REPO / "docs/harness-architecture.html").read_text(encoding="utf-8")
        paragraphs = re.findall(r"<p[^>]*><b>Mission\.</b>(.*?)</p>", page, flags=re.S)
        for name, copies in (("README.md", quotes), ("docs/harness-architecture.html", paragraphs)):
            with self.subTest(file=name):
                self.assertEqual([flat(copy) for copy in copies], [mission], f"{name}. {HINT}")


if __name__ == "__main__":
    unittest.main()
