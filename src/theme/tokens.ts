/**
 * Dark-only design tokens. Pastel accents echo the card and button palette
 * in the reference screens. Consumers import from here, never inline hex values.
 */
export const colors = {
  background: '#000000',
  surface: '#1C1C1E',
  surfaceRaised: '#262629',
  border: '#2E2E33',
  text: '#FFFFFF',
  textMuted: '#8E8E93',
  textOnAccent: '#1B1F3B',
  lavender: '#D9E0FF',
  lavenderDeep: '#8E9BFF',
  peach: '#F7C9A6',
  peachDeep: '#F0A36B',
  mint: '#B9F0DF',
  sky: '#BFE3F2',
  danger: '#FF6B6B',
  success: '#7CE0A8',
  /** Darker red and green for text on the light lavender card. */
  dangerDeep: '#B71C1C',
  successDeep: '#1B5E20',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 12,
  md: 18,
  lg: 24,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 40, fontWeight: '700', letterSpacing: -0.5 },
  title: { fontSize: 24, fontWeight: '700' },
  heading: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, fontWeight: '400' },
  caption: { fontSize: 13, fontWeight: '500' },
  numeric: { fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] },
} as const;
