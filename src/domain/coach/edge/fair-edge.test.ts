import { houseEdge } from '../../bets/edge';
import type { Strategy, StrategyBet } from '../../bets/strategy';
import { fairHouseEdge } from './fair-edge';

const strategy = (...bets: StrategyBet[]): Strategy => ({ id: 's', name: 'S', description: '', bets });

describe('fairHouseEdge', () => {
  test('one bet gives its closed form exactly', () => {
    expect(fairHouseEdge(strategy({ kind: 'hardway', point: 10, amount: 'minimum' }), 15)).toBeCloseTo(
      houseEdge('hardTen'),
      12,
    );
    expect(fairHouseEdge(strategy({ kind: 'hop', total: 8, way: 'easy', amount: 1 }), 15)).toBeCloseTo(4 / 36, 12);
  });

  test('Place 6 and 8 give the Place 6 edge exactly, not a noisy estimate', () => {
    const place68 = strategy(
      { kind: 'place', point: 6, amount: 'minimum', when: 'pointOn' },
      { kind: 'place', point: 8, amount: 'minimum', when: 'pointOn' },
    );
    expect(fairHouseEdge(place68, 15)).toBeCloseTo(houseEdge('place6'), 12);
  });

  test('odds are free: pass with 3-4-5x odds is about 0.374% of all action', () => {
    const passMax = strategy({
      kind: 'line',
      line: 'pass',
      amount: 'minimum',
      odds: 'max',
      progression: 'flat',
      maxDoublings: 0,
    });
    // 1.414% on the flat bet, spread over 1 + 100/36 units of action per decision.
    expect(fairHouseEdge(passMax, 15)).toBeCloseTo(houseEdge('pass') / (1 + 100 / 36), 3);
  });

  test('mixed bets fall between their edges, weighted toward the one with more action', () => {
    const mixed = strategy(
      { kind: 'place', point: 6, amount: 'minimum', when: 'pointOn' },
      { kind: 'hardway', point: 6, amount: 'minimum', when: 'pointOn' },
    );
    const edge = fairHouseEdge(mixed, 15);
    expect(edge).toBeGreaterThan(houseEdge('place6'));
    expect(edge).toBeLessThan(houseEdge('hardSix'));
  });
});
