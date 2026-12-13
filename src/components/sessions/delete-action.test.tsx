import { StyleSheet, type ViewStyle } from 'react-native';
import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';

import type { SharedValue } from 'react-native-reanimated';

import { colors } from '@/theme/tokens';

import { DELETE_ICON_SIZE, DeleteAction, deleteActionOpacity, deleteButtonStyle } from './delete-action';

// Run the animated style function immediately, and render Animated.View as a plain View.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: jest.requireActual('react-native').View },
  useAnimatedStyle: (fn: () => object) => fn(),
}));

/** Flattened style as a plain object, so assertions never see undefined. */
function flatStyle(style: Parameters<typeof StyleSheet.flatten>[0]): ViewStyle {
  return (StyleSheet.flatten(style) ?? {}) as ViewStyle;
}

function byLabel(renderer: Root, label: string) {
  const [node] = renderer.container.queryAll((n) => n.props.accessibilityLabel === label);
  if (!node) throw new Error(`no node labelled "${label}"`);
  return node;
}

describe('deleteButtonStyle', () => {
  test('fills its container so it is as tall as the row', () => {
    // Regression: without flex: 1 the button shrank to its content and looked smaller.
    expect(flatStyle(deleteButtonStyle(false))).toMatchObject({ flex: 1 });
  });

  test('is the danger color and centers its icon and label', () => {
    expect(flatStyle(deleteButtonStyle(false))).toMatchObject({
      backgroundColor: colors.danger,
      justifyContent: 'center',
      alignItems: 'center',
    });
  });

  test('is opaque when not pressed and dims only while pressed', () => {
    expect(flatStyle(deleteButtonStyle(false)).opacity).toBeUndefined();
    expect(flatStyle(deleteButtonStyle(true)).opacity).toBe(0.75);
  });
});

describe('deleteActionOpacity', () => {
  test('is hidden when the row is closed', () => {
    expect(deleteActionOpacity(0)).toBe(0);
  });

  test('is visible as soon as the row starts to open', () => {
    expect(deleteActionOpacity(0.01)).toBe(1);
    expect(deleteActionOpacity(1)).toBe(1);
  });

  // Regression: deleteActionOpacity is called from the useAnimatedStyle callback, which runs on the
  // UI thread. Without the 'worklet' directive the app crashes at runtime with "Tried to synchronously
  // call a Remote Function". This mocked test can't run that thread, so it checks the marker the
  // worklets Babel plugin adds to worklet functions.
  test('is compiled as a worklet so it can run on the UI thread', () => {
    const marker = (deleteActionOpacity as unknown as { __workletHash?: unknown }).__workletHash;
    expect(typeof marker).toBe('number');
  });
});

describe('DeleteAction', () => {
  async function render(progress: number, onPress = jest.fn()): Promise<{ renderer: Root; onPress: jest.Mock }> {
    const renderer = createRoot();
    await act(async () => {
      renderer.render(
        <DeleteAction progress={{ value: progress } as SharedValue<number>} sessionName="Table 4" onPress={onPress} />,
      );
    });
    return { renderer, onPress };
  }

  test('is a button labelled with the session name', async () => {
    const { renderer } = await render(1);
    expect(byLabel(renderer, 'Delete Table 4').props.accessibilityRole).toBe('button');
  });

  test('pressing it calls onPress', async () => {
    const { renderer, onPress } = await render(1);
    const button = byLabel(renderer, 'Delete Table 4');
    await act(async () => {
      button.props.onClick?.();
    });
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('the icon uses the shared icon size', async () => {
    const { renderer } = await render(1);
    const icons = renderer.container.queryAll((n) => n.props.size === DELETE_ICON_SIZE);
    expect(icons.length).toBeGreaterThan(0);
  });

  test('the wrapper is transparent while the row is closed', async () => {
    const { renderer } = await render(0);
    const wrapped = renderer.container.queryAll((n) => n.props.style?.opacity === 0);
    expect(wrapped.length).toBeGreaterThan(0);
  });

  test('the wrapper is visible once the row starts to open', async () => {
    const { renderer } = await render(0.5);
    const visible = renderer.container.queryAll((n) => n.props.style?.opacity === 1);
    expect(visible.length).toBeGreaterThan(0);
  });
});
