import Feather from '@expo/vector-icons/Feather';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { agentFileName, findAgentFileNames } from '@/lib/agent-files';
import { attempt, messageOf } from '@/lib/busy';
import { uiText, useT, type Translate } from '@/lib/i18n';
import { askOffersCompleted, firstTab, groupOf, INBOX_TABS, nowLine, operatorAsks, seenLabel, tabCount, tabThreads, timeline, waited, withMore, type InboxGroup, type InboxTabChoice } from '@/lib/inbox-logic';
import { stepUp } from '@/lib/lock';
import { askSig, decisionSig, isChannel } from '@/lib/mobile-link';
import { actDecisions } from '@/lib/notify-logic';
import { useNous } from '@/lib/nous-store';
import { DEMO, useSession } from '@/lib/session';
import { colors, radius, space, stateColors } from '@/lib/theme';
import { goNowRoute, paneRoute } from '@/lib/teleport-logic';
import type { DeployQueueTicket } from '@/lib/nous-types';
import { useRemembered } from '@/lib/ui-state';
import { RAIL, READABLE } from '@/lib/wide';
import { dateClock, shortClock } from '@/lib/when';
import { Button, IconButton, Notice, text, type IconName } from '@/ui/kit';
import { useAgentFiles } from '@/ui/agent-files';
import { Chips } from '@/ui/chips';
import { useConfirm } from '@/ui/confirm';
import { LinkedDecisions } from '@/ui/linked-decisions';
import { FileNames, Markdown } from '@/ui/markdown';
import { Sensitive } from '@/ui/sensitive';
import { SignedOut } from '@/ui/signed-out';
import { inboxPlainLine, inboxRowTitle, type InboxActInput, type InboxEvent, type InboxOrigin, type InboxThreadView } from '@space/contracts/inbox';
import { NEEDS_YOU_GO_NOW, needsYouCompletedAnswer } from '@space/contracts/notifications';
import { NeedsYouCard, useBoardPanes } from './needs';

const TAB_LABEL: Record<InboxTabChoice, string> = { NEEDS: 'Needs you', DONE: 'Done', UPDATES: 'Updates', REQUESTS: 'Requests', ARCHIVE: 'Archived' };
const TAB_EMPTY: Record<InboxTabChoice, string> = { NEEDS: 'Nothing waits for you', DONE: 'You’re up to date', UPDATES: 'No updates yet', REQUESTS: 'No request in progress', ARCHIVE: 'Nothing archived yet' };
const WHERE = { stable: 'Stable', dev: 'Dev', 'no code': 'No code' } as const;
// deploy-queue-format.ts statusLabel.
const TICKET_STATUS: Record<DeployQueueTicket['status'], string> = {
  AWAITING_APPROVAL: 'Needs approval', QUEUED: 'Queued', INTEGRATING: 'Merging', VERIFYING: 'Building', DEPLOYING: 'Deploying', DEPLOYED: 'Live',
  CONFLICT: 'Conflict', FAILED: 'Failed', CANCELLED: 'Cancelled',
};
const followUpClientId = () => `fu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const STATE_LABEL: Record<InboxGroup, string> = { you: 'Waits for you', new: 'New', working: 'In progress', closed: 'Closed' };
const EVENT_LABEL: Record<string, string> = {
  REQUEST: 'request', ANSWER: 'answer', PROGRESS: 'progress', REPORT: 'report', UPDATE: 'update', ALERT: 'alert', NOTE: 'note', CLOSED: 'closed', REOPENED: 'reopened',
};
const CATEGORY_LABEL: Record<string, string> = { RELEASE: 'Category: release.', DESTRUCTIVE: 'Category: destructive.', EXTERNAL: 'Category: outside Space.', DIRECTION: 'Category: direction.' };
const ASK_LABEL: Record<string, string> = { APPROVAL: 'wants your approval', QUESTION: 'asks you', HANDS: 'needs your hands', OFF_SPACE: 'needs you outside Space' };
const AVATAR: Record<InboxOrigin, { letter?: string; icon?: IconName }> = {
  OPERATOR: { letter: 'You' }, NOUS: { letter: 'N' }, AGENT: { icon: 'square' }, COPILOT: { icon: 'hexagon' }, SYSTEM: { icon: 'settings' },
};

/**
 * «Εισερχόμενα» v2 (spec artifact:WuJnJpclqzgf §8, mockups 04-06, plan clipboard:aE7U1J_gU9OV step 4): one flow of Θέματα, the state and
 * badge from SpaceApp; a Θέμα opens on a tap (phone: in place of the flow; tablet landscape: beside it). Nothing is deleted: «Εντάξει» and
 * «Δεν με αφορά» close a Θέμα, which stays under «Κλειστά».
 */
export default function InboxScreen() {
  const t = useT();
  const router = useRouter();
  const { conn } = useSession();
  const { width } = useWindowDimensions();
  const { thread } = useLocalSearchParams<{ thread?: string }>();
  // The list and a Θέμα side by side need a tablet's landscape width (mockup 06); a portrait tablet reads them as a phone does.
  const split = width - RAIL >= READABLE;
  const open = useCallback((id: string) => router.setParams({ thread: id }), [router]);
  const back = useCallback(() => router.setParams({ thread: '' }), [router]);
  if (!conn) return <SignedOut />;
  if (!split) return thread ? <ThreadView id={thread} onBack={back} /> : <Flow onOpen={open} />;
  return (
    <View style={styles.split}>
      <View style={styles.listColumn}><Flow onOpen={open} selected={thread} /></View>
      <View style={styles.threadColumn}>
        {thread ? <ThreadView key={thread} id={thread} /> : <Text style={styles.placeholder}>{t('Tap a thread to read it here.')}</Text>}
      </View>
    </View>
  );
}

/** The flow (mockup 04): search, the five tabs with SpaceApp's counters (bfdef4de91, f426883907), then the chosen tab's Θέματα. */
function Flow({ onOpen, selected }: { onOpen(id: string): void; selected?: string }) {
  const t = useT();
  const { conn, client } = useSession();
  const { inbox, readInbox, state } = useNous();
  const queue = state?.inboxItems ?? [];
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<InboxThreadView[] | null>(null);
  const [more, setMore] = useState<{ threads: InboxThreadView[]; cursor: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [foldOpen, setFoldOpen] = useState(false);
  // The demo's `?state=<tab>` (needs, done, updates, requests, archive) opens that tab, for the preview.
  const { state: demoState } = useLocalSearchParams<{ state?: string }>();
  const demoTab = demoState?.toUpperCase() as InboxTabChoice | undefined;
  const [chosen, setChosen] = useRemembered<InboxTabChoice | null>('inbox.tab', DEMO && demoTab && INBOX_TABS.includes(demoTab) ? demoTab : null, (value) => value === null || INBOX_TABS.includes(value));
  const page = inbox.page;
  const tab = chosen ?? firstTab(page?.summary);

  useEffect(() => {
    const q = query.trim();
    if (!q || !conn) { setFound(null); return; }
    let live = true;
    const timer = setTimeout(async () => {
      const result = await attempt(() => client.inbox(conn, { q }));
      if (!live) return;
      if (result.ok) { setFound(result.value.threads); setError(null); } else setError(messageOf(result.error, t('The inbox could not be loaded. Try again.')));
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [query, conn, client, t]);

  const loadMore = async () => {
    const cursor = more ? more.cursor : page?.cursor;
    if (!conn || !cursor) return;
    setBusy('more');
    const result = await attempt(() => client.inbox(conn, { cursor }));
    setBusy(null);
    if (!result.ok) { setError(messageOf(result.error, t('The inbox could not be loaded. Try again.'))); return; }
    setMore({ threads: [...(more?.threads ?? []), ...result.value.threads], cursor: result.value.cursor });
  };
  // dde70d8fce: «Seen all» marks only the shown tab's Θέματα; the route takes 500 ids a call (inboxDoneAllInputSchema), so more go in turns.
  const seenAll = async (ids: string[]) => {
    if (!conn) return;
    setBusy('done-all');
    const result = await attempt(async () => { for (let at = 0; at < ids.length; at += 500) await client.inboxDoneAll(conn, ids.slice(at, at + 500)); });
    setBusy(null);
    if (!result.ok) { setError(t(messageOf(result.error, 'Your answer could not be saved.'))); return; }
    await readInbox();
  };

  const threads = withMore(page?.threads ?? [], more?.threads ?? []);
  const { cards: rows, folded } = tabThreads(threads, tab);
  const seenIds = tab === 'DONE' || tab === 'UPDATES' ? [...rows, ...folded].map((thread) => thread.id) : [];
  const cursor = more ? more.cursor : page?.cursor;
  const card = (thread: InboxThreadView) => <ThreadCard key={thread.id} thread={thread} selected={thread.id === selected} onOpen={onOpen} />;

  return (
    <SafeAreaView style={styles.flex} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextInput value={query} onChangeText={setQuery} placeholder={t('Search all threads…')} placeholderTextColor={colors.muted} style={styles.input}
          accessibilityLabel={t('Search all threads…')} returnKeyType="search" autoCorrect={false} clearButtonMode="while-editing" />
        {inbox.missing ? <Notice tone="muted" text={t('This SpaceApp has no Inbox yet; update SpaceApp to see it.')} /> : null}
        {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
        {!found && page ? (
          <Chips label={t('Inbox tabs')} value={tab} onChange={(next) => { setChosen(next); setFoldOpen(false); }}
            options={INBOX_TABS.map((id) => { const n = tabCount(page.summary, id); return { id, label: t(TAB_LABEL[id]), ...(n ? { count: n } : {}) }; })} />
        ) : null}
        {page === null && !inbox.missing && !error ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the inbox')} /> : null}
        {found ? (found.length ? found.map(card) : <Text style={styles.empty}>{t('No thread matches.')}</Text>) : page ? (
          <>
            {seenIds.length ? <View style={styles.actions}><Button label={t('Seen all')} icon="check" busy={busy === 'done-all'} disabled={busy !== null} onPress={() => void seenAll(seenIds)} /></View> : null}
            {rows.length || folded.length || (tab === 'REQUESTS' && queue.length) ? null : <Text style={styles.empty}>{t(TAB_EMPTY[tab])}</Text>}
            {rows.map(card)}
            {folded.length ? (
              // Updates folds the alerts that do not count (c343f52afb); Requests folds what Nous holds (plan LkwKdOOh2mXK step 10).
              <View style={styles.group}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: foldOpen }} onPress={() => setFoldOpen(!foldOpen)}
                  style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
                  <Text style={styles.foldText}>{t(tab === 'UPDATES' ? 'Alerts from copilots and the system ({n})' : 'Nous handles these ({n})', { n: folded.length })} {foldOpen ? '▾' : '▸'}</Text>
                </Pressable>
                {!foldOpen ? null : tab === 'UPDATES' ? folded.map(card) : folded.map((thread) => (
                  <Text key={thread.id} numberOfLines={1} style={styles.meta}><Text style={styles.heldOrigin}>{thread.originLabel}</Text> {thread.now || thread.title}</Text>
                ))}
              </View>
            ) : null}
            {tab === 'REQUESTS' ? <NousQueue items={queue} /> : null}
            {tab === 'ARCHIVE' && cursor ? <Button label={t('Load earlier')} icon="chevrons-down" busy={busy === 'more'} onPress={() => void loadMore()} /> : null}
            {tab === 'NEEDS' ? <LinkedDecisions /> : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Nous's own round queue (Space 57913b1bc5, operator 27/11): it asks nothing of him, so it is one fold under Requests,
 * never in what waits for him; each notice one plain line without its internal key, its whole text behind a tap.
 */
function NousQueue({ items }: { items: { key: string; text: string; at: string | null }[] }) {
  const t = useT();
  // The demo's `?state=queue` opens the fold and its first notice, for the preview.
  const { state: demoState } = useLocalSearchParams<{ state?: string }>();
  const demo = DEMO && demoState === 'queue';
  const [open, setOpen] = useState(demo);
  const [shown, setShown] = useState<string | null>(demo ? items[0]?.key ?? null : null);
  if (!items.length) return null;
  return (
    <View style={styles.queue}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
        <Text style={styles.foldText}>{t("Waiting for Nous's next round ({n})", { n: items.length })} {open ? '▾' : '▸'}</Text>
      </Pressable>
      {open ? <Text style={styles.meta}>{t("Pane and copilot notices waiting for Nous's next round. Nous reads them all together, then the list empties.")}</Text> : null}
      {open ? items.map((item) => { const whole = shown === item.key; return (
        <Pressable key={item.key} accessibilityRole="button" accessibilityState={{ expanded: whole }} onPress={() => setShown(whole ? null : item.key)}
          style={({ pressed }) => [styles.queueRow, pressed && styles.pressed]}>
          <Sensitive>
            <Text numberOfLines={whole ? undefined : 1} style={styles.meta}>{item.at ? `${shortClock(item.at)} ` : ''}{whole ? item.text : inboxPlainLine(item.text)}</Text>
          </Sensitive>
        </Pressable>
      ); }) : null}
    </View>
  );
}

/** One Θέμα in the flow: a tap on it opens it; the buttons answer its first ask (or say «Εντάξει») without opening it. */
// 16/11 (nous_msg:ebfdb6b0): a card leaves the flow the moment its act is sent, back with the reason on it if SpaceApp refuses.
// The floating window passes `open`/`onOpenChange`/`onAnswering` to keep the card while it is open or answered in (nous_msg:2cc85408).
export function ThreadCard({ thread, selected, onOpen, onError, onClose, open, onOpenChange, onAnswering }: { thread: InboxThreadView; selected: boolean; onOpen(id: string): void; onError?(text: string): void; onClose?(): void;
  open?: boolean; onOpenChange?(open: boolean): void; onAnswering?(answering: boolean): void }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const act = useAct(thread, onError ?? setError);
  const group = groupOf(thread);
  const line = nowLine(thread);
  const asks = operatorAsks(thread);
  const ask = asks[0];
  const urgent = thread.priority === 'URGENT' && !thread.closedAt;
  // A Θέμα with one ask is that ask's Needs you card (SpaceApp 606715dd2a); its close is the Θέμα's own «Not for me».
  const { needs } = useNous();
  const panes = useBoardPanes();
  const single = asks.length === 1 ? needs?.find((item) => item.id === ask!.ref) : undefined;
  if (act.pending) return act.dialog;
  if (single) return (
    <>
      <NeedsYouCard item={single} pane={single.paneId ? panes.get(single.paneId) : undefined} live={ask!.ask?.live} peek={Boolean(onClose)} onLater={onClose}
        open={open} onOpenChange={onOpenChange} onAnswering={onAnswering}
        onDismiss={() => act.run({ verb: 'DISMISS' })} onHistory={() => onOpen(thread.id)} />
      {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
      {act.dialog}
    </>
  );
  return (
    <View style={[styles.card, { borderLeftColor: stateColors[group] }, urgent && styles.urgent, selected && styles.selected, group === 'closed' && styles.faded]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${thread.title}. ${t(STATE_LABEL[group])}`} accessibilityHint={t('Opens the thread')}
        onPress={() => onOpen(thread.id)} style={({ pressed }) => [styles.cardBody, pressed && styles.pressed]}>
        <View style={styles.cardHead}>
          <Avatar origin={thread.origin} color={stateColors[group]} />
          <Sensitive style={styles.flex}><Text style={styles.title} numberOfLines={2}>{thread.title}</Text></Sensitive>
          {/* The floating window's × sits in the card's own title row (nous_msg:74386d93: it was in a strip below the card). */}
          {onClose ? <IconButton label={t('Close')} icon="x" onPress={onClose} /> : null}
        </View>
        {line ? (
          <Sensitive>
            <Text style={styles.now} numberOfLines={3}>{line.prefix ? <Text style={styles.prefix}>{t(line.prefix)} </Text> : null}{t(line.text)}</Text>
          </Sensitive>
        ) : null}
        <Text style={styles.meta} numberOfLines={2}>{metaLine(thread, t)}</Text>
        {thread.progress !== null && !thread.closedAt ? <Progress value={thread.progress} /> : null}
      </Pressable>
      {/* A Done report (bfdef4de91): its summary and its «Checked:» line, read without opening the Θέμα; Agent File names open. */}
      {thread.report ? <Sensitive><Text style={styles.now} selectable><FileNames source={thread.report} /></Text></Sensitive> : null}
      {thread.refs.ticketIds?.length ? <Tickets ids={thread.refs.ticketIds} /> : null}
      {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
      {/* Work in progress has no OK (it leaves when Nous records it done), except a request's unseen news, seen and kept in progress. */}
      {ask ? <AskButtons event={ask} act={act} compact /> : !thread.closedAt && (group !== 'working' || thread.requestNews) ? (
        <View style={styles.actions}><Button label={t(seenLabel(thread))} icon="check" busy={act.busy === 'DONE'} disabled={act.busy !== null} onPress={() => void act.run({ verb: 'DONE' })} /></View>
      ) : null}
      {act.dialog}
    </View>
  );
}

/** One Θέμα (mockup 05): its state, its timeline with the open asks in place, and the answer at the bottom. */
function ThreadView({ id, onBack }: { id: string; onBack?(): void }) {
  const t = useT();
  const { conn, client } = useSession();
  const { inbox, readInbox } = useNous();
  const [data, setData] = useState<{ thread: InboxThreadView; events: InboxEvent[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});
  const listed = inbox.page?.threads.find((row) => row.id === id);
  const load = useCallback(async () => {
    if (!conn) return;
    const result = await attempt(() => client.inboxThread(conn, id));
    if (result.ok) { setData(result.value); setError(null); } else setError(t(messageOf(result.error, 'The thread could not be loaded. Try again.')));
  }, [conn, client, id, t]);
  // Read again when SpaceApp says the Θέμα changed (INBOX_UPDATED refreshes the flow, and with it its lastEventAt).
  useEffect(() => { void load(); }, [load, listed?.lastEventAt, listed?.closedAt]);
  useEffect(() => {
    if (!onBack) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => subscription.remove();
  }, [onBack]);

  const thread = data?.thread ?? listed;
  const act = useAct(thread ?? null, setError, load);
  const ask = thread ? operatorAsks(thread, act.pending?.askId)[0] : undefined;
  const group = thread ? groupOf(thread) : 'working';
  const send = () => { const words = reply.trim(); if (ask?.ref && words) void act.run({ verb: 'ANSWER', askId: ask.ref, text: words.slice(0, 4_000) }).then((ok) => ok && setReply('')); };
  // SpaceApp plan g4ym6_9tFv5J (operator 2/12): one more prompt under a request reopens it for Nous. It shows in the timeline at once with
  // In progress; a failure gives the text back with the reason. Nous's answer lands in this same Θέμα.
  const [prompt, setPrompt] = useState('');
  const [followUp, setFollowUp] = useState<{ text: string; at: string; sent: boolean; seen: string } | null>(null);
  const requestId = thread?.refs.requestId;
  const lastEventAt = data?.thread.lastEventAt;
  // Sent, the row stays until the Θέμα read again holds it.
  useEffect(() => { setFollowUp((current) => current?.sent && lastEventAt && current.seen !== lastEventAt ? null : current); }, [lastEventAt, followUp?.sent]);
  const sendFollowUp = async () => {
    const words = prompt.trim();
    if (!conn || !thread || !words || (followUp && !followUp.sent)) return;
    setError(null);
    setPrompt('');
    setFollowUp({ text: words, at: new Date().toISOString(), sent: false, seen: data?.thread.lastEventAt ?? thread.lastEventAt });
    const result = await attempt(() => client.inboxAct(conn, thread.id, { verb: 'FOLLOW_UP', prompt: words, clientId: followUpClientId() }));
    if (!result.ok) {
      setFollowUp(null);
      setPrompt((current) => current || words);
      setError(t(messageOf(result.error, 'The prompt was not sent. Try again.')));
      return;
    }
    setFollowUp((current) => current && { ...current, sent: true });
    await Promise.all([readInbox(), load()]);
  };
  const shownGroup = followUp ? 'working' : group;

  return (
    <SafeAreaView style={styles.flex} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {onBack ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Back to the Inbox')} onPress={onBack} hitSlop={8} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <Feather name="chevron-left" size={20} color={colors.accent} />
            <Text style={styles.backText}>{t('Inbox')}</Text>
          </Pressable>
        ) : null}
        {act.note ? <Notice tone="muted" text={act.note} onDismiss={act.clearNote} /> : null}
        {!thread ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the inbox')} /> : (
          <>
            <View style={styles.cardHead}>
              <Avatar origin={thread.origin} color={stateColors[group]} />
              <Sensitive style={styles.flex}><Text accessibilityRole="header" style={styles.threadTitle}>{thread.title}</Text></Sensitive>
            </View>
            <View style={styles.chipRow}>
              <Text style={[styles.chip, { color: stateColors[shownGroup], borderColor: stateColors[shownGroup] }]}>{t(STATE_LABEL[shownGroup])}</Text>
              <Text style={styles.meta}>{threadMeta(thread, t)}</Text>
            </View>
            <View style={styles.timeline}>
              {data ? timeline(data.events).map((row) => 'notes' in row ? (
                <View key={row.notes[0]!.id}>
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: !!openNotes[row.notes[0]!.id] }}
                    onPress={() => setOpenNotes({ ...openNotes, [row.notes[0]!.id]: !openNotes[row.notes[0]!.id] })} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                    <View style={[styles.rowDot, { backgroundColor: colors.muted }]} />
                    <Text style={styles.rowHead}>{shortClock(row.notes[0]!.at)} → {shortClock(row.notes.at(-1)!.at)} · Nous</Text>
                    <Text style={styles.foldText}>{t('{n} notes of Nous (folded)', { n: row.notes.length })} {openNotes[row.notes[0]!.id] ? '▾' : '▸'}</Text>
                  </Pressable>
                  {openNotes[row.notes[0]!.id] ? row.notes.map((note) => <EventRow key={note.id} event={note} />) : null}
                </View>
              ) : <EventRow key={row.event.id} event={row.event} act={act} open={thread.openAsks.some((live) => live.id === row.event.id) && row.event.ref !== act.pending?.askId} />) : <ActivityIndicator color={colors.accent} />}
              {followUp ? (
                <View style={styles.row} accessibilityLiveRegion="polite">
                  <View style={[styles.rowDot, { backgroundColor: colors.warning }]} />
                  <Text style={styles.rowHead}>{shortClock(followUp.at)} · {t('You')} · {t(followUp.sent ? 'sent to Nous' : 'sending…')}</Text>
                  <Sensitive><Text style={styles.rowTitle} selectable>{followUp.text}</Text></Sensitive>
                </View>
              ) : null}
            </View>
          </>
        )}
      </ScrollView>
      {/* Above the buttons: a refusal (409 INBOX_SIGN_ONE) at the top of a Θέμα scrolled down to its asks went unseen. */}
      {error ? <View style={styles.bottomNotice}><Notice text={error} onDismiss={() => setError(null)} /></View> : null}
      {thread && requestId && !ask?.ref ? (
        <View style={[styles.bottom, styles.followUp]}>
          <TextInput value={prompt} onChangeText={setPrompt} multiline placeholder={t('Add a prompt for Nous…')} placeholderTextColor={colors.muted}
            style={[styles.input, styles.followUpInput]} accessibilityLabel={t('Follow-up for Nous')} />
          <Button label={t('Send')} icon="send" tone="primary" disabled={!prompt.trim() || Boolean(followUp && !followUp.sent)} busy={Boolean(followUp && !followUp.sent)} onPress={() => void sendFollowUp()} />
        </View>
      ) : null}
      {thread && !thread.closedAt ? (
        <View style={[styles.bottom, requestId && !ask?.ref ? styles.under : null]}>
          {ask?.ref ? (
            <>
              <TextInput value={reply} onChangeText={setReply} multiline placeholder={t('Answer in the thread (goes to Nous and {source})…', { source: thread.originLabel })}
                placeholderTextColor={colors.muted} style={[styles.input, styles.reply]} accessibilityLabel={t('Answer in the thread')} />
              <Button label={t('Send')} icon="send" tone="primary" disabled={!reply.trim() || act.busy !== null} busy={act.busy === 'ANSWER'} onPress={send} />
            </>
          ) : <Button label={t(seenLabel(thread))} icon="check" busy={act.busy === 'DONE'} disabled={act.busy !== null} onPress={() => void act.run({ verb: 'DONE' })} />}
          <Button label={t('Not for me')} busy={act.busy === 'DISMISS'} disabled={act.busy !== null} onPress={() => void act.run({ verb: 'DISMISS' })} />
        </View>
      ) : null}
      {act.dialog}
    </SafeAreaView>
  );
}

/** One event of the timeline: «HH:MM · who · what», its title and body; an open ask brings its card along. */
// `open` is the Thread's live state (openAsks): an event's own ask.open is what it was when recorded, still true after the answer.
function EventRow({ event, act, open }: { event: InboxEvent; act?: Act; open?: boolean }) {
  const t = useT();
  const ask = event.type === 'ASK' ? event.ask : undefined;
  const asking = !!open && !!ask?.forOperator;
  const label = ask ? (ask.forOperator ? ASK_LABEL[ask.kind] ?? 'asks you' : 'asks') : EVENT_LABEL[event.type] ?? 'update';
  const dot = asking || event.actor === 'You' ? colors.warning : event.type === 'ALERT' ? colors.danger : event.type === 'ASK' ? stateColors.new : colors.success;
  return (
    <View style={styles.row}>
      <View style={[styles.rowDot, { backgroundColor: dot }]} />
      <Text style={styles.rowHead}>{shortClock(event.at)} · {t(event.actor)} · <Text style={asking && styles.asking}>{t(label)}</Text></Text>
      {ask && open ? <AskCard event={event} act={act} /> : (
        <Sensitive>
          {inboxRowTitle(event.title, event.body) ? <Text style={styles.rowTitle} selectable>{t(event.title)}</Text> : null}
          {event.body ? <Markdown content={event.body} /> : null}
        </Sensitive>
      )}
    </View>
  );
}

/** An open ask inside its Θέμα: what «Έγκριση» runs, what Nous checked, the answers, the files. */
function AskCard({ event, act }: { event: InboxEvent; act?: Act }) {
  const t = useT();
  const { agentLanguage } = useNous();
  const ask = event.ask!;
  return (
    <View style={styles.askCard}>
      <Sensitive>
        {inboxRowTitle(event.title, event.body) ? <Text style={styles.rowTitle} selectable>{event.title}</Text> : null}
        {event.body ? <Text style={text.muted} selectable>{event.body}</Text> : null}
        {ask.action ? <Text style={text.muted} selectable>{t('On «Approve» Space runs: {action}', { action: ask.action })}</Text> : null}
        {ask.category ? <Text style={text.muted}>{CATEGORY_LABEL[ask.category] ? t(CATEGORY_LABEL[ask.category]!) : t('Category {category}.', { category: ask.category })}</Text> : null}
        {ask.checked ? <Text style={text.muted} selectable>{t('What Nous checked: {checked}', { checked: ask.checked })}</Text> : null}
        {ask.recommended ? <Text style={text.muted}>{t('Recommended: {option}', { option: uiText(agentLanguage, ask.recommended) })}</Text> : null}
      </Sensitive>
      {ask.forOperator && act ? <AskButtons event={event} act={act} /> : <Text style={text.muted}>{t('Nous handles it')}</Text>}
      {ask.files?.length ? <AskFiles refs={ask.files} /> : null}
    </View>
  );
}

/** ca987b7491: an ask's files as chips (the web's NeedsYouFiles); one already in Agent Files opens its preview. */
// shortcut: a path not yet in Agent Files is a plain chip (the web files it on the click via POST /api/nous/files/agent-file); add that call if he asks.
function AskFiles({ refs }: { refs: string[] }) {
  const t = useT();
  const { agentFileList } = useNous();
  const { index, open } = useAgentFiles();
  return (
    <Sensitive style={styles.actions}>
      {refs.map((ref) => {
        const base = ref.split('/').filter(Boolean).at(-1) ?? ref;
        const known = ref.startsWith('artifact:') ? agentFileList?.find((file) => file.id === ref) : findAgentFileNames(base, index).find((hit) => hit.name === base)?.artifact;
        const name = (known && agentFileName(known)) || base;
        return known ? (
          <Pressable key={ref} accessibilityRole="link" accessibilityHint={t('Opens the Agent Files preview')} onPress={() => open(known)} style={({ pressed }) => [styles.fileChip, pressed && styles.pressed]}>
            <Feather name="file" size={14} color={colors.accent} /><Text style={styles.linkText}>{name}</Text>
          </Pressable>
        ) : <View key={ref} style={styles.fileChip}><Feather name="file" size={14} color={colors.muted} /><Text style={text.muted} selectable>{name}</Text></View>;
      })}
    </Sensitive>
  );
}

/** A Done card's merge-queue tickets (bfdef4de91, as the old Done tab): a tap reads the ticket's state, summary and note. */
function Tickets({ ids }: { ids: string[] }) {
  const t = useT();
  const { conn, client } = useSession();
  const [ticket, setTicket] = useState<{ id: string; ticket: DeployQueueTicket | null; error: string | null } | null>(null);
  const show = (id: string) => {
    if (!conn) return;
    setTicket({ id, ticket: null, error: null });
    client.deployTicket(conn, id).then(({ ticket: found }) => setTicket({ id, ticket: found, error: null }),
      (err: unknown) => setTicket({ id, ticket: null, error: messageOf(err, t('The ticket could not be loaded. Tap its link to retry.')) }));
  };
  return (
    <View style={styles.cardBody}>
      <View style={styles.actions}>
        {ids.map((id) => (
          <Pressable key={id} accessibilityRole="link" accessibilityLabel={t('View merge-queue ticket {id}', { id })} onPress={() => show(id)} hitSlop={4} style={({ pressed }) => [styles.fileChip, pressed && styles.pressed]}>
            <Text style={styles.linkText}>{id}</Text>
          </Pressable>
        ))}
      </View>
      {!ticket ? null : ticket.error ? <Text style={[text.muted, { color: colors.danger }]} accessibilityRole="alert">{ticket.error}</Text>
        : !ticket.ticket ? <Text style={text.muted} accessibilityLiveRegion="polite">{t('Loading ticket…')}</Text> : (
          <View style={styles.askCard} accessibilityLabel={t('Ticket {id}', { id: ticket.id })}>
            <Text style={styles.prefix}>{ticket.ticket.id} · {t(TICKET_STATUS[ticket.ticket.status])}</Text>
            <Text style={text.body}>{ticket.ticket.summary}</Text>
            {ticket.ticket.note ? <Text style={text.muted}>{ticket.ticket.note}</Text> : null}
          </View>
        )}
    </View>
  );
}

/** The answers an ask takes: approve (always) and decline, or its options; a «hands» ask also opens its pane. */
function AskButtons({ event, act, compact }: { event: InboxEvent; act: Act; compact?: boolean }) {
  const t = useT();
  const router = useRouter();
  const { conn, client } = useSession();
  const { board, agentLanguage } = useNous();
  const ask = event.ask!;
  const askId = event.ref;
  if (!askId) return null;
  const busy = act.busy !== null;
  const modeOf = (paneId: string) => board?.rooms.flatMap((room) => room.panes).find((pane) => pane.paneId === paneId)?.mode;
  // Go now answers as before, then goes where the card's page is now (as Needs you's Go to pane); nowhere to go is said, never a silent tap.
  const goNow = async (input: InboxActInput, key: string) => {
    // Place first (SpaceApp c0af802bc6): a card whose page is gone is resolved by the place route, so Go now is not sent and its pane opens.
    const found = conn && askId.startsWith('notification:') ? await client.needsYouPlace(conn, askId).catch(() => null) : null;
    if (!(found?.page && !found.place)) await act.run(input, key);
    const route = goNowRoute(askId, found?.place, ask.goToPane && { paneId: ask.goToPane.paneId, mode: modeOf(ask.goToPane.paneId) });
    if (route) router.push(route); else act.fail(t('This card names no pane or page to go to.'));
  };
  const button = (key: string, label: string, input: InboxActInput, tone?: 'primary' | 'danger') =>
    <Button key={key} label={label} tone={tone} busy={act.busy === key} disabled={busy}
      onPress={() => void (input.verb === 'ANSWER' && input.option === NEEDS_YOU_GO_NOW ? goNow(input, key) : act.run(input, key))} />;
  return (
    <View style={styles.actions}>
      {ask.kind === 'HANDS' && ask.goToPane ? <Button label={t('Open the pane')} icon="external-link" onPress={() => router.push(paneRoute(ask.goToPane!.paneId, modeOf(ask.goToPane!.paneId)))} /> : null}
      {ask.kind === 'APPROVAL' ? (
        <>
          {button('approve', t('Approve'), { verb: 'APPROVE', askId }, 'primary')}
          {/* A phone never sends `always` (400 MOBILE_BODY): the rules are set on a computer. */}
          {ask.always && !isChannel(conn) ? button('always', t('Always approve'), { verb: 'APPROVE', askId, always: true }) : null}
          {compact ? null : button('decline', t('Decline'), { verb: 'DECLINE', askId }, 'danger')}
        </>
      ) : ask.options.map((option) => button(`option:${option}`, uiText(agentLanguage, option), { verb: 'ANSWER', askId, option }, option === ask.recommended ? 'primary' : undefined))}
      {askOffersCompleted(ask) && askId.startsWith('notification:') ? <Button label={t('Completed')} icon="check" busy={act.busy === 'completed'} disabled={busy} onPress={() => void act.run({ verb: 'ANSWER', askId, text: 'Done, all good' }, 'completed', true)} /> : null}
    </View>
  );
}

type Act = ReturnType<typeof useAct>;

/** The five verbs on one Θέμα: «Έγκριση» asks for the phone's lock first, «Δεν με αφορά» for a confirm; then the flow is read again. */
function useAct(thread: InboxThreadView | null, onError: (text: string) => void, after?: () => Promise<void>) {
  const t = useT();
  const { conn, client } = useSession();
  const { readInbox } = useNous();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // The act on its way: set once the fingerprint or lock passed, so what it answers leaves the screen at once.
  const [pending, setPending] = useState<InboxActInput | null>(null);
  const run = async (input: InboxActInput, key: string = input.verb, asCard = false): Promise<boolean> => {
    if (!conn || !thread) return false;
    if (input.verb === 'DISMISS' && !(await confirm({ title: t('Not for me'), message: t('«{title}» closes everywhere; it stays under Closed.', { title: thread.title }), confirmLabel: t('Not for me') }))) return false;
    setBusy(key);
    const result = await attempt(async () => {
      if (asCard && input.verb === 'ANSWER' && input.askId) {
        // The card's own answer route (scope act, as Needs you and the web dock): a phone paired without decide sends Completed too.
        // Completed is the card's own close (SpaceApp 6b263a10fe): a Mail Copilot flag's «I handled it», never "Done, all good" as a fix job.
        const card = (await client.notification(conn, input.askId)).notification;
        const body = needsYouCompletedAnswer(card) ?? { text: input.text ?? '' };
        const cardSig = await askSig(conn, card, body, t);
        setPending(input);
        return client.answerNotification(conn, input.askId, body, cardSig);
      }
      const sig = await actSig(conn, client, thread, input, t);
      // A signature already asked for the fingerprint; an unsigned approval still passes the phone's lock.
      if (!sig && input.verb === 'APPROVE' && !(await stepUp(t, t('Approve «{title}»?', { title: thread.title })))) return null;
      setPending(input);
      return client.inboxAct(conn, thread.id, input, sig);
    });
    setBusy(null);
    if (!result.ok) { setPending(null); onError(t(messageOf(result.error, 'Your answer could not be saved.'))); return false; }
    if (!result.value) return false;
    // "Already answered." (answered elsewhere) is a success too: the ask is gone either way.
    setNote(result.value.display && t(result.value.display));
    await Promise.all([readInbox(), after?.()]);
    setPending(null);
    return true;
  };
  return { run, fail: onError, busy, pending, note, clearNote: () => setNote(null), dialog };
}

type Client = ReturnType<typeof useSession>['client'];
/**
 * A paired phone's fingerprint for an act (Space 9b090bbb73, v2/mobile-act-contract.md), over the act's exact body; none for a direct sign-in.
 * As the server: an answer reaches its one ask, «Δεν με αφορά» every open one (a dismissed card is an unsigned ack), «Εντάξει» none.
 */
async function actSig(conn: NonNullable<ReturnType<typeof useSession>['conn']>, client: Client, thread: InboxThreadView, input: InboxActInput, t: Translate): Promise<string | undefined> {
  if (!isChannel(conn)) return undefined;
  const refs = (input.verb === 'DISMISS' ? thread.openAsks : input.verb === 'DONE' ? [] : thread.openAsks.filter((ask) => ask.ref === input.askId)).map((ask) => ask.ref ?? '');
  // A decision's ref is its id (nous_decision:…), a card's its notification id (notification:…).
  const decisions = refs.some((ref) => ref.startsWith('nous_decision:')) ? actDecisions(refs, (await client.decisions(conn)).decisions) : [];
  // Two or more: SpaceApp answers 409 INBOX_SIGN_ONE before it reads a signature, so no fingerprint is asked in vain; each ask's own buttons here make its own signed call.
  if (decisions.length > 1) return undefined;
  if (decisions[0]) return decisionSig(conn, decisions[0], input, t);
  const card = input.verb === 'DISMISS' ? undefined : refs.find((ref) => ref.startsWith('notification:'));
  return card ? askSig(conn, (await client.notification(conn, card)).notification, input, t) : undefined;
}

/** «Marketing · Cleo · πλάνο rT9k… · περιμένει 12′» (mockup 04). */
function metaLine(thread: InboxThreadView, t: Translate): string {
  const ask = operatorAsks(thread)[0];
  const wait = ask && !thread.closedAt ? waited(ask.at, Date.now()) : null;
  const when = wait ? t(wait.unit === 'm' ? 'waits {n}′' : wait.unit === 'h' ? 'waits {n} h' : 'waits {n} d', { n: wait.n }) : dateClock(thread.closedAt ?? thread.lastEventAt);
  return [thread.originLabel, plan(thread, t), thread.refs.where ? t(WHERE[thread.refs.where]) : null, thread.priority === 'URGENT' && !thread.closedAt ? t('URGENT') : null, when].filter(Boolean).join(' · ');
}

/** «Marketing · Cleo · πλάνο rT9k… · 60% · άνοιξε 09:12» (mockup 05). */
const threadMeta = (thread: InboxThreadView, t: Translate) => [thread.originLabel, plan(thread, t), thread.progress !== null ? `${thread.progress}%` : null,
  t('opened {time}', { time: dateClock(thread.createdAt) })].filter(Boolean).join(' · ');

const plan = (thread: InboxThreadView, t: Translate) => (thread.refs.planId ? t('plan {id}…', { id: thread.refs.planId.replace(/^[^:]*:/, '').slice(0, 5) }) : null);

function Avatar({ origin, color }: { origin: InboxOrigin; color: string }) {
  const t = useT();
  // The operator's letter is the first of «You» in the interface language: Y, or Ε in Greek.
  const { letter, icon } = AVATAR[origin] ?? AVATAR.SYSTEM;
  return (
    <View style={[styles.avatar, { borderColor: color }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {letter ? <Text style={[styles.avatarText, { color }]}>{t(letter).charAt(0)}</Text> : <Feather name={icon!} size={15} color={color} />}
    </View>
  );
}

const Progress = ({ value }: { value: number }) => (
  <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: value }}>
    <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, value))}%` }]} />
  </View>
);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  split: { flex: 1, flexDirection: 'row' },
  listColumn: { width: '40%', maxWidth: 560, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.border },
  threadColumn: { flex: 1 },
  placeholder: { color: colors.muted, fontSize: 15, textAlign: 'center', paddingTop: space.xl * 2, paddingHorizontal: space.lg },
  content: { padding: space.lg, paddingTop: space.sm, gap: space.md },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  pressed: { opacity: 0.75 },
  empty: { color: colors.muted, fontSize: 16, textAlign: 'center', paddingTop: space.xl },
  group: { gap: space.md },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  fileChip: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md, borderRadius: 22, backgroundColor: colors.raised, flexShrink: 1 },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, padding: space.md, gap: space.sm },
  urgent: { borderColor: colors.danger },
  selected: { borderColor: colors.accent, borderWidth: 2 },
  faded: { opacity: 0.6 },
  cardBody: { gap: space.xs },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  avatar: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft },
  avatarText: { fontSize: 14, fontWeight: '700' },
  title: { color: colors.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  threadTitle: { color: colors.text, fontSize: 20, fontWeight: '700', lineHeight: 26 },
  now: { color: colors.text, fontSize: 15, lineHeight: 21 },
  prefix: { fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.soft, overflow: 'hidden', marginTop: space.xs },
  fill: { height: 4, backgroundColor: colors.accent },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  back: { flexDirection: 'row', alignItems: 'center', minHeight: 44, alignSelf: 'flex-start' },
  backText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  chip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: space.sm, paddingVertical: 2, fontSize: 13, fontWeight: '700' },
  timeline: { borderLeftWidth: 2, borderLeftColor: colors.border, marginLeft: 5, paddingLeft: space.lg, gap: space.md, paddingVertical: space.xs },
  row: { gap: 2 },
  rowDot: { position: 'absolute', left: -space.lg - 6, top: 5, width: 10, height: 10, borderRadius: 5 },
  rowHead: { color: colors.muted, fontSize: 13 },
  asking: { color: colors.warning, fontWeight: '700' },
  rowTitle: { color: colors.text, fontSize: 15, lineHeight: 21 },
  foldText: { color: colors.muted, fontSize: 14 },
  heldOrigin: { fontWeight: '600' },
  queue: { gap: space.sm },
  queueRow: { minHeight: 44, justifyContent: 'center' },
  askCard: { backgroundColor: colors.raised, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm, marginTop: space.xs },
  bottom: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, padding: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.bg },
  // Its own row: next to «Αποστολή» a long source wrapped the placeholder to a cut third line (412 and 402 pt).
  bottomNotice: { paddingHorizontal: space.md, paddingTop: space.sm, backgroundColor: colors.bg },
  reply: { flexGrow: 1, flexBasis: '100%', maxHeight: 120, paddingVertical: space.sm },
  followUp: { flexWrap: 'nowrap', alignItems: 'flex-end' },
  followUpInput: { flex: 1, maxHeight: 120, paddingVertical: space.sm },
  under: { borderTopWidth: 0, paddingTop: 0 },
});
