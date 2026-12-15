import { Text, type TextProps } from 'react-native';

/**
 * Text that never wraps: it stays on one line and shrinks its font to fit its column,
 * down to 60% of its size, so table cells scale with the screen width.
 */
export function FitText({ style, ...props }: TextProps) {
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      style={style}
      {...props}
    />
  );
}
