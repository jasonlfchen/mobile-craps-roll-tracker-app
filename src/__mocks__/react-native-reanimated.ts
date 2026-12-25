/**
 * Jest has no UI thread, so reanimated's native runtime can't load. This stand-in runs animated
 * style functions immediately on the JS thread and renders Animated.View as a plain View.
 *
 * It cannot catch worklet-thread problems, such as calling a plain function from a worklet.
 * Check those on a device, or assert the worklet marker (see delete-action.test.tsx).
 */
export default {
  View: jest.requireActual('react-native').View,
  // react-native-gesture-handler wraps its detector with this at import time; a plain component is enough.
  createAnimatedComponent: <T>(component: T): T => component,
};

export const useAnimatedStyle = (fn: () => object) => fn();

/** react-native-gesture-handler composes worklet event handlers with this. Tests drive the JS handlers only. */
export const useComposedEventHandler = () => undefined;

/** Gesture Handler checks config values for shared values; tests pass plain values. */
export const isSharedValue = () => false;
