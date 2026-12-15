import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { planHref, type NousLoad, type NousOverview, type NousPlanRow } from '@/lib/nous-types';
import { useT } from '@/lib/i18n';
import type { PlanCompletion } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { livePlanLists, planSections } from '@/lib/plan-logic';
import { colors, radius, space } from '@/lib/theme';
import { text } from '@/ui/kit';
import { Progress } from '@/ui/plan-card';
import { PLAN_TONE, PlanChip, planCardStyle, usePlanReports, usePlanState } from '@/ui/plan-state';

/**
 * The dock's Live stats (NousLiveStats): "Plans completed", rooms and agents by state, then every open plan, those on a pane first
 * with their active mark (closed ones with work left whose pane is open too), then those on no pane, each running first, then waiting on
 * the operator, then those closed with work left (SpaceApp 51b41fe908, 35308ee4e9); a row opens the plan.
 */
export function LiveStats({ overview, completion }: { overview: NousOverview | null; completion: PlanCompletion | null }) {
  const t = useT();
  const router = useRouter();
  const { conn, client } = useSession();
  const live = overview?.live;
  // The Load view's own figures (operator 13/11 07:51 BKK, nous_msg:ceb66b03), read again with each overview, as the dock's Live.
  const [load, setLoad] = useState<NousLoad | null>(null);
  useEffect(() => {
    if (!conn) return;
    let cancelled = false;
    client.load(conn, '1h').then((next) => { if (!cancelled) setLoad(next); }, () => {});
    return () => { cancelled = true; };
  }, [conn, client, overview]);
  const loadPercent = load?.overall == null ? '—' : `${Math.round(load.overall)}%`;
  const reportOf = usePlanReports();
  const now = Date.now();
  const ordered = (plans: NousPlanRow[]) => {
    const { running, you, rest } = planSections(plans, reportOf, now);
    return [...running, ...you, ...rest];
  };
  const lists = livePlanLists<NousPlanRow>(overview?.plans ?? [], overview?.closedPlans);
  const onPlans = ordered(lists.on);
  const offPlans = ordered(lists.off);
  const activePlans = onPlans.filter((plan) => plan.active).length;
  const percent = completion?.total ? Math.round((completion.completed / completion.total) * 100) : 0;
  // Each count opens the Panes tab on its own filter (operator nous_msg:ad2b3a6a, panes-logic.ts tileChoice); `at` makes a repeated tap count.
  const counts: Array<[string, number | undefined, boolean, string]> = [
    ['Rooms', live?.rooms, false, 'rooms'], ['Running', live?.agents.running, false, 'working'], ['Idle', live?.agents.idle, false, 'idle'],
    ['Waiting', live?.agents.waiting, Boolean(live?.agents.waiting), 'waiting'], ['On a plan', overview ? onPlans.length : undefined, false, 'plans'],
  ];
  return (
    <View style={styles.wrap} accessibilityLabel={t('Live stats')}>
      {completion?.total ? (
        <View style={styles.completion} accessibilityLabel={t('Plans completed {completed} of {total}, {percent}%', { completed: completion.completed, total: completion.total, percent })}>
          <Text style={styles.completionLabel}>{t('Plans completed')}</Text>
          <View style={styles.flex}><Progress percent={percent} /></View>
          <Text style={styles.completionCount}>{completion.completed} / {completion.total}</Text>
          <Text style={styles.completionCount}>{percent}%</Text>
        </View>
      ) : null}
      <View style={styles.counts}>
        {counts.map(([label, value, attention, tile]) => (
          <Pressable key={label} accessibilityRole="button" onPress={() => router.navigate({ pathname: '/panes', params: { tile, at: String(Date.now()) } })}
            accessibilityLabel={t('Open the panes: {label} {value}', { label: t(label), value: value ?? '—' })}
            style={({ pressed }) => [styles.count, attention && styles.attention, pressed && styles.pressed]}>
            <Text style={styles.value}>{value ?? '—'}</Text>
            <Text style={text.muted}>{t(label)}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" onPress={() => router.navigate('/load')} style={({ pressed }) => [styles.count, load?.limit ? styles.attention : null, pressed && styles.pressed]}
          accessibilityLabel={load ? t('Open the Load view: {percent} of capacity in use, target {target}%', { percent: loadPercent, target: load.target }) : t('Open the Load view')}>
          <Text style={styles.value}>{loadPercent}</Text>
          <Text style={text.muted}>{t('Load')}{load ? ` · ${t('target {target}%', { target: load.target })}` : ''}</Text>
        </Pressable>
      </View>
      {onPlans.length ? (
        <View style={styles.legend}><View style={[styles.dot, styles.dotActive]} /><Text style={text.muted}>{t('Active {active} · On a pane {count}', { active: activePlans, count: onPlans.length })}</Text></View>
      ) : null}
      {onPlans.map((plan) => <PlanRow key={plan.id} plan={plan} />)}
      {offPlans.length ? <Text style={[text.muted, styles.legend]}>{t('Not on a pane {count}', { count: offPlans.length })}</Text> : null}
      {offPlans.map((plan) => <PlanRow key={plan.id} plan={plan} />)}
      {lists.closed.length ? <Text style={[text.muted, styles.legend]}>{t('Closed with work left {count}', { count: lists.closed.length })}</Text> : null}
      {lists.closed.map((plan) => <PlanRow key={plan.id} plan={plan} />)}
    </View>
  );
}

function PlanRow({ plan }: { plan: NousPlanRow }) {
  const t = useT();
  const router = useRouter();
  const stateOf = usePlanState();
  const where = plan.pane ?? (plan.paneClosed ? t('Pane closed') : t('No pane'));
  const { tone, label } = stateOf(plan);
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(planHref(plan.id))} style={({ pressed }) => [styles.row, planCardStyle(tone), pressed && styles.pressed]}
      accessibilityLabel={t('Open the plan {title}, {label}, {where}, {progress}%', { title: plan.title, label, where, progress: plan.progress })}>
      <View style={styles.rowHead}>
        <Text style={styles.name} numberOfLines={1}>{plan.pane ? `${plan.pane} · ${plan.title}` : plan.title}</Text>
        <Text style={styles.percent}>{plan.progress}%</Text>
      </View>
      <View style={styles.rowFoot}><PlanChip tone={tone} label={label} /><View style={styles.flex}><Progress percent={plan.progress} color={PLAN_TONE[tone].color} /></View></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  flex: { flex: 1 },
  completion: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  completionLabel: { color: colors.text, fontSize: 13, fontWeight: '600' },
  completionCount: { color: colors.muted, fontSize: 13 },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  count: { flexBasis: '30%', flexGrow: 1, padding: space.md, borderRadius: radius.sm, backgroundColor: colors.raised, gap: 2 },
  attention: { borderWidth: 1, borderColor: colors.warning },
  value: { color: colors.text, fontSize: 22, fontWeight: '700' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.xs },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.soft },
  dotActive: { backgroundColor: colors.success },
  row: { gap: space.xs, minHeight: 44, borderRadius: radius.sm, paddingVertical: space.sm, paddingHorizontal: space.sm },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rowFoot: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pressed: { opacity: 0.75 },
  name: { flex: 1, color: colors.text, fontSize: 14 },
  percent: { color: colors.muted, fontSize: 13, minWidth: 36, textAlign: 'right' },
});
