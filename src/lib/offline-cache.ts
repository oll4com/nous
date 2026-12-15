import type { NousAttachment, NousMessage } from './nous-types';

/** The newest messages kept readable without a connection (operator brief 2026-10-23: about 200). */
export const OFFLINE_LIMIT = 200;
const VERSION = 1;

export interface OfflineSnapshot { version: 1; savedAt: string; messages: NousMessage[]; attachments: Record<string, NousAttachment[]> }

/** The newest OFFLINE_LIMIT messages in time order, with only their own attachments' records (files stay on the server). */
export function snapshotOf(messages: NousMessage[], attachments: Record<string, NousAttachment[]>, now = new Date()): OfflineSnapshot {
  const kept = [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(-OFFLINE_LIMIT);
  const ids = new Set(kept.map((message) => message.id));
  return { version: VERSION, savedAt: now.toISOString(), messages: kept, attachments: Object.fromEntries(Object.entries(attachments).filter(([id]) => ids.has(id))) };
}

/** A stored snapshot, or null when it is missing, damaged or from another version. */
export function readSnapshot(text: string | null): OfflineSnapshot | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<OfflineSnapshot>;
    if (value.version !== VERSION || typeof value.savedAt !== 'string' || !Array.isArray(value.messages) || typeof value.attachments !== 'object' || !value.attachments) return null;
    return value.messages.every((message) => typeof message?.id === 'string' && typeof message.createdAt === 'string' && typeof message.content === 'string')
      ? (value as OfflineSnapshot) : null;
  } catch { return null; }
}
