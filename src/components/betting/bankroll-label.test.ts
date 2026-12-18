import { runBankroll } from '@/domain/bets/bankroll';
import { findStrategy } from '@/domain/bets/catalog';

import { bankrollLabel } from './bankroll-label';

const field = findStrategy('field-only')!;

describe('bankrollLabel', () => {
  test('states the start, the end and the lowest point', () => {
    // A 5 loses $15 to $485; a 2 wins $30 to $515.
    const run = runBankroll(field, [5, 2], { bankroll: 500, tableMinimum: 15 });
    expect(bankrollLabel(run, 'Field only')).toBe(
      'Bankroll chart, Field only. Starts at $500. Ends at $515 after 2 rolls. Lowest point $485.',
    );
  });

  test('says when the bankroll was busted and on which roll', () => {
    const run = runBankroll(field, [5, 5], { bankroll: 20, tableMinimum: 15 });
    expect(bankrollLabel(run, 'Field only')).toMatch(/Busted on roll 2\./);
  });

  test('says when there are no rolls', () => {
    const run = runBankroll(field, [], { bankroll: 500, tableMinimum: 15 });
    expect(bankrollLabel(run, 'Field only')).toMatch(/No rolls yet\./);
  });
});
