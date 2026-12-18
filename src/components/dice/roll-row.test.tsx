import type { AnalyzedRoll } from './roll-row';
import { hardWayChip, RollRow } from './roll-row';
import { outcomeColor, outcomeWords, tableStateLabel } from './outcome-color';
import type { RollOutcome } from '@/domain/bets/table-state';
import { colors } from '@/theme/tokens';
import { renderElement } from '@/testUtils';

/** A roll with the analysis fields the row reads. Only the chips and outcome matter for these tests. */
function analyzed(
  leftDie: number,
  rightDie: number,
  hardWay: number | null,
  outcome: RollOutcome = 'neutral',
): AnalyzedRoll {
  return {
    id: 1,
    sessionId: 1,
    seq: 1,
    leftDie,
    rightDie,
    total: leftDie + rightDie,
    zone: 'onAxis',
    pitch: 'S',
    doublePitch: false,
    hardWay,
    outcome,
    stateBefore: { phase: 'come-out' },
    stateAfter: { phase: 'come-out' },
  } as unknown as AnalyzedRoll;
}

describe('outcome colors', () => {
  test.each<[RollOutcome, string]>([
    ['natural', colors.success],
    ['point-made', colors.success],
    ['craps', colors.danger],
    ['seven-out', colors.danger],
    ['point-set', colors.text],
    ['neutral', colors.text],
  ])('%s is colored %s', (outcome, color) => {
    expect(outcomeColor(outcome)).toBe(color);
  });
});

describe('table state label', () => {
  test('come-out reads Come-out, a point reads its number', () => {
    expect(tableStateLabel({ phase: 'come-out' })).toBe('Come-out');
    expect(tableStateLabel({ phase: 'point', point: 6 })).toBe('Point: 6');
  });
});

describe('outcome words on the row', () => {
  test('the label names a seven-out, so color is not the only signal', async () => {
    const renderer = await renderElement(<RollRow roll={analyzed(3, 4, null, 'seven-out')} />);
    expect(labels(renderer)).toContain('Roll 1, 3 and 4, total 7, seven out');
  });

  test('a neutral roll adds no outcome words', async () => {
    const renderer = await renderElement(<RollRow roll={analyzed(2, 5, null, 'neutral')} />);
    expect(labels(renderer)).toContain('Roll 1, 2 and 5, total 7');
    expect(outcomeWords('neutral')).toBe('');
  });
});

/** Every accessibility label rendered in the row. */
function labels(renderer: Awaited<ReturnType<typeof renderElement>>): string[] {
  return renderer.container
    .queryAll((n) => typeof n.props.accessibilityLabel === 'string')
    .map((n) => n.props.accessibilityLabel as string);
}

describe('hardWayChip', () => {
  test.each([
    [2, 'Aces'],
    [12, 'Boxcars'],
    [4, '4 hard'],
    [6, '6 hard'],
    [8, '8 hard'],
    [10, '10 hard'],
  ])('a hard %i reads %s', (hardWay, label) => {
    expect(hardWayChip(hardWay)).toBe(label);
  });
});

describe('RollRow hard way chips', () => {
  test('1-1 shows the chip Aces', async () => {
    const renderer = await renderElement(<RollRow roll={analyzed(1, 1, 2)} />);
    expect(textNodes(renderer)).toContain('Aces');
    expect(textNodes(renderer)).not.toContain('2 hard');
  });

  test('6-6 shows the chip Boxcars', async () => {
    const renderer = await renderElement(<RollRow roll={analyzed(6, 6, 12)} />);
    expect(textNodes(renderer)).toContain('Boxcars');
    expect(textNodes(renderer)).not.toContain('12 hard');
  });

  test('3-3 still shows 6 hard', async () => {
    const renderer = await renderElement(<RollRow roll={analyzed(3, 3, 6)} />);
    expect(textNodes(renderer)).toContain('6 hard');
  });

  test('a roll that is not a double has no hard way chip', async () => {
    const renderer = await renderElement(<RollRow roll={analyzed(2, 5, null)} />);
    const texts = textNodes(renderer);
    expect(texts.some((t) => t.endsWith('hard') || t === 'Aces' || t === 'Boxcars')).toBe(false);
  });
});

/** Every string child rendered in the row, so the chip text can be checked. */
function textNodes(renderer: Awaited<ReturnType<typeof renderElement>>): string[] {
  return renderer.container
    .queryAll((n) => typeof n.props.children === 'string')
    .map((n) => n.props.children as string);
}
