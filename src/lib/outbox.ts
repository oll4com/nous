// The phone's outbox (operator nous_msg:acccb43f): Send always takes the message at once; it waits here, on the phone, until SpaceApp
// takes it. Each message carries its clientId, and SpaceApp answers a retry of one it already stored with that message, never a second one.

import type { NousMessage, NousState, SpaceNotification } from './nous-types';

// shortcut: picked and shared files wait where the pickers put them (the app's cache, which survives a kill); if Android clears the cache
// first, that message fails with its reason and its words stay. Copy them into app storage if that ever happens.

/** A file of a waiting message: on the phone (`uri`) until it is uploaded, then its SpaceApp id, so a retry never uploads it twice. */
export interface OutboxFile { name: string; mimeType: string; size: number | null; uri: string; attachmentId: string | null }
/**
 * A change SpaceApp keeps (a setting, Away, Got it, read, a removed share; nous_msg:b6803eac): the screen shows it at once and it waits here
 * like a message. A newer one with the same `key` replaces it, so fast taps end on the last one.
 */
export interface OutboxWrite { key: string; method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; body?: Record<string, unknown> }
export interface OutboxItem {
  clientId: string; content: string; files: OutboxFile[]; createdAt: string;
  /** `failed`: SpaceApp refused it (not the network); it waits for the operator's tap to retry. */
  state: 'waiting' | 'failed'; error: string | null;
  /** A change instead of a message (its content is empty, it has no files). */
  write?: OutboxWrite;
  /** Reply (nous_msg:b1e70172): the message this one answers. */
  quoteId?: string;
}

export interface OutboxIo {
  items(): OutboxItem[];
  /** Shows and saves the queue. */
  set(items: OutboxItem[]): Promise<void>;
  upload(file: OutboxFile): Promise<string>;
  send(item: OutboxItem, attachmentIds: string[]): Promise<void>;
  /** The reason SpaceApp refused it for good, or null when it is the network (or the session, or SpaceApp busy) and it is tried again later. */
  refusal(error: unknown): string | null;
}

/** Network, signed out, timed out, too many requests, SpaceApp's own failure: tried again. Another 4xx (or a file gone from the phone) is not. */
export const retryable = (error: unknown) => {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500);
};

/** What was saved: anything unreadable is an empty queue, a malformed entry is dropped. */
export function readOutbox(text: string | null): OutboxItem[] {
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed.filter((item): item is OutboxItem => typeof item?.clientId === 'string' && typeof item.content === 'string' && Array.isArray(item.files)
      && (item.write === undefined || (typeof item.write?.key === 'string' && typeof item.write.path === 'string' && item.write.path.startsWith('/api/')))) : [];
  } catch { return []; }
}

/** Last write wins: one with the same key, waiting, refused or on its way, leaves; the new one goes after everything queued before it. */
export const enqueueWrite = (items: OutboxItem[], item: OutboxItem): OutboxItem[] => [...items.filter((entry) => entry.write?.key !== item.write?.key), item];

const at = (id: string) => encodeURIComponent(id);
/** Every change the app queues; the key's kind (before the colon) says what it changes on the screen. */
export const changes = {
  nousSettings: (patch: Partial<NousState['settings']>): OutboxWrite => ({ key: `nous-settings:${Object.keys(patch).sort().join(',')}`, method: 'PATCH', path: '/api/nous/settings', body: patch }),
  away: (away: boolean): OutboxWrite => ({ key: 'away', method: 'POST', path: '/api/nous/away', body: { away } }),
  historyDays: (periodDays: number): OutboxWrite => ({ key: 'user-settings:history', method: 'PATCH', path: '/api/user-settings', body: { history: { periodDays } } }),
  ack: (id: string): OutboxWrite => ({ key: `ack:${id}`, method: 'POST', path: `/api/notifications/${at(id)}/ack` }),
  read: (id: string): OutboxWrite => ({ key: `read:${id}`, method: 'POST', path: `/api/notifications/${at(id)}/read` }),
  unshare: (id: string): OutboxWrite => ({ key: `unshare:${id}`, method: 'DELETE', path: `/api/nous/shared-files/${at(id)}` }),
  // Messenger-style reaction on a Nous answer (operator nous_msg:b1e70172); null removes it. A later tap on the same message replaces a waiting one.
  react: (id: string, emoji: string | null): OutboxWrite => ({ key: `react:${id}`, method: 'PUT', path: `/api/nous/messages/${at(id)}/reaction`, body: { emoji } }),
};
export const kindOf = (write: OutboxWrite) => write.key.split(':')[0]!;
/** A Got it, read or removal of something already gone did what it wanted. */
export const goneIsDone = (write: OutboxWrite) => ['ack', 'read', 'unshare', 'react'].includes(kindOf(write));

/** What the screen lays over SpaceApp's answers: the changes SpaceApp took since its last read, then those still waiting (a refused one is not). */
export const unconfirmed = (sent: OutboxItem[], items: OutboxItem[]) => [...sent, ...items.filter((item) => item.write && item.state === 'waiting')];
/** Nous's state as SpaceApp sent it with the settings and Away changes it has not confirmed laid over it, oldest first. */
export const withWrites = (state: NousState, writes: OutboxItem[]): NousState => writes.reduce((next, { write, createdAt }) => (
  write?.path === '/api/nous/settings' ? { ...next, settings: { ...next.settings, ...(write.body as Partial<NousState['settings']>) } }
  // Away from the switch starts with no grant (SpaceApp's fromSettings); its id and words come with the next read.
  : write?.path === '/api/nous/away' ? { ...next, away: write.body?.away ? next.away ?? { id: '', startedAt: createdAt, until: null, reason: '', mandate: '', grant: [] } : null }
  : next), state);
/** The ids the not yet confirmed changes of one kind are about. */
/** The messages with the reactions SpaceApp has not confirmed laid over them (meta.reaction, as SpaceApp stores it). */
export const withReactions = (list: NousMessage[] | null, writes: OutboxItem[]): NousMessage[] | null => {
  const mine = new Map(writes.flatMap(({ write, createdAt }) => write && kindOf(write) === 'react' ? [[write.key.slice(6), { emoji: write.body?.emoji as string | null, at: createdAt }] as const] : []));
  if (!list || !mine.size) return list;
  return list.map((message) => {
    const reaction = mine.get(message.id);
    if (!reaction) return message;
    const { reaction: _old, ...meta } = message.meta;
    return { ...message, meta: reaction.emoji ? { ...meta, reaction: { emoji: reaction.emoji, at: reaction.at } } : meta };
  });
};
export const idsOf = (writes: OutboxItem[], kind: 'ack' | 'read' | 'unshare') =>
  new Set(writes.flatMap(({ write }) => (write && kindOf(write) === kind ? [write.key.slice(kind.length + 1)] : [])));
export const withoutAcked = (list: SpaceNotification[] | null, writes: OutboxItem[]) => { const gone = idsOf(writes, 'ack'); return list && list.filter((item) => !gone.has(item.id)); };
export const withRead = (list: SpaceNotification[] | null, writes: OutboxItem[]) => {
  const read = idsOf(writes, 'read');
  return list && list.map((item) => (read.has(item.id) && item.status === 'OPEN' ? { ...item, status: 'READ' as const } : item));
};

/** The history with the phone's own taps on it: «Ελήφθη» archives (ACKED), Read marks read; nothing leaves the list. */
export const withSeen = (list: SpaceNotification[] | null, writes: OutboxItem[]) => {
  const acked = idsOf(writes, 'ack');
  return withRead(list, writes)?.map((item) => (acked.has(item.id) ? { ...item, status: 'ACKED' as const } : item)) ?? null;
};

const replace = (items: OutboxItem[], next: OutboxItem) => items.map((item) => (item.clientId === next.clientId ? next : item));

/** Back in the queue after the tap; its files upload again (an upload SpaceApp refused may be the reason). */
export const retry = (items: OutboxItem[], clientId: string): OutboxItem[] =>
  items.map((item) => (item.clientId === clientId ? { ...item, state: 'waiting', error: null, files: item.files.map((file) => ({ ...file, attachmentId: null })) } : item));

/**
 * Sends the waiting messages oldest first. One the network holds stops the drain, so the later ones never overtake it; one SpaceApp
 * refuses is marked failed and the next one goes.
 */
export async function drain(io: OutboxIo): Promise<void> {
  for (;;) {
    let item = io.items().find((entry) => entry.state === 'waiting');
    if (!item) return;
    try {
      for (const [index, file] of item.files.entries()) {
        if (file.attachmentId) continue;
        const attachmentId = await io.upload(file);
        item = { ...item, files: item.files.map((entry, at) => (at === index ? { ...entry, attachmentId } : entry)) };
        await io.set(replace(io.items(), item));
      }
      await io.send(item, item.files.flatMap((file) => (file.attachmentId ? [file.attachmentId] : [])));
      const sent = item.clientId;
      await io.set(io.items().filter((entry) => entry.clientId !== sent));
    } catch (error) {
      const refused = io.refusal(error);
      if (refused === null) return;
      await io.set(replace(io.items(), { ...item, state: 'failed', error: refused }));
    }
  }
}
