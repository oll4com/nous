import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { ReleasesReport } from '@space/contracts/instance-releases';
import { useForegroundPoll } from '@/lib/foreground';
import { ApiError, type ServerOp, type ServerOpsService, type ServerOpsStatus, type ServerOpsUnit } from '@/lib/api';
import { messageOf } from '@/lib/busy';
import { adminOpSig } from '@/lib/mobile-link';
import { opsAnswer } from '@/lib/ops-answer';
import { useT } from '@/lib/i18n';
import { DEMO, useSession } from '@/lib/session';
import { colors, space } from '@/lib/theme';
import { dateClock } from '@/lib/when';
import { Button, Card, text } from '@/ui/kit';
import { Select } from '@/ui/select';

type OpId = 'promote' | ServerOp;
type T = ReturnType<typeof useT>;

// The dock's rows and confirm texts (122de4d701, NousServerOperations.tsx), one for one.
const OPS: Array<{ id: OpId; label: string; confirm: string }> = [
  { id: 'promote', label: 'Promote dev to stable', confirm: 'Stable builds and restarts once (about 5 minutes). CLI sessions keep running; a failed check rolls stable back.' },
  { id: 'deploy-remotes', label: 'Push to GitHub and Gitea', confirm: 'Pushes stable’s verified main to GitHub and Gitea. Never a force push.' },
  { id: 'clean-disk', label: 'Clean disk', confirm: 'Runs the daily retention now: logs, caches, orphan and merged clean worktrees, superseded CLI versions. Records are never deleted.' },
  { id: 'clean-worktrees', label: 'Clean worktrees', confirm: 'Removes merged, clean worktrees. One with changes, unmerged work or an open pane stays.' },
  { id: 'restart', label: 'Restart a service', confirm: 'The guarded restart: refused while a merge queue is busy or, for the pane hosts, while a CLI session runs.' },
];
const SERVICES: Array<{ id: ServerOpsService; label: string }> = [{ id: 'browser-host', label: 'Browser Host' }, { id: 'pane-hosts', label: 'Pane hosts (CLI panes)' }];

const unitLine = (unit: ServerOpsUnit, t: T) => unit.state === 'running' ? t('Running since {at}.', { at: unit.startedAt ? dateClock(unit.startedAt) : t('now') })
  : unit.result ? `${t(unit.result === 'success' ? 'Last run succeeded' : 'Last run failed')}${unit.finishedAt ? ` · ${dateClock(unit.finishedAt)}` : ''}.` : t('Not run yet.');

/** Settings → Operations (operator nous_msg:7f3a38f5 / 5249d11d): the guarded server operations, ADMIN only; gone where SpaceApp has no such route or refuses the account. */
export function ServerOperations() {
  const { conn, client, pairing } = useSession();
  const t = useT();
  const [status, setStatus] = useState<ServerOpsStatus | 'hidden' | null>(null);
  const [release, setRelease] = useState<ReleasesReport | null>(null);
  const [picked, setConfirming] = useState<OpId | null>(null);
  // App Studio's demo build only: ?state=confirm shows Promote's confirm, for the screenshot.
  const { state: demoState } = useLocalSearchParams<{ state?: string }>();
  const confirming = picked ?? (DEMO && demoState === 'confirm' ? 'promote' : null);
  const [service, setService] = useState<ServerOpsService>('browser-host');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!conn) return;
    try { setStatus(await client.serverOps(conn)); } catch (caught) {
      // 404: a public install or a SpaceApp from before; 403: not an admin.
      if (caught instanceof ApiError && (caught.status === 404 || caught.status === 403)) return setStatus('hidden');
      setResult(messageOf(caught, t('Operations could not be loaded.')));
    }
    setRelease(await client.releases(conn).catch(() => null));
  }, [conn, client, t]);
  useForegroundPoll(load, 15_000);

  // A paired phone runs these only with the decide key (PORT-nous-app.md: hidden, not greyed out, without it).
  if (status === 'hidden' || !conn || (pairing && !pairing.scopes.includes('decide'))) return null;
  const run = async (op: OpId) => {
    setBusy(true);
    setResult(null);
    try {
      const sig = await adminOpSig(conn, 'POST', op === 'promote' ? '/api/admin/releases/promote' : `/api/admin/server-ops/${op}`, op === 'restart' ? { service } : null,
        t(OPS.find((entry) => entry.id === op)!.label), t);
      setResult((op === 'promote' ? await client.promoteRelease(conn, sig) : await client.runServerOp(conn, op, op === 'restart' ? service : undefined, sig)).message);
    } catch (caught) {
      setResult(messageOf(caught, t('The operation failed.')));
    } finally {
      setBusy(false);
      setConfirming(null);
      await load();
    }
  };
  const live = status;
  const state: Record<OpId, string> = {
    promote: release?.promotion ? t('Last promotion {id} · {status}. {count} change(s) on dev.', { id: release.promotion.id, status: release.promotion.status, count: release.pendingCount })
      : t('{count} change(s) on dev; no promotion yet.', { count: release?.pendingCount ?? 0 }),
    'deploy-remotes': live ? [unitLine(live.deployRemotes, t), ...live.deployRemotes.lines].join(' ') : '',
    'clean-disk': live ? unitLine(live.cleanDisk, t) : '',
    'clean-worktrees': t('Removes only what is merged and clean.'),
    restart: live ? live.services.map((item) => `${t(SERVICES.find((entry) => entry.id === item.id)?.label ?? item.id)}: ${t(item.state)}`).join(' · ') : '',
  };
  return (
    <Card title={t('Operations')}>
      <Text style={text.muted}>{!live ? t('Loading operations…') : !live.managedHere ? t('Operations run only on the stable instance.')
        : live.queueActive ? t('The stable merge queue is busy; operations wait until it is idle.') : t('Each one asks you to confirm first and is recorded in the audit log.')}</Text>
      {OPS.map((op) => (
        <View key={op.id} style={styles.row}>
          <Text style={styles.label}>{t(op.label)}</Text>
          {state[op.id] || confirming === op.id ? <Text style={confirming === op.id ? text.body : text.muted}>{confirming === op.id ? t(op.confirm) : state[op.id]}</Text> : null}
          {op.id === 'restart' ? (
            <Select label={t('Service to restart')} value={service} onChange={setService} options={SERVICES.map((item) => ({ id: item.id, label: t(item.label) }))} />
          ) : null}
          {confirming === op.id ? (
            <View style={styles.actions}>
              <Button label={t('Confirm')} icon="check" tone="primary" busy={busy} onPress={() => void run(op.id)} />
              <Button label={t('Cancel')} icon="x" disabled={busy} onPress={() => setConfirming(null)} />
            </View>
          ) : (
            <Button label={op.id === 'restart' ? `${t('Restart')}: ${t(SERVICES.find((item) => item.id === service)!.label)}` : `${t('Run')}: ${t(op.label)}`} icon="play" disabled={busy || !live?.managedHere}
              onPress={() => { setResult(null); setConfirming(op.id); }} />
          )}
        </View>
      ))}
      {result ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.result}>{opsAnswer(t, result)}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.sm, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  label: { color: colors.text, fontSize: 16, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  result: { color: colors.text, fontSize: 14, lineHeight: 20, borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: space.sm },
});
