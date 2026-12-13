import { act } from 'react';

import type { SessionSummary } from '@/db/sessions-repo';
import { colors } from '@/theme/tokens';
import { byLabel, flatStyle, renderElement } from '@/testUtils';

import { SessionRow, sessionRowStyle } from './session-row';

const SESSION: SessionSummary = {
  id: 1,
  name: 'Table 4',
  createdAt: 0,
  updatedAt: 0,
  rollCount: 12,
};

describe('sessionRowStyle', () => {
  test('a pressed row has an opaque background, so the Delete button behind it cannot show through', () => {
    const flat = flatStyle(sessionRowStyle(false, true));
    expect(flat.backgroundColor).toBe(colors.surfaceRaised);
    // Regression: fading the row (opacity < 1) let the red Delete button flash during a tap.
    expect(flat.opacity).toBeUndefined();
  });

  test('an unpressed row is not faded', () => {
    expect(flatStyle(sessionRowStyle(false, false)).opacity).toBeUndefined();
  });

  test('the active row keeps its lavender border', () => {
    expect(flatStyle(sessionRowStyle(true, false))).toMatchObject({
      borderColor: colors.lavender,
      borderWidth: 1.5,
    });
    expect(flatStyle(sessionRowStyle(false, false)).borderWidth).toBeUndefined();
  });
});

describe('SessionRow', () => {
  function render(active: boolean, onOpen = jest.fn()) {
    return renderElement(
      <SessionRow session={SESSION} active={active} onPress={() => {}} onOpen={onOpen} />,
    ).then((renderer) => ({ renderer, onOpen }));
  }

  test('is a button labelled with the name and roll count, and reports the selected state', async () => {
    const { renderer } = await render(true);
    const row = byLabel(renderer, 'Table 4, 12 rolls');
    expect(row.props.accessibilityRole).toBe('button');
    expect(row.props.accessibilityState).toEqual({ selected: true });
  });

  test('offers an "Open roll screen" accessibility action that calls onOpen', async () => {
    const { renderer, onOpen } = await render(false);
    const row = byLabel(renderer, 'Table 4, 12 rolls');
    expect(row.props.accessibilityActions).toEqual([{ name: 'open', label: 'Open roll screen' }]);

    await act(async () => {
      row.props.onAccessibilityAction({ nativeEvent: { actionName: 'open' } });
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
