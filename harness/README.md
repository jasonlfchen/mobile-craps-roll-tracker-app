# Maintenance harness

The agents that look after this repo: their identity, rules and settings. The
design and the reasons are in
[docs/harness-architecture.html](../docs/harness-architecture.html).

**Status: phase 3, also build.** Nothing here runs by itself, and no scheduled
job ships with it.

## What is here

| File                     | What it is                                                  | Takes effect                       |
| ------------------------ | ----------------------------------------------------------- | ---------------------------------- |
| `AGENTS.md`              | The orchestrator's rules for this repo                      | Next session started in `harness/` |
| `merge-rules.md`         | Merge groups, tier checks, low-risk candidates, plan splits | When the orchestrator reads it     |
| `change-record.md`       | How merged pull requests are recorded                       | When the orchestrator reads it     |
| `scheduled-runs.md`      | What each scheduled loop may do, and its current step       | When the orchestrator reads it     |
| `profiles/orchestrator/` | One per repo. Triage, ranking, hand-offs                    | After install or update            |
| `profiles/planner/`      | Turns one work item into a plan. No code                    | After install or update            |
| `profiles/builder/`      | Writes one fix, with proof                                  | After install or update            |
| `profiles/reviewer/`     | Reviews a diff, from a second model vendor                  | After install or update            |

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

## GitHub login

The agents use the harness's own GitHub account, `jasonlfchen-hermes`. It can push
branches, but it isn't an admin. Without these steps, they use the login of whoever runs
Hermes.

**1. Log in,** once per machine. In the browser, sign in as `jasonlfchen-hermes`. If `gh`
asks whether to authenticate Git, answer no: yes would change the login that your own
`git push` uses.

```bash
GH_CONFIG_DIR="$HOME/.config/gh-craps-harness" gh auth login --hostname github.com \
  --git-protocol https --insecure-storage --scopes project,workflow
```

`--insecure-storage` keeps the token in a file that only your user can read, not in the
system keyring. In the keyring, `gh` could fall back to your own login. `project` is for
the board, and `workflow` is for pushing changes to `.github/workflows/`.

The login also removes the keyring's shared entry for github.com. Your own `gh` uses the
entry under your name and keeps working, but `gh` extensions can lose your login. To put
it back, run `gh auth switch --user <your account>` in your own terminal.

**2. Set up git and the profiles.** Do this also for profiles you installed earlier,
because an ordinary update doesn't add the last setting. It skips profiles you don't have,
and it is safe to run again. The restart ends running sessions.

```bash
login="$HOME/.config/gh-craps-harness"
git config --file "$login/gitconfig" include.path '~/.gitconfig'
git config --file "$login/gitconfig" --replace-all credential.helper ''
git config --file "$login/gitconfig" --add credential.helper '!gh auth git-credential'
git config --file "$login/gitconfig" credential.https://github.com.username jasonlfchen-hermes
for p in planner builder reviewer orchestrator; do
  dir="$HOME/.hermes/profiles/craps-$p"
  [ -d "$dir" ] || continue
  printf '\n%s\n' 'GH_CONFIG_DIR=${HOME}/.config/gh-craps-harness' \
    'GIT_CONFIG_GLOBAL=${HOME}/.config/gh-craps-harness/gitconfig' >>"$dir/.env"
  chmod 600 "$dir/.env"
  hermes -p "craps-$p" config set terminal.env_passthrough '["GH_CONFIG_DIR","GIT_CONFIG_GLOBAL"]'
done
hermes gateway restart
```

**3. Check it** in a new session of each profile, from the checkout:

```bash
gh api user --jq .login
git config credential.https://github.com.username
printf 'protocol=https\nhost=github.com\n\n' | GIT_TERMINAL_PROMPT=0 git credential fill | sed -n 's/^username=//p'
git remote get-url --push --all origin | sed 's#//.*@#//***@#'
```

It passes only if the first three lines are `jasonlfchen-hermes` and the fourth, the only
other line, starts with `https://github.com/`. Never run `git credential fill` without the
`sed` part: it prints the token.

The orchestrator's host needs this login. A developer without it can still use the planner
and reviewer, which only read; they then run with that person's own GitHub rights. The
builder stops before its first write to GitHub.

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
