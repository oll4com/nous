import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as Crypto from 'expo-crypto';
import { AppState } from 'react-native';

import { indexAgentFiles, type AgentFileIndex } from './agent-files';
import { ApiError, type Connection } from './api';
import { notStopped, withAnswering } from './answering';
import { attempt, messageOf } from './busy';
import { mergeMessages } from './history-logic';
import { laterMark } from './read-mark-logic';
import { OFFLINE_FILE, OUTBOX_FILE } from './keys';
import { localFiles } from './local-files';
import { notifyNew } from './notify';
import { mediaIdOf } from './photo-edit-logic';
import { drain, enqueueWrite, goneIsDone, idsOf, kindOf, readOutbox, retry, retryable, unconfirmed, withoutAcked, withReactions, withSeen, withWrites, type OutboxIo, type OutboxItem, type OutboxWrite } from './outbox';
import { readSnapshot, snapshotOf } from './offline-cache';
import { OPERATOR_UPDATE_KIND, operatorUpdatePayloadSchema, requestDonePayloadSchema } from './nous-types';
import type { InboxPage } from '@space/contracts/inbox';
import type { Artifact, AntigravityUsageAccountList, ApiProviderAccountList, ClaudeUsageAccountList, CliAccountBalance, ClipboardItem, CodexUsageAccountList, NousAttachment, NousDecision, NousMessage, NousOverview, NousPaneBoard, NousScorecard, NousSharedFile, NousState, SpaceNotification } from './nous-types';
import { HISTORY_PERIOD_DEFAULT_DAYS, historyPeriodDays, type HistoryPeriodDays } from '@space/contracts/history-period';
import { agentWritingLanguageOf, uiLanguageOf } from '@space/contracts/ui-language';
import { isUiLanguage, phoneLanguage, type UiLanguage } from './ui-language';
import { useSession } from './session';
import { uiState, useRemembered } from './ui-state';
import { onTunnelUp } from './tunnel';
import { logDiag } from './diag-log';
import { setDateLanguage } from './when';

// The web dock's cadence: 1.5 s while a streamed draft exists, 3 s while Nous thinks, 20 s otherwise; the board, cards, needs-you
// requests and overview every 30 s and on the stream's events.
const DRAFT_POLL_MS = 1_500;
const FAST_POLL_MS = 3_000;
const SLOW_POLL_MS = 20_000;
const BOARD_POLL_MS = 30_000;
const REFETCH_DEBOUNCE_MS = 1_500;
const FILES_TTL_MS = 5 * 60_000;
/** The web's shared quota sample lives a minute. */
const QUOTAS_TTL_MS = 60_000;

export interface PlanCompletion { total: number; completed: number }
/** The Quotas tab's sources; each may fail on its own (a balance then holds the server's reason, e.g. the runtime is off). */
export interface QuotaSample {
  codex: CodexUsageAccountList | null; agy: AntigravityUsageAccountList | null; claude: ClaudeUsageAccountList | null; api: ApiProviderAccountList | null;
  copilot: CliAccountBalance | string | null; kimi: CliAccountBalance | string | null; at: number; error: string | null;
}

interface NousData {
  state: NousState | null;
  /** The latest page and every page loaded further back, oldest first. */
  messages: NousMessage[] | null;
  /** Older dialogue exists on the server (servers before 31/10 never say so: the latest 200 rows are all there is). */
  hasMore: boolean;
  /** One page further back, or as many as it takes to load the message `target`. */
  earlier(target?: string): Promise<void>;
  /** After Clear conversation: the loaded pages go, and a read that started before it never brings them back. */
  cleared(): void;
  waiting: string[];
  files: Record<string, NousAttachment[]>;
  decisions: NousDecision[];
  cards: SpaceNotification[];
  /** The Needs you tab: needs-you requests still waiting on open panes; null until read. */
  needs: SpaceNotification[] | null;
  board: NousPaneBoard | null;
  overview: NousOverview | null;
  progress: NousScorecard | null;
  completion: PlanCompletion | null;
  /** Clipboard plans by id for the plan cards: undefined while unknown, null when the clipboard has no such plan. */
  plans: Record<string, ClipboardItem | null>;
  loadPlans(ids: string[]): Promise<void>;
  agentFiles: AgentFileIndex;
  /** Every Agent File, newest first (the Files tab); null until read. */
  agentFileList: Artifact[] | null;
  /** Reads the Agent Files again now (an upload finished, the Files tab pulled). */
  reloadAgentFiles(): void;
  /** The signed-in user is an ADMIN: the Task runs tab, as its route (plan clipboard:GA__W4qBxSPR); null until /api/auth/me answers. */
  admin: boolean | null;
  /** How far back every history reaches, in days (the user's `history.periodDays`, 90 until read; plan clipboard:8riKjb1krKyL). */
  historyDays: HistoryPeriodDays;
  /** The operator's chosen interface language (`uiLanguage`, as SpaceApp's Settings > Language; English until read). */
  uiLanguage: UiLanguage;
  /** The language agents and Nous write to the operator in (`agentLanguage`, SpaceApp 59b426bc1e): a card's own words, steps, decisions. */
  agentLanguage: UiLanguage;
  /** Settings > Language: both go to SpaceApp (`uiLanguage`, `agentLanguage`); Thai, which SpaceApp's own screens lack, keeps the app's language on this phone. */
  chooseLanguage(kind: 'ui' | 'agent', language: UiLanguage): void;
  /** The server's last Clear conversation mark (latest page's `clearedAt`; null: never): decisions asked before it leave the conversation. */
  clearedAt: string | null;
  /** The Conversation's last-read mark, shared with the dock (nous_msg:443bb5d5); undefined until the first latest page brings it. */
  readUpTo: string | null | undefined;
  /** Reading moved the mark: shown at once, saved for the other clients (the server keeps the later of the two). */
  markRead(at: string): void;
  /** Hide sensitive data (as SpaceApp's quick toggle, kept on this phone): <Sensitive> covers the requests' and goals' own words. */
  masked: boolean;
  setMasked(on: boolean): void;
  /** FLAG_SECURE while signed in, off unless turned on (operator 5/11, brief asevt:bmguzEKw12SW: screenshots allowed; MASVS PLATFORM-3 deviation). */
  hideScreen: boolean;
  setHideScreen(on: boolean): void;
  /** Ολοκληρωμένα: every request Nous finished, newest first, «Ελήφθη» ones too (ACKED); null until read. */
  done: SpaceNotification[] | null;
  /** «Εισερχόμενα» v2 (spec §4, §10): the first page as SpaceApp sent it and its one badge; `missing` on a SpaceApp before /api/inbox. */
  inbox: { page: InboxPage | null; badge: number; attention: boolean; missing: boolean };
  readInbox(): Promise<void>;
  /** A list read on a screen with the phone's own «Ελήφθη» and Read taps on it until SpaceApp confirms them. */
  seen(list: SpaceNotification[] | null): SpaceNotification[] | null;
  /** How many signature requests wait for him (the Signature tab's count). */
  signatures: number | null;
  /** Agent Files Nous shared to the app (the Shared tab); null until read, empty while the server has no such route yet. */
  shared: NousSharedFile[] | null;
  /** The Quotas tab's sample, read with the board at most once a minute (the header's red Quotas icon needs it on every view). */
  quotas: QuotaSample | null;
  readQuotas(): Promise<void>;
  /** SpaceApp could not be reached: the conversation is the copy saved on the phone; what is sent waits in the outbox. */
  offline: boolean;
  /** Messages Send took that SpaceApp has not yet, oldest first (saved on the phone; nous_msg:acccb43f). */
  outbox: OutboxItem[];
  /**
   * Takes a change at once (outbox.ts `changes`): every view shows it from now on, it waits in the outbox like a message and a newer one
   * of the same key replaces it (nous_msg:b6803eac).
   */
  queueWrite(write: OutboxWrite): void;
  /** Changes SpaceApp refused: they no longer show; retrySend or discardSend them. */
  unsaved: OutboxItem[];
  /** Takes a message at once; it goes as soon as SpaceApp is reachable. `file`: the web preview's picked file (never saved). */
  queue(content: string, files: Array<{ uri: string; name: string; mimeType: string; size: number | null; file?: File }>, quoteId?: string): void;
  /** A message SpaceApp refused: back in the queue, or removed from the phone by the operator. */
  retrySend(clientId: string): void;
  discardSend(clientId: string): void;
  error: string | null;
  setError(error: string | null): void;
  /** State, conversation and decisions. */
  refresh(): Promise<void>;
  /** Stop: Nous's running work ends, and the messages it was answering stop showing as being answered at once. */
  stop(): Promise<void>;
  /** Cards, needs-you requests, pane board, overview and progress. */
  refreshBoard(): Promise<void>;
  /** Runs a write, then reads again; a failure lands in `error`. */
  act(work: () => Promise<unknown>, fallback: string): Promise<boolean>;
}

const NousContext = createContext<NousData | null>(null);

type Client = ReturnType<typeof useSession>['client'];

/** The dock's findPlans: there is no single-record clipboard route, so the PLAN list is paged until every id is found. Missing ids come back as null. */
async function findPlans(client: Client, conn: Connection, ids: string[]): Promise<Record<string, ClipboardItem | null>> {
  const found: Record<string, ClipboardItem | null> = Object.fromEntries(ids.map((id) => [id, null]));
  let left = ids.length;
  for (let page = 1; left > 0; page += 1) {
    const result = await client.plans(conn, { pageSize: 100, page, includeCompleted: true });
    for (const item of result.data) if (found[item.id] === null) { found[item.id] = item; left -= 1; }
    if (page >= result.pagination.totalPages) break;
  }
  return found;
}

/** "Plans completed X / Y": the web's Clipboard dock counts; completed = all − unfinished (open, or closed parked/under 100%; SpaceApp 35308ee4e9). */
async function planCompletion(client: Client, conn: Connection): Promise<PlanCompletion> {
  const [all, open] = await Promise.all([
    client.plans(conn, { includeCompleted: true, page: 1, pageSize: 1 }), client.plans(conn, { unfinished: true, page: 1, pageSize: 1 }),
  ]);
  return { total: all.pagination.totalItems, completed: all.pagination.totalItems - open.pagination.totalItems };
}

/** Ολοκληρωμένα (NousDone.tsx history): Nous's finished requests with a complete summary, whatever their status; nothing auto-archives. */
export const isDone = (item: SpaceNotification) => item.source === 'NOUS' && item.kind === 'REQUEST_DONE'
  && requestDonePayloadSchema.safeParse({ request: item.payload.request, summary: item.payload.summary, where: item.payload.where,
    ...(item.payload.planId ? { planId: item.payload.planId } : {}), ...(item.payload.tickets ? { tickets: item.payload.tickets } : {}) }).success;
/** The dock's Updates feed (NousUpdates.tsx isUpdate). */
export const isUpdate = (item: SpaceNotification) => item.source === 'NOUS' && item.kind === OPERATOR_UPDATE_KIND && operatorUpdatePayloadSchema.safeParse(item.payload).success;

const offlineError = (error: unknown) => error instanceof ApiError && error.status === 0;

/** Everything Nous has, read once for every view while the app is in front and signed in. */
export function NousProvider({ children }: { children: ReactNode }) {
  const { conn, client } = useSession();
  const [state, setState] = useState<NousState | null>(null);
  const [messages, setMessages] = useState<NousMessage[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  // What is loaded, for earlier(): it pages back from the oldest row.
  const shown = useRef<NousMessage[]>([]);
  useEffect(() => { shown.current = messages ?? []; }, [messages]);
  // A page further back was loaded: its hasMore, not the latest page's, says whether older messages remain. Clear bumps the generation.
  const paged = useRef(false);
  const generation = useRef(0);
  const [waiting, setWaiting] = useState<string[]>([]);
  const [stopped, setStopped] = useState<ReadonlySet<string>>(new Set());
  const answering = useMemo(() => notStopped(waiting, messages, stopped), [waiting, messages, stopped]);
  const [files, setFiles] = useState<Record<string, NousAttachment[]>>({});
  const [decisions, setDecisions] = useState<NousDecision[]>([]);
  const [cards, setCards] = useState<SpaceNotification[]>([]);
  const [needs, setNeeds] = useState<SpaceNotification[] | null>(null);
  const [board, setBoard] = useState<NousPaneBoard | null>(null);
  const [overview, setOverview] = useState<NousOverview | null>(null);
  const [progress, setProgress] = useState<NousScorecard | null>(null);
  const [completion, setCompletion] = useState<PlanCompletion | null>(null);
  const [plans, setPlans] = useState<Record<string, ClipboardItem | null>>({});
  const [agentFiles, setAgentFiles] = useState<AgentFileIndex>(new Map());
  const [agentFileList, setAgentFileList] = useState<Artifact[] | null>(null);
  const [shared, setShared] = useState<NousSharedFile[] | null>(null);
  const [done, setDone] = useState<SpaceNotification[] | null>(null);
  const [inboxPage, setInboxPage] = useState<InboxPage | null>(null);
  // A SpaceApp before 9f58cfaa9a answers 404: asked once per run, not every poll.
  const [inboxMissing, setInboxMissing] = useState(false);
  const [signatures, setSignatures] = useState<number | null>(null);
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [historyDays, setHistoryDays] = useState<HistoryPeriodDays>(HISTORY_PERIOD_DEFAULT_DAYS);
  // Remembered, so a restart shows the chosen language before /api/auth/me answers (and offline). A fresh install has no server to
  // ask yet, so its pairing screens follow the phone's language until then.
  const [uiLanguage, setUiLanguage] = useRemembered<UiLanguage>('uiLanguage', phoneLanguage(Intl.DateTimeFormat().resolvedOptions().locale), isUiLanguage);
  setDateLanguage(uiLanguage); // in render, so this render's dates already use it
  const [agentLanguage, setAgentLanguage] = useRemembered<UiLanguage>('agentLanguage', 'en', isUiLanguage);
  const [clearedAt, setClearedAt] = useState<string | null>(null);
  const [readUpTo, setReadUpTo] = useState<string | null | undefined>(undefined);
  const [masked, setMasked] = useRemembered('maskSensitive', false, (value) => typeof value === 'boolean');
  const [hideScreen, setHideScreen] = useRemembered('hideScreen', false, (value) => typeof value === 'boolean');
  const [quotas, setQuotas] = useState<QuotaSample | null>(null);
  const quotasAt = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const filesAt = useRef(0);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  // Changes SpaceApp took, shown until a read that started after them; `seq` orders them against the reads.
  const [sent, setSent] = useState<Array<OutboxItem & { seq: number }>>([]);
  const seq = useRef(0);
  // The queue as the drain reads it, the space it is saved in, the web preview's picked files, and whether a drain runs (again).
  const outboxRef = useRef<OutboxItem[]>([]);
  const outboxSpace = useRef('');
  // Until the saved queue is read, a new message is kept in memory only, so it never overwrites what waited from before.
  const outboxRead = useRef(false);
  const blobs = useRef(new Map<string, File>());
  const draining = useRef(false);
  const drainAgain = useRef(false);
  // The newest of each, for the notification check that both refreshes run; null until it was read once.
  const latest = useRef<{ messages: NousMessage[] | null; decisions: NousDecision[] | null; cards: SpaceNotification[] | null; threads?: InboxPage['threads']; saved: string }>({ messages: null, decisions: null, cards: null, saved: '' });
  // The last latest page's server cursor, in the agents' language it was read in: the next poll reads only the rows changed since (Space 6b42387751;
  // the whole page was 2.8 MB a poll, 16/11). A SpaceApp before it sends no cursor and is never sent `since` (its strict query refuses it).
  const cursor = useRef<{ at: string; language: UiLanguage; clearedAt: string | null; files: Record<string, NousAttachment[]> } | null>(null);

  useEffect(() => { const sub = AppState.addEventListener('change', (next) => setActive(next === 'active')); return () => sub.remove(); }, []);
  // Signing out or switching servers drops what the last session read.
  useEffect(() => {
    generation.current += 1; paged.current = false; setHasMore(false);
    setState(null); setMessages(null); setWaiting([]); setStopped(new Set()); setFiles({}); setDecisions([]); setCards([]); setNeeds(null);
    setBoard(null); setOverview(null); setProgress(null); setCompletion(null); setPlans({}); setAgentFiles(new Map()); setAgentFileList(null); setShared(null); setDone(null); setInboxPage(null); setInboxMissing(false); setSignatures(null); setAdmin(null); setHistoryDays(HISTORY_PERIOD_DEFAULT_DAYS); setQuotas(null); quotasAt.current = 0; filesAt.current = 0; setOffline(false); setSent([]);
    latest.current = { messages: null, decisions: null, cards: null, saved: '' };
    cursor.current = null;
  }, [conn]);

  const storeOutbox = useCallback(async (items: OutboxItem[]) => {
    outboxRef.current = items;
    setOutbox(items);
    if (!outboxRead.current) return;
    await localFiles.write(OUTBOX_FILE, JSON.stringify(items), outboxSpace.current).catch(() => setError('This phone could not save the waiting messages.'));
  }, []);

  const flush = useCallback(() => {
    if (!conn) return;
    if (draining.current) { drainAgain.current = true; return; }
    // A drain belongs to the SpaceApp it started on: after a switch it reads an empty queue and writes nothing.
    const space = outboxSpace.current;
    const mine = () => outboxSpace.current === space;
    const io: OutboxIo = {
      items: () => (mine() ? outboxRef.current : []),
      set: async (items) => { if (mine()) await storeOutbox(items); },
      upload: async (file) => {
        // Media's Send to agent: SpaceApp copies the library photo, nothing goes up from the phone.
        const photoId = mediaIdOf(file.uri);
        if (photoId) return (await client.mediaCopy(conn, photoId)).attachment.id;
        const blob = blobs.current.get(file.uri);
        const { attachments: [attachment] } = await client.upload(conn, { uri: file.uri, name: file.name, mimeType: file.mimeType, ...(blob ? { file: blob } : {}) });
        if (!attachment) throw new Error('SpaceApp did not keep the file.');
        return attachment.id;
      },
      send: async (item, ids) => {
        const write = item.write;
        if (write) {
          await client.write(conn, write).catch((err: unknown) => { if (!(err instanceof ApiError && err.status === 404 && goneIsDone(write))) throw err; });
          if (!mine()) return;
          // The History period is read only at sign-in: the value itself changes, nothing waits for a read.
          if (write.path === '/api/user-settings') setHistoryDays(historyPeriodDays(write.body));
          else { const at = ++seq.current; setSent((list) => [...list.filter((entry) => entry.write?.key !== write.key), { ...item, seq: at }]); }
          return;
        }
        // A SpaceApp before the outbox (or before Reply) refuses the unknown clientId or quoteId (400): it takes the message without them.
        const sent = await client.send(conn, item.content, ids, item.clientId, item.quoteId)
          .catch((err: unknown) => { if (err instanceof ApiError && err.status === 400) return client.send(conn, item.content, ids); throw err; });
        if (!mine()) return;
        setMessages((current) => mergeMessages(current, [sent.message]));
        // Waiting for its answer from now (the next read replaces this list), so the fast poll and "Thinking…" start at once.
        setWaiting((current) => current.includes(sent.message.id) ? current : [...current, sent.message.id]);
        if (sent.attachments) setFiles((current) => ({ ...current, [sent.message.id]: sent.attachments! }));
      },
      refusal: (err) => (retryable(err) ? null : messageOf(err, 'SpaceApp refused this message.')),
    };
    draining.current = true;
    void (async () => {
      do { drainAgain.current = false; await drain(io).catch(() => undefined); } while (drainAgain.current && mine());
      draining.current = false;
    })();
  }, [conn, client, storeOutbox]);

  // What waited on the phone for this SpaceApp, also from before the app was closed.
  useEffect(() => {
    const space = localFiles.current();
    outboxSpace.current = space;
    outboxRef.current = [];
    outboxRead.current = false;
    setOutbox([]);
    if (!conn) return;
    void localFiles.read(OUTBOX_FILE, space).catch(() => null).then((text) => {
      if (outboxSpace.current !== space) return;
      const saved = readOutbox(text);
      const known = new Set(saved.map((item) => item.clientId));
      outboxRead.current = true;
      void storeOutbox([...saved, ...outboxRef.current.filter((item) => !known.has(item.clientId))]).then(flush);
    });
  }, [conn, storeOutbox, flush]);

  const queue = useCallback((content: string, files: Array<{ uri: string; name: string; mimeType: string; size: number | null; file?: File }>, quoteId?: string) => {
    for (const file of files) if (file.file) blobs.current.set(file.uri, file.file);
    const item: OutboxItem = { clientId: Crypto.randomUUID(), content, createdAt: new Date().toISOString(), state: 'waiting', error: null,
      files: files.map(({ uri, name, mimeType, size }) => ({ uri, name, mimeType, size, attachmentId: null })), ...(quoteId ? { quoteId } : {}) };
    void storeOutbox([...outboxRef.current, item]).then(flush);
  }, [storeOutbox, flush]);
  const retrySend = useCallback((clientId: string) => { void storeOutbox(retry(outboxRef.current, clientId)).then(flush); }, [storeOutbox, flush]);
  const discardSend = useCallback((clientId: string) => { void storeOutbox(outboxRef.current.filter((item) => item.clientId !== clientId)); }, [storeOutbox]);
  useEffect(() => {
    if (conn) client.me(conn).then((me) => {
      setAdmin(me.user?.role === 'ADMIN'); setHistoryDays(historyPeriodDays(me.settings)); setAgentLanguage(agentWritingLanguageOf(me.settings));
      void uiState.ready.then(() => { if (uiState.get('uiLanguage') !== 'th') setUiLanguage(uiLanguageOf(me.settings)); });
    }, () => undefined);
  }, [conn, client]);
  const chooseLanguage = useCallback((kind: 'ui' | 'agent', language: UiLanguage) => {
    if (kind === 'ui') setUiLanguage(language); else setAgentLanguage(language);
    if (!conn || (kind === 'ui' && language === 'th')) return;
    // A SpaceApp before Thai (contracts agentLanguage en|el) refuses th: Nous then writes English until SpaceApp updates.
    client.updateUserSettings(conn, kind === 'ui' ? { uiLanguage: language as 'en' } : { agentLanguage: language as 'en' }).catch(() => undefined);
  }, [conn, client, setUiLanguage, setAgentLanguage]);
  const queueWrite = useCallback((write: OutboxWrite) => {
    const item: OutboxItem = { clientId: Crypto.randomUUID(), content: '', files: [], createdAt: new Date().toISOString(), state: 'waiting', error: null, write };
    logDiag('settings', 'change', { key: write.key });
    void storeOutbox(enqueueWrite(outboxRef.current, item)).then(flush);
  }, [storeOutbox, flush]);
  /** A read that started after these changes were taken shows them itself. */
  const confirm = useCallback((since: number, kinds: string[]) => setSent((list) => {
    const next = list.filter((entry) => entry.seq > since || !kinds.includes(kindOf(entry.write!)));
    return next.length === list.length ? list : next;
  }), []);

  /** Posts what is new unless the operator is looking at the app; only once all three lists were read (no flood on the first look). */
  const check = useCallback(() => {
    const { messages: m, decisions: d, cards: c, threads } = latest.current;
    if (m && d && c) void notifyNew({ messages: m, decisions: d, cards: c, threads }, AppState.currentState === 'active', undefined, conn ?? undefined).catch(() => undefined);
  }, [conn]);

  const refresh = useCallback(async () => {
    if (!conn) return;
    const at = generation.current;
    const since = seq.current;
    // This SpaceApp's own offline copy, also when another one came into use while the read was out.
    const space = localFiles.current();
    const after = cursor.current?.language === agentLanguage ? cursor.current : null;
    const read = await attempt(() => Promise.all([client.nous(conn), client.messages(conn, after ? { since: after.at } : {}), client.decisions(conn)]));
    if (at !== generation.current) return;
    if (!read.ok) {
      if (!offlineError(read.error)) throw read.error;
      // No connection: show the copy saved on the phone; nothing is queued.
      setOffline(true);
      if (!latest.current.messages) {
        const saved = readSnapshot(await localFiles.read(OFFLINE_FILE, space));
        if (saved) { setMessages(saved.messages); setFiles(saved.attachments); }
      }
      return;
    }
    const [next, list, open] = read.value;
    setOffline(false);
    // Reachable again (a poll, the tunnel up, the app in front): what waits goes now.
    if (outboxRef.current.some((item) => item.state === 'waiting')) flush();
    setState(next.state);
    confirm(since, ['nous-settings', 'away', 'react']);
    setMessages((current) => mergeMessages(current, list.messages));
    setClearedAt(list.clearedAt ?? null);
    setReadUpTo((current) => laterMark(current, list.readUpTo ?? null));
    if (!paged.current) setHasMore(Boolean(list.hasMore));
    setWaiting(list.waiting ?? []);
    setFiles((current) => list.attachments && Object.keys(list.attachments).length ? { ...current, ...list.attachments } : current);
    setDecisions(open.decisions);
    uiState.prune('decision-all:', open.decisions.map((decision) => decision.id));
    // The whole latest page as a full read gives it: what was held plus the changed rows; a Clear elsewhere makes the next read a full one.
    const page = after ? mergeMessages(latest.current.messages, list.messages) : list.messages;
    const pageFiles = after ? { ...after.files, ...list.attachments } : list.attachments ?? {};
    const clearedNow = list.clearedAt ?? null;
    cursor.current = list.cursor && (!after || after.clearedAt === clearedNow) ? { at: list.cursor, language: agentLanguage, clearedAt: clearedNow, files: pageFiles } : null;
    latest.current.messages = page;
    latest.current.decisions = open.decisions;
    const last = page.at(-1);
    const fileCount = Object.values(pageFiles).reduce((sum, list) => sum + list.length, 0);
    const signature = `${page.length}:${last?.id}:${last?.status}:${last?.content.length}:${fileCount}`;
    if (signature !== latest.current.saved) {
      latest.current.saved = signature;
      void localFiles.write(OFFLINE_FILE, JSON.stringify(snapshotOf(page, pageFiles)), space).catch(() => undefined);
    }
    check();
  }, [conn, client, check, flush, confirm, agentLanguage]);

  const readQuotas = useCallback(async () => {
    if (!conn) return;
    quotasAt.current = Date.now();
    let problem: unknown = null;
    const soft = <T,>(work: Promise<T>) => work.catch((err: unknown) => { if (problem === null) problem = err; return null; });
    // A runtime switched off in Settings is not in this installation (dev 520b8ba95c): no card, not a failure.
    const reason = (work: Promise<CliAccountBalance>) => work.catch((err: unknown) => err instanceof ApiError && err.code === 'CLI_RUNTIME_DISABLED' ? null : messageOf(err, 'Not reported.'));
    const [codex, agy, claude, api, copilot, kimi] = await Promise.all([soft(client.codexUsage(conn)), soft(client.antigravityUsage(conn)), soft(client.claudeUsage(conn)),
      soft(client.apiProviders(conn)), reason(client.cliBalance(conn, 'cli:copilot')), reason(client.cliBalance(conn, 'cli:kimi'))]);
    // As on the web, only when no source answers does the tab say why.
    // A source that fails this time keeps its last answer (each provider row carries its own sampledAt), so a provider's screen never empties.
    setQuotas((last) => ({ codex: codex ?? last?.codex ?? null, agy: agy ?? last?.agy ?? null, claude: claude ?? last?.claude ?? null, api: api ?? last?.api ?? null,
      copilot, kimi, at: Date.now(), error: !codex && !agy && !claude && !api ? messageOf(problem, 'The quotas could not be read.') : null }));
  }, [conn, client]);

  const readAgentFiles = useCallback(() => {
    if (!conn) return;
    filesAt.current = Date.now();
    const at = generation.current;
    client.agentFiles(conn).then((list) => { if (at === generation.current) { setAgentFileList(list); setAgentFiles(indexAgentFiles(list)); } }, () => { filesAt.current = 0; });
  }, [conn, client]);

  const readInbox = useCallback(async () => {
    if (!conn || inboxMissing) return;
    const at = generation.current;
    const page = await attempt(() => client.inbox(conn));
    if (at !== generation.current) return;
    if (page.ok) { setInboxPage(page.value); latest.current.threads = page.value.threads; } else if (page.error instanceof ApiError && page.error.status === 404) setInboxMissing(true);
  }, [conn, client, inboxMissing]);

  const refreshBoard = useCallback(async () => {
    if (!conn) return;
    void readInbox();
    if (Date.now() - quotasAt.current > QUOTAS_TTL_MS) void readQuotas();
    const since = seq.current;
    const [nextCards, nextNeeds, nextBoard, nextOverview, nextProgress, nextShared, nextDone, nextOpen, nextSignatures] = await Promise.all([
      // Needs you and the shared files have their own views: when only their read fails, the board and the overview still update.
      client.cards(conn), client.needsYou(conn).catch(() => null), client.paneBoard(conn), client.overview(conn), client.progress(conn).catch(() => null),
      // Before SpaceApp ships the route it answers 404: nothing is shared then.
      client.sharedFiles(conn).catch((err: unknown) => (err instanceof ApiError && err.status === 404 ? [] : null)),
      client.doneRequests(conn).catch(() => null),
      client.openNotices(conn).catch(() => null),
      // A SpaceApp before 41810db18e answers 404: nothing waits then.
      client.signatureRequests(conn).catch((err: unknown) => (err instanceof ApiError && err.status === 404 ? { requests: [] } : null)),
    ]);
    setCards(nextCards.notifications);
    latest.current.cards = nextCards.notifications;
    check();
    if (nextNeeds) { setNeeds(nextNeeds.notifications); uiState.prune('needs-details:', nextNeeds.notifications.map((item) => item.id)); }
    setBoard(nextBoard.board);
    setOverview(nextOverview.overview);
    if (nextProgress) setProgress(nextProgress.progress);
    if (nextShared) setShared(nextShared);
    if (nextDone) setDone(nextDone.filter(isDone));
    if (nextSignatures) setSignatures(nextSignatures.requests.length);
    confirm(since, [...(nextDone && nextNeeds && nextOpen ? ['ack'] : []), ...(nextOpen ? ['read'] : []), ...(nextShared ? ['unshare'] : [])]);
    // The Live view's "Plans completed" follows the overview, as in the dock.
    void planCompletion(client, conn).then(setCompletion, () => undefined);
    // Agent Files names for the links in Nous's answers and the Files tab; the list changes rarely.
    if (Date.now() - filesAt.current > FILES_TTL_MS) readAgentFiles();
  }, [conn, client, check, readQuotas, confirm, readAgentFiles, readInbox]);

  const earlier = useCallback(async (target?: string) => {
    if (!conn) return;
    const at = generation.current;
    let loaded = shown.current;
    while (!target || !loaded.some((message) => message.id === target)) {
      const oldest = loaded.find((message) => message.kind !== 'TOOL');
      const page = await client.messages(conn, oldest ? { before: oldest.id } : { cleared: true });
      if (at !== generation.current) return;
      const known = new Set(loaded.map((message) => message.id));
      const fresh = page.messages.some((message) => !known.has(message.id));
      loaded = mergeMessages(loaded, page.messages, true);
      setMessages((current) => mergeMessages(current, page.messages, true));
      setFiles((current) => ({ ...current, ...page.attachments }));
      paged.current = true;
      // A page with nothing new (a server that ignores `before`) ends it too, so it never loops.
      setHasMore(Boolean(page.hasMore) && fresh);
      if (!target || !page.hasMore || !fresh) return;
    }
  }, [conn, client]);

  const cleared = useCallback(() => {
    generation.current += 1;
    cursor.current = null;
    paged.current = false;
    setMessages([]);
    setFiles({});
    setHasMore(false);
  }, []);

  const markRead = useCallback((at: string) => {
    setReadUpTo((current) => laterMark(current, at));
    // A SpaceApp before the shared mark answers 404: the band still follows this phone's reading until the app restarts.
    if (conn) void client.readMark(conn, at).then((saved) => setReadUpTo((current) => laterMark(current, saved.readUpTo)), () => undefined);
  }, [conn, client]);

  const loadPlans = useCallback(async (ids: string[]) => {
    if (!conn || !ids.length) return;
    const found = await attempt(() => findPlans(client, conn, ids));
    if (found.ok) setPlans((current) => ({ ...current, ...found.value }));
    else setError(messageOf(found.error, 'The plan could not be loaded.'));
  }, [conn, client]);

  // Plans Nous asks about (refs.planId) or names in a reply get their cards.
  const planIds = useMemo(() => [...new Set([
    ...decisions.flatMap((decision) => decision.refs.planId ? [decision.refs.planId] : []),
    ...(messages ?? []).flatMap((entry) => entry.kind === 'ANSWER' ? entry.content.match(/clipboard:[A-Za-z0-9_-]+/g) ?? [] : []),
  ])].sort().join(' '), [decisions, messages]);
  useEffect(() => {
    const missing = planIds ? planIds.split(' ').filter((id) => !(id in plans)) : [];
    if (missing.length) void loadPlans(missing);
  }, [planIds, plans, loadPlans]);

  const thinking = withAnswering(state, answering)?.status === 'THINKING';
  // The cadence follows whether a draft exists, never its text: a growing draft must not restart the timer on each read.
  const draftLive = Boolean(state?.running?.draft);
  useEffect(() => {
    if (!conn || !active) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      const done = await attempt(refresh);
      if (!done.ok && !cancelled) setError(messageOf(done.error, 'Nous could not be reached.'));
      // Offline it looks again every 20 s, like the dock when Nous is idle.
      if (!cancelled) timer = setTimeout(() => void tick(), draftLive ? DRAFT_POLL_MS : thinking ? FAST_POLL_MS : SLOW_POLL_MS);
    };
    void tick();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [conn, active, thinking, draftLive, refresh]);

  useEffect(() => {
    if (!conn || !active) return;
    const load = () => refreshBoard().catch((err: unknown) => { if (!offlineError(err)) setError(messageOf(err, 'The pane board could not be loaded.')); });
    void load();
    const poll = setInterval(() => void load(), BOARD_POLL_MS);
    return () => clearInterval(poll);
  }, [conn, active, refreshBoard]);

  // The stream is open only while the app is in front (13/11: open in the background it drained the phone); behind it the push wake and the background check notify.
  useEffect(() => {
    if (!conn || !active) return;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    let inboxDebounce: ReturnType<typeof setTimeout> | null = null;
    // Events carry ids only (the stream is shared): a notification or a board change means "read again", once per burst.
    const close = client.events(conn, (type) => {
      // A Θέμα changed (its id and owner only): the inbox's first page again, which carries the badge.
      if (type === 'INBOX_UPDATED') { inboxDebounce ??= setTimeout(() => { inboxDebounce = null; void readInbox(); }, REFETCH_DEBOUNCE_MS); return; }
      if (!type.startsWith('NOTIFICATION_') && type !== 'NOUS_PANE_BOARD_UPDATED') return;
      if (debounce) return;
      debounce = setTimeout(() => {
        debounce = null;
        void refreshBoard().catch(() => undefined);
        if (type.startsWith('NOTIFICATION_')) void refresh().catch(() => undefined);
      }, REFETCH_DEBOUNCE_MS);
    });
    return () => { close(); if (debounce) clearTimeout(debounce); if (inboxDebounce) clearTimeout(inboxDebounce); };
  }, [conn, active, client, refresh, refreshBoard, readInbox]);

  // The tunnel coming up reads at once instead of at the next poll (up to 20 s after the first read timed out).
  useEffect(() => {
    if (!conn) return;
    return onTunnelUp(() => { void refresh().catch(() => undefined); void refreshBoard().catch(() => undefined); });
  }, [conn, refresh, refreshBoard]);

  const act = useCallback(async (work: () => Promise<unknown>, fallback: string) => {
    setError(null);
    const done = await attempt(async () => { await work(); await Promise.all([refresh(), refreshBoard()]); });
    if (!done.ok) setError(messageOf(done.error, fallback));
    return done.ok;
  }, [refresh, refreshBoard]);
  const stop = useCallback(async () => {
    if (!conn) return;
    const ids = waiting;
    setStopped((current) => new Set([...current, ...ids]));
    if (!(await act(() => client.stop(conn), 'Nous could not be stopped.'))) setStopped((current) => new Set([...current].filter((id) => !ids.includes(id))));
  }, [conn, client, waiting, act]);

  // What SpaceApp sent with every change still waiting or not yet read back laid over it, oldest first; a refused one no longer shows.
  const view = useMemo(() => {
    const writes = unconfirmed(sent, outbox);
    const unshared = idsOf(writes, 'unshare');
    const days = writes.filter((item) => item.write?.path === '/api/user-settings').at(-1)?.write?.body;
    return {
      state: withAnswering(state && withWrites(state, writes), answering), cards: withoutAcked(cards, writes)!, needs: withoutAcked(needs, writes), done: withSeen(done, writes),
      seen: (list: SpaceNotification[] | null) => withSeen(list, writes), shared: shared && shared.filter((file) => !unshared.has(file.shareId)), historyDays: days ? historyPeriodDays(days) : historyDays,
      messages: withReactions(messages, writes), outbox: outbox.filter((item) => !item.write), unsaved: outbox.filter((item) => item.write && item.state === 'failed'),
    };
  }, [sent, outbox, state, answering, cards, needs, done, shared, historyDays, messages]);
  const value = useMemo<NousData>(() => ({
    ...view, inbox: { page: inboxPage, badge: inboxPage?.badge ?? 0, attention: inboxPage?.attention ?? false, missing: inboxMissing }, readInbox, hasMore, earlier, cleared, waiting, files, decisions, board, overview, progress, completion, plans, loadPlans, agentFiles, agentFileList, reloadAgentFiles: readAgentFiles, signatures, admin, uiLanguage, agentLanguage, chooseLanguage, clearedAt, readUpTo, markRead, masked, setMasked, hideScreen, setHideScreen, quotas, readQuotas, offline, queue, queueWrite, retrySend, discardSend, error, setError,
    refresh, refreshBoard, act, stop,
  }), [view, inboxPage, inboxMissing, readInbox, messages, hasMore, earlier, cleared, waiting, files, decisions, board, overview, progress, completion, plans, loadPlans, agentFiles, agentFileList, readAgentFiles, signatures, admin, uiLanguage, agentLanguage, chooseLanguage, clearedAt, readUpTo, markRead, masked, hideScreen, quotas, readQuotas, offline, queue, queueWrite, retrySend, discardSend, error, refresh, refreshBoard, act, stop]);
  return <NousContext.Provider value={value}>{children}</NousContext.Provider>;
}

export function useNous(): NousData {
  const value = useContext(NousContext);
  if (!value) throw new Error('useNous outside NousProvider');
  return value;
}
