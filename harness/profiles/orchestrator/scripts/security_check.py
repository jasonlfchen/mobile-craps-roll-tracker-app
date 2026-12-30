"""The security check, Monday and Thursday: every open alert on GitHub, and what is new. It only reads
and prints (harness/README.md, "Scheduled reports").
"""

import re

from github_read import REPO, TRUSTED, Report, moment, number, optional, text

NEW_DAYS = 4
CODEQL_MAX_AGE_DAYS = 8
# GitHub closes an alert within seconds of the merge that fixes it, and CodeQL's within minutes.
SETTLED_DAYS = 1 / 24


def mark_new(report, created):
    return ", NEW" if created >= report.since(NEW_DAYS) else ""


def pick_issue(item):
    pull = item.get("pull_request")
    return {
        "number": number(item["number"]),
        "body": optional(text, item["body"]) or "",
        "closed": text(item["state"]) == "closed",
        # GitHub names no user if the account was deleted.
        "trusted": item["user"] is not None and text(item["user"]["login"]) in TRUSTED,
        # GitHub lists pull requests as issues too.
        "is_pull": pull is not None,
        "merged": optional(moment, pull["merged_at"]) if pull is not None else None,
    }


def pick_dependabot(item):
    fix = item["security_vulnerability"]["first_patched_version"]
    package = item["dependency"]["package"]
    return {
        "number": number(item["number"]),
        "severity": text(item["security_vulnerability"]["severity"]),
        "ecosystem": text(package["ecosystem"]),
        "name": text(package["name"]),
        "manifest": text(item["dependency"]["manifest_path"]),
        "scope": optional(text, item["dependency"]["scope"]),
        "fix": None if fix is None else text(fix["identifier"]),
        "created": moment(item["created_at"]),
    }


def pick_codeql(item):
    rule = item["rule"]
    return {
        "number": number(item["number"]),
        "severity": text(rule.get("security_severity_level") or rule["severity"]),
        "rule": text(rule["id"]),
        "path": text(item["most_recent_instance"]["location"]["path"]),
        "created": moment(item["created_at"]),
    }


def merge_note(report, alert, matching, issues, all_issues):
    """What to print under a Dependabot alert about the merges that should have closed it, if anything."""
    numbers = {str(issue["number"]) for issue in matching}
    merged = [
        pull
        for pull in issues
        if (pull["merged"] or "") >= alert["created"]
        and numbers.intersection(re.findall(r"\bRefs #(\d+)", pull["body"], re.IGNORECASE))
    ]
    settled = sorted({pull["number"] for pull in merged if pull["merged"] <= report.since(SETTLED_DAYS)})
    if settled:
        return "TO CHECK: still open after the merge of " + ", ".join(f"#{pull}" for pull in settled)
    if merged:
        newest = max(merged, key=lambda pull: pull["merged"])
        return f"#{newest['number']} was merged less than an hour ago, too early to tell"
    if all_issues and all(issue["closed"] for issue in matching):
        return "TO CHECK: no open issue, so no merge can be matched to it"
    return None


def dependabot(report):
    print("\nOpen Dependabot alerts")
    issues, all_issues = report.read(
        "issues and pull requests", REPO + "issues?state=all&per_page=100", pick_issue
    )
    alerts, all_alerts = report.read(
        "Dependabot alerts", REPO + "dependabot/alerts?state=open&per_page=100", pick_dependabot
    )
    if all_alerts and not alerts:
        print("None.")
    for alert in alerts:
        scope = {"runtime": "production", "development": "dev"}.get(alert["scope"], "scope unknown")
        key = f"<!-- harness-key: {alert['ecosystem']}:{alert['name']}:{alert['manifest']} -->"
        # Anyone can open an issue with this key. One by a stranger must not hide that there is none.
        matching = [i for i in issues if i["trusted"] and not i["is_pull"] and i["body"].startswith(key)]
        names = [f"#{i['number']}" + (" (closed)" if i["closed"] else "") for i in matching]
        issue = "issue " + ", ".join(names) if names else "no issue" if all_issues else "issue not checked"
        print(
            f"- #{alert['number']} {alert['severity']}: {alert['name']} in {alert['manifest']}, "
            f"{scope}, {'fixed in ' + alert['fix'] if alert['fix'] else 'no fixed version'}, "
            f"opened {alert['created'][:10]}, {issue}{mark_new(report, alert['created'])}"
        )
        note = merge_note(report, alert, matching, issues, all_issues)
        if note:
            print(f"  {note}")


def codeql(report):
    print("\nOpen CodeQL alerts")
    alerts, all_alerts = report.read(
        "CodeQL alerts", REPO + "code-scanning/alerts?tool_name=CodeQL&state=open&per_page=100", pick_codeql
    )
    if all_alerts and not alerts:
        print("None.")
    for alert in alerts:
        print(
            f"- #{alert['number']} {alert['severity']}: {alert['rule']} in {alert['path']}"
            f"{mark_new(report, alert['created'])}"
        )
        # Main has no open ones as a rule, so each deserves a look, and no pull request has to name it.
        print("  TO CHECK: still open on main")
    analyses, read = report.read(
        "CodeQL analyses",
        REPO + "code-scanning/analyses?tool_name=CodeQL&ref=refs/heads/main&per_page=1",
        lambda item: moment(item["created_at"]),
        first_page=True,
    )
    for last in analyses:
        old = f", OLDER THAN {CODEQL_MAX_AGE_DAYS} DAYS" if last < report.since(CODEQL_MAX_AGE_DAYS) else ""
        print(f"Last analysis of main: {last[:10]}{old}")
    if read and not analyses:
        print("Last analysis of main: NONE FOUND")


def private_findings(report):
    """Number and link only: neither the secret nor what an advisory is about belongs in a report."""
    print("\nOpen secret scanning alerts")
    secrets, all_secrets = report.read(
        "secret scanning alerts",
        REPO + "secret-scanning/alerts?state=open&hide_secret=true&per_page=100",
        lambda item: (number(item["number"]), text(item["html_url"]), moment(item["created_at"])),
    )
    if all_secrets and not secrets:
        print("None.")
    for name, link, created in secrets:
        print(f"- #{name} {link}{mark_new(report, created)}")

    print("\nDraft security advisories")
    drafts, all_drafts = report.read(
        "draft advisories",
        REPO + "security-advisories?state=draft&per_page=100",
        lambda item: (text(item["ghsa_id"]), text(item["html_url"]), moment(item["created_at"])),
    )
    if all_drafts and not drafts:
        # An empty list doesn't prove that there are none: GitHub may leave out what the token can't see.
        print("None visible to this token.")
    for name, link, created in drafts:
        print(f"- {name} {link}{mark_new(report, created)}")


def main():
    report = Report("Security check")
    dependabot(report)
    codeql(report)
    private_findings(report)
    print()
    report.finish()


if __name__ == "__main__":
    main()
