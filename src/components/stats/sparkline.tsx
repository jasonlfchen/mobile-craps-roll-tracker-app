import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';

import { colors } from '@/theme/tokens';

type SparklineProps = {
  /** Values in order; null entries (no data yet) are skipped, not drawn as zero. */
  values: readonly (number | null)[];
  width?: number;
  height?: number;
  color?: string;
  strokeWidth?: number;
};

/** Minimal line chart for a single series. Scales to its own min and max. */
export function Sparkline({
  values,
  width = 300,
  height = 72,
  color = colors.peach,
  strokeWidth = 2.5,
}: SparklineProps) {
  const path = useMemo(() => buildPath(values, width, height), [values, width, height]);

  return (
    <View style={{ width, height }} accessibilityRole="image" accessibilityLabel="Sparkline of running SRR">
      <Svg width={width} height={height}>
        {path.d ? (
          <Path d={path.d} stroke={color} strokeWidth={strokeWidth} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        ) : null}
        {path.last ? <Circle cx={path.last.x} cy={path.last.y} r={4} fill={color} /> : null}
      </Svg>
    </View>
  );
}

const PADDING = 6;

function buildPath(values: readonly (number | null)[], width: number, height: number) {
  const points = values
    .map((value, index) => (value == null ? null : { index, value }))
    .filter((p): p is { index: number; value: number } => p != null);
  if (points.length === 0) return { d: '', last: null };

  const min = Math.min(...points.map((p) => p.value));
  const max = Math.max(...points.map((p) => p.value));
  const span = max - min || 1;
  const xStep = values.length > 1 ? (width - PADDING * 2) / (values.length - 1) : 0;
  const project = (p: { index: number; value: number }) => ({
    x: PADDING + p.index * xStep,
    y: PADDING + (1 - (p.value - min) / span) * (height - PADDING * 2),
  });

  const projected = points.map(project);
  const d = projected
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  return { d, last: projected[projected.length - 1] };
}
