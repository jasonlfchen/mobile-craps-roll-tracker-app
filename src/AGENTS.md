# App source and Jest tests

Applies to everything in `src/`, and to every test that `npm test` runs, those in `test/eval/lib/` and
`scripts/` included, whether you plan, write or review it. The root `AGENTS.md` applies too: it has the
Definition of done, the rules for changes to `main` and the path of the shared test helpers. Don't write
that folder's name in this file: a merge check searches `src/` for it.

## Structure

- Expo Router handles all navigation: https://docs.expo.dev/router/introduction.md. Import `Link`,
  `router` and `useLocalSearchParams` from `expo-router`.
- Every file in `src/app/` is a route, and `_layout.tsx` files define navigators. Keep components,
  hooks, utilities and tests out of it.
- `src/domain/` is pure. It never imports from `src/screens/` or `src/app/`, in tests either: put a test
  that needs both on the screen side.
- Craps logic reads totals and outcomes from a `TableRules` object (`src/domain/bets/rules.ts`). Never
  hard-code totals in the code under test.

## Unit tests

- Put a test next to its code: `foo.ts` and `foo.test.ts`, or `foo.test.tsx` for a component. The
  `jest-expo` preset and the `@/` alias are set in `package.json`.
- Name a test after the rule it checks ("a Place 4 at or above the auto-buy threshold is judged as a
  Buy"), not after the function.
- **Domain logic gets exact expected values,** worked out by hand or taken from `docs/craps-payouts.md`
  and `docs/bet-minimums.md`, never from the code under test. Use `toBeCloseTo` only where floating
  point demands it.
- Test craps logic under the standard rules and at least one other set, such as crapless.
- Render components with `renderElement` or `renderHook`, and find nodes with `byLabel`, all from the
  shared test helpers. Mock native modules in `src/__mocks__/`, not in a test.
- Test model calls (recap, chat, strategy ideas) with fake clients and no network: request shape, prompt
  caching, repair turns, refusals and parsing.

## Seeded random tests

- **Seed all randomness** with `mulberry32` (`src/domain/bets/random.ts`), never `Math.random`. Generate
  sessions with `randomFacedRolls`, `toRollInputs` and `toSimRolls` from `random-sessions.ts` in the
  shared test helpers, or with the dice in `src/domain/coach/edge/__fixtures__/`.
- **Property tests** go in `*.property.test.ts`. They check rules that hold for every session (caps,
  ordering, round trips, roll-order independence, one half never seeing the other) over many seeds with
  `forSeeds`, which names the failing seed. Vary size, table minimum, dice bias and with/without faces
  from the seed.
- **Check that the branch under test is reached.** For a rare branch (a held-up bet, a log with no 7),
  count how often the random sessions reach it and assert the count is above zero. If they can't reach
  it, say so in a comment and name the example test that covers it.
- **Don't recompute the expected value with the function under test.** Assert `Math.floor(n / 2)`, not
  `splitPoint(n)`. When a rule's cases are rare in random sessions, also test the rule function directly
  on generated inputs, edge values included.
- **Mutation check:** after writing a property, break the code it guards on purpose (flip a sort, drop a
  condition, shift a slice) and confirm that a test fails with its seed. Revert at once.
- **Statistical tests** (false-alarm and detection rates) use fixed seeds and loose fixed bounds, such as
  "fair dice flag at most 3 of 30 sessions". They are not exact checks.
- **Keep them fast.** Build expensive results once per seed and share them across tests. Tune seed counts
  so that the whole Jest suite stays around 10 s, and comment the count when you cut it.
