import type { Root } from 'test-renderer';

import { JULY_2025 } from '@/domain/__fixtures__/bonetracker-sessions';
import { diceInfluence } from '@/domain/dice-influence';
import { renderElement } from '@/testUtils';

import { DiceInfluenceSection } from './dice-influence';

const julyRolls = JULY_2025.rolls.map(([leftDie, rightDie]) => ({ leftDie, rightDie }));

/** Elements a screen reader can reach individually: the accessible rows. */
function accessibleLabels(renderer: Root): string[] {
  return renderer.container
    .queryAll((n) => n.props.accessible === true && typeof n.props.accessibilityLabel === 'string')
    .map((n) => n.props.accessibilityLabel);
}

describe('DiceInfluenceSection', () => {
  test('has one accessible row per face pair, 21 in all', async () => {
    const renderer = await renderElement(<DiceInfluenceSection result={diceInfluence(julyRolls)} />);
    const labels = accessibleLabels(renderer);
    expect(labels).toHaveLength(21);
    // 4 and 6 counts whichever die shows which face, so the count is both orders together.
    const fourSix = julyRolls.filter((r) => [r.leftDie, r.rightDie].sort().join('-') === '4-6').length;
    expect(labels).toContain(`4 and 6, tossed ${fourSix}, expected 41.0`);
  });

  test('shows only the rolls-needed message under 180 rolls, with no table', async () => {
    const renderer = await renderElement(<DiceInfluenceSection result={diceInfluence(julyRolls.slice(0, 50))} />);
    expect(accessibleLabels(renderer)).toHaveLength(0);
  });
});
