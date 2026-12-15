import Feather from '@expo/vector-icons/Feather';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter, useLocalSearchParams } from 'expo-router';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance, type TextInputInstance,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Connection } from '@/lib/api';
import { attempt, messageOf, nextKey } from '@/lib/busy';
import { useForeground } from '@/lib/foreground';
import { uiText, useT } from '@/lib/i18n';
import { withoutNothingNew } from '@space/contracts/nous';
import { messageModelLabel, operatorText, parseNousGoalCommand, planIdsIn, type NousAttachment, type NousMessage } from '@/lib/nous-types';
import { shouldShowChatMessage } from '@/lib/chat-attachments';
import { mineStep, olderTarget, searchHits, searchStep } from '@/lib/history-logic';
import { jumpLanded, nextReadMark, readRows } from '@/lib/read-mark-logic';
import { liveRun, liveSessionOf, type LiveState } from '@/lib/live-logic';
import { useNous } from '@/lib/nous-store';
import { changes, type OutboxItem } from '@/lib/outbox';
import { quoteOf, reactable, reactionOf } from '@/lib/reactions';
import { DEMO, useSession } from '@/lib/session';
import { useRemembered } from '@/lib/ui-state';
import { useShared } from '@/lib/share';
import { shortClock } from '@/lib/when';
import { colors, radius, space } from '@/lib/theme';
import { DecisionCard } from '@/ui/decision-card';
import { IconButton, text } from '@/ui/kit';
import { Markdown } from '@/ui/markdown';
import { fileTooLarge, FileGlyph, formatBytes, MessageFiles } from '@/ui/message-files';
import { LiveOpen, LiveSheet } from '@/ui/live-sheet';
import { MessageSheet, ReactionChip, SwipeToReply } from '@/ui/message-actions';
import { useVoiceInput } from '@/ui/mic-button';
import { AttachmentPreview, type PreviewFile } from '@/ui/attachment-preview';
import { NousEmblem } from '@/ui/nous-emblem';
import { NousCards } from '@/ui/nous-cards';
import { PlanCard } from '@/ui/plan-card';
import { SignedOut } from '@/ui/signed-out';

/** A file in the composer, still only on the phone: it uploads with its message from the outbox after Send (nous_msg:acccb43f). */
interface Pending {
  key: string; name: string; size: number | null; uri: string; mimeType: string;
  /** The web preview's picked file. */
  file?: File;
}

const previewOf = (file: Pending): PreviewFile => ({ name: file.name, mime: file.mimeType, size: file.size, localUri: file.uri });

export default function ConversationScreen() {
  const t = useT();
  const router = useRouter();
  const { ready, conn, client } = useSession();
  const { state, messages, hasMore, earlier, waiting, files, decisions, outbox, queue, queueWrite, retrySend, discardSend, setError, clearedAt, readUpTo, markRead, agentLanguage, stop } = useNous();
  const { shared, take } = useShared();
  const [fromShare, setFromShare] = useState(false);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<Pending[]>([]);
  const [adding, setAdding] = useState(false);
  const [previewing, setPreviewing] = useState<PreviewFile | null>(null);
  const openLive = useContext(LiveOpen);
  // Messenger-style actions (nous_msg:b1e70172): the held message's sheet, and the message the next one replies to.
  const [acting, setActing] = useState<NousMessage | null>(null);
  const [replying, setReplying] = useState<NousMessage | null>(null);
  const inputRef = useRef<TextInputInstance>(null);
  // App Studio's demo build only: /?state=preview-image or preview-text opens a sent file's preview for the screenshot.
  const { state: demoState, draft: given } = useLocalSearchParams<{ state?: string; draft?: string }>();
  // A draft another screen hands over (Teach a task's steps): into the box once; nothing is sent before Send.
  useEffect(() => {
    if (!given) return;
    setDraft((current) => (current ? `${current}\n${given}` : given));
    router.setParams({ draft: undefined });
  }, [given]);
  useEffect(() => {
    if (!DEMO || !demoState?.startsWith('preview-')) return;
    const file = Object.values(files).flat().find((entry) => (demoState === 'preview-text' ? entry.mimeType.startsWith('text/') : entry.kind === 'IMAGE'));
    if (file) setPreviewing({ name: file.filename, mime: file.mimeType, size: file.byteSize, remoteId: file.id, readable: file.readable });
  }, [demoState, files]);
  // The demo and the emulator's proof build (EXPO_PUBLIC_LIVE_PROOF=1, never a phone's) open the Live sheet in one state: /?state=live-speaking.
  const liveDemo = (DEMO || process.env.EXPO_PUBLIC_LIVE_PROOF === '1') && demoState?.startsWith('live-') ? demoState.slice(5) as LiveState : undefined;
  const [atEnd, setAtEnd] = useState(true);

  const listRef = useRef<ScrollViewInstance>(null);
  const rowsY = useRef(new Map<string, number>());
  // The last-read band on the scrollbar (read-mark-logic.ts, shared with the dock): rows' bottoms, the list's and its content's heights.
  const rowsBottom = useRef(new Map<string, number>());
  const viewH = useRef(0);
  const contentH = useRef(0);
  const markRef = useRef(readUpTo);
  // The rows the view showed to their end: the band moves through their unbroken run after the mark (read-mark-logic.ts).
  const seenRef = useRef(new Set<string>());
  // The newest row the last measure showed whole, while the operator's finger moves the list (a fling reads the rows it passed, operator
  // 30/11); null while the app's own scroll moves it (a jump or the newest message), which leaves the rows it passes unread.
  const swept = useRef<{ at: string | null } | null>(null);
  // The offset an animated jump (Up, a search hit) goes to; null once it landed or the operator's finger took over (jumpLanded).
  const landing = useRef<number | null>(null);
  const toEnd = (animated: boolean) => { swept.current = null; landing.current = null; listRef.current?.scrollToEnd({ animated }); };
  const scrollToRow = (y: number, animated: boolean) => { landing.current = Math.max(0, y - space.md); listRef.current?.scrollTo({ y: landing.current, animated }); };
  // The rows that carry a time, oldest first, as the last render laid them out: Up's first press goes to the first unread one.
  const readableRef = useRef<Array<{ id: string; at: string }>>([]);
  markRef.current = readUpTo;
  const measureRef = useRef(() => {});
  const [band, setBand] = useState(0);
  useEffect(() => measureRef.current(), [readUpTo]);
  // The demo's /?state=top keeps the list at its top for the screenshot (the plan card of a decision); everywhere else it follows the end.
  const stick = useRef(!(DEMO && demoState === 'top'));
  const scrollY = useRef(0);
  // The message the last "Go to my last message" went to; null once the operator scrolls by hand (the jump's own scrolling never resets it).
  const jumped = useRef<string | null>(null);
  // An older message the arrow waits for: it is jumped to once its page is in and laid out.
  const pendingJump = useRef<string | null>(null);
  const [loadingEarlier, setLoadingEarlier] = useState(false);

  const writing = state?.running?.draft || null;
  const count = messages?.length ?? 0;
  useEffect(() => { if (stick.current) requestAnimationFrame(() => toEnd(false)); }, [count, writing]);
  // Every open lands on the newest message (operator nous_msg:ad2b3a6a): back on this tab or from the background it sticks to the end again.
  const front = useForeground();
  // The insets the app knew from its start: a SafeAreaView in a tab first shown later gets its bottom inset only then, and the list,
  // already at its end, stopped that much short of the newest message (cold start on another tab).
  const insets = useSafeAreaInsets();
  useFocusEffect(useCallback(() => {
    if (!front || (DEMO && demoState === 'top')) return;
    stick.current = true;
    jumped.current = null;
    setAtEnd(true);
    requestAnimationFrame(() => toEnd(false));
  }, [front, demoState]));

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    stick.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 24;
    scrollY.current = contentOffset.y;
    contentH.current = contentSize.height;
    setAtEnd(stick.current);
    measureRef.current();
    // At the top, older messages load on their own (as with Load earlier messages).
    if (contentOffset.y < 80 && hasMore && !loadingEarlier && !stick.current) loadEarlier();
  };
  const loadEarlier = (target?: string) => {
    setLoadingEarlier(true);
    void earlier(target).catch((err: unknown) => { pendingJump.current = null; setSeek(null); setError(messageOf(err, t('Earlier messages could not be loaded.'))); })
      .finally(() => setLoadingEarlier(false));
  };
  const goTo = (id: string) => {
    const y = rowsY.current.get(id);
    if (y === undefined) return;
    jumped.current = id;
    stick.current = false;
    swept.current = null;
    scrollToRow(y, true);
  };
  // Each press goes one of the operator's messages further back, loading older pages when it must; after the oldest the newest again
  // (the dock's rule, history-logic.ts).
  const jumpToMine = () => {
    // Operator 27/11 (SpaceApp 101636c23c): a first press goes where the yellow read band ends (the first unread row), the next ones to
    // the operator's messages above it.
    const readable = readableRef.current, read = readRows(readable.map((row) => row.at), markRef.current ?? null);
    const unread = jumped.current === null && read > 0 && read < readable.length ? readable[read]! : undefined;
    const unreadY = unread ? rowsY.current.get(unread.id) : undefined;
    if (unread && unreadY !== undefined && Math.abs(Math.max(0, unreadY - space.md) - scrollY.current) > 4) {
      seenRef.current.add(unread.at);
      goTo(unread.id);
      return;
    }
    const placed = (messages ?? []).flatMap((entry) => { const y = entry.kind === 'OPERATOR' ? rowsY.current.get(entry.id) : undefined; return y === undefined ? [] : [{ id: entry.id, y }]; });
    const last = placed.findIndex((entry) => entry.id === jumped.current);
    const step = mineStep(placed.map((entry) => entry.y), { y: scrollY.current, atEnd: stick.current }, last >= 0 ? last : null, hasMore);
    if (step !== 'OLDER') { if (step >= 0) goTo(placed[step]!.id); return; }
    if (!conn || loadingEarlier) return;
    void attempt(() => client.operatorIndex(conn)).then((index) => {
      // A server before 31/10 has no index: the loaded window only, after its oldest the newest again.
      const target = index.ok ? olderTarget(index.value.messages, placed[0]?.id) : placed.at(-1)?.id ?? null;
      if (!target) return;
      if (rowsY.current.has(target)) { goTo(target); return; }
      pendingJump.current = target;
      loadEarlier(target);
    });
  };
  // The conversation search (operator nous_msg:c591996d): on the phone, over the loaded messages; older pages load while it looks further back.
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [hit, setHit] = useState<string | null>(null);
  // The hit index wanted before its page is in (searchStep's 'OLDER'): pages load one by one until there are that many hits or no more.
  const [seek, setSeek] = useState<number | null>(null);
  // A message's row: a folded run (steps, room news, a Live session) is one row keyed by its first message.
  const rowOfRef = useRef(new Map<string, string>());
  const hits = useMemo(() => !searching ? [] : searchHits((messages ?? []).filter((message) => shouldShowChatMessage(message, files[message.id]?.length ?? 0, withoutNothingNew)), query,
    (message) => message.kind === 'OPERATOR' ? operatorText(message.content) : message.kind === 'TOOL' ? stepText(message, agentLanguage) : withoutNothingNew(message.content)),
  [searching, messages, files, query, agentLanguage]);
  const hitAt = hit ? hits.indexOf(hit) : -1;
  useEffect(() => { setHit(null); setSeek(query.trim() ? 0 : null); }, [query]);
  useEffect(() => {
    if (seek === null) return;
    if (seek < hits.length) { setSeek(null); setHit(hits[seek]!); return; }
    if (!hasMore) { setSeek(null); return; }
    if (!loadingEarlier) loadEarlier();
  }, [seek, hits, hasMore, loadingEarlier]);
  useEffect(() => {
    if (!hit) return;
    const row = rowOfRef.current.get(hit) ?? hit;
    if (rowsY.current.has(row)) goTo(row); else pendingJump.current = row;
  }, [hit]);
  const stepHit = (dir: 1 | -1) => {
    if (seek !== null) return;
    const next = searchStep(hits.length, hitAt, dir, hasMore);
    if (next === 'OLDER') setSeek(hits.length); else if (hits[next]) setHit(hits[next]!);
  };
  const closeSearch = () => { setSearching(false); setQuery(''); };
  const jumpToLatest = () => { stick.current = true; jumped.current = null; pendingJump.current = null; setAtEnd(true); toEnd(true); };
  const showMessage = (id: string) => {
    const y = rowsY.current.get(id);
    if (y !== undefined) { stick.current = false; swept.current = null; scrollToRow(y, true); }
  };

  const addPicked = (picked: { uri: string; name: string; mimeType: string; size: number | null; file?: File }) => {
    // Android's picker calls a TypeScript file video/mp2ts (an MPEG stream), so it went up and previewed as a video (APK 0.2.15).
    // shortcut: a .ts/.tsx under 1 MB is taken as code; a real MPEG-TS clip that small would go up as text, read the bytes if that matters.
    const asset = /\.tsx?$/i.test(picked.name) && /^video\/mp2t/i.test(picked.mimeType) && (picked.size ?? 0) < 1_000_000 ? { ...picked, mimeType: 'text/plain' } : picked;
    const tooLarge = fileTooLarge(asset, t);
    if (tooLarge) { setError(tooLarge); return; }
    setPending((current) => [...current, { key: nextKey('file'), ...asset }]);
  };
  const attach = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (picked.canceled) return;
    // Any number of files per message (dock d42a6270f8: no arbitrary limits); each file keeps its own size limit.
    for (const asset of picked.assets) {
      addPicked({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? 'application/octet-stream', size: asset.size ?? null, ...(asset.file ? { file: asset.file } : {}) });
    }
  };
  // SpaceApp Android's file chooser takes a photo too: the phone's own camera, the photo goes like an attached file.
  const takePhoto = async () => {
    if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) { setError(t('Android did not allow the camera. Turn it on for Nous in Android settings.')); return; }
    const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85, exif: false });
    const photo = shot.canceled ? null : shot.assets[0];
    if (!photo) return;
    const name = photo.fileName ?? `Photo_${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.jpg`;
    addPicked({ uri: photo.uri, name, mimeType: photo.mimeType ?? 'image/jpeg', size: photo.fileSize ?? null, ...(photo.file ? { file: photo.file } : {}) });
  };
  // Nous Cloud 0.1.20 (nous_msg:7b01dc3c): photos from the gallery, to ask Nous to edit them.
  const choosePhotos = async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 1, exif: false });
    if (picked.canceled) return;
    for (const photo of picked.assets) {
      addPicked({ uri: photo.uri, name: photo.fileName ?? `Photo_${Date.now()}.jpg`, mimeType: photo.mimeType ?? 'image/jpeg', size: photo.fileSize ?? null, ...(photo.file ? { file: photo.file } : {}) });
    }
  };
  const removePending = (file: Pending) => setPending((current) => current.filter((entry) => entry.key !== file.key));

  // What another app shared: text into the draft, files as local chips; nothing leaves the phone before Send.
  useEffect(() => {
    if (!shared) return;
    const items = take();
    if (!items) return;
    if (items.text) setDraft((current) => (current ? `${current}\n${items.text}` : items.text));
    setPending((current) => [...current, ...items.files.map((file) => ({ key: nextKey('file'), ...file, size: file.size ?? null }))]);
    setFromShare(true);
  }, [shared, take, setError]);

  const hasFiles = pending.length > 0;
  // The chat apps' bottom bar: the round Send once there is something to send, always on (online or not: it waits in the outbox).
  const canSend = Boolean(draft.trim()) || hasFiles;
  // `spoken`: the voice panel's words, sent at once after what is already typed (Nous Cloud ad3c0fd).
  const send = (spoken?: string) => {
    const content = [draft.trim(), spoken?.trim()].filter(Boolean).join(' ');
    if (!content && !hasFiles) return;
    // /goal alone or /goals opens the Goals view; /goal <text> goes to the server, which records the goal (as in the dock).
    const command = hasFiles ? null : parseNousGoalCommand(content);
    if (command?.kind === 'LIST') { setDraft(''); router.navigate('/goals'); return; }
    queue(content, pending, replying?.id);
    setReplying(null);
    setDraft('');
    setPending([]);
    setFromShare(false);
    stick.current = true;
    jumped.current = null;
    if (command?.kind === 'CREATE') router.navigate('/goals');
  };
  const mic = useVoiceInput({ agentLanguage, onSend: (words) => send(words) });
  const startReply = (message: NousMessage) => { setReplying(message); inputRef.current?.focus(); };
  const copyOf = (message: NousMessage) => message.kind === 'OPERATOR' ? operatorText(message.content) : withoutNothingNew(message.content);

  if (!ready) return <View style={[styles.screen, styles.center]}><ActivityIndicator color={colors.accent} /></View>;
  if (!conn) return liveDemo ? <LiveSheet demo={liveDemo} onClose={() => undefined} /> : <SignedOut />;

  const byId = new Map((messages ?? []).map((entry) => [entry.id, entry]));
  const queueOf = (entry: NousMessage) => !waiting.includes(entry.id) ? null
    : state?.running?.reason === 'OPERATOR' && entry.createdAt <= state.running.startedAt ? t('Nous is answering…') : t('Queued: Nous answers it next');
  // Every run of tool steps, helpers' steps included, folds into one line (operator request 2026-10-21).
  // Every decision sits where Nous asked it (operator request 2026-10-17); one about a plan carries the plan card.
  // `at`: the row's newest time, the read mark's unit (an unsent message has none).
  const rows: Array<{ id: string; node: React.ReactNode; at?: string }> = [];
  // Clear conversation hides the decisions asked before the server's mark too (dock d814e72fc4: they stay in Needs you and Decisions);
  // a page loaded from before it brings back those of its window.
  const oldestLoaded = messages?.[0]?.createdAt;
  const shownFrom = clearedAt && oldestLoaded && oldestLoaded < clearedAt ? oldestLoaded : clearedAt;
  const timeline = [
    // An answer that is only Space's NOTHING_NEW token says nothing unless it carries attachments (e.g. an edited photo).
    ...(messages ?? []).filter((message) => shouldShowChatMessage(message, files[message.id]?.length ?? 0, withoutNothingNew)).map((message) => ({ at: message.createdAt, message, decision: null })),
    ...(messages ? decisions : []).filter((decision) => !shownFrom || decision.createdAt >= shownFrom).map((decision) => ({ at: decision.createdAt, message: null, decision })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const rowOf = new Map<string, string>();
  rowOfRef.current = rowOf;
  for (let index = 0; index < timeline.length;) {
    const steps: NousMessage[] = [];
    while (timeline[index]?.message?.kind === 'TOOL') steps.push(timeline[index++]!.message!);
    for (const step of steps) rowOf.set(step.id, steps[0]!.id);
    if (steps.length) rows.push({ id: steps[0]!.id, at: steps.at(-1)!.createdAt, node: <Steps steps={steps} found={steps.some((step) => step.id === hit) ? hit! : undefined} /> });
    // So does every run of news from the rooms, ended by any other entry (operator 16/11 05:24Z: 25 rows in a row; dock 156fadbbec).
    const news: NousMessage[] = [];
    while (timeline[index]?.message?.kind === 'INBOX') news.push(timeline[index++]!.message!);
    for (const item of news) rowOf.set(item.id, news[0]!.id);
    if (news.length) { rows.push({ id: news[0]!.id, at: news.at(-1)!.createdAt, node: <InboxRun messages={news} /> }); continue; }
    // A Live session's lines fold into one line, «Live · 4′ · 6 turns», opened to read them.
    const session = timeline[index]?.message ? liveSessionOf(timeline[index]!.message!) : null;
    if (session) {
      const lines: NousMessage[] = [];
      while (timeline[index]?.message && liveSessionOf(timeline[index]!.message!) === session) lines.push(timeline[index++]!.message!);
      for (const line of lines) rowOf.set(line.id, lines[0]!.id);
      rows.push({ id: lines[0]!.id, at: lines.at(-1)!.createdAt, node: <LiveLines lines={lines} files={files} conn={conn} onError={setError} /> });
      continue;
    }
    const item = timeline[index++];
    if (!item) break;
    if (item.decision) { rows.push({ id: item.decision.id, at: item.decision.createdAt, node: <DecisionCard decision={item.decision} inline withPlan /> }); continue; }
    const entry = item.message!;
    const quotes = entry.kind === 'ANSWER' && Array.isArray(entry.meta.replyTo) ? entry.meta.replyTo.flatMap((id) => byId.get(String(id)) ?? []) : [];
    const row = <Row message={entry} files={files[entry.id] ?? []} queue={entry.kind === 'OPERATOR' ? queueOf(entry) : null} quotes={quotes}
      onShowMessage={showMessage} conn={conn} onError={setError} onHold={setActing} onDraft={setDraft} />;
    rows.push({ id: entry.id, at: entry.createdAt, node: entry.kind === 'OPERATOR' || entry.kind === 'ANSWER' ? <SwipeToReply onReply={() => startReply(entry)}>{row}</SwipeToReply> : row });
  }

  // Sent ones leave the outbox as SpaceApp answers; one a poll brought first is shown once.
  const arrived = new Set((messages ?? []).flatMap((entry) => typeof entry.meta.clientId === 'string' ? [entry.meta.clientId] : []));
  for (const item of outbox) {
    if (!arrived.has(item.clientId)) rows.push({ id: item.clientId, node: <Unsent item={item} onRetry={retrySend} onRemove={discardSend} /> });
  }

  const hitRows = new Set(hits.map((id) => rowOf.get(id) ?? id));
  const hitRow = hit ? rowOf.get(hit) ?? hit : null;
  const readable = rows.flatMap((row) => row.at ? [{ id: row.id, at: row.at }] : []);
  readableRef.current = readable;
  measureRef.current = () => {
    // Before the server's mark arrives nothing is marked: a guess would move the shared mark for every client.
    if (markRef.current === undefined || !viewH.current) return;
    const ats = readable.map((row) => row.at);
    const box = (index: number) => ({ top: rowsY.current.get(readable[index]!.id) ?? Infinity, bottom: rowsBottom.current.get(readable[index]!.id) ?? Infinity });
    const landed = jumpLanded(landing.current, scrollY.current, contentH.current - viewH.current);
    if (landed) landing.current = null;
    const mark = landed ? nextReadMark(ats, box, markRef.current, { top: scrollY.current, bottom: scrollY.current + viewH.current }, seenRef.current, swept.current ?? undefined) : markRef.current;
    if (mark !== null && mark !== markRef.current) { markRef.current = mark; markRead(mark); }
    const read = readRows(ats, mark);
    const bottom = read ? box(read - 1).bottom : 0;
    setBand(contentH.current && Number.isFinite(bottom) ? Math.min(1, bottom / contentH.current) * viewH.current : 0);
  };

  const thinking = state?.status === 'THINKING';
  const pick = (work: () => Promise<void>) => { setAdding(false); void work(); };
  return (
    <GestureHandlerRootView style={[styles.screen, { paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom }]}>
      {searching ? (
        <View style={styles.searchBar}>
          <TextInput value={query} onChangeText={setQuery} autoFocus style={styles.searchInput} placeholder={t('Search the conversation')} placeholderTextColor={colors.muted}
            accessibilityLabel={t('Search the conversation')} returnKeyType="search" onSubmitEditing={() => stepHit(1)} submitBehavior="submit" />
          <View accessibilityLiveRegion="polite" style={styles.searchCount}>
            {seek !== null ? <ActivityIndicator size="small" color={colors.accent} accessibilityLabel={t('Searching older messages…')} />
              : !query.trim() ? null : hits.length ? <Text style={text.muted} accessibilityLabel={t('{at} of {count}', { at: hitAt + 1, count: hits.length })}>{`${hitAt + 1}/${hits.length}`}</Text>
              : <Text style={text.muted}>{t('No matches')}</Text>}
          </View>
          <IconButton label={t('Older match')} icon="chevron-up" disabled={!query.trim() || seek !== null || (!hits.length && !hasMore)} onPress={() => stepHit(1)} />
          <IconButton label={t('Newer match')} icon="chevron-down" disabled={hits.length < 2 || seek !== null} onPress={() => stepHit(-1)} />
          <IconButton label={t('Close search')} icon="x" onPress={closeSearch} />
        </View>
      ) : null}
      <View style={styles.flex}>
        <ScrollView ref={listRef} style={styles.flex} contentContainerStyle={styles.list} onScroll={onScroll} scrollEventThrottle={100} keyboardDismissMode="interactive"
          onScrollBeginDrag={() => { jumped.current = null; landing.current = null; swept.current = { at: null }; }} maintainVisibleContentPosition={{ minIndexForVisible: 1 }}
          onLayout={(event) => { viewH.current = event.nativeEvent.layout.height; if (stick.current) toEnd(false); measureRef.current(); }}
          onContentSizeChange={(_width, height) => { contentH.current = height; if (stick.current) toEnd(false); measureRef.current(); }}>
          {messages === null ? <ActivityIndicator color={colors.accent} /> : null}
          {hasMore ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('Load earlier messages')} disabled={loadingEarlier} onPress={() => loadEarlier()}
              style={({ pressed }) => [styles.earlier, pressed && styles.pressed]}>
              {loadingEarlier ? <ActivityIndicator size="small" color={colors.accent} /> : <Text style={styles.earlierText}>{t('Load earlier messages')}</Text>}
            </Pressable>
          ) : null}
          {messages?.length === 0 && !outbox.length && !writing ? (
            <View style={styles.empty}>
              <NousEmblem width={176} thinking={thinking} />
              <Text style={styles.emptyTitle}>{t('Talk to Nous')}</Text>
              <Text style={[text.muted, styles.centerText]}>{t('Ask what is happening in every room, give it a goal, or switch it on in Settings to work on your behalf.')}</Text>
            </View>
          ) : null}
          {rows.map((row) => (
            <View key={row.id} onLayout={(event) => {
              const moved = rowsY.current.has(row.id) && rowsY.current.get(row.id) !== event.nativeEvent.layout.y;
              rowsY.current.set(row.id, event.nativeEvent.layout.y);
              // Operator 30/11 (SpaceApp 12edf1e457): rows above Up's row take their real height after the jump, so it is held at the top.
              if (moved && jumped.current === row.id && !stick.current) scrollToRow(event.nativeEvent.layout.y, false);
              rowsBottom.current.set(row.id, event.nativeEvent.layout.y + event.nativeEvent.layout.height);
              if (pendingJump.current === row.id) { pendingJump.current = null; goTo(row.id); }
            }} style={hitRows.has(row.id) && [styles.hit, row.id === hitRow && styles.hitNow]}>{row.node}</View>
          ))}
          {/* The answer as Nous writes it (streamed); the final answer replaces it. */}
          {writing ? (
            <View style={styles.answer} accessibilityLiveRegion="polite">
              <Markdown content={writing} />
              <Text style={[text.muted, styles.writing]}>{t('Nous is writing…')}</Text>
            </View>
          ) : null}
        </ScrollView>
        {/* The last-read band (operator nous_msg:443bb5d5): yellow on the scrollbar down to where the operator last read. */}
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.readBand, { height: band }]} />
        {/* The chat apps' round "to the latest" button, only while reading further up. */}
        {!atEnd && count ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Go to the latest message')} onPress={jumpToLatest} hitSlop={4}
            style={({ pressed }) => [styles.toLatest, pressed && styles.pressed]}>
            <Feather name="arrow-down" size={20} color={colors.text} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.composer}>
        {mic.panel}
        {fromShare && pending.length + draft.length > 0 ? (
          <Text style={[text.muted, styles.shareNote]}>{!pending.length ? t('From another app. Nothing is sent until you tap Send.')
            : pending.length === 1 ? t('From another app: 1 file. Nothing is sent until you tap Send.')
            : t('From another app: {count} files. Nothing is sent until you tap Send.', { count: pending.length })}</Text>
        ) : null}
        {pending.length ? (
          <ScrollView horizontal contentContainerStyle={styles.chips} showsHorizontalScrollIndicator={false} accessibilityLabel={t('Attached files')}>
            {pending.map((file) => (
              <View key={file.key} style={styles.chip}>
                <Pressable accessibilityRole="button" accessibilityLabel={t('Preview {name}', { name: file.name })}
                  onPress={() => setPreviewing(previewOf(file))} style={({ pressed }) => [styles.chipOpen, pressed && styles.pressed]}>
                  {file.mimeType.startsWith('image/') ? <Image source={{ uri: file.uri }} style={styles.chipThumb} contentFit="cover" accessibilityIgnoresInvertColors />
                    : <FileGlyph kind={null} name={file.name} />}
                  <View style={styles.chipText}>
                    <Text style={styles.chipName} numberOfLines={1}>{file.name}</Text>
                    <Text style={text.muted} numberOfLines={1}>{file.size ? t('On this phone · {size}', { size: formatBytes(file.size) }) : t('On this phone')}</Text>
                  </View>
                </Pressable>
                <IconButton label={t('Remove {name}', { name: file.name })} icon="x" onPress={() => removePending(file)} />
              </View>
            ))}
          </ScrollView>
        ) : null}
        {replying ? (
          <View style={styles.replying}>
            <View style={styles.replyingText}>
              <Text style={styles.replyingHead}>{replying.kind === 'OPERATOR' ? t('Replying to your message') : t('Replying to Nous')}</Text>
              <Text style={text.muted} numberOfLines={2}>{copyOf(replying) || t('Your files')}</Text>
            </View>
            <IconButton label={t('Cancel the reply')} icon="x" onPress={() => setReplying(null)} />
          </View>
        ) : null}
        {/* ChatGPT's and Claude's composer: one rounded box, the message on top, + and the tools under it, Send (Stop while Nous thinks) round. */}
        <View style={styles.box}>
          <TextInput ref={inputRef} value={draft} onChangeText={setDraft} style={styles.input} multiline maxLength={8_000}
            placeholder={t('Message Nous')} placeholderTextColor={colors.muted} accessibilityLabel={t('Message Nous')}
            // The web preview's textarea starts at two rows; on Android `rows` would fix the height, so the phone keeps growing with the text.
            rows={Platform.OS === 'web' ? 1 : undefined} />
          <View style={styles.boxRow}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Add files or a photo')} onPress={() => setAdding(true)} hitSlop={4}
              style={({ pressed }) => [styles.round, styles.plus, pressed && styles.pressed]}>
              <Feather name="plus" size={22} color={colors.text} />
            </Pressable>
            <IconButton label={t('Go to where I stopped reading (press again for my messages before it)')} icon="chevrons-up" disabled={!count} onPress={jumpToMine} />
            <IconButton label={t('Search the conversation')} icon="search" disabled={!count} onPress={() => setSearching(true)} />
            <View style={styles.flex} />
            {mic.button}
            <Pressable accessibilityRole="button" accessibilityLabel={t('Nous Live')} accessibilityHint={t('Talk with Nous hands-free')} onPress={openLive} hitSlop={4}
              style={({ pressed }) => [styles.round, styles.plus, pressed && styles.pressed]}>
              <Feather name="radio" size={20} color={colors.accent} />
            </Pressable>
            {thinking && !draft.trim() && !hasFiles ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('Stop')} onPress={() => void stop()} hitSlop={4} style={({ pressed }) => [styles.round, styles.stop, pressed && styles.pressed]}>
                <View style={styles.stopSquare} />
              </Pressable>
            ) : canSend ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('Send')} onPress={() => send()} hitSlop={4}
                style={({ pressed }) => [styles.round, styles.sendOn, pressed && styles.pressed]}>
                <Feather name="arrow-up" size={22} color={colors.bg} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
      {previewing ? <AttachmentPreview file={previewing} onClose={() => setPreviewing(null)} /> : null}
      {adding ? (
        <Modal transparent visible animationType="fade" onRequestClose={() => setAdding(false)}>
          <Pressable style={styles.backdrop} onPress={() => setAdding(false)} accessibilityLabel={t('Close')}>
            <SafeAreaView edges={['bottom']} style={styles.sheet}>
              <View style={styles.grabber} />
              <Pressable accessibilityRole="button" onPress={() => pick(takePhoto)} style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}>
                <View style={styles.sheetIcon}><Feather name="camera" size={20} color={colors.text} /></View>
                <Text style={styles.sheetText}>{t('Take a photo')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => pick(choosePhotos)} style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}>
                <View style={styles.sheetIcon}><Feather name="image" size={20} color={colors.text} /></View>
                <Text style={styles.sheetText}>{t('Choose photos')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => pick(attach)} style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}>
                <View style={styles.sheetIcon}><Feather name="paperclip" size={20} color={colors.text} /></View>
                <Text style={styles.sheetText}>{t('Attach files')}</Text>
              </Pressable>
            </SafeAreaView>
          </Pressable>
        </Modal>
      ) : null}
      {liveDemo ? <LiveSheet demo={liveDemo} onClose={() => undefined} /> : null}
      {acting ? (
        <MessageSheet reaction={reactionOf(acting)} canReact={reactable(acting)} onClose={() => setActing(null)}
          onReact={(emoji) => queueWrite(changes.react(acting.id, emoji))} onReply={() => startReply(acting)}
          onCopy={() => void Clipboard.setStringAsync(copyOf(acting)).catch(() => setError(t('The text could not be copied.')))} />
      ) : null}
    </GestureHandlerRootView>
  );
}

/** A step in the agents' language when the server translated it into that language (dock 59b426bc1e), else as written. */
const stepText = (step: NousMessage, language: string): string => {
  const translation = step.meta.translation as { language?: unknown; text?: unknown } | undefined;
  return translation?.language === language && typeof translation.text === 'string' ? translation.text : step.content;
};

function LiveLines({ lines, files, conn, onError }: { lines: NousMessage[]; files: Record<string, NousAttachment[]>; conn: Connection; onError(message: string): void }) {
  const t = useT();
  const run = liveRun(lines);
  const [open, setOpen] = useRemembered(`live:${run.session}`, false);
  const summary = run.turns === 1 ? t('Live · {minutes}′ · 1 turn', { minutes: run.minutes }) : t('Live · {minutes}′ · {turns} turns', { minutes: run.minutes, turns: run.turns });
  return (
    <View style={styles.steps}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? t('{summary}. Hide the steps', { summary }) : t('{summary}. Show the steps', { summary })}
        onPress={() => setOpen(!open)} style={styles.stepsHead}>
        <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text>
        <Text style={styles.stepsCount}>🎙 {summary}</Text>
      </Pressable>
      {open ? lines.map((line) => <Row key={line.id} message={line} files={files[line.id] ?? []} queue={null} quotes={[]} onShowMessage={() => undefined} conn={conn} onError={onError} />) : null}
    </View>
  );
}

/** `found`: the search's current hit among these steps; they open and it is marked. */
function Steps({ steps, found }: { steps: NousMessage[]; found?: string }) {
  const t = useT();
  // The line's words are the agents' language, like everything Nous writes (operator 2/11 09:51 BKK); the controls stay the interface's.
  const { agentLanguage } = useNous();
  const say = (key: string, vars?: Record<string, string | number>) => uiText(agentLanguage, key, vars);
  const [opened, setOpen] = useRemembered(`steps:${steps[0]!.id}`, false);
  const open = opened || !!found;
  const running = steps.some((step) => step.status === 'RUNNING');
  const failed = steps.filter((step) => step.status === 'FAILED').length;
  // A gate that held a step for the operator worked as meant.
  const held = steps.filter((step) => step.status === 'REFUSED').length;
  const helpers = new Set(steps.flatMap((step) => typeof step.meta.subagentId === 'string' ? [step.meta.subagentId] : [])).size;
  const usedHelpers = helpers > 0 || steps.some((step) => step.meta.name === 'space_subagents');
  const summary = [
    steps.length === 1 ? say('1 step') : say('{count} steps', { count: steps.length }),
    usedHelpers ? (helpers === 0 ? say('Helpers') : helpers === 1 ? say('1 helper') : say('{count} helpers', { count: helpers })) : null,
    failed ? (failed === 1 ? say('1 step failed') : say('{count} steps failed', { count: failed })) : null,
    held ? (held === 1 ? say('1 step held back') : say('{count} steps held back', { count: held })) : null,
  ].filter(Boolean).join(' · ');
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? t('{summary}. Hide the steps', { summary }) : t('{summary}. Show the steps', { summary })}
      onPress={() => setOpen(!open)} style={styles.steps}>
      <View style={styles.stepsHead}>
        {running ? <ActivityIndicator size="small" color={colors.accent} /> : <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text>}
        <Text style={styles.stepsCount}>{summary}</Text>
      </View>
      {open ? steps.map((step) => (
        <Text key={step.id} style={[text.muted, step.status === 'FAILED' && { color: colors.danger }, step.status === 'REFUSED' && { color: colors.warning }, !!step.meta.subagentId && styles.helperStep, step.id === found && styles.hitNow]}>
          {stepText(step, agentLanguage)}
        </Text>
      )) : <Text style={text.muted} numberOfLines={1}>{stepText(steps[steps.length - 1]!, agentLanguage)}</Text>}
    </Pressable>
  );
}

/** A message the outbox holds: a quiet clock while it waits; if SpaceApp refused it, tap to retry (or remove it from the phone). */
function Unsent({ item, onRetry, onRemove }: { item: OutboxItem; onRetry(clientId: string): void; onRemove(clientId: string): void }) {
  const t = useT();
  const failed = item.state === 'failed';
  return (
    <View style={[styles.bubble, styles.mine]}>
      {item.content ? <Text style={text.body} selectable textBreakStrategy="simple">{item.content}</Text> : null}
      {item.files.map((file, index) => <Text key={index} style={text.muted} numberOfLines={1}>📎 {file.name}</Text>)}
      {failed ? (
        <View style={styles.unsentRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Not sent — tap to retry')} onPress={() => onRetry(item.clientId)} style={({ pressed }) => [styles.flex, pressed && styles.pressed]}>
            <Text style={[text.muted, styles.queue, { color: colors.danger }]}>{t('Not sent — tap to retry')}</Text>
            {item.error ? <Text style={text.muted}>{item.error}</Text> : null}
          </Pressable>
          <IconButton label={t('Remove this message from the phone')} icon="x" onPress={() => onRemove(item.clientId)} />
        </View>
      ) : (
        <View style={styles.unsentRow} accessible accessibilityLabel={t('Waiting to send')}>
          <Feather name="clock" size={12} color={colors.muted} />
        </View>
      )}
    </View>
  );
}

function Row({ message, files, queue, quotes, onShowMessage, conn, onError, onHold, onDraft }: {
  message: NousMessage; files: NousAttachment[]; queue: string | null; quotes: NousMessage[]; onShowMessage(id: string): void; conn: Connection; onError(message: string): void;
  /** A long press opens the reaction bar, Reply and Copy (nous_msg:b1e70172). */
  onHold?(message: NousMessage): void;
  onDraft?(text: string): void;
}) {
  const t = useT();
  const hold = onHold ? () => onHold(message) : undefined;
  const reaction = reactionOf(message);
  switch (message.kind) {
    case 'OPERATOR': {
      const content = operatorText(message.content);
      const quote = quoteOf(message);
      // Not `selectable`: a long press opens the actions, whose Copy takes the text (as in Messenger).
      return (
        <Pressable onLongPress={hold} accessibilityHint={hold ? t('Hold for Reply and Copy') : undefined} style={[styles.bubble, styles.mine]}>
          {quote ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('Show the message you replied to')} onPress={() => onShowMessage(quote.id)} style={styles.quote}>
              <Text style={text.muted} numberOfLines={2}>{quote.text}</Text>
            </Pressable>
          ) : null}
          {/* A shrink-wrapped bubble drew its last word on a line it had no height for (operator 30/11 nous_msg:96674812, Samsung): Android's default
              highQuality breaking wraps wider than the width the bubble was measured at; simple breaks the way it measures. */}
          {content ? <Text style={text.body} textBreakStrategy="simple">{liveSessionOf(message) ? '🎙 ' : ''}{content}</Text> : null}
          <MessageFiles files={files} conn={conn} onError={onError} onHold={hold} />
          {queue ? <Text style={[text.muted, styles.queue]}>{queue}</Text> : null}
        </Pressable>
      );
    }
    case 'ANSWER': return (
      <Pressable onLongPress={hold} accessibilityHint={hold ? t('Hold for reactions, Reply and Copy') : undefined} style={[styles.bubble, styles.answer]}>
        {quotes.map((quote) => (
          <Pressable key={quote.id} accessibilityRole="button" accessibilityLabel={t('Show your message')} onPress={() => onShowMessage(quote.id)} style={styles.quote}>
            <Text style={text.muted} numberOfLines={2}>{operatorText(quote.content) || t('Your files')}</Text>
          </Pressable>
        ))}
        <Markdown content={`${liveSessionOf(message) ? '🎙 ' : ''}${withoutNothingNew(message.content)}`} />
        <MessageFiles files={files} conn={conn} onError={onError} role="answer" onHold={hold} />
        {messageModelLabel(message.meta) ? <Text style={text.muted} selectable>{messageModelLabel(message.meta)}</Text> : null}
        {planIdsIn(message.content).map((id) => <PlanCard key={id} id={id} />)}
        <NousCards id={message.id} meta={message.meta} onDraft={onDraft} onError={onError} />
        {reaction && hold ? <ReactionChip emoji={reaction} onPress={hold} /> : null}
      </Pressable>
    );
    case 'INBOX': return <InboxRun messages={[message]} />;
    case 'DECISION': return <View style={[styles.bubble, styles.answer]}><Text style={text.muted}>{message.content}</Text></View>;
    default: return <View style={[styles.bubble, styles.answer]} accessibilityRole="alert"><Text style={[text.body, { color: colors.danger }]}>{message.content}</Text></View>;
  }
}

/** A run of news from the rooms in one line with its count; opened, every text in time order with its time. Open state keyed on the run's first. */
function InboxRun({ messages }: { messages: NousMessage[] }) {
  const { agentLanguage } = useNous();
  const [open, setOpen] = useRemembered(`inbox:${messages[0]!.id}`, false);
  const label = uiText(agentLanguage, 'From the rooms and the notifications') + (messages.length > 1 ? ` · ${messages.length}` : '');
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={label} onPress={() => setOpen(!open)} style={styles.steps}>
      <Text style={styles.stepsCount}>{open ? '▾' : '▸'} {label}</Text>
      {open ? messages.map((message) => <Text key={message.id} style={[text.muted, styles.mono]} selectable>{shortClock(message.createdAt)} {message.content}</Text>) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, paddingVertical: space.xs, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  searchInput: { flex: 1, minHeight: 44, color: colors.text, fontSize: 16, paddingHorizontal: space.sm },
  searchCount: { minWidth: 44, alignItems: 'center' },
  hit: { borderRadius: radius.sm, backgroundColor: colors.accentSoft },
  hitNow: { borderWidth: 2, borderColor: colors.accent, borderRadius: radius.sm },
  readBand: { position: 'absolute', top: 0, right: 0, width: 3, borderRadius: 2, backgroundColor: colors.warning, opacity: 0.75 },
  center: { alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
  pad: { paddingHorizontal: space.lg, paddingTop: space.sm },
  centerText: { textAlign: 'center' },
  unsentRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.sm },
  list: { padding: space.lg, gap: space.md },
  empty: { alignItems: 'center', gap: space.sm, paddingTop: space.xl * 2, paddingHorizontal: space.lg },
  emptyTitle: { color: colors.text, fontSize: 22, fontWeight: '700' },
  // The chat apps' look: your messages in a soft round bubble on the right, Nous's answers as plain text the full width.
  bubble: { gap: space.sm },
  mine: { alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: colors.accentSoft, borderRadius: 20, paddingHorizontal: space.lg, paddingVertical: 10 },
  answer: { alignSelf: 'stretch', gap: space.sm, paddingHorizontal: space.xs },
  writing: { color: colors.accent, fontStyle: 'italic' },
  queue: { fontStyle: 'italic' },
  replying: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, paddingTop: space.sm, paddingBottom: space.xs, borderLeftWidth: 3, borderLeftColor: colors.accent, marginBottom: space.xs },
  replyingText: { flex: 1 },
  replyingHead: { color: colors.text, fontSize: 13, fontWeight: '600' },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: space.sm, minHeight: 32, justifyContent: 'center' },
  steps: { borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs, backgroundColor: colors.raised, minHeight: 44, justifyContent: 'center' },
  stepsHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepsCount: { color: colors.text, fontSize: 13, fontWeight: '600' },
  chevron: { color: colors.muted, fontSize: 13, width: 14 },
  helperStep: { paddingLeft: space.md },
  mono: { fontFamily: Platform.select({ android: 'monospace', default: 'monospace' }), fontSize: 12 },
  pressed: { opacity: 0.7 },
  earlier: { alignSelf: 'center', minHeight: 44, paddingHorizontal: space.lg, borderRadius: 22, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  earlierText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  toLatest: {
    position: 'absolute', alignSelf: 'center', bottom: space.md, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, elevation: 4,
  },
  composer: { paddingHorizontal: space.md, paddingBottom: space.sm, paddingTop: space.xs, backgroundColor: colors.bg },
  box: { borderRadius: 26, backgroundColor: colors.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingHorizontal: space.xs, paddingBottom: space.xs },
  input: { maxHeight: 160, color: colors.text, fontSize: 16, lineHeight: 22, paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.xs },
  boxRow: { flexDirection: 'row', alignItems: 'center' },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginLeft: space.xs, marginRight: 2 },
  sendOn: { backgroundColor: colors.accent },
  plus: { backgroundColor: colors.soft, marginLeft: 2, marginRight: space.xs },
  sendOff: { backgroundColor: colors.soft },
  stop: { backgroundColor: colors.text },
  stopSquare: { width: 13, height: 13, borderRadius: 2, backgroundColor: colors.bg },
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.55)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: space.md, paddingBottom: space.md },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, marginVertical: space.md },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.sm, borderRadius: radius.md },
  sheetIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  sheetText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  chips: { gap: space.sm, paddingVertical: space.sm },
  shareNote: { paddingTop: space.sm, paddingHorizontal: space.xs },
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, borderRadius: radius.sm, backgroundColor: colors.raised, maxWidth: 260 },
  chipText: { flexShrink: 1 },
  chipOpen: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1, minHeight: 44 },
  chipThumb: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.soft },
  chipName: { color: colors.text, fontSize: 13 },
});
