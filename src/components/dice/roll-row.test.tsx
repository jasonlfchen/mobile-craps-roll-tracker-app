import type { AnalyzedRoll } from './roll-row';
import { hardWayChip, RollRow } from './roll-row';
import { renderElement } from '@/testUtils';

/** A roll with the analysis fields the row reads. Only the chips matter for these tests. */
function analyzed(leftDie: number, rightDie: number, hardWay: number | null): AnalyzedRoll {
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
  } as unknown as AnalyzedRoll;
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
