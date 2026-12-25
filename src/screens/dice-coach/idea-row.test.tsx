import type { HalfResult } from '@/domain/coach/edge/edge-table';
import { byLabel, renderElement } from '@/testUtils';

import { IdeaRow } from './idea-row';

const half = (playerEdge: number): HalfResult => ({ rolls: 200, net: 10, wagered: 100, playerEdge, z: 1 });

describe('IdeaRow', () => {
  test('a bet row is one text element that reads its name, verdict and numbers', async () => {
    const renderer = await renderElement(
      <IdeaRow
        title="Place 6"
        fairHouseEdge={0.0152}
        firstHalf={half(0.05)}
        heldOut={half(-0.353)}
        verdict="no-edge"
      />,
    );
    const row = byLabel(
      renderer,
      'Place 6: Matched chance. House edge on fair dice 1.52% · Your first half +5.0% · Held-out half -35.3%.',
    );
    expect(row.props.accessibilityRole).toBe('text');
    expect(row.props.accessible).toBe(true);
  });

  test('an idea row also reads its bets, reason and replay, without doubling a full stop', async () => {
    const renderer = await renderElement(
      <IdeaRow
        title="Point-on Place 6 and 8"
        bets="Place 6 ($30)"
        rationale="Your rolls showed fewer 7s."
        replay="On $2,000 at a $25 table: held-out half ends $2,120 (+$120)"
        mostProfit
        fairHouseEdge={0.0152}
        firstHalf={half(0.05)}
        heldOut={half(0.02)}
        verdict="held-up"
      />,
    );
    expect(
      byLabel(
        renderer,
        'Point-on Place 6 and 8: Held up, most profit. Bets: Place 6 ($30). Your rolls showed fewer 7s. ' +
          'On $2,000 at a $25 table: held-out half ends $2,120 (+$120). ' +
          'House edge on fair dice 1.52% · Your first half +5.0% · Held-out half +2.0%.',
      ).props.accessibilityRole,
    ).toBe('text');
  });
});
