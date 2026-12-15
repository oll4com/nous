import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { AgentRuntime, CliAccountProfile } from '@space/contracts/schemas';

import { attempt, messageOf, whileBusy } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import type { Room } from '@/lib/nous-types';
import { accountChoices, ASKS_BEFORE_CLOSE, AUTO, launchable, newPaneBody } from '@/lib/rooms-panes-logic';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { useConfirm } from '@/ui/confirm';
import { Button, IconButton, Notice, text } from '@/ui/kit';
import { Select } from '@/ui/select';

/**
 * Rooms (operator 5/12 nous_msg:2a248577): choose a room and open a CLI pane in it with SpaceApp's choices (which CLI, which account), or
 * delete the whole room after a confirm naming it and its panes. The same routes as SpaceApp's web, so the same checks.
 */
export function RoomsSheet({ onClose }: { onClose(): void }) {
  const t = useT();
  const router = useRouter();
  const { conn, client } = useSession();
  const { refreshBoard } = useNous();
  const { confirm, dialog } = useConfirm();
  const [rooms, setRooms] = useState<Array<Room & { panes: number; running: number }> | null>(null);
  const [runtimes, setRuntimes] = useState<AgentRuntime[]>([]);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [runtimeId, setRuntimeId] = useState('');
  const [profiles, setProfiles] = useState<CliAccountProfile[]>([]);
  const [account, setAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!conn) return;
    const read = await attempt(() => Promise.all([client.rooms(conn), client.roomActivity(conn), client.cliRuntimes(conn)]));
    if (!read.ok) { setError(messageOf(read.error, t('The rooms could not be read.'))); return; }
    const [list, activity, cli] = read.value;
    const counts = new Map(activity.data.map((entry) => [entry.roomId, entry]));
    setRooms(list.map((room) => ({ ...room, panes: counts.get(room.id)?.paneCount ?? 0, running: counts.get(room.id)?.runningCliCount ?? 0 })));
    const ready = launchable(cli.data);
    setRuntimes(ready);
    setRuntimeId((current) => current || ready[0]?.id || '');
  }, [conn, client, t]);
  useEffect(() => { void load(); }, [load]);

  // The account list is ADMIN only and per CLI; Auto only where SpaceApp balances, else the first profile or no account (its default).
  useEffect(() => {
    if (!conn || !runtimeId) return;
    let stale = false;
    setProfiles([]); setAccount(accountChoices(runtimeId, []).initial);
    void attempt(() => client.accountProfiles(conn, runtimeId)).then((read) => {
      if (stale || !read.ok) return;
      setProfiles(read.value.profiles); setAccount(accountChoices(runtimeId, read.value.profiles).initial);
    });
    return () => { stale = true; };
  }, [conn, client, runtimeId]);

  const room = rooms?.find((entry) => entry.id === roomId) ?? null;
  const accounts = accountChoices(runtimeId, profiles).options;
  const open = async () => {
    const runtime = runtimes.find((entry) => entry.id === runtimeId);
    if (!conn || !room || !runtime) return;
    setError(null);
    const made = await whileBusy(setBusy, async () => {
      const pane = await client.createPane(conn, newPaneBody(room, runtime));
      await client.startCli(conn, pane.id, { runtimeId: runtime.id, ...(account === AUTO ? { accountMode: 'AUTO' as const } : account ? { accountProfileId: account } : {}),
        reasoningEffort: runtime.id === 'cli:gemini' ? 'high' : pane.reasoningEffort ?? 'medium', cwd: pane.cwd });
      return pane;
    });
    if (!made.ok) { setError(messageOf(made.error, t('The pane could not be opened.'))); return; }
    void refreshBoard().catch(() => undefined);
    onClose();
    router.push(`/pane/${encodeURIComponent(made.value.id)}?room=${encodeURIComponent(room.id)}&runtime=${encodeURIComponent(runtime.id)}&name=${encodeURIComponent(made.value.title)}`);
  };
  const remove = async (target: Room & { panes: number; running: number }) => {
    const panes = target.panes === 1 ? t('1 pane') : t('{count} panes', { count: target.panes });
    const cli = !target.running ? '' : target.running === 1 ? t('1 active CLI session will be terminated.') : t('{count} active CLI sessions will be terminated.', { count: target.running });
    // SpaceApp's words (App.tsx) with the pane count the operator asked for.
    const message = [t('{name} has {panes}.', { name: target.name, panes }), cli, t('The room and its panes will be removed.')].filter(Boolean).join(' ');
    if (!conn || !(await confirm({ title: t('Delete {name}?', { name: target.name }), message, confirmLabel: t('Delete room') }))) return;
    setError(null);
    let done = await whileBusy(setBusy, () => client.deleteRoom(conn, target.id));
    // SpaceApp's second question: a pane in it waits for the operator (Needs you, a browser handoff, scheduled posts).
    if (!done.ok && isAsk(done.error) && await confirm({ title: t('Close anyway?'), message: messageOf(done.error, ''), confirmLabel: t('Close anyway') }))
      done = await whileBusy(setBusy, () => client.deleteRoom(conn, target.id, true));
    if (!done.ok && (done.error as { status?: number }).status !== 404) { setError(messageOf(done.error, t('The room could not be deleted.'))); return; }
    if (roomId === target.id) setRoomId(null);
    void refreshBoard().catch(() => undefined);
    await load();
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <KeyboardAvoidingView style={styles.screen} behavior="padding">
          <View style={styles.head}>
            <IconButton label={t('Back')} icon="arrow-left" onPress={room ? () => setRoomId(null) : onClose} />
            <Text accessibilityRole="header" style={[text.title, styles.flex]} numberOfLines={1}>{room ? room.name : t('Rooms')}</Text>
            <IconButton label={t('Close')} icon="x" onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
            {!rooms ? (error ? null : <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the rooms')} />) : room ? (
              <>
                <Text style={text.muted}>{t('Open a pane in {name}', { name: room.name })}</Text>
                {runtimes.length ? <>
                  <Text style={styles.label}>{t('CLI')}</Text>
                  <Select label={t('CLI')} value={runtimeId} onChange={setRuntimeId} options={runtimes.map((entry) => ({ id: entry.id, label: entry.displayName }))} />
                  {accounts.length ? <>
                    <Text style={styles.label}>{t('Account')}</Text>
                    <Select label={t('Account')} value={account} onChange={setAccount} options={accounts.map((option) => (option.id === AUTO ? { ...option, label: t('Auto') } : option))} />
                  </> : null}
                  <Button label={t('Open pane')} icon="plus" tone="primary" busy={busy} onPress={() => void open()} />
                </> : <Text style={text.muted}>{t('No CLI is ready on this SpaceApp.')}</Text>}
              </>
            ) : !rooms.length ? <Text style={text.muted}>{t('No rooms.')}</Text> : rooms.map((entry) => (
              <View key={entry.id} style={styles.row}>
                <View style={styles.roomText}>
                  <Text style={styles.name} numberOfLines={1}>{entry.name}</Text>
                  <Text style={text.muted}>{entry.panes === 1 ? t('1 pane') : t('{count} panes', { count: entry.panes })}</Text>
                </View>
                <Button label={t('New pane')} icon="plus" disabled={busy} onPress={() => setRoomId(entry.id)} />
                <Button label={t('Delete room')} icon="trash-2" tone="danger" disabled={busy} onPress={() => void remove(entry)} />
              </View>
            ))}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      {dialog}
    </Modal>
  );
}

export const isAsk = (error: unknown) => ASKS_BEFORE_CLOSE.has((error as { code?: string } | null)?.code ?? '');

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, paddingTop: space.md },
  content: { padding: space.lg, gap: space.md },
  label: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
  roomText: { flexGrow: 1, flexBasis: 160 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
});
