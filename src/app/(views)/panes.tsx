import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { isAsked } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { groupByPlan, isPanesFilter, isStateFilter, paneMatches, STATE_FILTERS, tileChoice, WAITS_FILTERS, type PanesFilter, type PanesGroup } from '@/lib/panes-logic';
import { uiState, useRemembered } from '@/lib/ui-state';
import { colors, radius, space } from '@/lib/theme';
import { Button, IconButton, text } from '@/ui/kit';
import { PaneRow, needsMe } from '@/ui/pane-row';
import { RoomsSheet } from '@/ui/rooms-sheet';
import { Select } from '@/ui/select';
import { SignedOut } from '@/ui/signed-out';

// The dock's two dropdowns (operator request 2026-10-27): room and wait; what waits for the operator has its own view (Needs you).
// The Live tiles' states sit beside the waits (operator nous_msg:ad2b3a6a).
const FILTER_LABELS: Record<Exclude<PanesFilter, 'ALL'>, string> = {
  working: 'Running', idle: 'Idle', waiting: 'Waiting', DATE: 'Waits on a date', PROMOTE: 'Waits on a promote', THIRD_PARTY: 'Waits on a third party', NOUS: 'Waits on Nous', NONE: 'Waits on nothing',
};
const PAUSED_LABELS = {
  OFF: "Summaries are off in Settings: lines are Space's own.",
  NOUS_OFF: "Nous is off: lines are Space's own where panes changed.",
  UNAVAILABLE: "No summary model runs here: lines are Space's own.",
  DAILY_CAP: "Summaries paused (daily cap): lines are Space's own where panes changed.",
} as const;

/** Nous's pane board: every open pane by room with its live line, what waits for you, and a reply box. */
export default function PanesScreen() {
  const t = useT();
  const { conn, client } = useSession();
  const { board, overview, decisions, act } = useNous();
  const [filter, setFilter] = useRemembered<PanesFilter>('panes.filter', 'ALL', isPanesFilter);
  const [room, setRoom] = useRemembered('panes.room', 'ALL');
  const [group, setGroup] = useRemembered<PanesGroup>('panes.group', 'ROOM', (value) => value === 'ROOM' || value === 'PLAN');
  // A Live tile's choice wins over the remembered one and is remembered like one made here; after the file is read, so it is not overwritten.
  const { tile, at } = useLocalSearchParams<{ tile?: string; at?: string }>();
  useEffect(() => {
    const choice = tileChoice(tile);
    if (!choice) return;
    void uiState.ready.then(() => { setFilter(choice.filter); setRoom('ALL'); if (choice.group) setGroup(choice.group); });
  }, [tile, at]);
  const [collapsed, setCollapsed] = useRemembered<string[]>('panes.collapsed', []);
  const [refreshing, setRefreshing] = useState(false);
  const [roomsOpen, setRoomsOpen] = useState(false);
  const decisionById = useMemo(() => new Map(decisions.filter(isAsked).map((decision) => [decision.id, decision])), [decisions]);
  // Rooms closed and plans gone since they were collapsed are forgotten.
  useEffect(() => {
    if (!board) return;
    const rooms = new Set(board.rooms.flatMap((entry) => [entry.roomId, ...entry.panes.map((pane) => `plan:${pane.plan?.id ?? ''}`)]));
    if (collapsed.some((id) => !rooms.has(id))) setCollapsed(collapsed.filter((id) => rooms.has(id)));
  }, [board]);
  const checks = useMemo(() => new Map((overview?.panes ?? []).map((check) => [check.paneId, check])), [overview]);

  if (!conn) return <SignedOut />;
  const panes = board?.rooms.flatMap((entry) => entry.panes) ?? [];
  // A room that closed since it was picked falls back to every room.
  const roomId = board?.rooms.some((entry) => entry.roomId === room) ? room : 'ALL';
  // Each dropdown counts within the other's choice, so its numbers are what picking it shows.
  const inRoom = roomId === 'ALL' ? panes : board?.rooms.find((entry) => entry.roomId === roomId)?.panes ?? [];
  const count = (value: PanesFilter) => inRoom.filter((pane) => paneMatches(pane, value)).length;
  // A stored wait no pane has any more reads as any wait (dock 38717eb601, nous_msg:eb36261e: "Waits on a promote · 0" opened empty); a state stays, as its tile.
  const waits: PanesFilter = count(filter) || isStateFilter(filter) ? filter : 'ALL';
  const rooms = (board?.rooms ?? []).map((entry) => ({ ...entry, panes: entry.panes.filter((pane) => paneMatches(pane, waits)) }));
  const shown = rooms.filter((entry) => (roomId === 'ALL' || entry.roomId === roomId) && entry.panes.length);
  const rows = (entry: (typeof shown)[number]) => entry.panes.map((pane) => ({ pane, roomName: entry.name }));
  const groups = group === 'PLAN'
    ? groupByPlan(shown.flatMap(rows)).map((entry) => ({ key: entry.key, name: entry.title ?? t('No plan'), rows: entry.rows }))
    : shown.map((entry) => ({ key: entry.roomId, name: entry.name, rows: rows(entry) }));
  const filtered = waits !== 'ALL' || roomId !== 'ALL';
  const refresh = async () => {
    setRefreshing(true);
    await act(() => client.refreshPaneBoard(conn), t('The refresh could not start.'));
    setRefreshing(false);
  };
  const toggle = (id: string) => setCollapsed(collapsed.includes(id) ? collapsed.filter((entry) => entry !== id) : [...collapsed, id]);

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!board ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the pane board')} /> : !panes.length ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t('No open panes')}</Text>
            <Text style={[text.muted, styles.centerText]}>{t('Every open pane shows here by room, with what it does and what it waits on.')}</Text>
            <Button label={t('Rooms')} icon="grid" tone="primary" onPress={() => setRoomsOpen(true)} />
          </View>
        ) : (
          <>
            <View style={styles.tools}>
              {board.rooms.length > 1 ? (
                <Select label={t('Room')} value={roomId} onChange={setRoom} options={[{ id: 'ALL', label: `${t('All rooms')} · ${rooms.reduce((sum, entry) => sum + entry.panes.length, 0)}` },
                  ...rooms.filter((entry) => entry.panes.length || entry.roomId === roomId).map((entry) => ({ id: entry.roomId, label: `${entry.name} · ${entry.panes.length}` }))]} />
              ) : null}
              <Select label={t('State or wait')} value={waits} onChange={setFilter} options={[{ id: 'ALL' as PanesFilter, label: `${t('Any wait')} · ${inRoom.length}` },
                ...[...STATE_FILTERS, ...WAITS_FILTERS].filter((value) => count(value) > 0 || waits === value).map((value) => ({ id: value as PanesFilter, label: `${t(FILTER_LABELS[value])} · ${count(value)}` }))]} />
              {/* The dropdowns keep their whole label; the buttons wrap to a line of their own on a narrow phone. */}
              <View style={styles.icons}>
                {filtered ? <IconButton label={t('Clear the filters')} icon="x" onPress={() => { setFilter('ALL'); setRoom('ALL'); }} /> : null}
                <IconButton label={t(group === 'PLAN' ? 'Group by room' : 'Group by plan')} icon={group === 'PLAN' ? 'home' : 'clipboard'} onPress={() => setGroup(group === 'PLAN' ? 'ROOM' : 'PLAN')} />
                <Button label={t('Rooms')} icon="grid" onPress={() => setRoomsOpen(true)} />
                <IconButton label={t('Refresh the summaries')} icon="refresh-cw" busy={refreshing} onPress={() => void refresh()} />
              </View>
            </View>
            {board.paused ? <Text style={text.muted}>{t(PAUSED_LABELS[board.paused])}</Text> : null}
            {!shown.length ? <Text style={text.muted}>{t('No panes here.')}</Text> : null}
            {groups.map((entry) => {
              const open = !collapsed.includes(entry.key);
              const mine = entry.rows.filter((row) => needsMe(row.pane)).length;
              return (
                <View key={entry.key} style={styles.room}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => toggle(entry.key)} style={styles.roomHead}>
                    <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text>
                    <Text style={styles.roomName} numberOfLines={1}>{entry.name}</Text>
                    <Text style={text.muted}>{entry.rows.length === 1 ? t('1 pane') : t('{count} panes', { count: entry.rows.length })}</Text>
                    {mine ? <Text style={[styles.count, styles.attention]}>{t(mine === 1 ? '{count} needs you' : '{count} need you', { count: mine })}</Text> : null}
                  </Pressable>
                  {open ? entry.rows.map(({ pane, roomName }) => (
                    <PaneRow key={pane.paneId} pane={pane} roomName={roomName} check={checks.get(pane.paneId) ?? null}
                      decisions={pane.decisionIds.flatMap((id) => decisionById.get(id) ?? [])} />
                  )) : null}
                </View>
              );
            })}
          </>
        )}
      </ScrollView>
      {roomsOpen ? <RoomsSheet onClose={() => setRoomsOpen(false)} /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  icons: { flexDirection: 'row', gap: space.sm, marginLeft: 'auto' },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  centerText: { textAlign: 'center' },
  content: { padding: space.lg, gap: space.md },
  room: { gap: space.sm },
  roomHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  chevron: { color: colors.muted, width: 14 },
  roomName: { flexShrink: 1, color: colors.text, fontSize: 17, fontWeight: '700' },
  count: { color: colors.text, fontSize: 12, fontWeight: '700', backgroundColor: colors.soft, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2, overflow: 'hidden' },
  attention: { backgroundColor: colors.warning, color: colors.bg },
});
