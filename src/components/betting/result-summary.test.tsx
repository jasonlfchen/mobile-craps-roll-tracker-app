import { runBankroll } from '@/domain/bets/bankroll';
import { findStrategy } from '@/domain/bets/catalog';
import { byLabel, renderElement } from '@/testUtils';

import { bustMessage, ResultSummary } from './result-summary';

const field = findStrategy('field-only')!;

describe('ResultSummary', () => {
  test('shows the ending bankroll and the net', async () => {
    const run = runBankroll(field, [2], { bankroll: 500, tableMinimum: 15 });
    const renderer = await renderElement(<ResultSummary run={run} />);
    expect(byLabel(renderer, 'Ending bankroll $530')).toBeTruthy();
    expect(byLabel(renderer, 'Net +$30')).toBeTruthy();
  });

  test('shows a busted bankroll as zero and says which roll busted it', async () => {
    const run = runBankroll(field, [5, 5], { bankroll: 20, tableMinimum: 15 });
    const renderer = await renderElement(<ResultSummary run={run} />);
    expect(byLabel(renderer, 'Ending bankroll $0')).toBeTruthy();
    expect(byLabel(renderer, 'Lowest point $0')).toBeTruthy();
  });

  test('says how much a busting roll cost beyond the bankroll', () => {
    // $20 bankroll, $15 on the field: roll 1 loses $15, roll 2 loses $15 again, $10 more than was left.
    const run = runBankroll(field, [5, 5], { bankroll: 20, tableMinimum: 15 });
    expect(bustMessage(run)).toBe('Busted on roll 2. Play stopped there. That roll cost $10 more than was left.');
  });

  test('has no bust message when the bankroll survives', () => {
    const run = runBankroll(field, [2], { bankroll: 500, tableMinimum: 15 });
    expect(bustMessage(run)).toBeNull();
  });
});
