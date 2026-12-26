// Prints one version's CHANGELOG.md section, for the GitHub Release body (.github/workflows/release.yml).
//   node scripts/release-notes.ts 0.1.0
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { releaseNotes } from './release-lib.ts';

// A refusal from release-lib (malformed version, missing section) is a message, not a crash.
process.on('uncaughtException', (err) => {
  console.error(`release-notes: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

const version = process.argv[2];
if (!version) {
  console.error('usage: node scripts/release-notes.ts <version>');
  process.exit(2);
}
console.log(releaseNotes(readFileSync(join(import.meta.dirname, '..', 'CHANGELOG.md'), 'utf8'), version));
