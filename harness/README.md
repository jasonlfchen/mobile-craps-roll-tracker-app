# Maintenance harness

The agents that look after this repo: their identity, rules and settings. The
design and the reasons are in
[docs/harness-architecture.html](../docs/harness-architecture.html).

**Status: phase 3, also build.** Only three read-only reports run on a schedule, once
the owner switches them on (see "Scheduled reports").

## What is here

| File                     | What it is                                                  | Takes effect                       |
| ------------------------ | ----------------------------------------------------------- | ---------------------------------- |
| `AGENTS.md`              | The orchestrator's rules for this repo                      | Next session started in `harness/` |
| `merge-rules.md`         | Groups, tier checks, splits, hand-offs                      | When the orchestrator reads it     |
| `auto-merge-rules.md`    | Low-risk candidates, auto-merge steps, moving the phase     | When the orchestrator reads it     |
| `change-record.md`       | How merged pull requests are recorded                       | When the orchestrator reads it     |
| `scheduled-runs.md`      | What each scheduled loop may do, and its current step       | When the orchestrator reads it     |
| `models.py`              | Shows, checks and sets the model of each role               | When the owner runs `--apply`      |
| `profiles/orchestrator/` | One per repo. Triage, ranking, hand-offs, scheduled reports | After install or update            |
| `profiles/planner/`      | Turns one work item into a plan. No code                    | After install or update            |
| `profiles/builder/`      | Writes one fix, with proof                                  | After install or update            |
| `profiles/reviewer/`     | Reviews a diff, on a different model from the builder's     | After install or update            |
| `tests/`                 | Tests: reports, the model switch, principles, context size  | In CI. Not installed               |

Each profile has a `SOUL.md` (who it is, its hard limits and a copy of the principles it
needs from `PRINCIPLES.md`), a `config.yaml` (model and tools) and a `distribution.yaml`
(what Hermes installs). The orchestrator also has `scripts/` and `cron/`, the scheduled
reports. The limits are in `SOUL.md` because a hand-off, or a job with no working
directory, never loads `AGENTS.md`.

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

Then give each profile access to the vendor of its model. For Claude, use a Claude login
or the API key named in `.env.EXAMPLE`. A key is billed per use. For GPT, use a ChatGPT
login. A login's use counts against that plan's limits. Sign in to ChatGPT once:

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
and it is safe to run again, but it replaces each profile's list of variables for scripts. Look at the
orchestrator's list first and restore it after (steps 4 and 5 of "Switch on" under "Scheduled
reports"). The restart ends running sessions.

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
then set `terminal.cwd` again on the orchestrator and run `python3 harness/models.py --apply`.

## Which model each role uses

`~/.hermes/craps-models.ini` says it for this machine. Example:

```ini
[models]
astra = openai-codex gpt-6.3-astra
claude = anthropic claude-opus-5-6
sonnet = anthropic claude-sonnet-5-6

[roles]
orchestrator = claude
planner = claude
builder = astra
reviewer = claude
```

To switch, change the words under `[roles]`, then run this from the repo root:

```bash
python3 harness/models.py --apply
```

Without `--apply` it only shows and checks. It refuses the same model for the builder and the
reviewer. Different vendors are better, because models from one vendor are more likely to miss the
same things. If the vendors match, it prints a note and still passes. The `config.yaml` files in
`profiles/` are only the defaults for a new install.

Only the owner switches, and only between work items. Then start a new orchestrator session. Don't
resume an old one.

## Scheduled reports

Three jobs that ship with the orchestrator. They start a script, no agent, and only read GitHub.
What a scheduled run may do is in `scheduled-runs.md`.

| Job                    | When                    | What it reports                                                         |
| ---------------------- | ----------------------- | ----------------------------------------------------------------------- |
| `craps-security-check` | Monday, Thursday, 11:00 | Every open alert and draft advisory, what is new and what to check      |
| `craps-weekly-digest`  | Sunday, 11:00           | Merges, alerts, workflow results, open pull requests and trust measures |
| `craps-flake-report`   | Friday, 11:00           | UI tests that failed or passed only on a retry, and jobs with no result |

11:00 is the Mac's own time. If the Mac is asleep, the job runs once after it wakes.

**Trust measures in the private digest.** See [the recording rules](change-record.md#trust-measures).
The digest checks GitHub for the unique merge of this repo's `harness/44-trust-measures`
into `main`. It reads issue and pull request conversation comments from the last two weeks,
never counting events before that merge. GitHub filters by update time; the digest uses
creation time. It reads a thread back to rollout once if a pull request merged in those
weeks but opened earlier, or if a correction needs an older original on that thread.
It never follows links from comments or posts anything.
Only the owner and harness accounts can supply records; only the owner makes decisions.

The current seven days and the preceding seven end at report time and seven days earlier
respectively (UTC, start inclusive, end exclusive). Changed / (changed + agreed) is shown
overall and by subject, with changes in percentage points. No decisions means no rate.
First catches are counts, not a ranking. Links identify original records and corrections;
corrections don't move events between weeks. Check partial weeks before comparing them.
The digest lists this week's amendments even if unresolved. It flags problems from either
week and older evidence relevant to those results, not unrelated historical warnings.

“Not recorded” means a merged pull request lacks a final review receipt or a marked approval
lacks its plan decision. It doesn't say the review or decision didn't happen. Conflicts are
listed separately with links. The latest valid review receipt in original creation order
counts for coverage, whether cleared or not. Session-only answers and corrections leave no
trace. Keep gaps private. Check flagged records against their sources.

All trust comment reads share 30 pages of up to 100 comments each. A busy fortnight or a
long thread can exhaust that budget. Incomplete reads or inconsistent copies of a comment
mean NOT READ, with no affected totals, comparisons or missing-record claims. A target
absent after a complete read leaves the amendment unresolved.

**Switch on,** on the orchestrator host. The jobs arrive paused.

1. As the owner, check in the repo's security settings on GitHub that secret scanning is on. If it is
   off, every security check ends as FAILED.
2. On GitHub, as the owner, create a fine-grained token for this repo only, with read access to
   Dependabot alerts, Code scanning alerts, Secret scanning alerts and Repository security
   advisories. Give it nothing with write access, and an expiry date.
3. Add it as `CRAPS_REPORT_TOKEN` to `~/.hermes/profiles/craps-orchestrator/.env`. Never paste it in
   a chat or an issue.
4. From a clean checkout of `main`, update the profile and see which variables its scripts get now.
   This prints names, not values.

```bash
hermes profile update craps-orchestrator
hermes -p craps-orchestrator config get terminal.env_passthrough --json
```

5. Let the scripts see the token. The first command replaces the whole list, so add any other names
   that step 4 printed. The restart ends running sessions.

```bash
hermes -p craps-orchestrator config set terminal.env_passthrough \
  '["GH_CONFIG_DIR","GIT_CONFIG_GLOBAL","CRAPS_REPORT_TOKEN"]'
hermes gateway restart
```

6. Check that the token can't write. First look at its page on GitHub: it must list only the four
   permissions from step 2, Metadata, and "Actions: Read-only" if you had to add it for the log test
   below, all read-only, for this repo only. Then run this second check, which tries only three kinds of
   change. The label `bug` must exist. Paste the whole block, then paste
   the token from `.env` when it asks. It passes only if all three requests say 403 with "Resource not
   accessible by personal access token". On any 2xx or 422, treat the token as able to write: stop and
   delete it. Anything else, such as 000 or 401, shows nothing: find out why and run it again. While the
   label exists, none of the requests can change anything, because the commit doesn't exist and the
   change to the alert is empty. The token goes to `curl` through a pipe, because other programs can
   read a command's arguments. The block also turns tracing off and ignores your `curl` settings, so
   that neither shows the token.

```bash
{
  set +x
  api=https://api.github.com/repos/jasonlfchen/mobile-craps-roll-tracker-app
  try() {
    echo "$1 $2"
    printf 'Authorization: Bearer %s' "$T" |
      curl -q -sS -w '\n%{http_code}\n' -X "$1" -H @- -d "$3" "$api/$2" |
      grep -E '^[0-9]{3}$|"(message|code)"'
  }
  printf 'Token (stays hidden): '; read -rs T; echo
  try POST labels '{"name":"bug","color":"d73a4a"}'
  try POST git/refs '{"ref":"refs/heads/token-write-test","sha":"0000000000000000000000000000000000000000"}'
  try PATCH dependabot/alerts/30 '{}'
  unset T
}
```

Then check that the token can read job logs, which the flake report needs. Paste the token when it
waits. 302 means yes. If it says 403, add "Actions: Read-only" to the token on GitHub. Before you save,
check that "Only select repositories" still names only this repo: the form can switch to all of them.
After any change to the token's permissions, repeat both checks, the write test and the log test,
before you go on to step 7.

```bash
{
  set +x
  job="$(gh api 'repos/jasonlfchen/mobile-craps-roll-tracker-app/actions/workflows/ui-tests.yml/runs?status=success&per_page=1' \
    --jq '.workflow_runs[0].jobs_url' | xargs gh api --jq '.jobs[0].id')"
  read -rs T
  printf 'Authorization: Bearer %s' "$T" | curl -q -s -o /dev/null -w '%{http_code}\n' -H @- \
    "https://api.github.com/repos/jasonlfchen/mobile-craps-roll-tracker-app/actions/jobs/$job/logs"
  unset T
}
```

7. Create a draft security advisory called "Test" in the repo's Security tab. Drafts are private. Don't
   publish it or request a CVE.
8. Switch the jobs on, run each one once and read its report. Hermes doesn't run a paused job. Only a
   report from this run is shown, not an older one.

```bash
out=~/.hermes/profiles/craps-orchestrator/cron/output; start="$(mktemp)"
for job in craps-security-check craps-weekly-digest craps-flake-report; do
  hermes -p craps-orchestrator cron resume "$job"
  report=
  hermes -p craps-orchestrator cron run "$job" &&
    report="$(find "$out/$job" -name '*.md' -newer "$start" -exec cat {} + 2>/dev/null)"
  printf '%s\n' "${report:-NO NEW REPORT: $job failed or did not run. The reason may be in $out/$job}"
done; rm "$start"
```

9. All three reports must end with "End of report", and the security check must list the draft, by its GHSA
   number and link, not its title. If it says "None visible to this token", the token can't see drafts:
   correct its access and repeat step 8. Then close the draft.
10. Add the status line to your shell startup file, such as `~/.zshrc`:

```bash
bash ~/.hermes/profiles/craps-orchestrator/scripts/report_status.sh
```

**New token,** for example when the old one expires: pause all three jobs first, so that none uses the
token before its write test. Then repeat steps 2 to 9. Step 8 switches the jobs on again.

```bash
for job in craps-security-check craps-weekly-digest craps-flake-report; do
  hermes -p craps-orchestrator cron pause "$job"
done
```

**Read.** Each new terminal window then prints a line such as
`Harness reports: security Mon 11:00 ok, 1 to check | digest OVERDUE, last Sun 20 Dec | flakes Fri 11:00 ok`. The
reports are in `~/.hermes/profiles/craps-orchestrator/cron/output/<job>/`, the newest 50 of each. Keep
them private: they can name unfixed weaknesses.

- **ok:** every source was read, secret scanning included. It doesn't mean that there are no alerts. It
  also can't tell whether the token sees draft advisories: steps 7 to 9 check that.
- **1 to check:** the security report marks that many alerts with "TO CHECK". A Dependabot alert gets the
  mark if it is still open after a merged pull request that says "Refs" and its issue, or if it has no open
  issue, so that no merge can be matched to it. Every open CodeQL alert gets it. The mark stays until the
  alert is closed, however old the merge is. A closed alert is no longer listed. If the pull request wasn't
  meant to fix the alert, reword "Refs" in its description. After a merge, wait an hour before you run the
  check by hand.
- **FAILED:** at least one source wasn't read. The report says which one. "HTTP 401" means that the
  token has expired. The job doesn't try again until its next time, but you can run it by hand.
- **OVERDUE:** no report for 5 days (security) or 8 days (digest and flakes). Check that Hermes is running.

**The flake report** covers the last 14 days, on every branch. It reads the logs of the `ui-tests` jobs
on GitHub, so it doesn't see runs on your Mac. It groups failures by error. "Mentioned in" means that an
issue names the test, not that the cause is the same. To make that work, write the test's full title in
the issue, in double quotes or backticks.

**Pause:** `hermes -p craps-orchestrator cron pause <job>`. The line says OVERDUE after a while.

**Undo:** run `hermes -p craps-orchestrator cron remove <job>` for each job, delete the token on GitHub,
take the line out of your shell startup file, then revert the pull request. Reverting alone doesn't
remove installed jobs, and until it is reverted, a profile update brings removed jobs back, paused.

**Move to another machine:** remove all three jobs on the old one first. Then install the orchestrator on
the new one and follow "Switch on" there.

**Test** the scripts from the repo root with `python3 -m unittest discover -s harness/tests`.

## Changing the harness

Everything here is tier 1: a pull request that the owner merges. Raise `version` in
a profile's `distribution.yaml` when you change that profile.

Aim for all three in the root `AGENTS.md` and in `harness/AGENTS.md`: 100 to 150 lines, fewer
than 2,500 estimated tokens (characters / 4) and at most 9,500 characters. CI fails above 200
lines, at 2,500 estimated tokens, or if both files together, with the headings Hermes adds,
are over 20,000 characters: Hermes would cut out the middle. Over 9,500 characters alone, CI
only warns. Move detail to the file it belongs in. Only the owner raises a limit.

To change a principle, change `PRINCIPLES.md` and every copy in the same pull request. CI
fails otherwise.

These files guide the agents; they don't stop them. What is enforced is GitHub's
ruleset for `main`, recorded in `.github/rulesets/main.json`.

A change to `PRINCIPLES.md` or `.github/CODEOWNERS` also needs the owner's approval on
GitHub, unless he opens the pull request himself. The copies in the `SOUL.md` files
aren't locked.

## Never commit

API keys, logins, memory, sessions or databases. They stay in `~/.hermes`.
