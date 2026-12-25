import { act } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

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
  async function render(active: boolean) {
    const onPress = jest.fn();
    const onOpen = jest.fn();
    // The app's root layout wraps everything in GestureHandlerRootView; the row's gestures need it.
    const renderer = await renderElement(
      <GestureHandlerRootView>
        <SessionRow session={SESSION} active={active} onPress={onPress} onOpen={onOpen} />
      </GestureHandlerRootView>,
    );
    return { renderer, onPress, onOpen };
  }

  test('is a button labelled with the name and roll count, and reports the selected state', async () => {
    const { renderer } = await render(true);
    const row = byLabel(renderer, 'Table 4, 12 rolls');
    expect(row.props.accessibilityRole).toBe('button');
    expect(row.props.accessibilityState).toEqual({ selected: true });
  });

  test('a single tap selects the session and does not open it', async () => {
    const { onPress, onOpen } = await render(false);
    await act(async () => {
      fireGestureHandler(getByGestureTestId('session-row-tap'));
    });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  test('a double tap opens the roll screen', async () => {
    const { onOpen } = await render(false);
    await act(async () => {
      fireGestureHandler(getByGestureTestId('session-row-double-tap'));
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  test("a screen reader's activate selects the session, and its open action opens the roll screen", async () => {
    const { renderer, onPress, onOpen } = await render(false);
    const row = byLabel(renderer, 'Table 4, 12 rolls');
    expect(row.props.accessibilityActions).toEqual([{ name: 'activate' }, { name: 'open', label: 'Open roll screen' }]);

    await act(async () => {
      row.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } });
    });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();

    await act(async () => {
      row.props.onAccessibilityAction({ nativeEvent: { actionName: 'open' } });
    });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
