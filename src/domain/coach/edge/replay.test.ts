import type { SimRoll } from '../../bets/simulate';
import type { Strategy } from '../../bets/strategy';
import { REPLAY_BANKROLL } from './config';
import { replayBoth, replayProfit } from './replay';

const roll = (a: number, b: number): SimRoll => ({ total: a + b, faces: [a, b] as never, double: a === b });
const pass: Strategy = {
  id: 'pass',
  name: 'Pass',
  description: '',
  bets: [{ kind: 'line', line: 'pass', amount: 'minimum', odds: 'none', progression: 'flat', maxDoublings: 0 }],
};

describe('replayProfit', () => {
  test('a come-out 7 wins the pass line at a $25 table', () => {
    expect(replayProfit(pass, [roll(3, 4)], 25)).toEqual({
      ending: REPLAY_BANKROLL + 25,
      profit: 25,
      busted: false,
      bustRoll: null,
    });
  });
});

describe('replayBoth', () => {
  test('replays the whole log, and the held-out half from a fresh bankroll', () => {
    // First half: two come-out 7s (+$50). Held-out half: a come-out 2 (-$25), then a 7 (+$25).
    const rolls = [roll(3, 4), roll(2, 5), roll(1, 1), roll(6, 1)];
    const { whole, heldOut } = replayBoth(pass, rolls, 2, 25);
    expect(whole.profit).toBe(50);
    expect(heldOut).toEqual({ ending: REPLAY_BANKROLL, profit: 0, busted: false, bustRoll: null });
  });

  test('a bust is a loss of the whole bankroll, with the roll it happened on', () => {
    const allIn: Strategy = { ...pass, bets: [{ kind: 'anySeven', amount: REPLAY_BANKROLL }] };
    const result = replayProfit(allIn, [roll(2, 2)], 25);
    expect(result).toEqual({ ending: 0, profit: -REPLAY_BANKROLL, busted: true, bustRoll: 1 });
  });
});
