import type { Strategy, StrategyBet } from '../../bets/strategy';
import type { IdeasPayload } from './ideas-payload';
import { formatIdeasPayload } from './ideas-prompt';
import { makesPress, pressClaimProblems } from './press-claims';

const regress68: StrategyBet[] = [
  { kind: 'place', point: 6, amount: 60, presses: 1, regressTo: 'minimum', when: 'pointOn' },
  { kind: 'place', point: 8, amount: 60, presses: 1, regressTo: 'minimum', when: 'pointOn' },
];
const halfHard8: StrategyBet[] = [{ kind: 'hardway', point: 8, amount: 'minimum', presses: 2, pressStyle: 'half' }];

const payload: IdeasPayload = {
  rolls: 400,
  tableMinimum: 25,
  replayBankroll: 2000,
  hasFaces: false,
  seven: { pctOfRolls: 14.2, fairPctOfRolls: 16.7, z: -1.3 },
  patterns: [],
  bets: [{ label: 'Place 6', fairHouseEdgePct: 1.52, firstHalfEdgePct: 4.1, z: 0.8, profit: 340, busted: false }],
  presses: [
    {
      bet: '6 and 8',
      style: 'regress, then full press ×1',
      bets: regress68,
      profit: 610,
      busted: false,
      flatProfit: 95,
    },
    { bet: 'Hard 8', style: 'half press ×2', bets: halfHard8, profit: 340, busted: false, flatProfit: 120 },
  ],
};
const payloadText = formatIdeasPayload(payload);

const strategy = (bets: StrategyBet[]): Strategy => ({ id: 'idea', name: 'Idea', description: '', bets });
const fullPress68 = strategy([
  { kind: 'place', point: 6, amount: 60, presses: 1, when: 'pointOn' },
  { kind: 'place', point: 8, amount: 60, presses: 1, when: 'pointOn' },
]);

describe('makesPress', () => {
  test('matches bets that press the same way, whatever their amounts and timing', () => {
    const raised = strategy([
      { kind: 'place', point: 6, amount: 120, presses: 1, regressTo: 60 },
      { kind: 'place', point: 8, amount: 120, presses: 1, regressTo: 60 },
      { kind: 'field', amount: 'minimum' },
    ]);
    expect(makesPress(raised, payload.presses[0])).toBe(true);
    expect(makesPress(strategy([...halfHard8]), payload.presses[1])).toBe(true);
  });

  test('rejects a different style, a missing regression or a missing bet', () => {
    expect(makesPress(fullPress68, payload.presses[0])).toBe(false);
    expect(makesPress(strategy([regress68[0]]), payload.presses[0])).toBe(false);
    expect(
      makesPress(strategy([{ kind: 'hardway', point: 8, amount: 'minimum', presses: 2 }]), payload.presses[1]),
    ).toBe(false);
  });
});

describe('pressClaimProblems', () => {
  test('passes a rationale that quotes the press result its bets make', () => {
    const rationale = 'Your rolls showed the 6 and 8 regressed then pressed made +$610 against +$95 flat.';
    expect(pressClaimProblems(rationale, strategy(regress68), payload, payloadText)).toEqual([]);
  });

  test('flags a press result quoted for bets that press differently', () => {
    const rationale = 'Pressing the 6 and 8 made +$610 on your rolls.';
    expect(pressClaimProblems(rationale, fullPress68, payload, payloadText)).toEqual([
      "the rationale quotes the 6 and 8, regress, then full press ×1 result (610), but the bets do not press that way: copy that entry's bets from presses, or drop the number",
    ]);
  });

  test('skips a profit that another figure in the stats shares', () => {
    // 340 is both the Hard 8 press profit and the Place 6 flat profit, so the quote is ambiguous.
    const rationale = 'Place 6 made $340 on your rolls.';
    expect(pressClaimProblems(rationale, fullPress68, payload, payloadText)).toEqual([]);
  });

  test('flags a regression that no bet makes', () => {
    const rationale = 'Regress the 6 and 8 to lock in a win.';
    expect(pressClaimProblems(rationale, fullPress68, payload, payloadText)).toEqual([
      'the rationale mentions a regression, but no bet sets regressTo',
    ]);
  });
});
