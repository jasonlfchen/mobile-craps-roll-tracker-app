# Maintenance harness

The agents that look after this repo: their identity, rules and settings. The
design and the reasons are in
[docs/harness-architecture.html](../docs/harness-architecture.html).

**Status: phase 3, also build.** Nothing here runs by itself, and no scheduled
job ships with it.

## What is here

| File                     | What it is                                 | Takes effect                       |
| ------------------------ | ------------------------------------------ | ---------------------------------- |
| `AGENTS.md`              | The orchestrator's rules for this repo     | Next session started in `harness/` |
| `profiles/orchestrator/` | One per repo. Triage, ranking, hand-offs   | After install or update            |
| `profiles/planner/`      | Turns one work item into a plan. No code   | After install or update            |
| `profiles/builder/`      | Writes one fix, with proof                 | After install or update            |
| `profiles/reviewer/`     | Reviews a diff, from a second model vendor | After install or update            |

Each profile has a `SOUL.md` (who it is and its hard limits), a `config.yaml`
(model and tools) and a `distribution.yaml` (what Hermes installs). The limits are
in `SOUL.md` because a hand-off, or a job with no working directory, never loads
`AGENTS.md`.

## Who installs what

|                           | Orchestrator | Planner, builder and reviewer |
| ------------------------- | ------------ | ----------------------------- |
| The one orchestrator host | yes          | yes                           |
| Each developer            | **no**       | yes                           |

Two orchestrators on one repo would do every job twice.

## Install

From a clean checkout of `main`, at the repo root:

```bash
hermes profile install ./harness/profiles/planner
hermes profile install ./harness/profiles/builder
hermes profile install ./harness/profiles/reviewer
```

On the orchestrator host only:

```bash
hermes profile install ./harness/profiles/orchestrator
hermes -p craps-orchestrator plugins install advanced-delegation
hermes -p craps-orchestrator plugins enable advanced-delegation
hermes -p craps-orchestrator config set terminal.cwd "$PWD/harness"
```

Then add the API keys each profile lists in its `.env.EXAMPLE`. The reviewer has
none: it uses a ChatGPT login, and its reviews count against that plan's limits.
Sign in once:

```bash
hermes auth add openai-codex
```

Hermes may also turn on `gateway.multiplex_profiles` in your main `~/.hermes/config.yaml`,
so that one gateway serves every profile.

## Update

After pulling a change to a profile:

```bash
hermes profile update craps-builder
```

This keeps your own `config.yaml`. Add `--force-config` to take the repo's version,
then set `terminal.cwd` again on the orchestrator.

## Changing the harness

Everything here is tier 1: a pull request that the owner merges. Raise `version` in
a profile's `distribution.yaml` when you change that profile.

These files guide the agents; they don't stop them. What is enforced is GitHub's
ruleset for `main`, recorded in `.github/rulesets/main.json`.

## Never commit

API keys, logins, memory, sessions or databases. They stay in `~/.hermes`.
