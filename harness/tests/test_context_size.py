"""Keep both sets of agent rules readable and the Hermes directory chain intact."""

import io
import unittest
from contextlib import redirect_stdout
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
FILES = ("AGENTS.md", "harness/AGENTS.md")
ADVICE = (
    "Move detail to the file it belongs in, or ask the owner. "
    "Never delete a rule to fit. Only the owner raises a limit."
)


def check_size(root, harness):
    errors = []
    for name, text in zip(FILES, (root, harness)):
        lines = len(text.splitlines())
        tokens = len(text) / 4
        if lines > 200:
            errors.append(f"{name}: {lines} lines (maximum 200)")
        if tokens >= 2500:
            errors.append(f"{name}: {str(tokens).removesuffix('.0')} estimated tokens (must be below 2500)")
        elif len(text) > 9500:
            print(f"::warning file={name}::{len(text)} characters (target: at most 9500). {ADVICE}")

    # Mirror Hermes's directory chain when started in harness/.
    combined = f"## ../AGENTS.md\n\n{root.strip()}\n\n## AGENTS.md\n\n{harness.strip()}"
    if len(combined) > 20000:
        errors.append(f"Combined AGENTS.md files: {len(combined)} characters (maximum 20000)")
    return errors


class ContextSizeTest(unittest.TestCase):
    def test_repository_rules(self):
        errors = check_size(*((REPO / name).read_text(encoding="utf-8") for name in FILES))
        if errors:
            self.fail("\n".join([*errors, ADVICE]))

    def test_each_file(self):
        for index, name in enumerate(FILES):
            for text, error, warn in [
                ("x\n" * 200, None, False),
                ("x\n" * 201, "201 lines", False),
                ("x" * 9500, None, False),
                ("x" * 9501, None, True),
                ("x" * 9999, None, True),
                ("x" * 10000, "2500 estimated tokens", False),
            ]:
                with self.subTest(file=name, size=len(text)):
                    texts = ["root", "harness"]
                    texts[index] = text
                    with redirect_stdout(io.StringIO()) as output:
                        errors = check_size(*texts)
                    if error:
                        self.assertEqual(len(errors), 1)
                        self.assertIn(f"{name}: {error}", errors[0])
                    else:
                        self.assertEqual(errors, [])
                    expected = f"::warning file={name}::{len(text)} characters (target: at most 9500). {ADVICE}"
                    self.assertEqual(output.getvalue().splitlines(), [expected] if warn else [])

    def test_combined_limit_includes_headings_but_not_surrounding_whitespace(self):
        for size, total in [(9968, 20000), (9969, 20001), (9999, 20031)]:
            with self.subTest(total=total), redirect_stdout(io.StringIO()) as output:
                harness = "h" * size
                if total == 20000:
                    harness = " " + harness + "\n"
                errors = check_size("r" * 9999, harness)
                self.assertEqual(len(output.getvalue().splitlines()), 2)
                expected = f"Combined AGENTS.md files: {total} characters (maximum 20000)"
                self.assertEqual(errors, [] if total == 20000 else [expected])
