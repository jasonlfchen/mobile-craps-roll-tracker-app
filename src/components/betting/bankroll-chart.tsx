import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { colors } from '@/theme/tokens';

import { buildBankrollGeometry } from './bankroll-geometry';

type BankrollChartProps = {
  /** Bankroll after each roll; index 0 is the starting bankroll. */
  series: readonly number[];
  label: string;
  height?: number;
};

/**
 * The bankroll after each roll, with the starting bankroll as a dashed reference line. Green above
 * the start, red below it. It fills the width of its parent and is one accessible image with a spoken summary.
 */
export function BankrollChart({ series, label, height = 200 }: BankrollChartProps) {
  const [width, setWidth] = useState(0);
  const geometry = useMemo(() => buildBankrollGeometry(series, width, height), [series, width, height]);
  const start = series[0] ?? 0;
  const end = series[series.length - 1] ?? 0;
  const endColor = end > start ? colors.success : end < start ? colors.danger : colors.lavender;

  return (
    <View
      style={{ height, alignSelf: 'stretch' }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          {geometry.yTicks.map((tick) => (
            <Line
              key={`grid-${tick.value}`}
              x1={geometry.plot.x0}
              x2={geometry.plot.x1}
              y1={tick.y}
              y2={tick.y}
              stroke={colors.border}
              strokeWidth={1}
            />
          ))}

          {geometry.yTicks.map((tick) => (
            <SvgText
              key={`y-${tick.value}`}
              x={geometry.plot.x0 - 6}
              y={tick.y + 4}
              fill={colors.textMuted}
              fontSize={11}
              textAnchor="end"
            >
              {`$${tick.value}`}
            </SvgText>
          ))}

          {geometry.xTicks.map((tick) => (
            <SvgText
              key={`x-${tick.roll}`}
              x={tick.x}
              y={geometry.plot.y1 + 16}
              fill={colors.textMuted}
              fontSize={11}
              textAnchor="middle"
            >
              {String(tick.roll)}
            </SvgText>
          ))}

          <Line
            x1={geometry.plot.x0}
            x2={geometry.plot.x1}
            y1={geometry.startY}
            y2={geometry.startY}
            stroke={colors.lavender}
            strokeWidth={1}
            strokeDasharray="4 4"
          />

          <Path d={geometry.d} stroke={endColor} strokeWidth={2} fill="none" />
          <Circle cx={geometry.last.x} cy={geometry.last.y} r={4} fill={endColor} />
        </Svg>
      ) : null}
    </View>
  );
}
