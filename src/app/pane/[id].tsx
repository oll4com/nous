import { useRouter, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { isAsked } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { colors, space } from '@/lib/theme';
import { NeedsYouCard } from '@/app/(views)/needs';
import { BROWSER_MODES } from '@/lib/teleport-logic';
import { useClosePane } from '@/ui/close-pane';
import { Button, IconButton, Notice, text } from '@/ui/kit';
import { PaneComposer } from '@/ui/pane-composer';
import { PaneRow } from '@/ui/pane-row';
import { PaneScreen as LiveScreen } from '@/ui/pane-screen';

/**
 * One pane's details: where an operator card, a decision's "Take me there" and the board's "Pane details" lead. Brought here by a pane card's
 * Go to pane (`?card=`), it says why first (dock 9346dbd951, operator 3/11 12:40 BKK) in a closed visit bar (design §3.4, dev dd375c4698): Back
 * to Nous, the card closed (its steps and answers on the chevron), × Stay here. No way back by itself: once the card is answered or resolved
 * the bar says Done and Back fills, and he goes back with his tap.
 */
export default function PaneScreen() {
  const t = useT();
  const router = useRouter();
  // `room`, `runtime`, `name`: a pane just opened from Rooms, before the board lists it.
  const { id, card, room: newRoom, runtime, name } = useLocalSearchParams<{ id: string; card?: string; room?: string; runtime?: string; name?: string }>();
  const { board, overview, decisions, needs, refreshBoard } = useNous();
  const { conn, client } = useSession();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const onSession = useCallback((next: string | null) => setSessionId(next), []);
  const brought = useRef<NonNullable<typeof needs>[number] | null>(null);
  brought.current = needs?.find((item) => item.id === card) ?? brought.current;
  const reason = brought.current;
  const waiting = Boolean(card && needs?.some((item) => item.id === card));
  const [visit, setVisit] = useState(true);
  const back = () => (router.canGoBack() ? router.back() : router.navigate('/inbox'));
  const room = board?.rooms.find((entry) => entry.panes.some((pane) => pane.paneId === id));
  const pane = room?.panes.find((entry) => entry.paneId === id);
  const roomId = room?.roomId ?? newRoom;
  const cli = roomId && !BROWSER_MODES.has(pane?.mode ?? 'TERMINAL') && pane?.state !== 'closed';
  const { close, closing, error: closeError, setError: setCloseError, dialog } = useClosePane(id, back);
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.head}>
        <IconButton label={t('Back')} icon="arrow-left" onPress={() => (router.canGoBack() ? router.back() : router.navigate('/panes'))} />
        <Text accessibilityRole="header" style={[text.title, styles.flex]} numberOfLines={1}>{pane?.name ?? name ?? t('Pane')}</Text>
        {roomId ? <Button label={t('Close pane')} icon="x-square" tone="danger" busy={closing} onPress={() => void close()} /> : null}
      </View>
      {closeError ? <Notice text={closeError} onDismiss={() => setCloseError(null)} /> : null}
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {reason && visit ? (
          <View style={styles.why} accessibilityLabel={t('Why you are here')}>
            <View style={styles.bar}>
              <Button label={t('Back to {where}', { where: 'Nous' })} icon="arrow-left" tone={waiting ? 'default' : 'primary'} onPress={back} />
              {waiting ? null : <Text style={styles.done}>✓ {t('Done')}</Text>}
              <View style={styles.flex} />
              <IconButton label={t('Stay here')} icon="x" onPress={() => setVisit(false)} />
            </View>
            <NeedsYouCard here item={reason} pane={room && pane ? { ...pane, roomName: room.name, lineLanguage: board?.settings?.language } : undefined} />
          </View>
        ) : null}
        {room && pane ? (
          <>
            <Text style={text.muted}>{t('Room {name}', { name: room.name })}</Text>
            {/* Teleport (operator 13/11 nous_msg:6d87d2a6): a browser pane's page, live on the phone, to touch and type into. */}
            {BROWSER_MODES.has(pane.mode ?? '') ? <>
              <Button label={t('Open the page live')} icon="smartphone" tone="primary"
                onPress={() => router.push(`/teleport/${encodeURIComponent(id)}${card ? `?card=${encodeURIComponent(card)}` : ''}`)} />
              {/* Teach a task (plan Δ8): do it once on the live page; the taps become a skill Nous keeps. */}
              <Button label={t('Teach Nous a task')} icon="book-open" onPress={() => router.push(`/teleport/${encodeURIComponent(id)}?teach=1`)} />
            </> : <LiveScreen roomId={room.roomId} paneId={pane.paneId} onSession={onSession} />}
            <PaneRow details pane={pane} roomName={room.name} check={overview?.panes?.find((check) => check.paneId === pane.paneId) ?? null}
              decisions={decisions.filter((decision) => isAsked(decision) && (pane.decisionIds.includes(decision.id) || decision.refs.paneId === pane.paneId))} />
          </>
        ) : newRoom ? <LiveScreen roomId={newRoom} paneId={id} onSession={onSession} />
          : !board ? <ActivityIndicator color={colors.accent} />
          : <Text style={text.muted}>{t('This pane is not on the board: it may be closed or in a room you no longer see.')}</Text>}
      </ScrollView>
      {cli ? <PaneComposer paneId={id} runtimeId={pane?.runtimeId ?? runtime ?? (pane ? null : 'cli:codex')} sessionId={sessionId} /> : null}
      {dialog}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, paddingTop: space.md },
  content: { padding: space.lg, gap: space.md },
  why: { gap: space.sm, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  done: { color: colors.success, fontSize: 14, fontWeight: '700' },
});
