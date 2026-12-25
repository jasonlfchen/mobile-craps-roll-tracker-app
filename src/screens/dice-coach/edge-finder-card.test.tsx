import { act } from 'react';
import type { Root } from 'test-renderer';

import type { Strategy } from '@/domain/bets/strategy';
import type { EdgeTable, HalfResult } from '@/domain/coach/edge/edge-table';
import type { PressReport, PressRow } from '@/domain/coach/edge/press-variants';
import type { ReplayResult } from '@/domain/coach/edge/replay';
import type { IdeasState } from '@/hooks/use-strategy-ideas';
import { byLabel, renderElement } from '@/testUtils';

import { EdgeFinderCard, FOOTER, PRESS_CAPTION } from './edge-finder-card';

const half = (playerEdge: number): HalfResult => ({ rolls: 200, net: 10, wagered: 100, playerEdge, z: 1 });
const strategy: Strategy = {
  id: 'p6',
  name: 'Place 6',
  description: 'd',
  bets: [{ kind: 'place', point: 6, amount: 'minimum' }],
};

const table: EdgeTable = {
  status: 'ok',
  rolls: 400,
  splitAt: 200,
  tests: 10,
  zRequired: 2.9,
  rows: [
    {
      id: 'place-6',
      label: 'Place 6',
      strategy,
      fairHouseEdge: 0.0152,
      firstHalf: half(0.05),
      heldOut: half(0.02),
      verdict: 'no-edge',
    },
  ],
};

function render(
  state: IdeasState = { status: 'idle' },
  overrides: Partial<React.ComponentProps<typeof EdgeFinderCard>> = {},
) {
  return renderElement(
    <EdgeFinderCard
      table={table}
      patternLines={['6 or 8 before the 7: 64% of stretches (fair dice: 62.5%)']}
      press={null}
      tableMinimum={25}
      state={state}
      onRequest={() => {}}
      {...overrides}
    />,
  );
}

function texts(renderer: Root): string[] {
  return renderer.container.queryAll((n) => typeof n.props.children === 'string').map((n) => n.props.children);
}

const replay = (profit: number): ReplayResult => ({ ending: 2000 + profit, profit, busted: false, bustRoll: null });
const pressRow = (baseId: string, style: PressRow['style'], firstHalf: number): PressRow => ({
  id: `${baseId}:${style}`,
  baseId,
  baseLabel: baseId === 'six-eight' ? '6 and 8' : 'Hard 8',
  style,
  strategy: {
    id: baseId,
    name: baseId,
    description: '',
    bets:
      baseId === 'six-eight'
        ? [
            { kind: 'place', point: 6, amount: 'minimum', presses: 2, pressScope: 'group', when: 'pointOn' },
            { kind: 'place', point: 8, amount: 'minimum', presses: 2, pressScope: 'group', when: 'pointOn' },
          ]
        : [{ kind: 'hardway', point: 8, amount: 'minimum', presses: 1, when: 'pointOn' }],
  },
  firstHalf: replay(firstHalf),
  heldOut: replay(240),
  flatFirstHalf: replay(100),
  flatHeldOut: replay(95),
});
const press: PressReport = {
  rolls: 400,
  splitAt: 200,
  rows: [pressRow('six-eight', 'full-2', 610), pressRow('six-eight', 'half-2', 500), pressRow('hard-8', 'full-1', 300)],
};

describe('EdgeFinderCard', () => {
  test('shows the best press style of each bet with its bets, replay and the flat comparison', async () => {
    const renderer = await render(undefined, { press });
    const all = texts(renderer);
    expect(all).toContain('Pressing on your rolls');
    expect(all).toContain('6 and 8, full press ×2');
    // One row per bet: the half press of the 6 and 8 ranked lower and is left out.
    expect(all).not.toContain('6 and 8, half press ×2');
    expect(all).toContain('Hard 8, full press ×1');
    expect(all).toContain(
      'Bets: Place 6 ($30, full press ×2 as a group, point on) · Place 8 ($30, full press ×2 as a group, point on)',
    );
    expect(all).toContain('On $2,000: first half ends $2,610 (+$610) · held-out half ends $2,240 (+$240)');
    expect(all).toContain('Flat on the held-out half: +$95, so pressing added $145');
    expect(all).toContain(PRESS_CAPTION);
  });

  test('leaves the pressing section out without a press report', async () => {
    const all = texts(await render());
    expect(all).not.toContain('Pressing on your rolls');
    expect(all).not.toContain(PRESS_CAPTION);
  });

  test('lists the bets with honest labels, the between-7s line and the footer', async () => {
    const renderer = await render();
    const all = texts(renderer);
    expect(all).toContain('Matched chance');
    expect(all).toContain('House edge on fair dice 1.52% · Your first half +5.0% · Held-out half +2.0%');
    expect(all).toContain('6 or 8 before the 7: 64% of stretches (fair dice: 62.5%)');
    expect(all).toContain(FOOTER);
    expect(all.join(' ')).toContain('No bet beat the house on the held-out rolls');
  });

  test('explains the roll minimum and offers no button below it', async () => {
    const renderer = await render(undefined, { table: { status: 'insufficient-rolls', rolls: 120, minRolls: 360 } });
    expect(texts(renderer).join(' ')).toContain('needs 360 rolls');
    expect(renderer.container.queryAll((n) => n.props.accessibilityLabel === 'Find strategy ideas')).toHaveLength(0);
  });

  test('the button says only stats are sent, and calls onRequest', async () => {
    const onRequest = jest.fn();
    const renderer = await render(undefined, { onRequest });
    const button = byLabel(renderer, 'Find strategy ideas');
    expect(button.props.accessibilityHint).toContain('not the rolls');
    await act(async () => {
      button.props.onClick?.();
    });
    expect(onRequest).toHaveBeenCalledTimes(1);
  });

  test('is disabled while loading', async () => {
    const renderer = await render({ status: 'loading' });
    expect(byLabel(renderer, 'Find strategy ideas').props.accessibilityState?.disabled).toBe(true);
  });

  test('shows each idea with its rationale and verdict, and how many failed the checks', async () => {
    const renderer = await render({
      status: 'ready',
      rejectedCount: 1,
      ideas: [
        {
          strategy: { ...strategy, name: 'Point-on Place 6 and 8' },
          rationale: 'Your rolls showed fewer 7s.',
          fairHouseEdge: 0.0152,
          firstHalf: half(0.08),
          heldOut: half(0.06),
          verdict: 'held-up',
          replay: {
            whole: { ending: 2340, profit: 340, busted: false, bustRoll: null },
            heldOut: { ending: 2120, profit: 120, busted: false, bustRoll: null },
          },
        },
      ],
    });
    const all = texts(renderer);
    expect(all).toContain('Point-on Place 6 and 8');
    expect(all).toContain('Your rolls showed fewer 7s.');
    // Written from the bets, not from the name the model gave.
    expect(all).toContain('Bets: Place 6 ($30)');
    expect(all).toContain(
      'On $2,000 at a $25 table: whole session ends $2,340 (+$340) · held-out half ends $2,120 (+$120)',
    );
    // The only idea made money on the held-out rolls, so it is the most profitable.
    expect(all).toContain('Most profit');
    expect(all).toContain('Held up');
    expect(all).toContain("1 more failed the app's checks and are not shown.");
    expect(
      renderer.container.queryAll(
        (n) =>
          typeof n.props.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.startsWith('Point-on Place 6 and 8: Held up, most profit. '),
      ).length,
    ).toBeGreaterThan(0);
  });

  test('shows an error message', async () => {
    const renderer = await render({ status: 'error', message: 'Too many requests. Try again in a minute.' });
    expect(texts(renderer)).toContain('Too many requests. Try again in a minute.');
  });
});
