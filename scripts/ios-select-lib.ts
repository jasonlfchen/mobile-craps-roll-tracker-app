// Picks the UI tests that a change touches, for scripts/ios-run.ts: the @smoke tests and every test that
// uses changed code. When it can't narrow a change, it asks for the full suite and says why. No I/O, so it
// is unit-tested in scripts/ios-select-lib.test.ts. Plain, erasable TypeScript only: Node runs this file
// directly (type stripping), with no build step.
//
// Mobilewright says which tests there are and how they are tagged. This script only finds the code of each
// one, and matches it by name: a test uses a function if it mentions its name, or the name of another
// helper that does. Two helpers with the same name both count, and code that picks a name at run time
// counts as using every name. So this can pick too many tests, but should never pick too few.
import { posix } from 'node:path';

import ts from 'typescript';

import { fullSuite, isAlwaysFull, type ListedTest, type SelectedTest, type Selection } from './ios-run-lib.ts';

export interface ChangedFile {
  path: string;
  deleted: boolean;
}

/** The text of every tracked .ts, .tsx and .json file in src/ and test/mobilewright/, by repo path. */
export type Files = ReadonlyMap<string, string>;

const SUITE = 'test/mobilewright/';
const BASE_SCREEN = `${SUITE}src/pageobjects/base.screen.ts`;
const HELPER = /^test\/mobilewright\/src\/(pageobjects|assertions|utils)\/.+\.ts$/;
const SPEC = /^test\/mobilewright\/tests\/.+\.spec\.ts$/;
const DATA = /^test\/mobilewright\/tests\/data\/.+\.json$/;

/** Not in src/app/, where Expo Router makes every file a screen. */
const UNIT_TEST = /^src\/(?!app\/).+\.test\.tsx?$/;
/** Files that no local UI run uses. */
const UNUSED = [
  /^(docs|harness|scripts|\.github|\.githooks|test\/wdio|test\/eval|test\/mobilewright\/scripts)\//,
  /^src\/(testUtils|app\/api)\//,
  UNIT_TEST,
];

/** The screen class for each route, and the name that goToTab takes. A Jest test fails if one is missing. */
export const SCREENS: Readonly<Record<string, { screen: string; tab?: string }>> = {
  'src/app/(tabs)/index.tsx': { screen: 'SessionsScreen', tab: 'Sessions' },
  'src/app/(tabs)/roll.tsx': { screen: 'RollScreen', tab: 'Roll' },
  'src/app/(tabs)/stats.tsx': { screen: 'StatsScreen', tab: 'Stats' },
  'src/app/(tabs)/betting.tsx': { screen: 'BettingScreen', tab: 'Betting' },
  'src/app/(tabs)/dice-coach.tsx': { screen: 'DiceCoachScreen', tab: 'Dice Coach' },
  'src/app/new-session.tsx': { screen: 'NewSessionScreen' },
};
/** Every test starts on this one. */
const START_ROUTE = 'src/app/(tabs)/index.tsx';

/** The packages that specs and helpers may import. Another one could read a file or call code by name. */
const PACKAGES = ['mobilewright', '@mobilewright/test'];

// --- Reading code ---

function parse(path: string, text: string): ts.SourceFile {
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
}

/** Calls `visit` for `node` and everything below it. Returning false skips what is below. */
function walk(node: ts.Node, visit: (node: ts.Node) => boolean | void): void {
  if (visit(node) !== false) ts.forEachChild(node, (child) => walk(child, visit));
}

/** Stands for every name: code that picks one at run time, such as `sessions[action]()`, may use any. */
const ANY_NAME = '*';
/** Built-ins that can read a member without its name in the code. */
const REFLECTION = ['Object', 'Reflect', 'Proxy', 'Function', 'eval'];

/** Whether the code shows what a key is: a string, a number, or a constant that is always one in this file. */
function isPlainKey(key: ts.Expression): boolean {
  if (ts.isStringLiteralLike(key) || ts.isNumericLiteral(key)) return true;
  if (!ts.isIdentifier(key)) return false;
  const values: boolean[] = [];
  walk(key.getSourceFile(), (node) => {
    const declares = ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isBindingElement(node);
    if (!declares || node.name.getText() !== key.text) return;
    const isConst = ts.isVariableDeclaration(node) && (node.parent.flags & ts.NodeFlags.Const) !== 0;
    const value = node.initializer;
    values.push(isConst && value !== undefined && (ts.isStringLiteralLike(value) || ts.isNumericLiteral(value)));
  });
  return values.length > 0 && values.every(Boolean);
}

function picksNameAtRunTime(node: ts.Node): boolean {
  if (ts.isIdentifier(node)) return REFLECTION.includes(node.text);
  if (ts.isElementAccessExpression(node)) return !isPlainKey(node.argumentExpression);
  return ts.isComputedPropertyName(node) && !isPlainKey(node.expression);
}

const ANY_TAB = 'tab:*';

/** "tab:Stats" for `goToTab('Stats')`, ANY_TAB for another use of goToTab, and null for any other code. */
function tabOpenedBy(node: ts.Node): string | null {
  const isName = ts.isIdentifier(node) || ts.isStringLiteralLike(node);
  if (!isName || node.text !== 'goToTab' || ts.isMethodDeclaration(node.parent)) return null;
  const call = node.parent.parent;
  const [tab] = ts.isCallExpression(call) && call.expression === node.parent ? call.arguments : [];
  return tab && ts.isStringLiteralLike(tab) ? `tab:${tab.text}` : ANY_TAB;
}

/**
 * Every name and string in the code, plus the tabs it opens and ANY_NAME where they apply. Leaves out import
 * statements and the nodes that `skip` picks.
 */
function namesIn(code: ts.Node, skip: (node: ts.Node) => boolean = () => false): Set<string> {
  const names = new Set<string>();
  walk(code, (node) => {
    if (ts.isImportDeclaration(node) || skip(node)) return false;
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isStringLiteralLike(node)) names.add(node.text);
    if (picksNameAtRunTime(node)) names.add(ANY_NAME);
    const tab = tabOpenedBy(node);
    if (tab) names.add(tab);
  });
  return names;
}

const isLocal = (specifier: string) => /^(@\/|\.\.?(\/|$))/.test(specifier);

/** A change to these means the full suite, whatever imports them. */
const ALWAYS_FULL_IMPORT = /^(assets\/|app\.json$)/;

/** Every file in `files` that this one imports or requires. Throws if it can't tell which. */
function importsOf(path: string, files: Files): string[] {
  const imports: string[] = [];
  walk(parse(path, files.get(path) ?? ''), (node) => {
    const loads = ts.isCallExpression(node) && ['import', 'require'].includes(node.expression.getText());
    if (loads && !(node.arguments[0] && ts.isStringLiteralLike(node.arguments[0]))) {
      throw new Error(`${path} has an import that can't be followed: ${node.getText()}`);
    }
    if (!ts.isStringLiteralLike(node) || !isLocal(node.text)) return;
    const target = node.text.startsWith('@/')
      ? `src/${node.text.slice(2)}`
      : posix.join(posix.dirname(path), node.text);
    const found = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((end) => target + end).find((f) => files.has(f));
    if (found) imports.push(found);
    else if (!ALWAYS_FULL_IMPORT.test(target)) throw new Error(`${path} imports ${node.text}, which can't be followed`);
  });
  return imports;
}

/** Throws if the file renames a helper on import or export, because code is matched by name. */
function checkNoRenames(source: ts.SourceFile): void {
  walk(source, (node) => {
    const renamed = (ts.isImportSpecifier(node) || ts.isExportSpecifier(node)) && node.propertyName;
    const isDefault = ts.isImportClause(node) && node.name;
    if (!renamed && !isDefault) return;
    const from = ts.findAncestor(node, (n) => ts.isImportDeclaration(n) || ts.isExportDeclaration(n))?.moduleSpecifier;
    const specifier = from && ts.isStringLiteral(from) ? from.text : './';
    if (isLocal(specifier) && !specifier.endsWith('.json')) {
      throw new Error(`${source.fileName} renames an import or export, which can't be followed`);
    }
  });
}

/** Throws if a spec or helper imports another package. */
function checkPackages(source: ts.SourceFile): void {
  for (const { moduleSpecifier: from } of source.statements.filter(ts.isImportDeclaration)) {
    if (ts.isStringLiteral(from) && !isLocal(from.text) && !PACKAGES.includes(from.text)) {
      throw new Error(`${source.fileName} imports ${from.text}, which this script doesn't know`);
    }
  }
}

// --- Helpers: page objects, assertions and utils ---

/** A piece of a helper file that can change on its own. */
interface Part {
  name: string;
  node: ts.Node;
}

/** The field that a constructor line such as `this.title = …` sets. */
function fieldSetBy(line: ts.Statement): string | null {
  if (!ts.isExpressionStatement(line) || !ts.isBinaryExpression(line.expression)) return null;
  const { left, operatorToken } = line.expression;
  const isField = ts.isPropertyAccessExpression(left) && left.expression.kind === ts.SyntaxKind.ThisKeyword;
  return isField && operatorToken.kind === ts.SyntaxKind.EqualsToken ? left.name.text : null;
}

/** The functions, the class members and the constructor lines that set a field, in order. */
function partsOf(source: ts.SourceFile): Part[] {
  return source.statements.flatMap((statement): Part[] => {
    if (ts.isFunctionDeclaration(statement) && statement.name) return [{ name: statement.name.text, node: statement }];
    if (!ts.isClassDeclaration(statement)) return [];
    return statement.members.flatMap((member): Part[] => {
      if (ts.isConstructorDeclaration(member)) {
        return (member.body?.statements ?? []).flatMap((line) => {
          const name = fieldSetBy(line);
          return name ? [{ name, node: line }] : [];
        });
      }
      const { name } = member;
      return name && (ts.isIdentifier(name) || ts.isPrivateIdentifier(name)) ? [{ name: name.text, node: member }] : [];
    });
  });
}

/** The names that a top-level statement declares: a class, function, constant or type. */
function declaredBy(statement: ts.Statement): string[] {
  const names = ts.isVariableStatement(statement)
    ? statement.declarationList.declarations.map((declaration) => declaration.name)
    : [ts.getNameOfDeclaration(statement as ts.Node as ts.Declaration)];
  return names.flatMap((name) => (name ? [...namesIn(name)] : []));
}

const allDeclared = (source: ts.SourceFile) => source.statements.flatMap(declaredBy);

/** Throws if a statement declares nothing: a re-export, or code that runs on import, can't be tied to a name. */
function checkDeclares(source: ts.SourceFile): void {
  const other = source.statements.find((s) => !ts.isImportDeclaration(s) && declaredBy(s).length === 0);
  if (other) throw new Error(`${source.fileName} has code that can't be tied to a name: ${other.getText()}`);
}

/** A name in a helper file, and every name its code mentions. */
interface Helper {
  name: string;
  mentions: Set<string>;
}

function helpersIn(source: ts.SourceFile): Helper[] {
  const parts = partsOf(source);
  const isPart = (node: ts.Node) => parts.some((part) => part.node === node);
  return [
    ...parts.map(({ name, node }) => ({ name, mentions: namesIn(node) })),
    // What is left of each statement, such as a constant or the other lines of a constructor.
    ...source.statements.flatMap((statement) => {
      const mentions = namesIn(statement, isPart);
      return declaredBy(statement).map((name) => ({ name, mentions }));
    }),
  ];
}

/** The parts that differ between two versions of a helper file, and whether anything outside them does. */
function compareHelper(path: string, before: string, after: string): { parts: string[]; rest: boolean } {
  const versions = [before, after].map((text) => {
    const parts = partsOf(parse(path, text));
    const code = new Map<string, string>();
    // A part's full text starts with the comments above it. A field has two: its declaration and its value.
    for (const { name, node } of parts) code.set(name, `${code.get(name) ?? ''}\0${node.getFullText().trim()}`);
    return { text, parts, code };
  });
  const [old, now] = versions;
  const names = [...new Set([...old.code.keys(), ...now.code.keys()])];

  // The file without its parts. Those in both versions leave their name behind, so a new order shows.
  const [oldRest, newRest] = versions.map(({ text, parts }) => {
    let rest = '';
    let end = 0;
    for (const { name, node } of parts) {
      rest += text.slice(end, node.getFullStart()) + (old.code.has(name) && now.code.has(name) ? `\0${name}\0` : '');
      end = node.getEnd();
    }
    return rest + text.slice(end);
  });
  return { parts: names.filter((name) => old.code.get(name) !== now.code.get(name)), rest: oldRest !== newRest };
}

// --- Tests ---

interface UiTest extends ListedTest {
  /** The repo path of its spec. */
  path: string;
  /** Every name in the test and in the code it shares with others, such as a beforeEach. */
  mentions: Set<string>;
}

/** Finds the code of each listed test in a spec. Throws if the tests in the code aren't exactly the listed ones. */
function testsIn(source: ts.SourceFile, inventory: ListedTest[]): UiTest[] {
  const path = source.fileName;
  const calls: ts.CallExpression[] = [];
  const groups: ts.CallExpression[] = [];
  walk(source, (node) => {
    if (!ts.isCallExpression(node)) return;
    if (node.expression.getText() === 'test') calls.push(node);
    if (node.expression.getText() === 'test.describe') groups.push(node);
  });

  const isAt = (call: ts.CallExpression, { place, column }: ListedTest) => {
    const start = source.getLineAndCharacterOfPosition(call.getStart());
    return place === `${path.slice(SUITE.length)}:${start.line + 1}` && column === start.character + 1;
  };
  const listed = inventory.filter(({ place }) => `${SUITE}${place}`.startsWith(`${path}:`));
  if (!calls.every((call) => listed.some((test) => isAt(call, test)))) {
    throw new Error(`${path} has a test that Mobilewright doesn't list`);
  }
  return listed.map((test) => {
    const code = calls.find((call) => isAt(call, test));
    if (!code) throw new Error(`${test.place} is a test in a form this script doesn't know`);
    // Everything in the file counts for this test, except the other tests and the groups it isn't in.
    const isOther = (node: ts.Node) =>
      [...calls, ...groups].some((call) => call === node) && !(node.pos <= code.pos && code.end <= node.end);
    return { ...test, path, mentions: namesIn(source, isOther) };
  });
}

// --- Choosing ---

interface Suite {
  files: Files;
  tests: UiTest[];
  helpers: Helper[];
  /** Every name in the fixtures and any other code that isn't a spec or helper. All tests may use it. */
  shared: Set<string>;
}

function readSuite(files: Files, inventory: ListedTest[]): Suite {
  const read = (wanted: (path: string) => boolean) =>
    [...files.keys()]
      .filter(wanted)
      .sort()
      .map((path) => {
        const source = parse(path, files.get(path)!);
        checkNoRenames(source);
        importsOf(path, files); // Throws if one can't be followed.
        return source;
      });
  const specs = read((path) => SPEC.test(path));
  const helpers = read((path) => HELPER.test(path));
  const shared = read(
    (path) => /^test\/mobilewright\/(src|tests)\/.+\.ts$/.test(path) && !SPEC.test(path) && !HELPER.test(path),
  );
  [...specs, ...helpers].forEach(checkPackages);
  helpers.forEach(checkDeclares);

  const tests = specs.flatMap((source) => testsIn(source, inventory));
  if (tests.length !== inventory.length) throw new Error('Mobilewright lists a test outside the specs');
  return {
    files,
    tests,
    helpers: helpers.flatMap(helpersIn),
    shared: new Set(shared.flatMap((source) => [...namesIn(source)])),
  };
}

/** The tests that use one of these names, directly or through other helpers. Throws if a fixture does. */
function usersOf(wanted: string[], { tests, helpers, shared }: Suite): UiTest[] {
  const names = new Set([...wanted, ANY_NAME]);
  const usesOne = (mentions: Set<string>) => [...names].some((n) => mentions.has(n));
  let size: number;
  do {
    size = names.size;
    for (const helper of helpers) if (usesOne(helper.mentions)) names.add(helper.name);
  } while (names.size > size);
  if (usesOne(shared)) throw new Error(`every test can use ${wanted[0]}, through the fixtures`);
  return tests.filter((test) => usesOne(test.mentions));
}

/** Tests to add, with the reason to show for them. */
interface Touched {
  tests: UiTest[];
  reason: string;
}

function touchedByHelper(path: string, suite: Suite, before: string): Touched[] {
  const after = suite.files.get(path)!;
  const { parts, rest } = compareHelper(path, before, after);
  if (rest && path === BASE_SCREEN) throw new Error(`${path} changed outside its functions, and every screen uses it`);
  const versions = [before, after].map((text) => parse(path, text));
  versions.forEach(checkDeclares);
  const names = new Set([...parts, ...(rest ? versions.flatMap(allDeclared) : [])]);
  if (names.size === 0) throw new Error(`${path} changed, and it declares nothing to look for`);
  return [...names].map((name) => ({ tests: usersOf([name], suite), reason: `uses ${name}` }));
}

function touchedByData(path: string, { files, tests }: Suite): Touched[] {
  const users = [...files.keys()].filter((file) => file.startsWith(SUITE) && file.endsWith('.ts'));
  const importers = users.filter((file) => importsOf(file, files).includes(path));
  if (importers.length === 0 || !importers.every((file) => SPEC.test(file))) {
    throw new Error(`${path} changed, and it isn't imported by specs alone`);
  }
  const reason = `its spec imports ${posix.basename(path)}`;
  return [{ tests: tests.filter((test) => importers.includes(test.path)), reason }];
}

/** The files in src/app/ that import this app file, directly or through others. Itself, if it is one. */
function routesUsing(path: string, files: Files): string[] {
  const app = [...files.keys()].filter((f) => /^src\/.+\.tsx?$/.test(f) && !UNIT_TEST.test(f));
  const imports = new Map(app.map((file) => [file, importsOf(file, files)]));
  const found = new Set([path]);
  // A Set also visits what is added while it is read.
  for (const file of found) for (const user of app) if (imports.get(user)!.includes(file)) found.add(user);
  return [...found].filter((file) => file.startsWith('src/app/'));
}

function touchedByApp(path: string, suite: Suite): Touched[] {
  const routes = routesUsing(path, suite.files);
  if (routes.length === 0) throw new Error(`${path} changed, and no screen imports it`);
  return routes
    .filter((route) => !route.startsWith('src/app/api/'))
    .map((route) => {
      if (route === START_ROUTE) throw new Error(`${path} changed, and every test starts on the Sessions screen`);
      if (route.endsWith('/_layout.tsx')) throw new Error(`${path} changed, and every screen uses ${route}`);
      const { screen, tab } = SCREENS[route] ?? {};
      if (!screen || !suite.helpers.some((helper) => helper.name === screen)) {
        throw new Error(`${path} changed, and ${route} has no screen class to look for`);
      }
      // A test that calls goToTab itself can open a tab without its screen class, so it counts for every tab.
      const byTab = tab ? suite.tests.filter((test) => test.mentions.has('goToTab')) : [];
      const names = tab ? [screen, `tab:${tab}`, ANY_TAB] : [screen];
      return { tests: [...usersOf(names, suite), ...byTab], reason: `opens ${screen}` };
    });
}

function touchedBy({ path, deleted }: ChangedFile, suite: Suite, onMain: (path: string) => string | null): Touched[] {
  if (isAlwaysFull(path)) throw new Error(`${path} changed, which can affect every test`);
  if (path.endsWith('.md') || (deleted && SPEC.test(path))) return [];
  if (deleted) throw new Error(`${path} was deleted`);
  if (UNUSED.some((pattern) => pattern.test(path))) return [];
  if (suite.files.has(path)) {
    if (SPEC.test(path))
      return [{ tests: suite.tests.filter((test) => test.path === path), reason: 'its spec changed' }];
    if (DATA.test(path)) return touchedByData(path, suite);
    if (HELPER.test(path)) return touchedByHelper(path, suite, onMain(path) ?? '');
    if (path.startsWith('src/')) return touchedByApp(path, suite);
  }
  throw new Error(`${path} changed, which can affect every test`);
}

/**
 * The tests a change needs. `onMain` gives a file's text before the change, or null for a new file, and
 * `inventory` is every test as Mobilewright lists it. Anything this can't read or place means the full suite,
 * never fewer tests.
 */
export function selectTests(
  changes: ChangedFile[],
  files: Files,
  onMain: (path: string) => string | null,
  inventory: ListedTest[],
): Selection {
  try {
    const suite = readSuite(files, inventory);
    const smoke = suite.tests.filter((test) => test.tags.includes('@smoke'));
    if (smoke.length === 0) throw new Error('no test is tagged @smoke');
    const touched = [{ tests: smoke, reason: '@smoke' }, ...changes.flatMap((c) => touchedBy(c, suite, onMain))];

    const selected = suite.tests.flatMap((test): SelectedTest[] => {
      const first = touched.find(({ tests }) => tests.includes(test));
      // Mobilewright picks a line, so every test on it runs.
      const sharesLine = touched.some(({ tests }) => tests.some(({ place }) => place === test.place));
      const reason = first?.reason ?? (sharesLine ? 'on the line of a selected test' : null);
      return reason ? [{ place: test.place, title: test.title, reason }] : [];
    });
    if (selected.length === suite.tests.length) throw new Error('the change touches every test');
    return { kind: 'short', tests: selected };
  } catch (err) {
    return fullSuite(err instanceof Error ? err.message : String(err), inventory);
  }
}
