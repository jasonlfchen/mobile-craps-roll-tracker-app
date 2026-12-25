import type { EdgeRow, HalfResult } from '@/domain/coach/edge/edge-table';
import { betweenSevens } from '@/domain/coach/edge/patterns';
import type { PressRow } from '@/domain/coach/edge/press-variants';
import type { ReplayResult } from '@/domain/coach/edge/replay';

import {
  betweenSevensLines,
  dollars,
  flatComparisonLine,
  pressLine,
  replayLine,
  resultLine,
  shownRows,
  signedDollars,
  signedPct,
  spokenLabel,
  SHOWN_BETS,
} from './edge-format';

const half = (playerEdge: number | null): HalfResult => ({ rolls: 200, net: 0, wagered: 100, playerEdge, z: null });
const row = (id: string, verdict: EdgeRow['verdict']) =>
  ({ id, label: id, verdict, firstHalf: half(0), heldOut: half(0), fairHouseEdge: 0.01 }) as unknown as EdgeRow;

describe('edge-format', () => {
  test('signedPct', () => {
    expect(signedPct(0.0423)).toBe('+4.2%');
    expect(signedPct(-0.1111)).toBe('-11.1%');
    expect(signedPct(0)).toBe('0.0%');
  });

  test('resultLine names the fair house edge and both halves', () => {
    expect(resultLine(0.01515, half(0.05), half(null))).toBe(
      'House edge on fair dice 1.52% · Your first half +5.0% · Held-out half no bets',
    );
  });

  test('shownRows puts held-up bets first and keeps all of them', () => {
    const rows = [
      ...Array.from({ length: 6 }, (_, i) => row(`a${i}`, 'no-edge')),
      row('h1', 'held-up'),
      row('h2', 'held-up'),
    ];
    const shown = shownRows(rows);
    expect(shown.map((r) => r.id).slice(0, 2)).toEqual(['h1', 'h2']);
    expect(shown).toHaveLength(SHOWN_BETS);
  });

  test('betweenSevensLines leads with 6 or 8 and states the fair values', () => {
    const totals = [6, 8, 7, 5, 6, 7, 4, 7];
    const lines = betweenSevensLines(betweenSevens(totals.map((total) => ({ total, double: false }))));
    expect(lines[0]).toBe('6 or 8 before the 7: 66.7% of stretches (fair dice: 62.5%), 1.00 per stretch (fair: 1.67)');
  });

  test('betweenSevensLines starts each line with a capital, and keeps group names as written', () => {
    const report = betweenSevens(
      Array.from({ length: 2000 }, (_, i) => ({ total: [6, 9, 3, 7][i % 4], double: false })),
    );
    expect(report.subjects.find((s) => s.id === 'group-horn')?.label).toBe('Horn');
    const easy = { ...report.subjects.find((s) => s.id === 'pair-6-8')!, id: 'easy-6', label: 'easy 6', shareZ: 9 };
    const lines = betweenSevensLines({
      ...report,
      subjects: [report.subjects.find((s) => s.id === 'pair-6-8')!, easy],
    });
    expect(lines[1].startsWith('Easy 6 before the 7')).toBe(true);
  });

  test('betweenSevensLines is empty before the first 7', () => {
    expect(betweenSevensLines(betweenSevens([{ total: 6, double: false }]))).toEqual([]);
  });

  test('dollars and signed dollars', () => {
    expect(dollars(2340)).toBe('$2,340');
    expect(dollars(1234567)).toBe('$1,234,567');
    expect(signedDollars(340)).toBe('+$340');
    expect(signedDollars(-1200)).toBe('-$1,200');
    expect(signedDollars(0)).toBe('$0');
  });

  test('replayLine gives the ending balance and profit for both replays', () => {
    const ok = { ending: 2340, profit: 340, busted: false, bustRoll: null };
    expect(replayLine({ whole: ok, heldOut: { ending: 2120, profit: 120, busted: false, bustRoll: null } }, 25)).toBe(
      'On $2,000 at a $25 table: whole session ends $2,340 (+$340) · held-out half ends $2,120 (+$120)',
    );
    expect(replayLine({ whole: ok, heldOut: { ending: 0, profit: -2000, busted: true, bustRoll: 212 } }, 25)).toBe(
      'On $2,000 at a $25 table: whole session ends $2,340 (+$340) · held-out half busted on roll 212 (-$2,000)',
    );
  });
});

describe('press lines', () => {
  const result = (profit: number): ReplayResult => ({
    ending: 2000 + profit,
    profit,
    busted: false,
    bustRoll: null,
  });
  const row = (heldOut: number, flatHeldOut: number): PressRow => ({
    id: 'place-6:half-2',
    baseId: 'place-6',
    baseLabel: 'Place 6',
    style: 'half-2',
    strategy: { id: 'p', name: 'p', description: '', bets: [] },
    firstHalf: result(610),
    heldOut: result(heldOut),
    flatFirstHalf: result(300),
    flatHeldOut: result(flatHeldOut),
  });

  test('pressLine gives where $2,000 ended on each half', () => {
    expect(pressLine(row(240, 95))).toBe(
      'On $2,000: first half ends $2,610 (+$610) · held-out half ends $2,240 (+$240)',
    );
    const busted = { ...row(0, 0), heldOut: { ending: 0, profit: -2000, busted: true, bustRoll: 90 } };
    expect(pressLine(busted)).toContain('held-out half busted on roll 90 (-$2,000)');
  });

  test('flatComparisonLine says what pressing added or cost against flat on the held-out half', () => {
    expect(flatComparisonLine(row(240, 95))).toBe('Flat on the held-out half: +$95, so pressing added $145');
    expect(flatComparisonLine(row(-180, -100))).toBe('Flat on the held-out half: -$100, so pressing cost $80');
    expect(flatComparisonLine(row(50, 50))).toBe('Flat on the held-out half: +$50, so pressing made no difference');
  });
});

describe('spokenLabel', () => {
  test('ends each line with a full stop and joins them with a space', () => {
    expect(spokenLabel(['Hard 8, full press ×1', 'Bets: Hard 8 ($25)'])).toBe(
      'Hard 8, full press ×1. Bets: Hard 8 ($25).',
    );
  });

  test('leaves a line that already ends a sentence as it is', () => {
    expect(spokenLabel(['Place 6: Held up', 'Your rolls showed fewer 7s.', 'Really?', 'Wow!'])).toBe(
      'Place 6: Held up. Your rolls showed fewer 7s. Really? Wow!',
    );
  });

  test('leaves out missing and empty lines', () => {
    expect(spokenLabel(['Place 6: Matched chance', undefined, '', 'House edge on fair dice 1.52%'])).toBe(
      'Place 6: Matched chance. House edge on fair dice 1.52%.',
    );
  });
});
