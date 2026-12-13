import { StyleSheet, type ViewStyle } from 'react-native';

/** A style value flattened to a plain object, so assertions never have to handle undefined. */
export function flatStyle(style: Parameters<typeof StyleSheet.flatten>[0]): ViewStyle {
  return (StyleSheet.flatten(style) ?? {}) as ViewStyle;
}
