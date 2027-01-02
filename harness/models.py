"""Shows and checks which model each role uses on this machine. With --apply, first sets them from the
settings file (harness/README.md, "Which model each role uses").
"""

import argparse
import configparser
import json
import subprocess
import sys
from pathlib import Path

PREFIX = "craps-"
HERMES = Path.home() / ".hermes"
SETTINGS = f"{PREFIX}models.ini"
SHOWN = f"~/.hermes/{SETTINGS}"  # In messages, so that no personal path ends up in a report.
ROLES = ("orchestrator", "planner", "builder", "reviewer")
PROVIDERS = ("anthropic", "openai-codex")
# The provider alone doesn't prove whose model it is, so only these pairs count. A new model needs a line here.
PAIRS = (
    ("anthropic", "claude-opus-5-6"),
    ("anthropic", "claude-sonnet-5-6"),
    ("openai-codex", "gpt-6.3-astra"),
)
SAME_MODEL = "The builder and the reviewer must use different models."
SAME_VENDOR = "NOTE: The builder and the reviewer share a vendor. That is allowed, but different vendors are preferred."
PARTIAL = (
    "The switch may be only partly done. Don't hand off any work. Fix the cause, then run --apply again, "
    f"or put the old roles back in {SHOWN} and run --apply."
)


class Stop(Exception):
    """Why the script can't go on."""


def read_wanted():
    """{role: (provider, model)} from the settings file, once all of it is valid."""
    parser = configparser.ConfigParser(interpolation=None)
    parser.optionxform = str  # Keep capitals, so that a name must match exactly.
    try:
        parser.read_string((HERMES / SETTINGS).read_text(encoding="utf-8"), SHOWN)
        models = {name: tuple(value.split()) for name, value in parser["models"].items()}
        roles = dict(parser["roles"])
    except KeyError as error:
        raise Stop(f"{SHOWN} has no section {error}.")
    except (OSError, ValueError, configparser.Error) as error:
        raise Stop(f"Could not read {SHOWN}: {error}")
    for name, model in models.items():
        if len(model) != 2 or model[0] not in PROVIDERS:
            raise Stop(f'{SHOWN}: "{name}" needs a provider ({" or ".join(PROVIDERS)}) and a model.')
        if model not in PAIRS:
            raise Stop(f'{SHOWN}: "{name}" is not a supported pair: {" ".join(model)}.')
    if set(roles) != set(ROLES):
        raise Stop(f"{SHOWN}: [roles] must name exactly these: {', '.join(ROLES)}.")
    for role, name in roles.items():
        if name not in models:
            raise Stop(f'{SHOWN}: {role} uses "{name}", which is not under [models].')
    wanted = {role: models[roles[role]] for role in ROLES}
    if wanted["builder"] == wanted["reviewer"]:
        raise Stop(f"{SHOWN}: {SAME_MODEL}")
    return wanted


def hermes_config(role, *args):
    command = ["hermes", "-p", PREFIX + role, "config", *args]
    try:
        done = subprocess.run(command, capture_output=True, text=True)
    except OSError as error:
        raise Stop(f"Could not run hermes: {error}")
    if done.returncode:
        raise Stop(f"{' '.join(command)} failed: {(done.stderr or done.stdout).strip()}")
    return done.stdout


def read_live():
    """{role: (provider, model)} of each installed profile. Only the orchestrator and planner may be missing."""
    live = {}
    for role in ROLES:
        if (HERMES / "profiles" / (PREFIX + role)).is_dir():
            try:
                model = json.loads(hermes_config(role, "get", "model", "--json"))
                live[role] = (model["provider"], model["default"])
            except (ValueError, KeyError, TypeError):
                raise Stop(f"Could not read the model of {PREFIX}{role} from Hermes's reply.")
        elif role in ("builder", "reviewer"):
            raise Stop(f"The profile {PREFIX}{role} is not installed.")
    return live


def apply(wanted, live):
    for role, now in live.items():
        for key, old, new in zip(("provider", "default"), now, wanted[role]):
            if old != new:
                hermes_config(role, "set", f"model.{key}", new)


def show(wanted, live):
    print(f"{'Role':<14}{'Wanted':<32}Live")
    for role in ROLES:
        print(f"{role:<14}{' '.join(wanted.get(role, '-')):<32}{' '.join(map(str, live.get(role, ['not installed'])))}")


def main(args=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="set the models from the settings file")
    applying = parser.parse_args(args).apply
    wanted, problems = {}, []
    try:
        if (HERMES / SETTINGS).exists():
            try:
                wanted = read_wanted()
            except Stop as error:
                if applying:
                    raise
                problems.append(str(error))
        elif applying:
            raise Stop(f'No {SHOWN}. See harness/README.md, "Which model each role uses".')
        else:
            print(f"No {SHOWN}, so only the live models are checked.")
        live = read_live()
        if applying:
            try:
                apply(wanted, live)
                live = read_live()
            except Stop as error:
                raise Stop(f"{error}\n{PARTIAL}")
    except Stop as error:
        print(f"STOPPED: {error}", file=sys.stderr)
        return 1
    show(wanted, live)
    problems += [f"{role} doesn't use the wanted model." for role in live if wanted and live[role] != wanted[role]]
    for role, model in live.items():
        if model not in PAIRS:
            problems.append(f"Live: {role} is not a supported pair: {' '.join(map(str, model))}.")
    if live["builder"] == live["reviewer"]:
        problems.append(f"Live: {SAME_MODEL}")
    elif live["builder"][0] == live["reviewer"][0]:
        print(SAME_VENDOR)
    for problem in problems:
        print(f"PROBLEM: {problem}", file=sys.stderr)
    if applying and problems:
        print(PARTIAL, file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
