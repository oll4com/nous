import { Redirect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useForegroundPoll } from '@/lib/foreground';
import { ApiError } from '@/lib/api';
import { attempt, messageOf, whileBusy } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import type { TaskRun, TaskRunListResponse, TaskRunStatus } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { leavesTaskRuns } from '@/lib/task-runs-logic';
import { useRemembered } from '@/lib/ui-state';
import { colors, radius, space } from '@/lib/theme';
import { clock, dateClock } from '@/lib/when';
import { Button, Notice, text } from '@/ui/kit';
import { Select } from '@/ui/select';
import { SignedOut } from '@/ui/signed-out';

/**
 * Task runs (operator 1/11 03:32 BKK, plan clipboard:GA__W4qBxSPR; ADMIN only, as its route): every run of the scheduled tasks, newest
 * first, with how it ended. A typed run is Running until its pane's own report says done, failed or waits (dock NousTaskRuns.tsx).
 */
const STATUS: Record<TaskRunStatus, { label: string; color: string }> = {
  SUCCEEDED: { label: 'Succeeded', color: colors.success }, FAILED: { label: 'Failed', color: colors.danger }, WAITING: { label: 'Waiting', color: colors.warning },
  RUNNING: { label: 'Running', color: colors.muted }, NO_REPORT: { label: 'No report', color: colors.muted }, SKIPPED: { label: 'Skipped', color: colors.warning },
  REMINDER: { label: 'Reminder', color: colors.muted },
};
const STATUSES = Object.keys(STATUS) as TaskRunStatus[];
const POLL_MS = 20_000;
type Filter = { status: TaskRunStatus | 'ALL'; taskId: string };
const NO_FILTER: Filter = { status: 'ALL', taskId: '' };
type RunList = Omit<TaskRunListResponse, 'runs'> & { key: string; runs: TaskRun[] };
const keyOf = (filter: Filter) => `${filter.status}|${filter.taskId}`;
const queryOf = (filter: Filter, before?: string) => ({ before, status: filter.status === 'ALL' ? undefined : filter.status, taskId: filter.taskId || undefined });

export default function TaskRunsScreen() {
  const { conn, client } = useSession();
  const { admin } = useNous();
  const t = useT();
  // The filters stay as the operator left them (nous_msg:40a252b1, dock NousTaskRuns); a task with no run left reads as all tasks.
  const [filter, setFilter] = useRemembered<Filter>('taskRuns.filter', NO_FILTER, (value) => (value.status === 'ALL' || STATUSES.includes(value.status)) && typeof value.taskId === 'string');
  const [loaded, setLoaded] = useState<RunList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [failStatus, setFailStatus] = useState(0);
  // The newest page replaces what it covers; pages loaded further back stay (as in the dock).
  const loadLatest = useCallback(async () => {
    if (!conn) return;
    const read = await attempt(() => client.taskRuns(conn, queryOf(filter)));
    if (!read.ok) {
      const status = read.error instanceof ApiError ? read.error.status : 0;
      // A non-ADMIN restored onto a remembered Task runs tab leaves it for the conversation (SpaceApp e753a7faa3).
      setFailStatus(status);
      setError(status === 404 ? t('Task runs need a newer SpaceApp.') : status === 403 ? t('Task runs are for the ADMIN role.') : messageOf(read.error, t('The task runs could not be loaded.')));
      return;
    }
    const page = read.value;
    const key = keyOf(filter);
    setLoaded((current) => {
      const oldest = page.runs.at(-1)?.id;
      const older = current?.key === key && oldest ? current.runs.filter((run) => Number(run.id) < Number(oldest)) : [];
      return { ...page, key, runs: [...page.runs, ...older], hasMore: older.length ? current!.hasMore : page.hasMore };
    });
    setError(null);
    setFailStatus(0);
  }, [conn, client, filter, t]);
  // Read every 20 s while the tab is in front, as the dock does.
  useForegroundPoll(loadLatest, POLL_MS);
  useEffect(() => { if (loaded && filter.taskId && !loaded.tasks.some((task) => task.taskId === filter.taskId)) setFilter({ ...filter, taskId: '' }); }, [loaded, filter.taskId]);

  if (!conn) return <SignedOut />;
  if (leavesTaskRuns(failStatus, admin)) return <Redirect href="/" />;
  const list = loaded?.key === keyOf(filter) ? loaded : null;
  const runs = list?.runs ?? null;
  const loadEarlier = async () => {
    const oldest = runs?.at(-1);
    if (!oldest) return;
    const key = keyOf(filter);
    const read = await whileBusy(setLoadingEarlier, () => client.taskRuns(conn, queryOf(filter, oldest.id)));
    if (!read.ok) { setError(messageOf(read.error, t('Earlier runs could not be loaded.'))); return; }
    setLoaded((current) => (current?.key !== key ? current : { ...current, runs: [...current.runs, ...read.value.runs], hasMore: read.value.hasMore }));
  };
  const counts = loaded?.counts;
  const tasks = loaded?.tasks ?? [];
  const all = counts ? STATUSES.reduce((sum, status) => sum + (counts[status] ?? 0), 0) : null;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.filters}>
          <View style={styles.flex}>
            <Select label={t('Status')} value={filter.status} onChange={(status) => setFilter({ ...filter, status })}
              options={[{ id: 'ALL', label: `${t('All')}${all !== null ? ` (${all})` : ''}` }, ...STATUSES.map((status) => ({ id: status, label: `${t(STATUS[status].label)}${counts ? ` (${counts[status] ?? 0})` : ''}` }))]} />
          </View>
          <View style={styles.flex}>
            <Select label={t('Task')} value={filter.taskId} onChange={(taskId) => setFilter({ ...filter, taskId })}
              options={[{ id: '', label: `${t('All tasks')}${tasks.length ? ` (${tasks.length})` : ''}` }, ...tasks.map((task) => ({ id: task.taskId, label: `${task.title} (${task.runs})` }))]} />
          </View>
        </View>
        {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
        {runs === null && !error ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the task runs')} /> : null}
        {runs?.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t(filter.status === 'ALL' && !filter.taskId ? 'No task runs yet' : 'No runs match these filters')}</Text>
            {filter.status === 'ALL' && !filter.taskId ? <Text style={[text.muted, styles.center]}>{t('Every time a scheduled task runs from your Tasks calendar, it appears here with whether it succeeded.')}</Text> : null}
          </View>
        ) : null}
        {runs?.map((run) => <RunCard key={run.id} run={run} onTask={() => setFilter({ ...filter, taskId: run.taskId })} />)}
        {list?.hasMore && runs?.length ? <Button label={t('Load earlier runs')} icon="chevrons-down" busy={loadingEarlier} onPress={() => void loadEarlier()} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function RunCard({ run, onTask }: { run: TaskRun; onTask(): void }) {
  const t = useT();
  const status = STATUS[run.status] ?? STATUS.RUNNING;
  const where = [run.roomName, run.paneName].filter(Boolean).join(' / ');
  return (
    <View style={styles.card} accessibilityLabel={`${run.taskTitle}: ${t(status.label)}`}>
      <View style={styles.meta}>
        <Text style={[text.muted, styles.flex]} numberOfLines={1}>{dateClock(run.at)}</Text>
        <Text style={[styles.badge, { color: status.color, borderColor: status.color }]}>{t(status.label)}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityHint={t("Shows only this task's runs")} onPress={onTask} style={({ pressed }) => [styles.task, pressed && styles.pressed]}>
        <Text style={styles.taskTitle}>{run.taskTitle}</Text>
      </Pressable>
      {where ? <Text style={text.muted}>{where}</Text> : null}
      <Text style={text.body} selectable>{run.detail}</Text>
      {run.report ? <Text style={text.body} selectable><Text style={text.muted}>{run.reportAt ? t('Pane reported at {at}', { at: clock(run.reportAt) }) : t('Pane reported')}: </Text>{run.report}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  flex: { flex: 1 },
  filters: { flexDirection: 'row', gap: space.sm },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl * 2 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  center: { textAlign: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.xs },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { fontSize: 12, fontWeight: '700', borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2 },
  task: { minHeight: 44, justifyContent: 'center' },
  taskTitle: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
