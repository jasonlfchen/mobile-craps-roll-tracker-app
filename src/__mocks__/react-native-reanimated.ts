/**
 * Jest has no UI thread, so reanimated's native runtime can't load. This stand-in runs animated
 * style functions immediately on the JS thread and renders Animated.View as a plain View.
 *
 * It cannot catch worklet-thread problems, such as calling a plain function from a worklet.
 * Check those on a device, or assert the worklet marker (see delete-action.test.tsx).
 */
export default {
  View: jest.requireActual('react-native').View,
};

export const useAnimatedStyle = (fn: () => object) => fn();
