import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ALWAYS_FULL_PATHS, type ListedTest, type Selection } from './ios-run-lib';
import { SCREENS, selectTests } from './ios-select-lib';

const PAGES = 'test/mobilewright/src/pageobjects';
const TESTS = 'test/mobilewright/tests';

/** A small app and suite. Each spec line that starts with "test(" is one test. */
const REPO: Record<string, string> = {
  [`${PAGES}/base.screen.ts`]: `
    export type TabName = 'Roll' | 'Stats';
    export class BaseScreen {
      goToTab(name: TabName) {}
      scrollTo(row: string) {}
    }`,
  [`${PAGES}/sessions.screen.ts`]: `
    import { BaseScreen } from './base.screen';
    import { RollScreen } from './roll.screen';
    import { StatsScreen } from './stats.screen';
    export class SessionsScreen extends BaseScreen {
      readonly newButton: Locator;
      constructor(screen: Screen) {
        super(screen);
        this.newButton = screen.getByRole('button', { name: 'New' });
      }
      fillName() {}
      createSession() { this.newButton.tap(); this.fillName(); }
      startSession() { this.createSession(); return new RollScreen(); }
      goToStats() { return new StatsScreen(); }
      openMenu() {}
    }`,
  [`${PAGES}/roll.screen.ts`]: `
    import { BaseScreen } from './base.screen';
    const FACES = 6;
    export class RollScreen extends BaseScreen {
      logRoll() { return FACES; }
      openMenu() {}
    }`,
  [`${PAGES}/stats.screen.ts`]: `
    import { BaseScreen } from './base.screen';
    export class StatsScreen extends BaseScreen {
      showChart() { this.scrollTo('chart'); }
    }`,
  'test/mobilewright/src/assertions/stats.assertions.ts': `
    import type { StatsScreen } from '../pageobjects/stats.screen';
    export function expectChart(stats: StatsScreen) { stats.showChart(); }`,
  'test/mobilewright/src/utils/dice.ts': `
    const SIDES = 6;
    export function total(left: number, right: number) { return left + right; }
    export function opposite(face: number) { return SIDES + 1 - face; }`,
  'test/mobilewright/src/fixtures/base.ts': `
    import { test as base } from '@mobilewright/test';
    export const test = base.extend({});`,
  'test/mobilewright/mobilewright.config.ts': 'export default {};',
  [`${TESTS}/data/rolls.json`]: '{}',
  [`${TESTS}/data/unused.json`]: '{}',
  [`${TESTS}/smoke.spec.ts`]: `
import { test } from '../src/fixtures/base';
test('smoke', { tag: ['@smoke', '@critical'] }, async () => {});
`,
  [`${TESTS}/sessions.spec.ts`]: `
import { test } from '../src/fixtures/base';
import { SessionsScreen } from '../src/pageobjects/sessions.screen';
import { total } from '../src/utils/dice';
import rolls from './data/rolls.json';
test.describe('sessions', () => {
  let sessions: SessionsScreen;
  test.beforeEach(async ({ screen }) => { sessions = new SessionsScreen(screen); });
  test('starts', async () => { const roll = sessions.startSession(); roll.logRoll(); });
  test('adds up', async () => { total(1, 2); });
  test('opens the menu', async () => { sessions.openMenu(); });
  test('visits every tab', async () => { sessions.goToTab('Stats'); });
});
`,
  [`${TESTS}/stats.spec.ts`]: `
import { test } from '../src/fixtures/base';
import { expectChart } from '../src/assertions/stats.assertions';
import { SessionsScreen } from '../src/pageobjects/sessions.screen';
test.describe('stats', () => {
  test.describe('with a chart', () => {
    test.beforeEach(async () => { expectChart(new SessionsScreen().goToStats()); });
    for (const side of [1, 2]) {
      test(\`chart \${side}\`, async () => {});
    }
  });
  test('no chart', async () => { new SessionsScreen().goToStats(); });
});
`,
  'src/app/_layout.tsx': `import '@/theme';`,
  'src/app/(tabs)/index.tsx': `export { default } from '@/screens/sessions';`,
  'src/app/(tabs)/roll.tsx': `export { default } from '@/screens/roll';`,
  'src/app/(tabs)/stats.tsx': `export { default } from '@/screens/stats';`,
  'src/app/api/recap+api.ts': `import { prompt } from '@/domain/prompt';`,
  'src/theme.ts': 'export const theme = {};',
  'src/screens/sessions/index.ts': `export { default } from './sessions';`,
  'src/screens/sessions/sessions.tsx': `const seed = () => import('@/db/seed');`,
  'src/screens/roll.tsx': `const die = require('../../assets/die.png'); import '../components/row'; import app from '../../app.json';`,
  'src/screens/stats.tsx': `import '@/components/chart';`,
  'src/screens/stats.test.tsx': `import './stats'; import '@/unused';`,
  'src/components/chart.tsx': `import { scale } from '@/domain/scale';`,
  'src/components/row.tsx': '',
  'src/domain/scale.ts': '',
  'src/domain/prompt.ts': '',
  'src/db/seed.ts': '',
  'src/unused.ts': '',
};

type Edits = Record<string, string | null>;

/** Stands in for Mobilewright's list: every line with a `test(` in the specs, and two tests for a ${side}. */
function listTests(files: ReadonlyMap<string, string>): ListedTest[] {
  return [...files]
    .filter(([path]) => path.endsWith('.spec.ts'))
    .flatMap(([path, text]) =>
      text.split('\n').flatMap((line, index) => {
        const match = /^(\s*(?:\w+\.)?)test\(\s*(?:(['"`])(.*?)\2)?/.exec(line);
        if (!match) return [];
        const place = `${path.replace('test/mobilewright/', '')}:${index + 1}`;
        const tags = line.includes("'@smoke'") ? ['@smoke'] : [];
        const title = match[3] ?? 'on the next line';
        const titles = title.includes('${side}')
          ? [1, 2].map((side) => title.replace('${side}', String(side)))
          : [title];
        return titles.map((name) => ({ place, column: match[1].length + 1, title: name, tags }));
      }),
    );
}

/** Selects for a commit that sets these files, or deletes those set to null. */
function select(edits: Edits, main: Record<string, string> = REPO, list = listTests): Selection {
  const files = new Map(Object.entries({ ...main, ...edits }).filter((e): e is [string, string] => e[1] !== null));
  const changes = Object.entries(edits).map(([path, text]) => ({ path, deleted: text === null }));
  return selectTests(changes, files, (path) => main[path] ?? null, list(files));
}

/** One edit in a file of REPO. */
function edit(path: string, from: string, to: string): Edits {
  if (!REPO[path].includes(from)) throw new Error(`no "${from}" in ${path}`);
  return { [path]: REPO[path].replace(from, () => to) };
}

/** The titles and reasons, without the smoke test. Throws for a full run. */
function picked(selection: Selection): Record<string, string> {
  if (selection.kind === 'full') throw new Error(`full: ${selection.reason}`);
  const [smoke, ...rest] = selection.tests.sort(
    (a, b) => Number(b.reason === '@smoke') - Number(a.reason === '@smoke'),
  );
  expect(smoke.title).toBe('smoke');
  return Object.fromEntries(rest.map(({ title, reason }) => [title, reason]));
}

const fullReason = (selection: Selection) => (selection.kind === 'full' ? selection.reason : 'not full');

/** Both tests that the loop in stats.spec.ts makes. */
const charts = (reason: string) => ({ 'chart 1': reason, 'chart 2': reason });

/** REPO with one more spec, whose only test has this body, after this code. */
const withTest = (body: string, code = '') => ({
  ...REPO,
  [`${TESTS}/more.spec.ts`]: `${code}\ntest('more', () => { ${body} });`,
});

describe('files that no UI test uses', () => {
  test('add only the smoke tests, each with its file and line', () => {
    const paths = [
      'README.md',
      'assets/README.md',
      'test/mobilewright/specs/roll.md',
      'docs/images/a.png',
      'harness/tests/a.py',
      'scripts/ios-run.ts',
      '.github/workflows/ui-tests.yml',
      '.githooks/pre-push',
      'test/wdio/package.json',
      'test/eval/lib/a.ts',
      'test/mobilewright/scripts/ci-run-ios.sh',
      'src/app/api/recap+api.ts',
      'src/testUtils/render.tsx',
      'src/screens/stats.test.tsx',
    ];
    const tests = [{ place: 'tests/smoke.spec.ts:3', title: 'smoke', reason: '@smoke' }];
    for (const path of paths) expect(select({ [path]: '// changed' })).toEqual({ kind: 'short', tests });
    expect(select({})).toEqual({ kind: 'short', tests });
  });
});

test('a smoke test is one that Mobilewright lists with the tag, however the code sets it', () => {
  const main = withTest('', `const TAG = '@' + 'smoke'; // Not a tag: '@smoke'`);
  const list = (files: ReadonlyMap<string, string>) =>
    listTests(files).map((test) => ({ ...test, tags: test.title === 'more' ? ['@smoke'] : [] }));
  const tests = [{ place: 'tests/more.spec.ts:2', title: 'more', reason: '@smoke' }];
  expect(select({ 'README.md': '' }, main, list)).toEqual({ kind: 'short', tests });
});

test('every test on the line of a selected one is selected too, because Mobilewright runs the whole line', () => {
  const smokeInLoop = (files: ReadonlyMap<string, string>) =>
    listTests(files).map((test) => (test.title === 'chart 1' ? { ...test, tags: ['@smoke'] } : test));
  expect(select({ 'README.md': '' }, REPO, smokeInLoop).tests).toEqual([
    { place: 'tests/smoke.spec.ts:3', title: 'smoke', reason: '@smoke' },
    { place: 'tests/stats.spec.ts:9', title: 'chart 1', reason: '@smoke' },
    { place: 'tests/stats.spec.ts:9', title: 'chart 2', reason: 'on the line of a selected test' },
  ]);

  const [user, other] = [`test('user', () => { s.openMenu(); }); `, `test('other', () => {});`];
  const main = { ...REPO, [`${TESTS}/line.spec.ts`]: user + other };
  const second = { place: 'tests/line.spec.ts:1', column: user.length + 1, title: 'other', tags: [] };
  const list = (files: ReadonlyMap<string, string>) => [...listTests(files), second];
  const changed = edit(`${PAGES}/sessions.screen.ts`, 'openMenu() {}', 'openMenu() { wait(); }');
  expect(picked(select(changed, main, list))).toEqual({
    'opens the menu': 'uses openMenu',
    user: 'uses openMenu',
    other: 'on the line of a selected test',
  });
});

describe('a changed spec or its data', () => {
  test('a spec adds all its tests, and a deleted one adds none', () => {
    const path = `${TESTS}/stats.spec.ts`;
    expect(picked(select(edit(path, 'no chart', 'none')))).toEqual({
      ...charts('its spec changed'),
      none: 'its spec changed',
    });
    expect(picked(select({ [path]: null }))).toEqual({});
  });

  test('a JSON file adds every test in the specs that import it', () => {
    const reason = 'its spec imports rolls.json';
    expect(picked(select({ [`${TESTS}/data/rolls.json`]: '[]' }))).toEqual({
      starts: reason,
      'adds up': reason,
      'opens the menu': reason,
      'visits every tab': reason,
    });
  });
});

describe('a changed helper', () => {
  const sessions = `${PAGES}/sessions.screen.ts`;

  test('a function adds the tests that use it, also through two other helpers', () => {
    expect(picked(select(edit(sessions, 'fillName() {}', 'fillName() { wait(); }')))).toEqual({
      starts: 'uses fillName',
    });
    const assertion = edit('test/mobilewright/src/assertions/stats.assertions.ts', 'stats.showChart();', '');
    expect(picked(select(assertion))).toEqual({ ...charts('uses expectChart') });
    const util = edit('test/mobilewright/src/utils/dice.ts', 'left + right', 'right + left');
    expect(picked(select(util))).toEqual({ 'adds up': 'uses total' });
  });

  test('a comment above a function counts as a change to it', () => {
    expect(picked(select(edit(sessions, 'fillName()', '/** New. */ fillName()')))).toEqual({ starts: 'uses fillName' });
  });

  test('a locator adds its users, whether its declaration or its value changed', () => {
    for (const [from, to] of [
      ["name: 'New'", "name: 'Add'"],
      ['newButton: Locator', 'newButton: Button'],
    ]) {
      expect(picked(select(edit(sessions, from, to)))).toEqual({ starts: 'uses newButton' });
    }
  });

  test('two helpers with the same name both count', () => {
    const roll = edit(`${PAGES}/roll.screen.ts`, 'openMenu() {}', 'openMenu() { wait(); }');
    expect(picked(select(roll))).toEqual({ 'opens the menu': 'uses openMenu' });
  });

  test('a function in the base screen adds only its users', () => {
    const scroll = edit(`${PAGES}/base.screen.ts`, 'scrollTo(row: string) {}', 'scrollTo(row: string) { wait(); }');
    expect(picked(select(scroll))).toEqual({ ...charts('uses scrollTo') });
  });

  test('a removed function adds the tests that still mention its name', () => {
    // Without RollScreen's own openMenu, a call lands on another one.
    expect(picked(select(edit(`${PAGES}/roll.screen.ts`, '\n      openMenu() {}', '')))).toEqual({
      'opens the menu': 'uses openMenu',
    });
  });

  test('a new function that nothing uses adds nothing', () => {
    expect(picked(select(edit(sessions, 'fillName() {}', 'fillName() {}\n\n      extra() {}')))).toEqual({});
  });

  test('any other code in a page object adds the tests that use its class', () => {
    const constant = edit(`${PAGES}/roll.screen.ts`, 'FACES = 6', 'FACES = 7');
    expect(picked(select(constant))).toEqual({ starts: expect.stringMatching(/^uses (FACES|RollScreen)$/) });
    const imports = edit(`${PAGES}/stats.screen.ts`, "'./base.screen'", "'./base.screen.ts'");
    const inConstructor = edit(
      `${PAGES}/stats.screen.ts`,
      'showChart()',
      'constructor() { super(); wait(); }\nshowChart()',
    );
    for (const change of [imports, inConstructor]) {
      expect(picked(select(change))).toEqual({ ...charts('uses StatsScreen'), 'no chart': 'uses StatsScreen' });
    }
  });

  test('functions in a new order count as other code', () => {
    const path = `${PAGES}/roll.screen.ts`;
    const moved = REPO[path]
      .replace('\n      openMenu() {}', '')
      .replace('logRoll()', 'openMenu() {}\n      logRoll()');
    expect(picked(select({ [path]: moved }))).toHaveProperty('starts');
  });

  test('any other code in an assertion or util adds the tests that use any function in the file', () => {
    const util = edit('test/mobilewright/src/utils/dice.ts', 'SIDES = 6', 'SIDES = 8');
    expect(picked(select(util))).toEqual({ 'adds up': 'uses total' });
  });

  test('code that picks a name at run time counts as using every name', () => {
    const changed = edit(sessions, 'fillName() {}', 'fillName() { wait(); }');
    const { [sessions]: text } = changed;
    for (const [body, code] of [
      [`sessions['fill' + 'Name']();`],
      ['sessions[`fill${what}`]();'],
      ['sessions[step.action]();'],
      ['sessions[action]();', `const action = 'fill' + 'Name';`],
      ['sessions[action]();', `let action = 'goToStats'; action = data.action;`],
      ['sessions[action]();', `import { action } from './data/steps';`],
      [`const { ['fill' + 'Name']: act } = sessions; act();`],
      ['for (const name in sessions) sessions[name]();'],
      ['Object.values(sessions)[0]();'],
      ['Reflect.get(sessions, action)();'],
    ]) {
      const main = { ...withTest(body, code), [`${TESTS}/data/steps.ts`]: 'export const action = data.action;' };
      expect(picked(select({ [sessions]: text }, main))).toEqual({ starts: 'uses fillName', more: 'uses fillName' });
    }
  });

  test('such code in a helper counts for the tests that use that helper', () => {
    const path = 'test/mobilewright/src/utils/run.ts';
    const main = { ...withTest('run(sessions, step);'), [path]: 'export function run(on, step) { on[step.name](); }' };
    const changed = edit(sessions, 'fillName() {}', 'fillName() { wait(); }');
    expect(picked(select(changed, main))).toEqual({ starts: 'uses fillName', more: 'uses fillName' });
  });

  test('a function called through a variable, or by a key that is plain text, is found by its name', () => {
    const changed = edit(sessions, 'openMenu() {}', 'openMenu() { wait(); }');
    for (const [body, code] of [
      ['const act = sessions.openMenu; act();'],
      [`sessions['openMenu']();`],
      ['sessions[action]();', `const action = 'openMenu';`],
    ]) {
      expect(picked(select(changed, withTest(body, code)))).toHaveProperty('more');
    }
    // Plain keys that don't name it, such as a list index, add nothing.
    expect(picked(select(changed, withTest(`rows[0][phase]();`, `const phase = 'empty';`)))).not.toHaveProperty('more');
  });

  test('a new helper file adds the tests that use what is in it', () => {
    const path = 'test/mobilewright/src/utils/dice.ts';
    const { [path]: added, ...main } = REPO;
    expect(picked(select({ [path]: added }, main))).toEqual({ 'adds up': 'uses total' });
  });
});

describe('a changed app file', () => {
  test('adds the tests that open the screens it ends up in, and those that call goToTab themselves', () => {
    const reason = 'opens StatsScreen';
    const users = { ...charts(reason), 'no chart': reason, 'visits every tab': reason };
    for (const path of ['src/domain/scale.ts', 'src/components/chart.tsx', 'src/screens/stats.tsx']) {
      expect(picked(select({ [path]: '// changed' }))).toEqual(users);
    }
    expect(picked(select(edit('src/app/(tabs)/stats.tsx', 'export', ' export')))).toEqual(users);
    expect(picked(select({ 'src/components/row.tsx': '// changed' }))).toEqual({
      starts: 'opens RollScreen',
      'visits every tab': 'opens RollScreen',
    });
  });

  test('adds the tests that open a tab through a helper, whatever it returns', () => {
    const page = `${PAGES}/sessions.screen.ts`;
    const change = { 'src/screens/stats.tsx': '// changed' };
    const adding = (helper: string) => ({
      ...withTest('sessions.outer();'),
      [page]: REPO[page].replace('openMenu() {}', `openMenu() {} outer() { this.inner(); } ${helper}`),
    });
    for (const helper of [
      `inner() { this.goToTab('Stats'); }`,
      'inner(tab: TabName) { this.goToTab(tab); }',
      'inner() { const go = this.goToTab; go(tab); }',
      `inner() { this['goToTab']('Stats'); }`,
    ]) {
      expect(picked(select(change, adding(helper)))).toHaveProperty('more', 'opens StatsScreen');
    }
    expect(picked(select(change, adding(`inner() { this.goToTab('Roll'); }`)))).not.toHaveProperty('more');
  });

  test('a file that only API routes import adds nothing', () => {
    expect(picked(select({ 'src/domain/prompt.ts': '// changed' }))).toEqual({});
  });
});

describe('the full suite', () => {
  test('every path that the hook always wants it for, a note in one of its folders included', () => {
    for (const pattern of ALWAYS_FULL_PATHS) {
      for (const path of pattern.endsWith('/**')
        ? ['a.ts', 'README.md'].map((n) => pattern.replace('**', n))
        : [pattern]) {
        expect([path, fullReason(select({ [path]: '' }))]).toEqual([
          path,
          `${path} changed, which can affect every test`,
        ]);
        expect([path, select({ [path]: null }).kind]).toEqual([path, 'full']);
      }
    }
  });

  test('lists every test with its place', () => {
    const selection = select({ 'app.json': '{}' });
    expect(selection.tests).toHaveLength(8);
    expect(selection.tests).toContainEqual({ place: 'tests/smoke.spec.ts:3', title: 'smoke' });
  });

  // Each of these hides which helpers a name stands for.
  test.each([
    `export * from './dice';`,
    `export { total } from './dice';`,
    `import { total } from './dice';\nexport { total };`,
    `export default 6;`,
    `SessionsScreen.prototype.openMenu = () => {};`,
  ])('a helper file with code that declares nothing: %s', (code) => {
    const path = 'test/mobilewright/src/utils/more.ts';
    const reason = "more.ts has code that can't be tied to a name";
    expect(fullReason(select({}, { ...REPO, [path]: code }))).toContain(reason);
    // Also when the change removes it, or it is in a file that the change doesn't touch.
    expect(fullReason(select({ [path]: 'export const a = 1;' }, { ...REPO, [path]: code }))).toContain(reason);
  });

  test('a helper file that declares nothing at all', () => {
    const path = 'test/mobilewright/src/utils/more.ts';
    expect(fullReason(select({ [path]: `import './dice';` }))).toContain('declares nothing to look for');
  });

  test('a helper that code among the specs uses', () => {
    const main = { ...REPO, [`${TESTS}/setup.ts`]: 'export const open = (s) => s.openMenu();' };
    const changed = edit(`${PAGES}/sessions.screen.ts`, 'openMenu() {}', 'openMenu() { wait(); }');
    expect(fullReason(select(changed, main))).toContain('every test can use openMenu');
  });

  test('a spec or helper with an import it cannot follow', () => {
    for (const [code, reason] of [
      [`import { readFileSync } from 'node:fs';`, "imports node:fs, which this script doesn't know"],
      [`import data from './data/gone.json';`, "can't be followed"],
      ['const data = await import(name);', "has an import that can't be followed"],
      ['const data = require(`./${name}`);', "has an import that can't be followed"],
    ]) {
      expect(fullReason(select({}, withTest('', code)))).toContain(reason);
    }
  });

  test.each<[string, Edits, string]>([
    ['app.json', { 'app.json': '{}' }, 'app.json changed'],
    ['the root lockfile', { 'package-lock.json': '{}' }, 'package-lock.json changed'],
    ['a UI test package', { 'test/mobilewright/package.json': '{}' }, 'package.json changed'],
    ['the config', { 'test/mobilewright/mobilewright.config.ts': '' }, 'mobilewright.config.ts changed'],
    ['a patch', { 'test/mobilewright/patches/a.patch': '' }, 'a.patch changed'],
    ['a fixture', { 'test/mobilewright/src/fixtures/base.ts': '' }, 'base.ts changed'],
    ['the platform file', { 'test/mobilewright/src/platform.ts': '' }, 'platform.ts changed'],
    ['a file it does not know', { 'metro.config.js': '' }, 'metro.config.js changed'],
    ['an image', { 'assets/die.png': '' }, 'die.png changed'],
    ['a test helper among the specs', { [`${TESTS}/helper.ts`]: '' }, 'helper.ts changed'],
    ['JSON data that no spec imports', { [`${TESTS}/data/unused.json`]: '[]' }, "isn't imported by specs alone"],
    ['other code in the base screen', edit(`${PAGES}/base.screen.ts`, "'Roll' |", ''), 'every screen uses it'],
    ['the start screen', { 'src/screens/sessions/sessions.tsx': '' }, 'every test starts on'],
    ['a file it loads with import()', { 'src/db/seed.ts': '//' }, 'every test starts on'],
    ['a layout route', { 'src/app/_layout.tsx': '' }, 'can affect every test'],
    ['a file that a layout imports', { 'src/theme.ts': '' }, 'every screen uses src/app/_layout.tsx'],
    ['a new route', { 'src/app/help.tsx': '' }, 'src/app/help.tsx has no screen class'],
    ['a unit test in src/app/', { 'src/app/roll.test.tsx': '' }, 'src/app/roll.test.tsx has no screen class'],
    ['an app file that no screen imports', { 'src/unused.ts': '//' }, 'no screen imports it'],
    ['an import that leads nowhere', { 'src/components/row.tsx': `import './gone';` }, "can't be followed"],
    ['a deleted app file', { 'src/unused.ts': null }, 'was deleted'],
    ['a deleted helper', { 'test/mobilewright/src/utils/dice.ts': null }, "can't be followed"],
  ])('%s', (_, edits, reason) => {
    expect(fullReason(select(edits))).toContain(reason);
  });

  test('a route whose screen class is gone', () => {
    const main = { ...REPO, [`${PAGES}/stats.screen.ts`]: 'export class Renamed {}' };
    expect(fullReason(select({ 'src/screens/stats.tsx': '//' }, main))).toContain('no screen class to look for');
  });

  test('one such file is enough, whatever else changed', () => {
    expect(select({ 'README.md': '', 'app.json': '{}', 'src/domain/scale.ts': '//' }).kind).toBe('full');
  });

  test('a change that touches every test', () => {
    const { [`${TESTS}/smoke.spec.ts`]: smoke, [`${TESTS}/stats.spec.ts`]: stats, ...rest } = REPO;
    const main = { ...rest, [`${TESTS}/smoke.spec.ts`]: smoke };
    expect(fullReason(select({ [`${TESTS}/sessions.spec.ts`]: rest[`${TESTS}/sessions.spec.ts`] }, main))).toBe(
      'the change touches every test',
    );
  });

  test('a changed helper that the fixtures use', () => {
    const fixtures = 'test/mobilewright/src/fixtures/base.ts';
    const main = { ...REPO, [fixtures]: `import { total } from '../utils/dice'; total(1, 2);` };
    const util = edit('test/mobilewright/src/utils/dice.ts', 'left + right', 'right + left');
    expect(fullReason(select(util, main))).toContain('through the fixtures');
  });

  test.each([
    `test.skip('x', () => {});`,
    `it('x', () => {});`,
    `fixtures.test('x', () => {});`,
    `test.extend({})('x', () => {});`,
    `[1].forEach((n) => define(n));`,
  ])('a listed test in a form it does not know, next to an ordinary one: %s', (code) => {
    const path = `${TESTS}/odd.spec.ts`;
    const main = { ...REPO, [path]: `test('known', () => {});\n${code}` };
    // Mobilewright gives the place of the call, whatever its form.
    const column = code.startsWith('fixtures') ? 10 : 1;
    const odd = { place: 'tests/odd.spec.ts:2', column, title: 'x', tags: [] };
    const list = (files: ReadonlyMap<string, string>) => [
      ...listTests(files).filter((t) => t.place !== odd.place),
      odd,
    ];
    expect(fullReason(select({}, main, list))).toBe("tests/odd.spec.ts:2 is a test in a form this script doesn't know");
  });

  test('a test in the code that is not listed, or a listed one outside the specs', () => {
    const none = (files: ReadonlyMap<string, string>) => listTests(files).filter((t) => t.title !== 'no chart');
    expect(fullReason(select({}, REPO, none))).toContain("stats.spec.ts has a test that Mobilewright doesn't list");
    const outside = { place: 'tests/odd.test.ts:1', column: 1, title: 'x', tags: [] };
    const more = (files: ReadonlyMap<string, string>) => [...listTests(files), outside];
    expect(fullReason(select({}, REPO, more))).toContain('lists a test outside the specs');
  });

  test('no @smoke test at all', () => {
    const { [`${TESTS}/smoke.spec.ts`]: smoke, ...main } = REPO;
    expect(fullReason(select({}, main))).toBe('no test is tagged @smoke');
  });

  test('a renamed import or export, which hides the name', () => {
    for (const code of [
      `import { SessionsScreen as S } from '../src/pageobjects/sessions.screen';`,
      `import S from '../src/pageobjects/sessions.screen';`,
      `const a = 1; export { a as b };`,
    ]) {
      const main = { ...REPO, [`${TESTS}/odd.spec.ts`]: `${code}\ntest('x', () => {});` };
      expect(fullReason(select({}, main))).toContain('odd.spec.ts renames an import or export');
    }
  });
});

describe('the real app and suite', () => {
  const root = join(__dirname, '..');
  const files = new Map(
    ['src', 'test/mobilewright/src', 'test/mobilewright/tests'].flatMap((folder) =>
      readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
        .filter((name) => /\.(tsx?|json)$/.test(name))
        .map((name): [string, string] => [`${folder}/${name}`, readFileSync(join(root, folder, name), 'utf8')]),
    ),
  );
  // Prettier puts each `test(` on a line of its own or with its title. The tags come from Mobilewright, so any will do.
  const inventory = listTests(files).map((test, index) => ({ ...test, tags: index === 0 ? ['@smoke'] : [] }));
  const change = (path: string) => selectTests([{ path, deleted: false }], files, () => null, inventory);

  test('every spec and helper has a form it knows, so a docs change needs only the smoke tests', () => {
    expect(inventory.length).toBeGreaterThan(30);
    expect(change('README.md')).toMatchObject({ kind: 'short', tests: [{ reason: '@smoke' }] });
  });

  test('every route is mapped to a screen class that exists, or is a layout or an API route', () => {
    const routes = [...files.keys()].filter((path) => path.startsWith('src/app/'));
    const screens = routes.filter((path) => !path.startsWith('src/app/api/') && !path.endsWith('/_layout.tsx'));
    expect(screens.sort()).toEqual(Object.keys(SCREENS).sort());
    const pages = [...files].filter(([path]) => path.startsWith(PAGES)).map(([, text]) => text);
    for (const { screen } of Object.values(SCREENS)) {
      expect(pages.filter((text) => text.includes(`export class ${screen} `))).toHaveLength(1);
    }
    const tabs = Object.values(SCREENS).flatMap(({ tab }) => (tab ? [`'${tab}'`] : []));
    expect(files.get(`${PAGES}/base.screen.ts`)).toContain(`export type TabName = ${tabs.join(' | ')};`);
  });

  test('every import in the app can be followed', () => {
    expect(change('src/screens/stats.tsx').kind).toBe('short');
  });
});
