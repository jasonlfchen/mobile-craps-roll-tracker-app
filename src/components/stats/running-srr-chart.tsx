import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { buildChartGeometry } from '@/components/stats/chart-geometry';
import { probableStatusColor } from '@/components/stats/probable-colors';
import { runningSrrLabel } from '@/components/stats/running-srr-label';
import { compareToProbable, PROBABLE_SRR, PROBABLE_TOLERANCE } from '@/domain/stats';
import { colors } from '@/theme/tokens';

type RunningSrrChartProps = {
  /** Running SRR after each roll; null entries (no seven yet) are not drawn. */
  values: readonly (number | null)[];
  height?: number;
};

/**
 * Running SRR with axes, the probable line and its ± tolerance band. The end dot takes the
 * same red, green or neutral color as the SRR tile. It fills the width of its parent, so it
 * never overflows its card. The whole chart is one accessible image with a spoken summary.
 */
export function RunningSrrChart({ values, height = 200 }: RunningSrrChartProps) {
  const [width, setWidth] = useState(0);
  const geometry = useMemo(
    () => buildChartGeometry(values, width, height, PROBABLE_SRR, PROBABLE_TOLERANCE),
    [values, width, height],
  );

  const latest = lastNonNull(values);
  const dotColor =
    latest == null ? colors.peach : probableStatusColor(compareToProbable(latest, PROBABLE_SRR, values.length));
  const label = runningSrrLabel({ latest, rollCount: values.length, probable: PROBABLE_SRR });
  const { plot } = geometry;

  return (
    <View
      style={{ height, alignSelf: 'stretch' }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          {/* Probable ± tolerance band, drawn first so grid and line sit on top. */}
          <Rect
            x={plot.x0}
            y={geometry.bandTopY}
            width={plot.x1 - plot.x0}
            height={geometry.bandBottomY - geometry.bandTopY}
            fill={colors.lavender}
            opacity={0.12}
          />

          {geometry.yTicks.map((tick) => (
            <Line
              key={`grid-${tick.value}`}
              x1={plot.x0}
              x2={plot.x1}
              y1={tick.y}
              y2={tick.y}
              stroke={colors.border}
              strokeWidth={1}
            />
          ))}

          {geometry.yTicks.map((tick) => (
            <SvgText
              key={`y-${tick.value}`}
              x={plot.x0 - 6}
              y={tick.y + 4}
              fill={colors.textMuted}
              fontSize={11}
              textAnchor="end">
              {formatTick(tick.value)}
            </SvgText>
          ))}

          {geometry.xTicks.map((tick) => (
            <SvgText
              key={`x-${tick.roll}`}
              x={tick.x}
              y={plot.y1 + 16}
              fill={colors.textMuted}
              fontSize={11}
              textAnchor="middle">
              {String(tick.roll)}
            </SvgText>
          ))}

          <Line
            x1={plot.x0}
            x2={plot.x1}
            y1={geometry.probableY}
            y2={geometry.probableY}
            stroke={colors.lavender}
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
          <SvgText x={plot.x1} y={geometry.probableY - 4} fill={colors.lavender} fontSize={11} textAnchor="end">
            {`Probable ${PROBABLE_SRR.toFixed(2)}`}
          </SvgText>

          {geometry.d ? (
            <Path
              d={geometry.d}
              stroke={colors.peach}
              strokeWidth={2.5}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}
          {geometry.last ? <Circle cx={geometry.last.x} cy={geometry.last.y} r={4} fill={dotColor} /> : null}
        </Svg>
      ) : null}
    </View>
  );
}

function lastNonNull(values: readonly (number | null)[]): number | null {
  for (let i = values.length - 1; i >= 0; i--) {
    const value = values[i];
    if (value != null) return value;
  }
  return null;
}

/** Whole numbers as "6", everything else to one decimal: "5.5". */
function formatTick(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
