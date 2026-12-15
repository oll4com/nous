import type { MailThread } from '@space/contracts/mail-copilot';
import type { NousCloudReport } from './nous-cloud';
import type { AgentRuntime, CliAccountProfile, Pane, PaneCliModelSettings } from '@space/contracts/schemas';
import type { Appointment, AppointmentInput, AppointmentList, AppointmentUpdate } from '@space/contracts/appointments';
import type { Alarm, AlarmInput, AlarmList, AlarmUpdate } from '@space/contracts/alarms';
import type { NousProgram, NousProgramPage } from '@space/contracts/nous-programs';
import type { NousCryptoReport, NousJobReport, NousMarketingReport } from '@space/contracts/nous-reports';
import type { NousScore, NousScoreHistory, NousScoreRange } from '@space/contracts/nous';
import type { JobApplyEvent } from '@space/contracts/job-apply';
import type {
  AntigravityUsageAccountList, ApiProviderAccountList, ClaudeUsageAccountList, CliAccountBalance, CodexResetCreditRedemptionResponse, CodexUsageAccountList, DeployQueueTicket,
  Artifact, ClipboardItem, GoogleAccount, NotificationAnswerInput, NotificationAnswerResult, NousAttachment, NousAway, NousAwayGrant, NousDecision,
  NousDecisionAnswer, NousDecisionFile, NousGoal, NousGoalEditInput, NousGoalHistoryKind, NousGoalHistoryPage, NousGoalsView, NousMessage, NousOverview, NousPaneBoard, NousPaneBoardAnswerResult,
  NousLoad, NousLoadRange, NousOperatorRequest, NousPaneTarget, NousProviderOption, NousScorecard, NousSettings, NousSharedFile, NousState, Paginated, PushDeviceRegistration, Room, SpaceNotification, TaskRunListResponse, TaskRunStatus, UserSettings,
} from './nous-types';
import { needsYou as needsYouCard } from '@space/contracts/notifications';
import { File } from 'expo-file-system';
import { fetch as streamingFetch } from 'expo/fetch';

import { ApiError, call, clientHeaders, cookieOf, isRefused, onUnauthorized, SESSION_ENDED, sessionRefused, UPLOAD_TIMEOUT_MS, uploadTimeoutMs, type Connection } from './http';
import { SESSION_KEY } from './keys';
import type { SignatureRequest } from '@space/contracts/signatures';
import type { ReleaseActionResponse, ReleasesReport } from '@space/contracts/instance-releases';
import type { PendingSignature, SavedSignature, SignerDetails } from './signatures';
import { SIG_HEADER, channelEvents, channelSource, fetchToCache, isChannel, multipartBody } from './mobile-link';
import type { OutboxWrite } from './outbox';
import type { MediaPhoto } from './photo-edit-logic';
import { secure } from './secure';
import type { TokenUsageBreakdown, TokenUsagePeriod } from './token-usage';
import type { CliSessionStats, HostMemoryDetails, UserLinkListResponse } from '@space/contracts/schemas';
import type { SystemHealthSnapshot } from '@space/contracts/system-health';
import type { InboxActInput, InboxActResult, InboxBadge, InboxEvent, InboxPage, InboxThreadView } from '@space/contracts/inbox';
import type {
  NousLiveRealtimeExchangeInput, NousLiveRealtimeExchangeResult, NousLiveRealtimeSession, NousLiveRealtimeToolInput, NousLiveRealtimeToolResult,
  NousLiveSession, NousLiveTurnResult, NousLiveVoiceOptions,
} from '@space/contracts/nous-live';

export { ApiError, cookieOf, type Connection } from './http';

const ended = new Set<(token: string) => void>();
/** The session view listens here; by then the stored token is gone, for the screens and the background check alike. */
export function onSessionEnded(listener: (token: string) => void): () => void {
  ended.add(listener);
  return () => { ended.delete(listener); };
}
onUnauthorized((token) => void (async () => {
  if (isRefused(await secure.get(SESSION_KEY), token)) await secure.remove(SESSION_KEY);
  ended.forEach((listener) => listener(token));
})());

/**
 * SpaceApp's event stream (GET /api/events/stream, the one the web app uses). Its events carry ids only, so the app only
 * needs each event's type to know what to read again. Reconnects after 5 s, backing off to a minute.
 */
export function openEventStream(conn: Connection, onEvent: (type: string) => void): () => void {
  // A paired phone hears the same events as channel frames (Nous Pro 1c).
  if (isChannel(conn)) return channelEvents(conn, onEvent);
  const controller = new AbortController();
  let delay = 5_000;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const connect = async () => {
    try {
      const response = await streamingFetch(`${conn.server}/api/events/stream?replayLimit=1`, {
        headers: { Accept: 'text/event-stream', Cookie: cookieOf(conn.token) }, credentials: 'omit', signal: controller.signal,
      });
      if (response.status === 401) { sessionRefused(conn.token); return; }
      if (!response.ok || !response.body) throw new Error(`stream ${response.status}`);
      delay = 5_000;
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        let end: number;
        while ((end = buffer.indexOf('\n\n')) !== -1) {
          const type = /^event: (.+)$/m.exec(buffer.slice(0, end))?.[1];
          buffer = buffer.slice(end + 2);
          if (type) onEvent(type.trim());
        }
      }
    } catch {
      // A dropped stream or a failed request is retried below; nothing is lost because the screens also poll.
    }
    if (controller.signal.aborted) return;
    timer = setTimeout(() => void connect(), delay);
    delay = Math.min(delay * 2, 60_000);
  };
  void connect();
  return () => { controller.abort(); if (timer) clearTimeout(timer); };
}

export interface ServerOpsUnit { state: 'idle' | 'running' | 'unknown'; result: 'success' | 'failed' | null; startedAt: string | null; finishedAt: string | null }
export type ServerOpsService = 'browser-host' | 'pane-hosts';
export type ServerOp = 'clean-disk' | 'deploy-remotes' | 'clean-worktrees' | 'restart';
export interface ServerOpsStatus { managedHere: boolean; queueActive: boolean; cleanDisk: ServerOpsUnit; deployRemotes: ServerOpsUnit & { lines: string[] }; services: Array<{ id: ServerOpsService; state: string }> }

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
const id = encodeURIComponent;
const qs = (query: Record<string, string | undefined>) => { const text = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString(); return text ? `?${text}` : ''; };

export interface TeleportFrame { sequence: number; data: string; mimeType: string; width: number; height: number; capturedAt: string }
/** The browser dock's input contract (Space `browserRuntimeInputSchema`); the screen adds the lease. */
export type TeleportInput = { leaseId: string } & (
  | { type: 'TOUCH'; eventType: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel'; touchPoints: Array<{ x: number; y: number; id: number }> }
  | { type: 'KEY'; eventType: 'keyDown' | 'keyUp' | 'char'; key: string; code?: string; text?: string }
  | { type: 'NAVIGATION'; action: 'BACK' | 'FORWARD' | 'RELOAD' });

export interface PickedFile { uri: string; name: string; mimeType: string; file?: Blob }

/** Every page of one kind of Nous's notices, newest first (the dock's Done and Updates read them alike). */
async function nousNotices(c: Connection, kind: 'REQUEST_DONE'): Promise<SpaceNotification[]> {
  const found: SpaceNotification[] = [];
  let before: string | undefined;
  for (;;) {
    const { notifications } = await call<{ notifications: SpaceNotification[] }>(c,
      `/api/notifications?status=ALL&source=NOUS&kind=${kind}&limit=200${before ? `&before=${id(before)}` : ''}`);
    found.push(...notifications);
    const oldest = notifications.at(-1)?.createdAt;
    if (notifications.length < 200 || !oldest || oldest === before) return found;
    before = oldest;
  }
}

export const api = {
  me: (c: Connection) => call<{ user: { email: string; role: string } | null; settings: Partial<UserSettings> | null }>(c, '/api/auth/me'),
  /** The user's settings, one part at a time (the History period: `{ history: { periodDays } }`); a person's own session only. */
  updateUserSettings: (c: Connection, patch: Partial<UserSettings>) => call<Partial<UserSettings>>(c, '/api/user-settings', json('PATCH', patch)),
  logout: (c: Connection) => call<unknown>(c, '/api/auth/logout', { method: 'POST' }),
  googleAccounts: (c: Connection) => call<{ accounts: GoogleAccount[] }>(c, '/api/auth/google/accounts'),
  nous: (c: Connection) => call<{ state: NousState }>(c, '/api/nous'),
  /** The box's tools for the generic cards (plan clipboard:lIJvTm_bz0ck step Β1); read item by item with parseCapabilities. */
  capabilities: (c: Connection) => call<unknown>(c, '/api/nous/capabilities'),
  /** The "I learned something" card's Delete (step Δ6): only a skills-<name> note. */
  deleteSkill: (c: Connection, name: string) => call<unknown>(c, `/api/nous/skills/${id(name)}`, { method: 'DELETE' }),
  /** The latest page (since the last Clear; `since` its last `cursor`: only the rows changed since), or the page before a row; `cleared` reads past the last Clear. `hasMore` while older dialogue exists. */
  messages: (c: Connection, page: { before?: string; cleared?: boolean; since?: string } = {}) =>
    call<{ messages: NousMessage[]; hasMore?: boolean; waiting?: string[]; attachments?: Record<string, NousAttachment[]>; clearedAt?: string | null; readUpTo?: string | null; cursor?: string }>(c,
      `/api/nous/messages${page.before ? `?before=${id(page.before)}` : page.cleared ? '?cleared=1' : page.since ? `?since=${id(page.since)}` : ''}`),
  /** Every operator message, oldest first: "Go to my last message" walks them past the loaded pages. */
  operatorIndex: (c: Connection) => call<{ messages: Array<{ id: string; createdAt: string }> }>(c, '/api/nous/messages/operator-index'),
  /** `clientId`: the outbox's id; SpaceApp answers a retry of a message it already stored with that message. */
  send: (c: Connection, content: string, attachmentIds: string[], clientId?: string, quoteId?: string) =>
    call<{ message: NousMessage; attachments?: NousAttachment[] }>(c, '/api/nous/messages', json('POST', { content, ...(attachmentIds.length ? { attachmentIds } : {}), ...(clientId ? { clientId } : {}), ...(quoteId ? { quoteId } : {}) })),
  /** Nous Live: one session per phone (a new one ends the old), then one spoken turn at a time; the answers come from the free pools. */
  liveStart: (c: Connection) => call<NousLiveSession>(c, '/api/nous/live/sessions', json('POST', {})),
  liveTurn: (c: Connection, sessionId: string, text: string, clientId: string) =>
    call<NousLiveTurnResult>(c, '/api/nous/live/turns', json('POST', { sessionId, text, clientId })),
  /** The Live audio picker: the saved choice (or the free default) and every provider with its state; the choice saves as Nous settings `liveVoice`. */
  liveVoice: (c: Connection) => call<NousLiveVoiceOptions>(c, '/api/nous/live/voice'),
  /** A realtime session on the chosen provider: a one-use token whose setup (Nous Live's context and tools) SpaceApp locked in. */
  liveRealtime: (c: Connection) => call<NousLiveRealtimeSession>(c, '/api/nous/live/realtime', json('POST', {})),
  liveRealtimeTool: (c: Connection, input: NousLiveRealtimeToolInput) => call<NousLiveRealtimeToolResult>(c, '/api/nous/live/realtime/tool', json('POST', input)),
  liveRealtimeExchange: (c: Connection, input: NousLiveRealtimeExchangeInput) =>
    call<NousLiveRealtimeExchangeResult>(c, '/api/nous/live/realtime/exchange', json('POST', input)),
  /** Moves the Conversation's last-read mark forward, shared with the dock (nous_msg:443bb5d5); answers the mark now. */
  readMark: (c: Connection, at: string) => call<{ readUpTo: string }>(c, '/api/nous/read-mark', json('PUT', { at })),
  clearMessages: (c: Connection) => call<{ cleared: number }>(c, '/api/nous/messages', { method: 'DELETE' }),
  stop: (c: Connection) => call<{ stopped: boolean }>(c, '/api/nous/stop', { method: 'POST' }),
  // `path`: Media's Save as a version sends the edited photo to /api/nous/media?parentId= the same way.
  upload: async <T = { attachments: NousAttachment[] }>(c: Connection, picked: PickedFile, path = '/api/nous/attachments') => {
    // Over the phone channel the file goes as one multipart body in chunks (contract §3, up to 25 MiB).
    if (isChannel(c) && !picked.file) {
      const { body, contentType } = multipartBody('file', picked.name, picked.mimeType, new Uint8Array(await new File(picked.uri).arrayBuffer()));
      return call<T>(c, path, { method: 'POST', body: body as unknown as BodyInit, headers: { 'content-type': contentType } });
    }
    const form = new FormData();
    // SDK 58's global fetch is expo/fetch, which refuses React Native's {uri} parts ("could not be reached" on every phone upload, found
    // on the lab emulator): the phone's file goes as a part that reads its own bytes, under its own name and type. The web has a real Blob.
    const part = picked.file ?? { name: picked.name, type: picked.mimeType, bytes: async () => new Uint8Array(await new File(picked.uri).arrayBuffer()) };
    form.append('file', part as unknown as Blob, picked.name);
    // Sent again after the tunnel came up: a copy SpaceApp may already hold stays an attachment no message names.
    return call<T>(c, path,
      { method: 'POST', body: form, timeoutMs: uploadTimeoutMs(picked.file?.size ?? new File(picked.uri).size), idempotent: true });
  },
  /** Media › Photos (plan clipboard:JES79C3K6kk7): a page of every photo sent to or made by an agent, newest first; `before` = the last page's `next`. */
  media: (c: Connection, query: { origin?: MediaPhoto['origin']; parentId?: string; before?: string }) =>
    call<{ items: MediaPhoto[]; next: string | null }>(c, `/api/nous/media?${new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])))}`),
  mediaItem: (c: Connection, photoId: string) => call<{ item: MediaPhoto; parent: MediaPhoto | null }>(c, `/api/nous/media/${id(photoId)}`),
  /** A copy of a library photo that a new message can carry (a sent file belongs to its message). */
  mediaCopy: (c: Connection, photoId: string) => call<{ attachment: NousAttachment }>(c, `/api/nous/media/${id(photoId)}/copy`, { method: 'POST' }),
  mediaDelete: (c: Connection, photoId: string) => call<unknown>(c, `/api/nous/media/${id(photoId)}`, { method: 'DELETE' }),
  /** The operator's rooms an Agent File can go to (every page); test rooms (Agent Proof, CLI Recovery) and archived ones are left out. */
  rooms: async (c: Connection) => {
    const rooms: Room[] = [];
    for (let page = 1; ; page += 1) {
      const result = await call<{ data: Room[]; pagination: { totalPages: number } }>(c, `/api/rooms?page=${page}&pageSize=100`);
      rooms.push(...result.data.filter((room) => room.kind === 'WORKSPACE' && !room.archivedAt));
      if (page >= result.pagination.totalPages) break;
    }
    return rooms;
  },
  /** One piece of an Agent File upload (uploads.ts): the raw bytes at `offset`; SpaceApp answers what it holds, and the file after the last piece. */
  uploadPiece: (c: Connection, roomId: string, q: { uploadId: string; offset: number; total: number; name: string; type: string; folder: string | null }, bytes: Uint8Array) => {
    const query = new URLSearchParams({ uploadId: q.uploadId, offset: String(q.offset), total: String(q.total), name: q.name, type: q.type, ...(q.folder ? { folder: q.folder } : {}) });
    return call<{ received: number; artifact?: Artifact }>(c, `/api/rooms/${id(roomId)}/agent-files/chunks?${query}`,
      { method: 'POST', body: bytes as unknown as BodyInit, headers: { 'content-type': 'application/octet-stream' }, timeoutMs: uploadTimeoutMs(bytes.byteLength), idempotent: true });
  },
  /** A text attachment's content for the preview, with the session cookie (as the dock reads the inline file). */
  attachmentText: async (c: Connection, attachmentId: string) => {
    if (isChannel(c)) return new File(await fetchToCache(channelSource(c, `/api/nous/attachments/${id(attachmentId)}?text=1`), `${attachmentId}.txt`, 'text')).text();
    // ?text=1: the server's text of the file (a .docx, a PDF, code), as the dock's preview reads it.
    const response = await fetch(`${c.server}/api/nous/attachments/${id(attachmentId)}?text=1`, { headers: { Cookie: cookieOf(c.token), ...clientHeaders() }, credentials: 'omit' });
    if (response.status === 401) { sessionRefused(c.token); throw new ApiError(SESSION_ENDED, 401); }
    if (!response.ok) throw new ApiError(`SpaceApp answered ${response.status}.`, response.status);
    return response.text();
  },
  removeAttachment: (c: Connection, id: string) => call<unknown>(c, `/api/nous/attachments/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  /** For expo-image and downloads: the URL plus the cookie header it must carry; `preview` is the server's thumbnail or poster. */
  attachmentSource: (c: Connection, attachmentId: string, mode?: 'preview' | 'download') => isChannel(c)
    ? channelSource(c, `/api/nous/attachments/${id(attachmentId)}${mode === 'preview' ? '?preview=1' : mode === 'download' ? '?download=1' : ''}`) : ({
    uri: `${c.server}/api/nous/attachments/${id(attachmentId)}${mode === 'preview' ? '?preview=1' : mode === 'download' ? '?download=1' : ''}`,
    headers: { Cookie: cookieOf(c.token), ...clientHeaders() },
  }),

  overview: (c: Connection) => call<{ overview: NousOverview }>(c, '/api/nous/overview'),
  appointments: (c: Connection, when: 'upcoming' | 'past' | 'all' = 'upcoming') => call<AppointmentList>(c, `/api/appointments?when=${when}`),
  // Alarms the phone rings (plan clipboard:oqnxOPjB5ppG); a SpaceApp before them answers 404.
  alarms: (c: Connection) => call<AlarmList>(c, '/api/alarms'),
  addAlarm: (c: Connection, input: AlarmInput) => call<Alarm>(c, '/api/alarms', json('POST', input)),
  updateAlarm: (c: Connection, alarmId: string, patch: AlarmUpdate) => call<Alarm>(c, `/api/alarms/${id(alarmId)}`, json('PATCH', patch)),
  deleteAlarm: (c: Connection, alarmId: string) => call<unknown>(c, `/api/alarms/${id(alarmId)}`, { method: 'DELETE' }),
  setAppointmentStatus: (c: Connection, appointmentId: string, status: 'UPCOMING' | 'DONE' | 'CANCELLED') => call<unknown>(c, `/api/appointments/${id(appointmentId)}`, json('PATCH', { status })),
  addAppointment: (c: Connection, input: AppointmentInput) => call<Appointment>(c, '/api/appointments', json('POST', input)),
  updateAppointment: (c: Connection, appointmentId: string, patch: AppointmentUpdate) => call<Appointment>(c, `/api/appointments/${id(appointmentId)}`, json('PATCH', patch)),
  progress: (c: Connection) => call<{ progress: NousScorecard }>(c, '/api/nous/progress'),
  /** Settings › Provider and models: every provider with its models and room; the Space provider also its routes in the Gateway's order. */
  providers: (c: Connection) => call<{ providers?: NousProviderOption[] }>(c, '/api/nous/providers'),
  /** sig: a raise of the autonomy level over a paired phone (autonomySig); nothing else needs one. */
  updateSettings: (c: Connection, patch: Partial<NousSettings>, sig?: string) =>
    call<{ settings: NousState['settings'] }>(c, '/api/nous/settings', { ...json('PATCH', patch), ...(sig ? { headers: { [SIG_HEADER]: sig } } : {}) }),
  setAway: (c: Connection, away: boolean, grant?: NousAwayGrant[]) => call<{ away: NousAway | null }>(c, '/api/nous/away', json('POST', grant ? { away, grant } : { away })),

  decisions: (c: Connection) => call<{ decisions: NousDecision[] }>(c, '/api/nous/decisions'),
  /** Answered decisions older than `before` (the route serves the newest 50 answered ones otherwise). */
  earlierDecisions: (c: Connection, before: string) => call<{ decisions: NousDecision[]; hasMore: boolean }>(c, `/api/nous/decisions?before=${id(before)}`),
  answerDecision: (c: Connection, decisionId: string, input: NousDecisionAnswer, sig?: string) =>
    call<{ decision: NousDecision }>(c, `/api/nous/decisions/${id(decisionId)}/answer`, { ...json('POST', input), ...(sig ? { headers: { [SIG_HEADER]: sig } } : {}) }),
  /** A linked SpaceApp's Nous's open decisions (Space Link v2 step 9c), as the dock's "From linked SpaceApps"; refs carry only fileHashes. */
  linkedDecisions: (c: Connection) => call<{ decisions: { linkId: string; label: string; decision: NousDecision }[] }>(c, '/api/instance-links/decisions'),
  /** This SpaceApp signs the answer with its identity key and sends it there; the phone's decide signature comes first, as for its own. */
  answerLinkedDecision: (c: Connection, linkId: string, decisionId: string, input: NousDecisionAnswer, sig?: string) =>
    call<{ decision: unknown }>(c, `/api/instance-links/${id(linkId)}/decisions/${id(decisionId)}/answer`, { ...json('POST', input), ...(sig ? { headers: { [SIG_HEADER]: sig } } : {}) }),
  /** The operator's own step-up with their SpaceApp password (5 minutes for this session); the password is sent once and kept nowhere. */
  stepUpPassword: (c: Connection, password: string) => call<{ steppedUp: boolean; until: string }>(c, '/api/auth/step-up/password', json('POST', { password })),
  /** The operator's step-up with Google (Space R10b): a one-time ticket URL on this server for the system browser, which returns to the app with state. */
  stepUpGoogle: (c: Connection, state: string) => call<{ url: string }>(c, '/api/auth/app/step-up/start', json('POST', { state })),
  /** Or a link by mail (Space 22b7c3c6c5): 15 minutes, single use, bound to this session; it changes no password. */
  stepUpMailRequest: (c: Connection) => call<{ ok: boolean; sentTo: string }>(c, '/api/auth/step-up/mail/request', json('POST', {})),
  stepUpMail: (c: Connection, token: string) => call<{ steppedUp: boolean; until: string }>(c, '/api/auth/step-up/mail', json('POST', { token })),
  /** Whether the account has a password (the password link) and the server can mail (the mail button). */
  passwordStatus: (c: Connection) => call<{ hasPassword: boolean; stepUpUntil: string | null; canMail?: boolean }>(c, '/api/auth/password'),
  decisionFeedback: (c: Connection, decisionId: string, couldHaveDecided: boolean) =>
    call<{ decision: NousDecision }>(c, `/api/nous/decisions/${id(decisionId)}/feedback`, json('POST', { couldHaveDecided })),
  decisionFiles: (c: Connection, decisionId: string) => call<{ files: NousDecisionFile[] }>(c, `/api/nous/decisions/${id(decisionId)}/files`),

  /** Nous's operator cards and its other open notifications. */
  cards: (c: Connection) => call<{ notifications: SpaceNotification[] }>(c, '/api/notifications?status=OPEN&source=NOUS&limit=100'),
  /** One card by id: the one a push is about. */
  notification: (c: Connection, notificationId: string) => call<{ notification: SpaceNotification }>(c, `/api/notifications/${id(notificationId)}`),
  markRead: (c: Connection, notificationId: string) => call<unknown>(c, `/api/notifications/${id(notificationId)}/read`, { method: 'POST' }),
  /** Needs you: every needs-you request still waiting on a pane that is still open, newest first (the dock's Needs you tab). */
  needsYou: async (c: Connection) => {
    // Every page (dock 20b806bbad; until 31/10 the newest 200), paging on the oldest one's time.
    const notifications: SpaceNotification[] = [];
    for (let before: string | undefined; ;) {
      const page = await call<{ notifications: SpaceNotification[] }>(c, `/api/notifications?status=NEEDS_YOU&limit=200${before ? `&before=${id(before)}` : ''}`);
      notifications.push(...page.notifications);
      // App Studio's preview answers every /api/notifications query alike: keep what SpaceApp's NEEDS_YOU filter would.
      if (process.env.EXPO_PUBLIC_DEMO === '1') return { notifications: notifications.filter(needsYouCard) };
      if (page.notifications.length < 200 || page.notifications.at(-1)!.createdAt === before) return { notifications };
      before = page.notifications.at(-1)!.createdAt;
    }
  },
  /** The mail a Needs you card's target names (`thread:<account>:<id>`), as the Mail Copilot pane reads it (dock 74c8f0018f). */
  mailThread: (c: Connection, paneId: string | null, account: string, threadId: string) =>
    call<{ thread: MailThread }>(c, `/api/mail-copilot/threads/${id(threadId)}?${new URLSearchParams({ account, images: '0', ...(paneId ? { paneId } : {}) })}`),
  answerNotification: (c: Connection, notificationId: string, input: NotificationAnswerInput, sig?: string) =>
    call<NotificationAnswerResult>(c, `/api/notifications/${id(notificationId)}/answer`, { ...json('POST', input), ...(sig ? { headers: { [SIG_HEADER]: sig } } : {}) }),
  /** Where a card's Go now leads (Space's own place, as the dock asks it): the browser pane and its tab (`tab:<pageId>`) or address. */
  needsYouPlace: (c: Connection, notificationId: string) =>
    call<{ page: boolean; place: { roomId: string; paneId: string; target?: string } | null; url: string | null }>(c, `/api/notifications/${id(notificationId)}/place`, { method: 'POST' }),
  /** Teleport (operator 13/11 nous_msg:6d87d2a6): the pane's browser as a phone of this size, its frames and his touch. */
  teleport: (c: Connection, paneId: string, on: boolean, extra: { dimensions?: { width: number; height: number }; pageId?: string } = {}) =>
    call<{ on: boolean; viewportDimensions?: { width: number; height: number } }>(c, `/api/panes/${id(paneId)}/browser/teleport`, json('POST', { on, ...extra })),
  /** Go to pane on a CLI pane (operator 15/11 nous_msg:8f6f7226): its screen's text, as SpaceApp Android reads it (phone rule paneContent). */
  paneScreen: (c: Connection, roomId: string, paneId: string) =>
    call<Array<{ paneId: string; sessionId?: string; text?: string; state?: string; supported?: false; reason?: string; closed?: boolean }>>(c, '/api/control/v1/inspect', json('POST', { roomId, section: 'CONTENT', paneId, limit: 1 })),
  // Rooms & panes as SpaceApp's web does them (operator 5/12 nous_msg:2a248577): the same routes, so the same checks; the paired channel is refused there.
  roomActivity: (c: Connection) => call<{ data: Array<{ roomId: string; paneCount: number; runningCliCount: number }> }>(c, '/api/rooms/cli-activity'),
  cliRuntimes: (c: Connection) => call<{ data: AgentRuntime[] }>(c, '/api/cli/runtimes'),
  accountProfiles: (c: Connection, runtimeId: string) => call<{ profiles: CliAccountProfile[] }>(c, `/api/cli/runtimes/${id(runtimeId)}/account-profiles`),
  createPane: (c: Connection, body: { roomId: string; title: string; mode: 'TERMINAL'; cwd: string; terminalRuntimeId?: string }) => call<Pane>(c, '/api/panes', json('POST', body)),
  /** Starts (or, with forceRestart + resume, moves to another account) the pane's CLI, as the web terminal does on open. */
  startCli: (c: Connection, paneId: string, body: { runtimeId: string; accountProfileId?: string; accountMode?: 'AUTO'; modelId?: string; reasoningEffort?: string; cwd?: string | null; forceRestart?: boolean; resume?: boolean }) =>
    call<{ session: { sessionId: string } }>(c, `/api/panes/${id(paneId)}/cli/session`, { ...json('POST', { ...body, includeTranscript: false }), timeoutMs: 60_000 }),
  sendPrompt: (c: Connection, paneId: string, text: string) => call<{ submitted?: boolean; status?: string; detail?: string }>(c, `/api/panes/${id(paneId)}/cli/prompt`, json('POST', { text })),
  paneKeys: (c: Connection, paneId: string, expectedSessionId: string, keys: string[]) => call<unknown>(c, `/api/panes/${id(paneId)}/cli/keys`, json('POST', { expectedSessionId, keys })),
  modelSettings: (c: Connection, paneId: string) => call<PaneCliModelSettings>(c, `/api/panes/${id(paneId)}/cli/model-settings`),
  setModel: (c: Connection, paneId: string, expectedSessionId: string, modelId: string, reasoningEffort: string) =>
    call<unknown>(c, `/api/panes/${id(paneId)}/cli/model-settings`, json('PATCH', { expectedSessionId, modelId, reasoningEffort })),
  closePane: (c: Connection, paneId: string, force = false) => call<unknown>(c, `/api/panes/${id(paneId)}${force ? '?force=true' : ''}`, { method: 'DELETE' }),
  deleteRoom: (c: Connection, roomId: string, force = false) => call<unknown>(c, `/api/rooms/${id(roomId)}${force ? '?force=true' : ''}`, { method: 'DELETE' }),
  /** Starts a pane browser the idle reaper closed, as it was (its tabs): a phone sends no address, owner or viewport (rule startAsWas). */
  startBrowser: (c: Connection, paneId: string) => call<unknown>(c, `/api/panes/${id(paneId)}/browser/session`, { ...json('POST', {}), timeoutMs: 60_000 }),
  // The server holds the poll up to 4 s for a newer frame.
  teleportFrame: (c: Connection, paneId: string, after: number) =>
    call<{ frame: TeleportFrame | null }>(c, `/api/panes/${id(paneId)}/browser/teleport/frame?after=${after}`, { timeoutMs: 15_000 }),
  // `at`: Captcha mode's timestamps, one per input (ms on one clock), played with the same gaps.
  teleportInput: (c: Connection, paneId: string, inputs: TeleportInput[], at?: number[]) =>
    call<{ ok: true; dispatched: number; editable?: boolean }>(c, `/api/panes/${id(paneId)}/browser/teleport/input`, json('POST', at ? { inputs, at } : { inputs })),
  /** Teach a task (Space Δ8): on, each tap of this teleported browser is a step; off returns the steps as lines (never what was typed). */
  teach: (c: Connection, paneId: string, on: boolean) => call<{ on: boolean; steps?: string[] }>(c, `/api/panes/${id(paneId)}/browser/teach`, json('POST', { on })),
  teleportUpload: (c: Connection, paneId: string, attachmentId: string) =>
    call<{ uploaded: number; fileInputs: number }>(c, `/api/panes/${id(paneId)}/browser/teleport/upload`, json('POST', { attachmentId })),
  browserPages: (c: Connection, paneId: string) => call<{ pages: Array<{ pageId: string; url: string | null; isActive: boolean }> }>(c, `/api/panes/${id(paneId)}/browser/pages`),
  browserControl: (c: Connection, paneId: string, action: 'acquire' | 'heartbeat' | 'release', body: Record<string, unknown>) =>
    call<{ lease: { leaseId: string; status: string } }>(c, `/api/panes/${id(paneId)}/browser/control/${action}`, json('POST', body)),
  ackNotification: (c: Connection, notificationId: string) => call<{ notification: SpaceNotification }>(c, `/api/notifications/${id(notificationId)}/ack`, { method: 'POST' }),
  /** FCM: this phone's token while push is on; `available` says whether the server can push at all. */
  registerPush: (c: Connection, device: PushDeviceRegistration) => call<{ registered: true; available: boolean }>(c, '/api/notifications/push-devices', json('POST', device)),
  unregisterPush: (c: Connection, token: string) => call<{ removed: boolean }>(c, '/api/notifications/push-devices', json('DELETE', { token })),

  /** Signing on the phone (plan clipboard:2qSLIT_csvPm, API stable 41810db18e): the requests waiting for his signature. */
  signatureRequests: (c: Connection) => call<{ requests: PendingSignature[] }>(c, '/api/signature-requests?status=PENDING'),
  // The saved signatures (nous_msg:781819c5ba0440fbbee8682c): many, one the default; each also in Agent Files › Signatures.
  signatures: (c: Connection) => call<{ signatures: SavedSignature[] }>(c, '/api/signatures'),
  /** A saved signature's PNG (the owner's session only, never cached by the server). */
  signatureImage: (c: Connection, sigId: string) => isChannel(c) ? channelSource(c, `/api/signatures/${id(sigId)}/image`)
    : ({ uri: `${c.server}/api/signatures/${id(sigId)}/image`, headers: { Cookie: cookieOf(c.token) } }),
  /** A drawn signature (base64 PNG, transparent) joins the saved ones. */
  saveSignature: (c: Connection, input: { png: string; label?: string }) => call<{ signature: SavedSignature }>(c, '/api/signatures', json('POST', input)),
  updateSignature: (c: Connection, sigId: string, input: { label?: string; isDefault?: true }) =>
    call<{ signature: SavedSignature }>(c, `/api/signatures/${id(sigId)}`, json('PATCH', input)),
  deleteSignature: (c: Connection, sigId: string) => call<unknown>(c, `/api/signatures/${id(sigId)}`, { method: 'DELETE' }),
  /** The saved phone a PHONE field starts as. */
  signerDetails: (c: Connection) => call<{ details: SignerDetails }>(c, '/api/signature/details'),
  /** Every spot stamped: `spotSignatures` one per spot (an id or "drawn"), else `signatureId` on all, else `png`, else the default; the signed copy is a new Agent File. */
  signRequest: (c: Connection, requestId: string, input: { png?: string; remember?: boolean; fieldValues?: string[]; signatureId?: string; spotSignatures?: string[] }) =>
    call<{ request: SignatureRequest; artifact: Artifact }>(c, `/api/signature-requests/${id(requestId)}/sign`, { ...json('POST', input), timeoutMs: UPLOAD_TIMEOUT_MS }),

  /** Startup programs and oll4.com funding (dock NousPrograms.tsx): one page's programs, read only. */
  programs: (c: Connection, page: NousProgramPage) => call<{ programs: NousProgram[] }>(c, `/api/nous/programs?page=${page}`),
  /** Job applications (dock NousJobs.tsx): the report the server derives (funnel, companies, every row), read only. */
  jobReport: (c: Connection) => call<{ report: NousJobReport }>(c, '/api/nous/job-report'),
  /** The Marketing tab (dock 43711d39df): the marketing score, platforms, stats sources and every Marketing Copilot post. */
  marketingReport: (c: Connection) => call<{ report: NousMarketingReport }>(c, '/api/nous/marketing-report'),
  /** The Score tab (dock 96fe0c6f5c): the score, its changes and what gives and costs points; the history per range. */
  score: (c: Connection) => call<NousScore>(c, '/api/nous/score'),
  scoreHistory: (c: Connection, range: NousScoreRange) => call<NousScoreHistory>(c, `/api/nous/score/history?range=${range}`),
  /** Quotas › Token usage (dock c14a6a8dfa): Space Gateway's request logs per process, provider and account for the period. */
  tokenUsage: (c: Connection, period: TokenUsagePeriod, provider?: string) =>
    call<TokenUsageBreakdown>(c, `/api/nous/token-usage?period=${period}${provider ? `&provider=${encodeURIComponent(provider)}` : ''}`),
  /** Crypto (dock NousCrypto.tsx): every method the crypto team tested, from its final table, read only. */
  cryptoReport: (c: Connection) => call<{ report: NousCryptoReport }>(c, '/api/nous/crypto-report'),
  /** The Job Copilot's own record of one application, read when its row opens (at most 500, as the dock). */
  jobApplyEvents: (c: Connection, applicationId: string) => call<{ events: JobApplyEvent[] }>(c, `/api/job-apply/events${qs({ applicationId, limit: '500' })}`),
  /** Nous Goals: the operator's standing objectives; every write is the operator's own. */
  goals: (c: Connection) => call<{ view: NousGoalsView }>(c, '/api/nous/goals'),
  createGoal: (c: Connection, text: string) => call<{ goal: NousGoal }>(c, '/api/nous/goals', json('POST', { text })),
  updateGoal: (c: Connection, goalId: string, input: NousGoalEditInput) => call<{ goal: NousGoal }>(c, `/api/nous/goals/${id(goalId)}`, json('PATCH', input)),
  reorderGoals: (c: Connection, ids: string[]) => call<{ goals: NousGoal[] }>(c, '/api/nous/goals/reorder', json('POST', { ids })),
  /** A goal's work history, newest first, 30 a page: `before` = the oldest entry's at; counts cover the whole goal (plan clipboard:jNDx8l-vMEl9). */
  goalHistory: (c: Connection, goalId: string, query: { before?: string; kind?: NousGoalHistoryKind } = {}) =>
    call<NousGoalHistoryPage>(c, `/api/nous/goals/${id(goalId)}/history${qs(query)}`),
  deleteGoal: (c: Connection, goalId: string, sig?: string) =>
    call<{ removed: boolean }>(c, `/api/nous/goals/${id(goalId)}`, { method: 'DELETE', ...(sig ? { headers: { [SIG_HEADER]: sig } } : {}) }),
  /** Deletes a plan (operator nous_msg:fc0a97db); over a paired phone the server needs planSig's signature, a direct sign-in none. */
  deletePlan: (c: Connection, planId: string, sig?: string) =>
    call<{ id: string; deleted: boolean }>(c, `/api/clipboard-items/${id(planId)}`, { method: 'DELETE', ...(sig ? { headers: { [SIG_HEADER]: sig } } : {}) }),

  /** The clipboard's plans (source PLAN): the plan cards and the plan view, and the "Plans completed" counts. */
  plans: (c: Connection, query: { includeCompleted?: boolean; unfinished?: boolean; page?: number; pageSize?: number } = {}) => {
    const params = new URLSearchParams({ source: 'PLAN' });
    if (query.includeCompleted !== undefined) params.set('includeCompleted', String(query.includeCompleted));
    if (query.unfinished !== undefined) params.set('unfinished', String(query.unfinished));
    if (query.page !== undefined) params.set('page', String(query.page));
    if (query.pageSize !== undefined) params.set('pageSize', String(query.pageSize));
    return call<Paginated<ClipboardItem>>(c, `/api/clipboard-items?${params}`);
  },

  /** The dock's Quotas: the AI accounts of each provider and the API providers (the AI Quota widget's routes). */
  codexUsage: (c: Connection) => call<CodexUsageAccountList>(c, '/api/admin/codex-usage-accounts'),
  antigravityUsage: (c: Connection) => call<AntigravityUsageAccountList>(c, '/api/admin/antigravity-usage-accounts'),
  claudeUsage: (c: Connection) => call<ClaudeUsageAccountList>(c, '/api/admin/claude-usage-accounts'),
  apiProviders: (c: Connection) => call<ApiProviderAccountList>(c, '/api/admin/api-provider-accounts'),
  /** One reset credit on a Space Gateway account (Codex's or a Claude profile's), the operator's own button only; a retry reuses the key. */
  redeemResetCredit: (c: Connection, accountId: string, idempotencyKey: string) =>
    call<CodexResetCreditRedemptionResponse>(c, `/api/admin/codex-reset-credits/${id(accountId)}/redemptions`, json('POST', { idempotencyKey })),
  /** Copilot's and Kimi Code's accounts, as the pane account menus read them (the web's cliAccountBalance). */
  cliBalance: (c: Connection, runtimeId: 'cli:copilot' | 'cli:kimi') => call<CliAccountBalance>(c, `/api/cli/runtimes/${id(runtimeId)}/account-balance`),
  /** The dock's Done: Nous's REQUEST_DONE notices, every page (old open or read ones still wait for Got it). */
  doneRequests: (c: Connection) => nousNotices(c, 'REQUEST_DONE'),
  deployTicket: (c: Connection, ticketId: string) => call<{ ticket: DeployQueueTicket }>(c, `/api/admin/deploy-queue/tickets/${id(ticketId)}`),

  paneBoard: (c: Connection) => call<{ board: NousPaneBoard }>(c, '/api/nous/pane-board'),
  refreshPaneBoard: (c: Connection) => call<{ started: boolean }>(c, '/api/nous/pane-board/refresh', json('POST', {})),
  answerPane: (c: Connection, paneId: string, text: string, target: NousPaneTarget) =>
    call<NousPaneBoardAnswerResult>(c, `/api/nous/pane-board/${id(paneId)}/answer`, json('POST', { text, target })),
  /** An Engineer lead's state (the web's engineerCopilotState); the row's line reads only each project's status. */
  engineerState: (c: Connection, paneId: string) => call<{ projects: Array<{ status: string }> }>(c, `/api/panes/${id(paneId)}/engineer-copilot/state`),

  /** Every Agent File, newest first (every page: the docks show every item since 31/10); `enough` stops after the first page it accepts. */
  agentFiles: async (c: Connection, enough?: (page: Artifact[]) => boolean) => {
    const files: Artifact[] = [];
    for (let page = 1; ; page += 1) {
      const result = await call<{ data: Artifact[]; pagination: { totalPages: number } }>(c, `/api/artifacts?collection=AGENT_FILES&pageSize=100&sortOrder=desc&page=${page}`);
      files.push(...result.data);
      if (page >= result.pagination.totalPages || enough?.(result.data)) break;
    }
    return files;
  },
  artifactText: async (c: Connection, artifactId: string) => {
    if (isChannel(c)) return new File(await fetchToCache(channelSource(c, `/api/artifacts/${id(artifactId)}/file`), `${artifactId}.txt`, 'text')).text();
    const response = await fetch(`${c.server}/api/artifacts/${id(artifactId)}/file`, { headers: { Cookie: cookieOf(c.token) }, credentials: 'omit' });
    if (response.status === 401) { sessionRefused(c.token); throw new ApiError(SESSION_ENDED, 401); }
    if (!response.ok) throw new ApiError(`SpaceApp answered ${response.status}.`, response.status);
    return response.text();
  },
  artifactSource: (c: Connection, artifactId: string) => isChannel(c) ? channelSource(c, `/api/artifacts/${id(artifactId)}/preview`) : ({ uri: `${c.server}/api/artifacts/${id(artifactId)}/preview`, headers: { Cookie: cookieOf(c.token) } }),
  /** An artifact's name and type (R23-3: what a Needs you card names is shown as an image, a video or a file). */
  artifactMeta: (c: Connection, artifactId: string) => call<{ artifact: { filename: string; mimeType: string; byteSize: number } }>(c, `/api/artifacts/${id(artifactId)}/metadata`),
  artifactFile: (c: Connection, artifactId: string) => isChannel(c) ? channelSource(c, `/api/artifacts/${id(artifactId)}/file`) : ({ uri: `${c.server}/api/artifacts/${id(artifactId)}/file`, headers: { Cookie: cookieOf(c.token) } }),
  /** The Requests tab: every message the operator sent Nous, newest first, with how far it got; `before` pages further back, `status` filters. */
  // `q`: any of its words, accents folded, over every request; the counts follow it (dock 8071d44597).
  requests: (c: Connection, before?: string, status?: NousOperatorRequest['status'], q?: string) =>
    // A SpaceApp from before the status filter answers no counts.
    call<{ requests: NousOperatorRequest[]; hasMore: boolean; counts?: Record<NousOperatorRequest['status'], number> }>(c, `/api/nous/requests${qs({ before, status, q })}`),
  /** The one «Εισερχόμενα» (v2 spec §10, Space 9f58cfaa9a): the open Θέματα on the first page, then closed ones by `cursor`; `q` searches all. */
  inbox: (c: Connection, query: { cursor?: string; q?: string } = {}) => call<InboxPage>(c, `/api/inbox${qs(query)}`),
  inboxThread: (c: Connection, threadId: string) => call<{ thread: InboxThreadView; events: InboxEvent[] }>(c, `/api/inbox/threads/${id(threadId)}`),
  /** The five verbs; an answer here closes the Θέμα everywhere. */
  inboxAct: (c: Connection, threadId: string, input: InboxActInput, sig?: string) =>
    call<InboxActResult>(c, `/api/inbox/threads/${id(threadId)}/act`, { ...json('POST', input), ...(sig ? { headers: { [SIG_HEADER]: sig } } : {}) }),
  inboxDoneAll: (c: Connection, ids: string[]) => call<InboxBadge & { done: string[]; skipped: string[] }>(c, '/api/inbox/done-all', json('POST', { ids })),
  /** Every open notification, of any source: Ενημερώσεις & ειδοποιήσεις counts the unread ones. */
  openNotices: (c: Connection) => call<{ notifications: SpaceNotification[] }>(c, '/api/notifications?status=OPEN&limit=200'),
  /** Every notification, newest first, a page at a time: Ενημερώσεις & ειδοποιήσεις lists them. */
  notices: (c: Connection, before?: string) => call<{ notifications: SpaceNotification[] }>(c, `/api/notifications?status=ALL&limit=50${before ? `&before=${id(before)}` : ''}`),
  /** «Ενημερώσεις & ειδοποιήσεις» → Mark all read (as on the web inbox). */
  readAllNotifications: (c: Connection) => call<unknown>(c, '/api/notifications/read-all', { method: 'POST' }),
  /** Every run of the scheduled tasks, newest first, paged by the oldest run's id (ADMIN only; plan clipboard:GA__W4qBxSPR). */
  taskRuns: (c: Connection, query: { before?: string; status?: TaskRunStatus; taskId?: string } = {}) => call<TaskRunListResponse>(c, `/api/tasks/runs${qs(query)}`),
  /** Settings → Operations (dock 122de4d701, docs/agents/server-operations.md): ADMIN only, 404 on installs without them. */
  serverOps: (c: Connection) => call<ServerOpsStatus>(c, '/api/admin/server-ops'),
  // Over the channel each POST carries the decide signature over its exact body; the bodiless ones send none (`{}` signs differently).
  runServerOp: (c: Connection, op: ServerOp, service?: ServerOpsService, sig?: string) =>
    call<{ status: string; message: string }>(c, `/api/admin/server-ops/${op}`, { ...(service ? json('POST', { service }) : { method: 'POST' }), ...(sig ? { headers: { [SIG_HEADER]: sig } } : {}) }),
  releases: (c: Connection) => call<ReleasesReport>(c, '/api/admin/releases'),
  promoteRelease: (c: Connection, sig?: string) => call<ReleaseActionResponse>(c, '/api/admin/releases/promote', { method: 'POST', ...(sig ? { headers: { [SIG_HEADER]: sig } } : {}) }),
  /** The Load tab: the share of the server's and the token pools' capacity in use, over a range (GET /api/nous/load). */
  load: (c: Connection, range: NousLoadRange) => call<NousLoad>(c, `/api/nous/load?range=${range}`),
  /** The Resources tab: the server's CPU, memory, swap and disks, and (ADMINs) its CLI sessions; both open to a paired phone (q-20261114-163804-86f1). */
  systemHealth: (c: Connection) => call<SystemHealthSnapshot>(c, '/api/system-health'),
  /** The Resources tab's linked SpaceApps: one row each, read through its link (nous_msg:766c70a6); 404 on a SpaceApp without it. */
  linkedLoads: (c: Connection) => call<unknown>(c, '/api/instance-links/load?range=1h'),
  /** Space Link's status for the header's "Under Nous" mark (Λ9): its `superior`, read by superiorOf. */
  linkStatus: (c: Connection) => call<unknown>(c, '/api/instance-links/status'),
  cliSessions: (c: Connection) => call<CliSessionStats>(c, '/api/admin/cli-sessions'),
  hostMemory: (c: Connection) => call<HostMemoryDetails>(c, '/api/admin/host-memory'),
  // SpaceApp 2026-11-27 (308598c451): Nous Cloud telemetry, ADMIN only; a paired phone's channel does not open it.
  nousCloud: (c: Connection) => call<NousCloudReport>(c, '/api/admin/nous-cloud?days=7'),
  /** The Media tab: one page of SpaceApp's Music library links (100 is the route's page maximum; the view reads every page). */
  musicLinks: (c: Connection, page: number) => call<UserLinkListResponse>(c, `/api/links?category=MUSIC_LIBRARY&page=${page}&pageSize=100`),
  /** Agent Files Nous shared to the app for a while (to approve them); removing one ends only the share. */
  sharedFiles: (c: Connection) => call<NousSharedFile[]>(c, '/api/nous/shared-files'),
  /** A change from the outbox (outbox.ts `changes`). */
  write: (c: Connection, write: OutboxWrite) => call<unknown>(c, write.path, write.body ? json(write.method, write.body) : { method: write.method }),
  removeShare: (c: Connection, shareId: string) => call<{ removed: true }>(c, `/api/nous/shared-files/${id(shareId)}`, { method: 'DELETE' }),
  /** The live stream's event types; returns its close. */
  events: (c: Connection, onEvent: (type: string) => void) => openEventStream(c, onEvent),
};
