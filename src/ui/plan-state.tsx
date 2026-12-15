import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { planTone, type PlanTone } from '@/lib/plan-logic';
import { useNous } from '@/lib/nous-store';
import { colors, radius, space } from '@/lib/theme';
import { useT } from '@/lib/i18n';

/**
 * Operator 31/10 14:08: a running plan must be impossible to miss, in every place a plan shows. Running is a bright green, apart from the
 * app's teal accent; the rest are grey, amber or red. Each tone tints its card and draws its left bar.
 */
export const PLAN_TONE: Record<PlanTone, { color: string; tint: string }> = {
  running: { color: '#3fd97f', tint: 'rgba(63, 217, 127, 0.15)' },
  you: { color: colors.warning, tint: 'rgba(239, 197, 108, 0.14)' },
  idle: { color: colors.muted, tint: 'rgba(162, 167, 173, 0.08)' },
  blocked: { color: colors.warning, tint: 'rgba(239, 197, 108, 0.14)' },
  failed: { color: colors.danger, tint: 'rgba(255, 122, 140, 0.14)' },
  done: { color: colors.success, tint: 'rgba(101, 216, 163, 0.08)' },
};

/** The card around a plan: its tone's tint and a 4 pt bar on the left. */
export const planCardStyle = (tone: PlanTone): ViewStyle => ({ backgroundColor: PLAN_TONE[tone].tint, borderLeftWidth: 4, borderLeftColor: PLAN_TONE[tone].color });

type Row = Parameters<typeof planTone>[0] & { id: string };

/** Each plan's newest pane report (the pane board), so a pane between two turns keeps its plan running. */
export function usePlanReports(): (id: string) => string | null {
  const { board } = useNous();
  const reports = useMemo(() => {
    const map = new Map<string, string>();
    for (const pane of board?.rooms.flatMap((room) => room.panes) ?? []) {
      const at = pane.report?.at;
      if (pane.plan && at && at > (map.get(pane.plan.id) ?? '')) map.set(pane.plan.id, at);
    }
    return map;
  }, [board]);
  return (id) => reports.get(id) ?? null;
}

/** A plan's state from its overview row and its pane's report (plan-logic.ts planTone). */
export function usePlanState(): (row: Row) => { tone: PlanTone; label: string } {
  const reportOf = usePlanReports();
  const now = Date.now();
  return (row) => planTone(row, reportOf(row.id), now);
}

/** The state chip: Running with a pulsing dot, or what it waits on. */
export function PlanChip({ tone, label }: { tone: PlanTone; label: string }) {
  const color = PLAN_TONE[tone].color;
  const t = useT();
  return (
    <View style={[styles.chip, { borderColor: color }]} accessibilityLabel={t(label)}>
      <Dot color={color} pulse={tone === 'running'} />
      <Text style={[styles.label, { color }]} numberOfLines={1}>{t(label)}</Text>
    </View>
  );
}

function Dot({ color, pulse }: { color: string; pulse: boolean }) {
  const opacity = useSharedValue(1);
  useEffect(() => {
    // Reanimated keeps it still when the phone asks for reduced motion.
    opacity.value = pulse ? withRepeat(withSequence(withTiming(0.25, { duration: 700 }), withTiming(1, { duration: 700 })), -1) : 1;
  }, [pulse, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: space.sm, paddingVertical: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { fontSize: 12, fontWeight: '700' },
});
