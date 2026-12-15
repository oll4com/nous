import Feather from '@expo/vector-icons/Feather';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useForegroundPoll } from '@/lib/foreground';
import { attempt, messageOf, whileBusy } from '@/lib/busy';
import { caps, useT } from '@/lib/i18n';
import { goalSig } from '@/lib/mobile-link';
import { NOUS_GOAL_HISTORY_KINDS, planHref, type NousGoal, type NousGoalHistoryEntry, type NousGoalHistoryKind, type NousGoalHistoryPage, type NousGoalsView, type NousPlanRow } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { DEMO, useSession } from '@/lib/session';
import { uiState, useRemembered } from '@/lib/ui-state';
import { colors, radius, space } from '@/lib/theme';
import { dateClock } from '@/lib/when';
import { useConfirm } from '@/ui/confirm';
import { Button, IconButton, Notice, text } from '@/ui/kit';
import { Progress } from '@/ui/plan-card';
import { PLAN_TONE, PlanChip, planCardStyle, usePlanState } from '@/ui/plan-state';
import { Sensitive } from '@/ui/sensitive';
import { SignedOut } from '@/ui/signed-out';

/**
 * The dock's Goals: the operator's standing objectives in priority order, with what Nous recorded on each (progress, criteria,
 * plans, what it waits on, its last move), the loop's state and the cost per goal. Add, edit, reorder, pause, resume, drop,
 * reopen, delete: the operator's hands only; Nous marks a goal achieved.
 */
type GoalView = NousGoalsView['goals'][number];
type Act = (work: () => Promise<unknown>, fallback: string) => Promise<boolean>;
const STATUS_LABELS: Record<NousGoal['status'], string> = { ACTIVE: 'Active', PAUSED: 'Paused', ACHIEVED: 'Achieved', DROPPED: 'Dropped' };
const STATUS_COLORS: Record<NousGoal['status'], string> = { ACTIVE: colors.accent, PAUSED: colors.warning, ACHIEVED: colors.success, DROPPED: colors.muted };
const WAIT_LABELS: Record<NonNullable<NousGoal['waitsOn']>['kind'], string> = {
  OPERATOR: 'You', DATE: 'A date', PROMOTE: 'A promote', THIRD_PARTY: 'A third party', PLAN: 'A plan', NOUS: 'Nous', SERVER: 'The server',
};
const money = (usd: number) => `$${usd.toFixed(2)}`;
const GOALS_POLL_MS = 10_000;
// Space's own facts stay readable under Hide sensitive data; every other fact is the goal's own words (dock NousGoals.tsx).
const OPEN_FACTS = new Set(['Limit', 'Next turn', 'Cost']);

export default function GoalsScreen() {
  const t = useT();
  const { conn, client } = useSession();
  const { overview, refresh } = useNous();
  const [view, setView] = useState<NousGoalsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();
  const load = useCallback(async () => {
    if (!conn) return;
    const read = await attempt(() => client.goals(conn));
    if (read.ok) setView(read.value.view ?? null); else setError(messageOf(read.error, t('The goals could not be loaded.')));
  }, [conn, client, t]);
  // Read every 10 s while the view is in front, as the dock does while it is open.
  useForegroundPoll(load, GOALS_POLL_MS);
  const act: Act = async (work, fallback) => {
    setError(null);
    const done = await whileBusy(setBusy, async () => { await work(); await load(); });
    if (!done.ok) setError(messageOf(done.error, t(fallback)));
    else void refresh().catch(() => undefined);
    return done.ok;
  };
  // A deleted goal's open card and log are forgotten.
  useEffect(() => {
    if (!view) return;
    const ids = view.goals.map((goal) => goal.id);
    uiState.prune('goal:', ids);
    uiState.prune('goal-log:', ids);
    uiState.prune('goal-kind:', ids);
  }, [view]);
  // App Studio's demo build only: /goals?state=open shows the first goal opened, with its plans, for the screenshot.
  const { state: demoState } = useLocalSearchParams<{ state?: string }>();
  if (!conn) return <SignedOut />;
  const add = () => {
    const value = draft.trim();
    if (!value) return;
    void act(() => client.createGoal(conn, value), 'The goal could not be added.').then((ok) => { if (ok) setDraft(''); });
  };
  const goals = view?.goals ?? [];
  const open = goals.filter((goal) => goal.status === 'ACTIVE' || goal.status === 'PAUSED');
  const closed = goals.filter((goal) => goal.status === 'ACHIEVED' || goal.status === 'DROPPED');
  const move = (goal: GoalView, direction: -1 | 1) => {
    const ids = open.map((entry) => entry.id);
    const index = ids.indexOf(goal.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    void act(() => client.reorderGoals(conn, ids), 'The goals could not be reordered.');
  };
  const planOf = (id: string) => overview?.plans.find((plan) => plan.id === id);
  const loop = view?.loop;
  const loopState = !loop ? null : loop.held ? 'held' : loop.running ? 'running' : 'on';
  const remove = async (goal: GoalView) => {
    if (!(await confirm({ title: t('Delete this goal?'), message: t('Its log goes with it. Nous keeps the plans it opened.'), confirmLabel: t('Delete') }))) return;
    void act(async () => client.deleteGoal(conn, goal.id, await goalSig(conn, goal, t)), 'The goal could not be deleted.');
  };
  const card = (goal: GoalView, index: number, list: GoalView[], movable: boolean) => (
    <GoalCard key={goal.id} goal={goal} busy={busy} planOf={planOf} act={act} onRemove={() => void remove(goal)}
      onMove={movable && list.length > 1 ? (direction) => move(goal, direction) : undefined} first={index === 0} last={index === list.length - 1}
      demoOpen={DEMO && Boolean(demoState?.startsWith('open')) && movable && index === 0} />
  );
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* The add field behaves like the message composer. */}
        <View style={styles.addRow}>
          <Sensitive style={styles.flex}><TextInput value={draft} onChangeText={setDraft} style={styles.input} multiline maxLength={4_000} placeholder={t('A new goal for Nous')} placeholderTextColor={colors.muted}
            accessibilityLabel={t('New goal')} submitBehavior="submit" onSubmitEditing={add} /></Sensitive>
          <IconButton label={t('Add goal')} icon="plus" tone="primary" disabled={busy || !draft.trim()} onPress={add} />
        </View>
        {loop ? (
          <View style={styles.loop} accessibilityRole="text" accessibilityLiveRegion="polite">
            <View style={[styles.dot, loopState === 'held' ? styles.dotHeld : loopState === 'running' ? styles.dotRunning : null]} />
            <Sensitive style={styles.flex}><Text style={text.muted}>
              {loop.held ? t('Goal loop held: {reason}', { reason: loop.held }) : loop.running ? t('Goal loop on · a goal turn runs now')
                : loop.nextAt ? t('Goal loop on · next goal turn {at}', { at: dateClock(loop.nextAt) })
                : t(open.some((goal) => goal.status === 'ACTIVE') ? 'Goal loop on' : 'Goal loop on · waiting for an active goal')}
            </Text></Sensitive>
          </View>
        ) : null}
        {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
        {view === null && !error ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the goals')} /> : null}
        {view !== null && goals.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t('No goals yet')}</Text>
            <Text style={[text.muted, styles.centerText]}>{t('Write one above, or type /goal followed by what you want in the conversation. Nous breaks it into plans, panes and helpers and keeps at it until it is achieved.')}</Text>
          </View>
        ) : null}
        {open.map((goal, index) => card(goal, index, open, true))}
        {closed.length ? <Text accessibilityRole="header" style={styles.divider}>{caps(t('Achieved or dropped'))}</Text> : null}
        {closed.map((goal, index) => card(goal, index, closed, false))}
      </ScrollView>
      {dialog}
    </SafeAreaView>
  );
}

/** Each kind's name, on the filter chips and on every entry (dock NousGoals.tsx). */
const KIND_LABELS: Record<NousGoalHistoryKind, string> = {
  TURN: 'Turn', BRIEF: 'Brief', PANE: 'Pane', PLAN: 'Plan', REPORT: 'Report', TICKET: 'Ticket', DECISION: 'Decision', CARD: 'Card', DONE: 'Done', GOAL: 'Goal',
};

/**
 * A goal's work history (operator 1/11 03:35 BKK «ανα goal να δω ιστορικό εργασιών», plan clipboard:jNDx8l-vMEl9): what was done for it,
 * newest first and whole, filtered by kind; read when opened, then "Load earlier" pages back. It replaced the goal log.
 */
function GoalHistory({ goalId, open, onToggle }: { goalId: string; open: boolean; onToggle(): void }) {
  const t = useT();
  const { conn, client } = useSession();
  // Each goal's kind stays as the operator left it (nous_msg:40a252b1, dock NousGoals); a kind the goal no longer has reads as All.
  const [kind, setKind] = useRemembered<NousGoalHistoryKind | 'ALL'>(`goal-kind:${goalId}`, 'ALL', (value) => value === 'ALL' || NOUS_GOAL_HISTORY_KINDS.includes(value));
  const [page, setPage] = useState<NousGoalHistoryPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Only the newest read lands: a filter switched mid-read never shows the other filter's page.
  const latest = useRef(0);
  const load = useCallback(async (before?: string) => {
    if (!conn) return;
    const call = ++latest.current;
    setLoading(true);
    setError(null);
    const next = await attempt(() => client.goalHistory(conn, goalId, { before, kind: kind === 'ALL' ? undefined : kind }));
    if (call !== latest.current) return;
    setLoading(false);
    if (!next.ok) { setError(messageOf(next.error, t('The work history could not be loaded.'))); return; }
    setPage((current) => (before && current ? { ...next.value, entries: [...current.entries, ...next.value.entries] } : next.value));
  }, [conn, client, goalId, kind, t]);
  useEffect(() => { if (open) void load(); }, [open, load]);
  useEffect(() => { if (page && kind !== 'ALL' && !page.counts[kind]) choose('ALL'); }, [page, kind]);
  const total = page ? Object.values(page.counts).reduce((sum, count) => sum + (count ?? 0), 0) : 0;
  const chips = page ? [{ id: 'ALL' as const, label: t('All'), count: total },
    ...NOUS_GOAL_HISTORY_KINDS.filter((entry) => page.counts[entry]).map((entry) => ({ id: entry, label: t(KIND_LABELS[entry]), count: page.counts[entry]! }))] : [];
  // Switching the kind starts the list again; the counts (the whole goal's) stay for the chips.
  const choose = (next: NousGoalHistoryKind | 'ALL') => { setPage((current) => current && { ...current, entries: [], hasMore: false }); setKind(next); };
  return (
    <View style={styles.log}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.logToggle}>
        <Text style={styles.logHead}>{open ? '▾' : '▸'} {t('Work history')}{total ? ` · ${total}` : ''}</Text>
      </Pressable>
      {open ? <>
        {total ? (
          <View style={styles.chips} accessibilityLabel={t('Show in the work history')}>
            {chips.map((chip) => {
              const selected = chip.id === kind;
              return (
                <Pressable key={chip.id} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`${chip.label}, ${chip.count}`} onPress={() => choose(chip.id)}
                  style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}>
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{chip.label} {chip.count}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
        {loading && !page?.entries.length ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the work history')} /> : null}
        {page && !page.entries.length && !loading && !error ? <Text style={[text.muted, styles.factEmpty]}>{t('Nothing done for this goal yet.')}</Text> : null}
        {page?.entries.map((entry) => <HistoryEntry key={entry.id} entry={entry} />)}
        {page?.hasMore && page.entries.length ? <Button label={t('Load earlier')} icon="chevrons-down" busy={loading} onPress={() => void load(page.entries.at(-1)!.at)} /> : null}
      </> : null}
    </View>
  );
}

function HistoryEntry({ entry }: { entry: NousGoalHistoryEntry }) {
  const t = useT();
  const router = useRouter();
  const { refs } = entry;
  return (
    <View style={styles.entry}>
      {/* `since`: idle turns folded into one entry. */}
      <Text style={styles.entryWhen}>{entry.since ? `${dateClock(entry.since)} – ` : ''}{dateClock(entry.at)} · {KIND_LABELS[entry.kind] ? t(KIND_LABELS[entry.kind]) : entry.kind}</Text>
      <Sensitive><Text style={text.body} selectable>{entry.title}</Text></Sensitive>
      {entry.detail ? <Sensitive><Text style={[text.muted, styles.factValue]} selectable>{entry.detail}</Text></Sensitive> : null}
      {refs.paneId || refs.planId ? (
        <View style={styles.entryLinks}>
          {refs.paneId ? <Button label={refs.paneName ? t('Open {name}', { name: refs.paneName }) : t('Open the pane')} icon="arrow-right" onPress={() => router.push(`/pane/${encodeURIComponent(refs.paneId!)}`)} /> : null}
          {refs.planId ? <Button label={t('Open plan')} icon="clipboard" onPress={() => router.push(planHref(refs.planId!))} /> : null}
        </View>
      ) : null}
    </View>
  );
}

function GoalCard({ goal, busy, planOf, act, onRemove, onMove, first, last, demoOpen = false }: {
  goal: GoalView; busy: boolean; planOf(id: string): NousPlanRow | undefined; act: Act; onRemove(): void; onMove?(direction: -1 | 1): void; first: boolean; last: boolean;
  demoOpen?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const { conn, client } = useSession();
  const [editing, setEditing] = useState<string | null>(null);
  const [log, setLog] = useRemembered(`goal-log:${goal.id}`, false);
  const stateOf = usePlanState();
  // Operator 31/10 00:34: a goal shows as one line until tapped (the dock's nous-goal-head); several may be open, and they stay so across restarts.
  const [remembered, setExpanded] = useRemembered(`goal:${goal.id}`, false);
  const expanded = remembered || demoOpen;
  if (!conn) return null;
  const open = goal.status === 'ACTIVE' || goal.status === 'PAUSED';
  const save = () => {
    const value = (editing ?? '').trim();
    if (!value || value === goal.text) { setEditing(null); return; }
    void act(() => client.updateGoal(conn, goal.id, { text: value }), 'The goal could not be saved.').then((ok) => { if (ok) setEditing(null); });
  };
  const status = (next: 'ACTIVE' | 'PAUSED' | 'DROPPED') => void act(() => client.updateGoal(conn, goal.id, { status: next }), 'The goal could not be changed.');
  const cost = (bucket: GoalView['cost']['today']) => `${money(bucket.costUsd)} (${t(bucket.turns === 1 ? '{count} turn' : '{count} turns', { count: bucket.turns })}${bucket.unpriced ? `, ${t('{count} unpriced', { count: bucket.unpriced })}` : ''})`;
  const due = goal.nextTurnAt && Date.parse(goal.nextTurnAt) > Date.now();
  const fact = (label: string, value: string, tone?: 'empty' | 'wait') => (
    <View style={styles.fact} key={label}>
      <Text style={styles.factLabel}>{caps(t(label))}</Text>
      {OPEN_FACTS.has(label) ? <Text style={[text.body, styles.factValue]}>{value}</Text>
        : <Sensitive><Text style={[text.body, styles.factValue, tone === 'empty' && styles.factEmpty, tone === 'wait' && styles.factWait]}>{value}</Text></Sensitive>}
    </View>
  );
  return (
    <View style={[styles.card, { borderColor: goal.status === 'ACTIVE' ? colors.accent : colors.border }]} accessibilityLabel={goal.text}>
      <Pressable accessibilityRole="button" aria-expanded={expanded} onPress={() => setExpanded(!expanded)}
        accessibilityLabel={`${t(STATUS_LABELS[goal.status])}${open ? `, ${t('priority {n}', { n: goal.priority })}` : ''}: ${goal.text.split('\n')[0]}${goal.limit ? `, ${goal.progress}%` : ''}`}
        style={({ pressed }) => [styles.top, pressed && styles.pressed]}>
        <Text style={[styles.status, { color: STATUS_COLORS[goal.status], borderColor: STATUS_COLORS[goal.status] }]}>{t(STATUS_LABELS[goal.status])}</Text>
        {open ? <Text style={text.muted}>#{goal.priority}</Text> : null}
        <Sensitive style={styles.flex}><Text style={styles.lineText} numberOfLines={2}>{goal.text.split('\n')[0]}</Text></Sensitive>
        {/* Operator 1/11 03:39 BKK: a percentage only on a goal with a limit, a deadline or a measurable target (plan clipboard:ESIzQb7rHGQM). */}
        {goal.limit ? <Text style={styles.percent}>{goal.progress}%</Text> : null}
        <Feather name={expanded ? 'chevron-down' : 'chevron-right'} size={18} color={colors.muted} />
      </Pressable>
      {!expanded ? null : <>
      {editing === null ? <Sensitive><Text style={styles.goalText}>{goal.text}</Text></Sensitive> : (
        <View style={styles.edit}>
          <Sensitive><TextInput value={editing} onChangeText={setEditing} style={[styles.input, styles.editInput]} multiline maxLength={4_000} accessibilityLabel={t('Goal text')} /></Sensitive>
          <View style={styles.editActions}>
            <View style={styles.flex}><Button label={t('Cancel')} icon="x" disabled={busy} onPress={() => setEditing(null)} /></View>
            <View style={styles.flex}><Button label={t('Save')} icon="check" tone="primary" disabled={busy} onPress={save} /></View>
          </View>
        </View>
      )}
      {goal.limit ? <Progress percent={goal.progress} /> : null}
      <View style={styles.facts}>
        {fact('Criteria', goal.criteria ?? t('Nous writes them in its first goal turn.'), goal.criteria ? undefined : 'empty')}
        {goal.limit ? fact('Limit', goal.limit.kind === 'DATE' ? t('By {at}', { at: dateClock(goal.limit.until) }) : goal.limit.what) : null}
        {goal.planIds.length ? (
          <View style={styles.fact}>
            <Text style={styles.factLabel}>{caps(t('Plans'))}</Text>
            {goal.planIds.map((id) => {
              const plan = planOf(id);
              if (!plan) return <Sensitive key={id}><Text style={text.muted}>{id}</Text></Sensitive>;
              const { tone, label } = stateOf(plan);
              return (
                <Pressable key={id} accessibilityRole="button" accessibilityLabel={`${t('Open the plan {title}', { title: plan.title })}, ${t(label)}, ${plan.progress}%`} onPress={() => router.push(planHref(id))}
                  style={({ pressed }) => [styles.goalPlan, planCardStyle(tone), pressed && styles.pressed]}>
                  <View style={styles.goalPlanHead}><Sensitive style={styles.flex}><Text style={text.body} numberOfLines={2}>{plan.title}</Text></Sensitive><Text style={text.body}>{plan.progress}%</Text></View>
                  <PlanChip tone={tone} label={t(label)} />
                  <Progress percent={plan.progress} color={PLAN_TONE[tone].color} />
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {goal.waitsOn ? fact('Waits on', `${t(WAIT_LABELS[goal.waitsOn.kind])}: ${goal.waitsOn.what}${goal.waitsOn.until ? ` ${t('until {at}', { at: dateClock(goal.waitsOn.until) })}` : ''}`, 'wait') : null}
        {fact('Last move', goal.lastWorkedAt ? `${dateClock(goal.lastWorkedAt)}${goal.note ? ` · ${goal.note}` : ''}` : t('None yet'), goal.lastWorkedAt ? undefined : 'empty')}
        {goal.status === 'ACTIVE' ? fact('Next turn', due ? `${dateClock(goal.nextTurnAt!)}${goal.unchangedTurns ? ` · ${t(goal.unchangedTurns === 1 ? 'nothing moved in {count} turn' : 'nothing moved in {count} turns', { count: goal.unchangedTurns })}` : ''}` : t('Due now')) : null}
        {goal.evidence ? fact('Evidence', goal.evidence) : null}
        {fact('Cost', t('today {today} · this month {month}', { today: cost(goal.cost.today), month: cost(goal.cost.month) }))}
      </View>
      <GoalHistory goalId={goal.id} open={log} onToggle={() => setLog(!log)} />
      {/* One line of icon buttons, each labelled for screen readers. */}
      <View style={styles.actions}>
        {open && editing === null ? <IconButton label={t('Edit the goal')} icon="edit-2" disabled={busy} onPress={() => setEditing(goal.text)} /> : null}
        {open && onMove ? <IconButton label={t('Move up')} icon="arrow-up" disabled={busy || first} onPress={() => onMove(-1)} /> : null}
        {open && onMove ? <IconButton label={t('Move down')} icon="arrow-down" disabled={busy || last} onPress={() => onMove(1)} /> : null}
        {goal.status === 'ACTIVE' ? <IconButton label={t('Pause the goal')} icon="pause" disabled={busy} onPress={() => status('PAUSED')} /> : null}
        {goal.status === 'PAUSED' ? <IconButton label={t('Resume the goal')} icon="play" disabled={busy} onPress={() => status('ACTIVE')} /> : null}
        {open ? <IconButton label={t('Drop the goal')} icon="x" disabled={busy} onPress={() => status('DROPPED')} /> : null}
        {!open ? <IconButton label={t('Reopen the goal')} icon="rotate-ccw" disabled={busy} onPress={() => status('ACTIVE')} /> : null}
        <IconButton label={t('Delete the goal')} icon="trash-2" disabled={busy} onPress={onRemove} />
      </View>
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  flex: { flex: 1 },
  addRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: {
    flex: 1, minHeight: 44, maxHeight: 140, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised,
    color: colors.text, paddingHorizontal: space.md, paddingVertical: space.sm, fontSize: 15,
  },
  loop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  dotRunning: { backgroundColor: colors.success },
  dotHeld: { backgroundColor: colors.warning },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  centerText: { textAlign: 'center' },
  divider: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, paddingTop: space.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, margin: -space.xs, padding: space.xs, borderRadius: radius.sm },
  pressed: { opacity: 0.7 },
  goalPlan: { gap: space.xs, padding: space.sm, borderRadius: radius.sm, minHeight: 44 },
  goalPlanHead: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  lineText: { color: colors.text, fontSize: 15, fontWeight: '600', lineHeight: 20 },
  status: { fontSize: 12, fontWeight: '700', borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2 },
  percent: { color: colors.text, fontSize: 18, fontWeight: '700' },
  goalText: { color: colors.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  edit: { gap: space.sm },
  editInput: { minHeight: 88, textAlignVertical: 'top' },
  editActions: { flexDirection: 'row', gap: space.sm },
  facts: { gap: space.xs },
  fact: { gap: 1 },
  factLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  factValue: { fontSize: 14, lineHeight: 20 },
  factEmpty: { color: colors.muted, fontStyle: 'italic' },
  factWait: { color: colors.warning },
  log: { gap: space.xs },
  logToggle: { minHeight: 44, justifyContent: 'center' },
  logHead: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: 22, borderWidth: 1, borderColor: colors.border },
  chipSelected: { backgroundColor: colors.raised, borderColor: colors.accent },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  chipTextSelected: { color: colors.text },
  entry: { gap: 2, paddingVertical: space.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  entryWhen: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  entryLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', marginLeft: -space.sm },
});
