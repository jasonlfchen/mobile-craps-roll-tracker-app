import { describeBet, describeBets } from './describe-bets';

describe('describeBet', () => {
  test('place bets use the place unit for "minimum", with presses and timing', () => {
    expect(describeBet({ kind: 'place', point: 6, amount: 'minimum', when: 'pointOn' }, 15)).toBe(
      'Place 6 ($18, point on)',
    );
    expect(describeBet({ kind: 'place', point: 5, amount: 25, presses: 2 }, 15)).toBe('Place 5 ($25, full press ×2)');
  });

  test('a hop by total lists every pair it covers', () => {
    expect(describeBet({ kind: 'hop', total: 8, way: 'easy', amount: 1 }, 15)).toBe(
      'Hop easy 8: 2-6 and 3-5 ($1 each)',
    );
    expect(describeBet({ kind: 'hop', total: 8, way: 'hard', amount: 2, when: 'comeOut' }, 15)).toBe(
      'Hop hard 8: 4-4 ($2, come-out only)',
    );
    expect(describeBet({ kind: 'hopPair', faces: [5, 3], amount: 1 }, 15)).toBe('Hop 3-5 ($1)');
  });

  test('other kinds', () => {
    expect(describeBet({ kind: 'hardway', point: 10, amount: 'minimum' }, 15)).toBe('Hard 10 ($15)');
    expect(describeBet({ kind: 'field', amount: 10, when: 'pointOn' }, 15)).toBe('Field ($10, point on)');
    expect(describeBet({ kind: 'anySeven', amount: 5 }, 15)).toBe('Any 7 ($5)');
    expect(
      describeBet(
        { kind: 'line', line: 'dontPass', amount: 'minimum', odds: 2, progression: 'martingale', maxDoublings: 3 },
        25,
      ),
    ).toBe("Don't pass ($25, 2x odds, martingale up to 3 doublings)");
  });
});

describe('describeBets', () => {
  test('joins every bet', () => {
    const strategy = {
      id: 's',
      name: 'Hop 3-5 every roll',
      description: '',
      bets: [{ kind: 'hop' as const, total: 8, way: 'easy' as const, amount: 1 }],
    };
    // The name says one pair; the bets show both pairs the hop actually covers.
    expect(describeBets(strategy, 15)).toBe('Hop easy 8: 2-6 and 3-5 ($1 each)');
  });
});
