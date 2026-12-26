#!/usr/bin/env node
// Fails when the app's production dependencies have a high or critical npm advisory that is not in
// scripts/audit-allowlist.json. Dev dependencies (Jest, ESLint, the test packages) are left out:
// they never ship in the app. Run from the repo root: node scripts/audit-gate.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const FAIL_SEVERITIES = new Set(['high', 'critical']);

const allowlist = JSON.parse(readFileSync(new URL('./audit-allowlist.json', import.meta.url), 'utf8'));
const allowed = new Map(allowlist.advisories.map((a) => [a.id, a]));

let raw;
try {
  raw = execFileSync('npm', ['audit', '--omit=dev', '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
} catch (err) {
  // npm audit exits non-zero when it finds anything; the JSON is still on stdout.
  raw = err.stdout;
}
let report;
try {
  report = JSON.parse(raw);
} catch {
  console.error('npm audit did not return JSON (is the registry reachable?):');
  console.error(String(raw).slice(0, 2000));
  process.exit(2);
}
if (report.error) {
  console.error(`npm audit failed: ${report.error.summary ?? JSON.stringify(report.error)}`);
  process.exit(2);
}

// Each advisory, once, with the packages it reaches.
const advisories = new Map();
for (const [pkg, vuln] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of vuln.via) {
    if (typeof via !== 'object' || !FAIL_SEVERITIES.has(via.severity)) continue;
    const id = String(via.url ?? via.source)
      .split('/')
      .pop();
    const entry = advisories.get(id) ?? {
      id,
      severity: via.severity,
      title: via.title,
      url: via.url,
      packages: new Set(),
    };
    entry.packages.add(pkg);
    advisories.set(id, entry);
  }
}

const blocked = [...advisories.values()].filter((a) => !allowed.has(a.id));
const allowedFound = [...advisories.values()].filter((a) => allowed.has(a.id));
const stale = [...allowed.keys()].filter((id) => !advisories.has(id));

for (const a of allowedFound) {
  console.log(`allowed  ${a.severity} ${a.id} (${[...a.packages].join(', ')}): ${allowed.get(a.id).reason}`);
}
for (const id of stale) {
  console.log(`note     ${id} is in audit-allowlist.json but no longer reported; remove it.`);
}
if (blocked.length > 0) {
  for (const a of blocked) {
    console.error(`BLOCKED  ${a.severity} ${a.id} in ${[...a.packages].join(', ')}: ${a.title} ${a.url ?? ''}`);
  }
  console.error(
    `\n${blocked.length} high or critical advisory(ies) in production dependencies. Update the package, or, if the app` +
      " is not affected, add it to scripts/audit-allowlist.json with the reason (and the owner's OK).",
  );
  process.exit(1);
}
const counts = report.metadata?.vulnerabilities ?? {};
console.log(
  `audit gate passed: no unlisted high or critical advisories (production: ${counts.critical ?? 0} critical, ` +
    `${counts.high ?? 0} high, ${counts.moderate ?? 0} moderate, ${counts.low ?? 0} low).`,
);
