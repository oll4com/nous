import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { caps, useT, type Translate } from '@/lib/i18n';
import { planHref, type NousClosedPlanRow, type NousPlanHold, type NousPlanHolds, type NousPlanRow } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { useRemembered } from '@/lib/ui-state';
import { colors, radius, space } from '@/lib/theme';
import { dateClock } from '@/lib/when';
import { IconButton, text } from '@/ui/kit';
import { Progress } from '@/ui/plan-card';
import { PLAN_TONE, PlanChip, planCardStyle, usePlanReports, usePlanState } from '@/ui/plan-state';
import { closedWithWorkLeft, planSections, searchPlans, type PlanTone } from '@/lib/plan-logic';
import { SignedOut } from '@/ui/signed-out';

/**
 * The dock's Plans view (NousPlanMap): the server-wide holds, what to unblock first, the dates, and every plan grouped by what it
 * waits on. The dock's diagram is for a desktop (hidden under 40rem); the phone shows the list, as the narrow dock does.
 */
type Blocker = NousPlanHolds['unblockFirst'][number];
type GroupKey = NousPlanHold['kind'] | 'NONE';
const KIND_LABELS: Record<Blocker['kind'], string> = {
  OPERATOR: 'You', THIRD_PARTY: 'Third party', PROMOTE: 'Promote', NOUS: 'Nous', SERVER: 'Server', PLAN: 'Plan', DATE: 'Date', FINISH: 'Finish',
};
const WHO_LABELS: Record<string, string> = { ...KIND_LABELS, AGENT: 'Agent' };
const KIND_COLORS: Partial<Record<Blocker['kind'], string>> = { OPERATOR: colors.warning, SERVER: colors.danger, THIRD_PARTY: colors.accent, PROMOTE: colors.success };
const GROUPS: Array<[GroupKey, string]> = [
  ['OPERATOR', 'Waits on you'], ['THIRD_PARTY', 'Waits on a third party'], ['PROMOTE', 'Waits on a promote'], ['NOUS', 'Waits on Nous'],
  ['SERVER', 'Held by the server'], ['PLAN', 'Waits on another plan'], ['DATE', 'Waits for a date'], ['NONE', 'No wait recorded'],
];
const GROUP_TITLE = new Map(GROUPS);
const plural = (t: Translate, count: number, one: string, many: string) => t(count === 1 ? one : many, { count });
const DATES_SHOWN = 6;
/** A plan's resume time (a wait for a date) or due date, for sorting inside its group. */
const sortTime = (plan: NousPlanRow) => plan.hold?.kind === 'DATE' && plan.hold.until ? plan.hold.until : plan.dueAt ?? null;
/** Inside a group: dependency depth, then the soonest date, then the title. */
const byLevelThenTime = (left: NousPlanRow, right: NousPlanRow) =>
  (left.level ?? 0) - (right.level ?? 0) || (sortTime(left) ?? '9').localeCompare(sortTime(right) ?? '9') || left.title.localeCompare(right.title);

export default function PlansScreen() {
  const t = useT();
  const router = useRouter();
  const openPlan = (id: string) => router.push(planHref(id));
  const { conn } = useSession();
  const { overview } = useNous();
  const [allDates, setAllDates] = useRemembered('plans.allDates', false);
  const [query, setQuery] = useState('');
  const reportOf = usePlanReports();
  const now = Date.now();
  if (!conn) return <SignedOut />;
  if (!overview) return <View style={[styles.screen, styles.center]}><ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the plans')} /></View>;
  const plans = overview.plans;
  const closed = closedWithWorkLeft(overview.closedPlans);
  if (!plans.length && !closed.length) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Text style={styles.emptyTitle}>{t('No open plans')}</Text>
        <Text style={[text.muted, styles.centerText]}>{t('Plans you or Nous record appear here with what they wait on, their dates and what depends on what.')}</Text>
      </View>
    );
  }
  const holds = overview.planHolds ?? { holds: [], unblockFirst: [], dates: [] };
  const byId = new Map(plans.map((plan) => [plan.id, plan]));
  const titleOf = (id: string) => byId.get(id)?.title ?? id;
  const chip = (id: string) => (
    <Pressable key={id} accessibilityRole="button" accessibilityLabel={t('Open the plan {title}', { title: titleOf(id) })} onPress={() => openPlan(id)} style={styles.chip}>
      <Text style={styles.chipText} numberOfLines={1}>{titleOf(id)}</Text>
    </Pressable>
  );
  // The search (operator nous_msg:ceb66b03) narrows the plans and their counts; holds, Unblock first and Dates stay whole.
  const shown = searchPlans(plans, query);
  const shownClosed = searchPlans(closed, query);
  // Operator 31/10 15:57: running plans first, then those waiting on him, then the rest by what they wait on.
  const sections = planSections(shown, reportOf, now);
  const overdue = holds.dates.filter((date) => date.kind === 'DUE' && date.overdue).length;
  const groups = GROUPS.map(([key, title]) => ({ key, title, plans: sections.rest.filter((plan) => (plan.hold?.kind ?? 'NONE') === key).sort(byLevelThenTime) }))
    .filter((group) => group.plans.length);
  const dates = allDates ? holds.dates : holds.dates.slice(0, DATES_SHOWN);

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.summary}>
          <Text style={styles.summaryMain}>{plural(t, shown.length, '{count} open plan', '{count} open plans')}</Text>
          <Pill tone="running" text={`${t('Running now')} ${sections.running.length}`} />
          <Pill tone="you" text={`${t('Waits on you')} ${sections.you.length}`} />
          <Pill tone="idle" text={`${t('Other')} ${sections.rest.length}`} />
          {overdue ? <Text style={[styles.badge, styles.badgeOverdue]}>{t('{count} overdue', { count: overdue })}</Text> : null}
        </View>

        <View style={styles.search}>
          <TextInput value={query} onChangeText={setQuery} style={[styles.input, styles.flex]} placeholder={t('Search plans')} placeholderTextColor={colors.muted}
            accessibilityLabel={t('Search plans')} returnKeyType="search" />
          {query ? <IconButton icon="x" label={t('Clear the search')} onPress={() => setQuery('')} /> : null}
        </View>
        {query && !shown.length && !shownClosed.length ? <Text style={text.muted}>{t('No plan matches.')}</Text> : null}

        {holds.holds.length ? (
          <View style={styles.holds} accessibilityRole="alert">
            <Text style={styles.holdsTitle}>{t('Holding every plan')}</Text>
            {holds.holds.map((hold) => <Text key={hold.kind} style={text.body}>{hold.text}{hold.since ? ` ${t('Since {at}.', { at: dateClock(hold.since) })}` : ''}</Text>)}
          </View>
        ) : null}

        <View style={styles.section} accessibilityLabel={`${t('Running now')}, ${sections.running.length}`}>
          <Text accessibilityRole="header" style={[styles.h, { color: PLAN_TONE.running.color }]}>{t('Running now')} · {sections.running.length}</Text>
          {sections.running.length ? sections.running.map((plan) => <PlanItem key={plan.id} plan={plan} chip={chip} />)
            : <Text style={text.muted}>{t('No pane is working on a plan right now.')}</Text>}
        </View>
        {sections.you.length ? (
          <View style={styles.section} accessibilityLabel={`${t('Waits on you')}, ${sections.you.length}`}>
            <Text accessibilityRole="header" style={[styles.h, { color: PLAN_TONE.you.color }]}>{t('Waits on you')} · {sections.you.length}</Text>
            {[...sections.you].sort(byLevelThenTime).map((plan) => <PlanItem key={plan.id} plan={plan} chip={chip} />)}
          </View>
        ) : null}
        <View style={styles.section} accessibilityLabel={t('Everything else')}>
          <Text accessibilityRole="header" style={styles.h}>{t('Everything else')} · {sections.rest.length}</Text>
          {groups.map((group) => (
            <View key={group.key} style={styles.group}>
              <View style={styles.groupHead}><Text style={styles.groupTitle}>{caps(t(group.title))}</Text><Text style={styles.count}>{group.plans.length}</Text></View>
              {group.plans.map((plan) => <PlanItem key={plan.id} plan={plan} chip={chip} />)}
            </View>
          ))}
        </View>
        {/* Operator nous_msg:8076f33e: plans closed with work left (under 100% or parked) stay in sight. */}
        {shownClosed.length ? (
          <View style={styles.section} accessibilityLabel={`${t('Closed with work left')}, ${shownClosed.length}`}>
            {/* The web's two headings (Space 2a69a3128b) */}
            <Text accessibilityRole="header" style={styles.h}>{t('Closed with work left')}</Text>
            <View style={styles.groupHead}><Text style={styles.groupTitle}>{caps(t('Under 100% or parked'))}</Text><Text style={styles.count}>{shownClosed.length}</Text></View>
            {shownClosed.map((plan) => <ClosedItem key={plan.id} plan={plan} />)}
          </View>
        ) : null}
        <View style={styles.section} accessibilityLabel={t('Unblock first')}>
          <Text accessibilityRole="header" style={styles.h}>{t('Unblock first')}</Text>
          {holds.unblockFirst.length ? holds.unblockFirst.map((item) => (
            <View key={`${item.kind}:${item.planIds.join(',') || item.what}`} style={styles.unblock}>
              <View style={styles.unblockTop}>
                <Text style={[styles.kind, { color: KIND_COLORS[item.kind] ?? colors.muted, borderColor: KIND_COLORS[item.kind] ?? colors.border }]}>{t(KIND_LABELS[item.kind])}</Text>
                <Text style={[text.muted, styles.flex]} accessibilityLabel={plural(t, item.unsticks, 'Clearing it lets {count} plan move', 'Clearing it lets {count} plans move')}>{plural(t, item.unsticks, '{count} plan', '{count} plans')}</Text>
              </View>
              {item.kind === 'FINISH' ? (
                <Pressable accessibilityRole="button" onPress={() => openPlan(item.planIds[0]!)} style={styles.finish}><Text style={styles.link}>{titleOf(item.planIds[0]!)}</Text></Pressable>
              ) : <Text style={text.body}>{item.what}</Text>}
              {item.kind === 'SERVER' ? <Text style={text.muted}>{t('Holds every plan')}</Text>
                : item.kind === 'FINISH' ? <Text style={text.muted}>{t('Other plans depend on it')}</Text>
                : <View style={styles.holdsRow}><Text style={text.muted}>{t('Holds')}</Text>{item.planIds.map(chip)}</View>}
            </View>
          )) : <Text style={text.muted}>{t('Nothing to unblock: no plan waits on you, a third party, a promote, Nous or the server.')}</Text>}
        </View>

        {holds.dates.length ? (
          <View style={styles.section} accessibilityLabel={t('Dates')}>
            <Text accessibilityRole="header" style={styles.h}>{t('Dates')}</Text>
            {dates.map((date) => (
              <Pressable key={`${date.kind}:${date.planId}`} accessibilityRole="button" onPress={() => openPlan(date.planId)} style={styles.date}>
                <View style={styles.dateTop}>
                  <Text style={[styles.dateWhen, date.overdue && styles.overdue]}>{dateClock(date.at)}</Text>
                  <Text style={text.muted}>{t(date.kind === 'DUE' ? 'Due' : 'Resumes')}</Text>
                  {date.overdue ? <Text style={[styles.badge, styles.badgeOverdue]}>{t(date.kind === 'DUE' ? 'Overdue' : 'Passed')}</Text> : null}
                </View>
                <Text style={styles.link} numberOfLines={2}>{date.title}</Text>
              </Pressable>
            ))}
            {holds.dates.length > DATES_SHOWN ? (
              <Pressable accessibilityRole="button" onPress={() => setAllDates(!allDates)} style={styles.more}>
                <Text style={styles.link}>{allDates ? t('Show fewer dates') : t('Show all {count} dates', { count: holds.dates.length })}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

      </ScrollView>
    </SafeAreaView>
  );
}

/** A count in the summary row, coloured like the plans it counts. */
function Pill({ tone, text: label }: { tone: PlanTone; text: string }) {
  return <Text style={[styles.badge, styles.pill, { color: PLAN_TONE[tone].color, borderColor: PLAN_TONE[tone].color, backgroundColor: PLAN_TONE[tone].tint }]}>{label}</Text>;
}

function PlanItem({ plan, chip }: { plan: NousPlanRow; chip(id: string): React.ReactNode }) {
  const t = useT();
  const router = useRouter();
  const stateOf = usePlanState();
  const hold = plan.hold ?? null;
  const { tone, label } = stateOf(plan);
  const resumes = hold?.kind === 'DATE' ? hold.until : null;
  const phrase = hold ? t(GROUP_TITLE.get(hold.kind)!).toLowerCase() : null;
  return (
    <View style={styles.item}>
      <Pressable accessibilityRole="button" onPress={() => router.push(planHref(plan.id))} style={({ pressed }) => [styles.row, planCardStyle(tone), pressed && styles.pressed]}
        accessibilityLabel={`${t('Open the plan {title}', { title: plan.title })}, ${t(label)}, ${plan.progress}%${phrase ? `, ${phrase}` : ''}${plan.overdue ? `, ${t('overdue')}` : ''}`}>
        <View style={styles.rowHead}>
          <Text style={styles.rowTitle}>{plan.title}</Text>
          <Text style={styles.rowPct}>{plan.progress}%</Text>
        </View>
        <PlanChip tone={tone} label={t(label)} />
        <Progress percent={plan.progress} color={PLAN_TONE[tone].color} />
        {hold && hold.kind !== 'PLAN' ? <Text style={text.body} numberOfLines={3}>{hold.what}</Text> : null}
        <View style={styles.meta}>
          <Text style={text.muted}>{plan.pane ? `${plan.pane}${plan.room ? ` · ${plan.room}` : ''}` : plan.paneClosed ? t('Pane closed') : t('No pane')}</Text>
          {resumes ? <Text style={text.muted}>{t('Resumes {at}', { at: dateClock(resumes) })}</Text> : null}
          {plan.dueAt ? <Text style={[text.muted, plan.overdue && styles.overdue]}>{t('Due {at}', { at: dateClock(plan.dueAt) })}{plan.overdue ? ` · ${t('overdue')}` : ''}</Text> : null}
        </View>
      </Pressable>
      {plan.dependsOn?.length ? <View style={styles.holdsRow}><Text style={text.muted}>{t('Needs')}</Text>{plan.dependsOn.map(chip)}</View> : null}
    </View>
  );
}

/** A closed plan with work left: its progress at close, why it closed, and each condition that reopens it (as the web's ClosedPlanDetail). */
function ClosedItem({ plan }: { plan: NousClosedPlanRow }) {
  const t = useT();
  const router = useRouter();
  const parked = plan.parked;
  const closedAt = t('Closed at {progress}%', { progress: plan.progress });
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(planHref(plan.id))} style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityLabel={`${t('Open the plan {title}', { title: plan.title })}, ${closedAt}`}>
      <View style={styles.rowHead}>
        <Text style={styles.rowTitle}>{plan.title}</Text>
        <Text style={styles.rowPct}>{plan.progress}%</Text>
      </View>
      <Progress percent={plan.progress} color={colors.muted} />
      <Text style={text.muted}>{closedAt} · {plan.pane ? `${plan.pane}${plan.room ? ` · ${plan.room}` : ''}` : plan.paneClosed ? t('Pane closed') : t('No pane')}</Text>
      {parked ? <Text style={text.body}>{t('Why: {reason}', { reason: parked.reason })}</Text>
        : <Text style={text.muted}>{t('No reason or condition to reopen it was recorded.')}</Text>}
      {parked?.conditions?.length ? (
        <View style={styles.conditions} accessibilityLabel={t('Conditions to reopen')}>
          <Text style={styles.groupTitle}>{caps(t('Conditions to reopen'))} · {parked.met}/{parked.total}</Text>
          {parked.conditions.map((condition, index) => {
            const met = condition.state === 'MET';
            return (
              <View key={index} style={styles.condition}>
                <Text style={[styles.kind, { color: met ? colors.success : colors.warning, borderColor: met ? colors.success : colors.warning }]}>{t(met ? 'Met' : 'Pending')}</Text>
                <Text style={[text.body, styles.flex]}>
                  {/* Only the app's own words go through t(), never a server id (as Space ed27145eeb). */}
                  {WHO_LABELS[condition.who] ? t(WHO_LABELS[condition.who]) : condition.who} · {condition.what}{condition.at ? ` · ${dateClock(condition.at)}` : ''}
                  {condition.metAt ? ` · ${t('met {date}', { date: dateClock(condition.metAt) })}` : ''}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xl },
  centerText: { textAlign: 'center' },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  content: { padding: space.lg, gap: space.lg },
  flex: { flex: 1 },
  pressed: { opacity: 0.8 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  summaryMain: { color: colors.text, fontSize: 16, fontWeight: '700' },
  badge: { fontSize: 12, fontWeight: '700', borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2, overflow: 'hidden' },
  pill: { borderWidth: 1, fontSize: 13 },
  badgeOverdue: { backgroundColor: colors.danger, color: colors.bg },
  holds: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surface, padding: space.md, gap: space.xs },
  holdsTitle: { color: colors.danger, fontSize: 15, fontWeight: '700' },
  section: { gap: space.sm },
  h: { color: colors.text, fontSize: 17, fontWeight: '700' },
  unblock: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.xs },
  unblockTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  kind: { fontSize: 12, fontWeight: '700', borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2 },
  finish: { minHeight: 44, justifyContent: 'center' },
  link: { color: colors.accent, fontSize: 15, fontWeight: '600', lineHeight: 21 },
  holdsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.xs },
  chip: { minHeight: 36, maxWidth: '100%', justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  date: { minHeight: 44, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 2 },
  dateTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dateWhen: { color: colors.text, fontSize: 13, fontWeight: '700' },
  overdue: { color: colors.danger },
  more: { minHeight: 44, justifyContent: 'center' },
  group: { gap: space.sm },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.xs },
  groupTitle: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  count: { color: colors.text, fontSize: 12, fontWeight: '700', backgroundColor: colors.soft, borderRadius: radius.sm, paddingHorizontal: space.sm, overflow: 'hidden' },
  item: { gap: space.xs },
  row: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.xs, minHeight: 44 },
  rowHead: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  rowTitle: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  rowPct: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md },
  conditions: { gap: space.xs, paddingTop: space.xs },
  condition: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
});
