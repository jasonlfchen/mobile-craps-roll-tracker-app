import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';

import { buildSparklinePath } from '@/components/stats/sparkline-path';
import { colors } from '@/theme/tokens';

type SparklineProps = {
  /** Values in order; null entries (no data yet) are skipped, not drawn as zero. */
  values: readonly (number | null)[];
  height?: number;
  color?: string;
  strokeWidth?: number;
};

/**
 * Minimal line chart for a single series. It fills the width of its parent, so it
 * never draws wider than the card it sits in. Scales to its own min and max.
 */
export function Sparkline({ values, height = 72, color = colors.peach, strokeWidth = 2.5 }: SparklineProps) {
  // Measured from the parent. Nothing is drawn until the first layout pass reports a width.
  const [width, setWidth] = useState(0);
  const path = useMemo(() => buildSparklinePath(values, width, height), [values, width, height]);

  return (
    <View
      style={{ height, alignSelf: 'stretch' }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessibilityRole="image"
      accessibilityLabel="Sparkline of running SRR">
      {width > 0 ? (
        <Svg width={width} height={height}>
          {path.d ? (
            <Path d={path.d} stroke={color} strokeWidth={strokeWidth} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          ) : null}
          {path.last ? <Circle cx={path.last.x} cy={path.last.y} r={4} fill={color} /> : null}
        </Svg>
      ) : null}
    </View>
  );
}
