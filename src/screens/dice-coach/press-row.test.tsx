import type { PressRow as PressRowData } from '@/domain/coach/edge/press-variants';
import type { ReplayResult } from '@/domain/coach/edge/replay';
import { byLabel, renderElement } from '@/testUtils';

import { PressRow } from './press-row';

const replay = (profit: number): ReplayResult => ({ ending: 2000 + profit, profit, busted: false, bustRoll: null });

const row: PressRowData = {
  id: 'hard-8:full-1',
  baseId: 'hard-8',
  baseLabel: 'Hard 8',
  style: 'full-1',
  strategy: {
    id: 'hard-8',
    name: 'hard-8',
    description: '',
    bets: [{ kind: 'hardway', point: 8, amount: 'minimum', presses: 1, when: 'pointOn' }],
  },
  firstHalf: replay(610),
  heldOut: replay(240),
  flatFirstHalf: replay(100),
  flatHeldOut: replay(95),
};

describe('PressRow', () => {
  test('a press row is one text element that reads its bets, replay and flat comparison', async () => {
    const renderer = await renderElement(<PressRow row={row} tableMinimum={25} />);
    const node = byLabel(
      renderer,
      'Hard 8, full press ×1. Bets: Hard 8 ($25, full press ×1, point on). ' +
        'On $2,000: first half ends $2,610 (+$610) · held-out half ends $2,240 (+$240). ' +
        'Flat on the held-out half: +$95, so pressing added $145.',
    );
    expect(node.props.accessibilityRole).toBe('text');
    expect(node.props.accessible).toBe(true);
  });
});
