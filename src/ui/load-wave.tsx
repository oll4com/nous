import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { wavePaths, yOf, type Bounds } from '@/lib/load-logic';
import { colors, radius } from '@/lib/theme';

const GRAPH_HEIGHT = 150;

/**
 * The graph: the filled curve, the target as a dashed line and nothing written on it. While the tab is shown a light sweeps across it
 * and the newest point pulses (native-driver animations); otherwise, and under reduced motion, it stands still.
 */
export function LoadWave({ values, target, animate, label, bounds }: { values: number[]; target: number; animate: boolean; label: string; bounds?: Bounds }) {
  const [width, setWidth] = useState(0);
  const [sweep] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  const [reduced, setReduced] = useState(false);
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then(setReduced); }, []);
  const moving = animate && !reduced && width > 0;
  useEffect(() => {
    if (!moving) return;
    const loops = [
      Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 6_000, easing: Easing.linear, useNativeDriver: true })),
      Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1_600, easing: Easing.out(Easing.quad), useNativeDriver: true })),
    ];
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [moving, sweep, pulse]);
  const { line, area, head } = wavePaths(values, Math.max(width, 1), GRAPH_HEIGHT, 6, bounds);
  const targetY = yOf(target, GRAPH_HEIGHT, 6, bounds);
  return (
    <View style={styles.graph} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} accessible accessibilityRole="image" accessibilityLabel={label}>
      {width ? (
        <Svg width={width} height={GRAPH_HEIGHT}>
          <Defs>
            <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.accent} stopOpacity={0.5} />
              <Stop offset="1" stopColor={colors.accent} stopOpacity={0.02} />
            </LinearGradient>
          </Defs>
          <Line x1={0} y1={targetY} x2={width} y2={targetY} stroke={colors.accent} strokeOpacity={0.35} strokeDasharray="4 6" />
          <Line x1={0} y1={GRAPH_HEIGHT - 6} x2={width} y2={GRAPH_HEIGHT - 6} stroke={colors.accent} strokeOpacity={0.12} />
          <Path d={area} fill="url(#fill)" />
          <Path d={line} stroke={colors.accent} strokeWidth={2} fill="none" />
        </Svg>
      ) : null}
      {moving ? (
        <Animated.View pointerEvents="none" style={[styles.light, { transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-80, width + 80] }) }] }]} />
      ) : null}
      {width ? (
        <>
          {moving ? (
            <Animated.View pointerEvents="none" style={[styles.dot, styles.halo, { left: head[0] - 6, top: head[1] - 3,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 4] }) }] }]} />
          ) : null}
          <View pointerEvents="none" style={[styles.dot, { left: head[0] - 6, top: head[1] - 3 }]} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  graph: { height: GRAPH_HEIGHT, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  light: { position: 'absolute', top: 0, bottom: 0, width: 80, backgroundColor: colors.accent, opacity: 0.08 },
  dot: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  halo: { backgroundColor: colors.accent },
});
