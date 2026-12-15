// Agent Files uploads from the Files tab (operator nous_msg:0093b06f, 13/11): Upload takes the files at once; each one waits here, on the
// phone, and goes to SpaceApp in pieces (POST /api/rooms/:id/agent-files/chunks) in its own lane, so a long video never holds a message back.
// A piece SpaceApp already has is answered with what it has, so a resume after an app kill or a lost answer picks up where it stopped.
// No imports but types, so uploads.check.ts runs it in Node.

/** Technical bound: the bytes of one piece held in memory at once (the phone channel takes up to 25 MiB a request, SpaceApp 16 MiB a
 *  piece); a file of any size is just more pieces. */
export const CHUNK_BYTES = 4 * 1024 * 1024;

export interface UploadItem {
  /** Also SpaceApp's uploadId: the same file keeps it across retries, so SpaceApp appends to the same part. */
  id: string;
  roomId: string; roomName: string; folder: string | null;
  name: string; mimeType: string; size: number;
  /** The picked file's copy in the app's cache (expo-document-picker copyToCacheDirectory). */
  uri: string;
  /** Bytes SpaceApp confirmed. */
  received: number;
  createdAt: string;
  state: 'waiting' | 'failed'; error: string | null;
}

export interface UploadIo {
  items(): UploadItem[];
  set(items: UploadItem[]): Promise<void>;
  /** Sends `length` bytes from `offset`; SpaceApp answers the bytes it holds and, after the last piece, the new Agent File's id. */
  piece(item: UploadItem, offset: number, length: number): Promise<{ received: number; artifactId?: string }>;
  /** The file is in Agent Files (or the operator dropped it): its cache copy can go. */
  finished(item: UploadItem, artifactId: string | null): Promise<void>;
  refusal(error: unknown): string | null;
}

export function readUploads(text: string | null): UploadItem[] {
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? parsed.filter((item): item is UploadItem => typeof item?.id === 'string' && typeof item.roomId === 'string'
      && typeof item.uri === 'string' && Number.isInteger(item.size) && item.size > 0 && Number.isInteger(item.received)) : [];
  } catch { return []; }
}

const replace = (items: UploadItem[], next: UploadItem) => items.map((item) => (item.id === next.id ? next : item));

export const retryUpload = (items: UploadItem[], id: string): UploadItem[] =>
  items.map((item) => (item.id === id ? { ...item, state: 'waiting', error: null } : item));

/** 0..1 for the progress bar. */
export const progressOf = (item: UploadItem) => Math.min(1, item.received / item.size);

/** Oldest first; the network stops the lane (tried again on the next flush), a refusal marks that file failed and the next one goes. */
export async function drainUploads(io: UploadIo): Promise<void> {
  for (;;) {
    let item = io.items().find((entry) => entry.state === 'waiting');
    if (!item) return;
    try {
      for (;;) {
        const answer = await io.piece(item, item.received, Math.min(CHUNK_BYTES, item.size - item.received));
        if (answer.artifactId) {
          const done = item.id;
          await io.set(io.items().filter((entry) => entry.id !== done));
          await io.finished(item, answer.artifactId);
          break;
        }
        // SpaceApp's count wins: behind it, it already has the piece; ahead of it (a part swept or lost), the file goes again from there.
        if (answer.received >= item.size) throw Object.assign(new Error('SpaceApp has the whole file but did not keep it.'), { status: 409 });
        // Dropped while a piece was on its way: stop without bringing it back.
        if (!io.items().some((entry) => entry.id === item!.id)) break;
        item = { ...item, received: answer.received };
        await io.set(replace(io.items(), item));
      }
    } catch (error) {
      const refused = io.refusal(error);
      if (refused === null) return;
      if (io.items().some((entry) => entry.id === item!.id)) await io.set(replace(io.items(), { ...item, state: 'failed', error: refused }));
    }
  }
}
