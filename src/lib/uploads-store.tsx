import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { ApiError } from './api';
import { messageOf } from './busy';
import { useForeground } from './foreground';
import { UPLOADS_FILE } from './keys';
import { localFiles } from './local-files';
import { useNous } from './nous-store';
import { retryable } from './outbox';
import { useSession } from './session';
import { drainUploads, readUploads, retryUpload, type UploadIo, type UploadItem } from './uploads';

export interface PickedFile { uri: string; name: string; mimeType: string; size: number | null; file?: globalThis.File }

interface Uploads {
  uploads: UploadItem[];
  /** Takes the files at once; each goes to SpaceApp in the background, also after the app was closed. */
  queueUploads(files: PickedFile[], room: { id: string; name: string }, folder: string | null): void;
  retryUpload(id: string): void;
  discardUpload(id: string): void;
}

const UploadsContext = createContext<Uploads | null>(null);
/** While a file waits (offline, SpaceApp away), the lane is tried again this often as long as the app is open. */
const RETRY_MS = 30_000;

/** The picked copy leaves the cache, which Android may empty under pressure, for the app's own files until it is in Agent Files. */
function keep(uri: string, id: string): string {
  if (Platform.OS === 'web') return uri;
  try {
    const folder = new Directory(Paths.document, 'uploads');
    if (!folder.exists) folder.create({ intermediates: true });
    const file = new File(uri);
    file.moveSync(new File(folder, id));
    return file.uri;
  } catch { return uri; }
}
const drop = (uri: string) => { if (Platform.OS === 'web') return; try { const file = new File(uri); if (file.exists) file.delete(); } catch { /* already gone */ } };

export function UploadsProvider({ children }: { children: ReactNode }) {
  const { conn, client } = useSession();
  const { offline, reloadAgentFiles } = useNous();
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const ref = useRef<UploadItem[]>([]);
  const space = useRef('');
  const read = useRef(false);
  // The web preview's picked files (no file system there).
  const blobs = useRef(new Map<string, globalThis.File>());
  const draining = useRef(false);
  const again = useRef(false);

  const store = useCallback(async (items: UploadItem[]) => {
    ref.current = items;
    setUploads(items);
    if (read.current) await localFiles.write(UPLOADS_FILE, JSON.stringify(items), space.current).catch(() => undefined);
  }, []);

  const flush = useCallback(() => {
    if (!conn || !read.current) return;
    if (draining.current) { again.current = true; return; }
    const at = space.current;
    const mine = () => space.current === at;
    const io: UploadIo = {
      items: () => (mine() ? ref.current : []),
      set: async (items) => { if (mine()) await store(items); },
      piece: async (item, offset, length) => {
        let bytes: Uint8Array;
        const blob = blobs.current.get(item.uri);
        if (blob) bytes = new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
        else {
          const handle = new File(item.uri).open();
          try { handle.offset = offset; bytes = await handle.readBytes(length); } finally { handle.close(); }
        }
        const answer = await client.uploadPiece(conn, item.roomId, { uploadId: item.id, offset, total: item.size, name: item.name, type: item.mimeType, folder: item.folder }, bytes);
        return { received: answer.received, ...(answer.artifact ? { artifactId: answer.artifact.id } : {}) };
      },
      finished: async (item) => { blobs.current.delete(item.uri); drop(item.uri); if (mine()) reloadAgentFiles(); },
      refusal: (err) => (retryable(err) ? null
        // A SpaceApp before the chunks route (or a room deleted since): Try again works once it is updated.
        : err instanceof ApiError && err.status === 404 ? 'This SpaceApp has no such room or does not take uploads from the phone yet; try again after it is updated.'
        : messageOf(err, 'SpaceApp refused this file.')),
    };
    draining.current = true;
    void (async () => {
      do { again.current = false; await drainUploads(io).catch(() => undefined); } while (again.current && mine());
      draining.current = false;
    })();
  }, [conn, client, store, reloadAgentFiles]);

  // What waited for this SpaceApp, also from before the app was closed.
  useEffect(() => {
    const here = localFiles.current();
    space.current = here;
    ref.current = [];
    read.current = false;
    setUploads([]);
    if (!conn) return;
    void localFiles.read(UPLOADS_FILE, here).catch(() => null).then((text) => {
      if (space.current !== here) return;
      const saved = readUploads(text);
      const known = new Set(saved.map((item) => item.id));
      read.current = true;
      void store([...saved, ...ref.current.filter((item) => !known.has(item.id))]).then(flush);
    });
  }, [conn, store, flush]);

  // Back online, back in the app, and every RETRY_MS while something waits.
  const waiting = uploads.some((item) => item.state === 'waiting');
  const active = useForeground();
  useEffect(() => { if (!offline) flush(); }, [offline, flush]);
  useEffect(() => { const sub = AppState.addEventListener('change', (next) => { if (next === 'active') flush(); }); return () => sub.remove(); }, [flush]);
  useEffect(() => { if (!waiting || !active) return; const timer = setInterval(flush, RETRY_MS); return () => clearInterval(timer); }, [waiting, active, flush]);

  const queueUploads = useCallback((files: PickedFile[], room: { id: string; name: string }, folder: string | null) => {
    const now = new Date().toISOString();
    const items: UploadItem[] = [];
    for (const picked of files) {
      // The picker may not know the size; the copy on the phone does.
      const id = `up_${Crypto.randomUUID().replace(/-/g, '')}`;
      const uri = keep(picked.uri, id);
      const size = picked.file?.size ?? picked.size ?? (Platform.OS === 'web' ? null : new File(uri).size);
      if (!size) continue;
      if (picked.file) blobs.current.set(uri, picked.file);
      items.push({ id, roomId: room.id, roomName: room.name, folder: folder?.trim() || null, name: picked.name, mimeType: picked.mimeType || 'application/octet-stream',
        size, uri, received: 0, createdAt: now, state: 'waiting', error: null });
    }
    void store([...ref.current, ...items]).then(flush);
  }, [store, flush]);
  const retry = useCallback((id: string) => { void store(retryUpload(ref.current, id)).then(flush); }, [store, flush]);
  const discard = useCallback((id: string) => {
    const gone = ref.current.find((item) => item.id === id);
    if (gone) { blobs.current.delete(gone.uri); drop(gone.uri); }
    void store(ref.current.filter((item) => item.id !== id));
  }, [store]);

  const value = useMemo(() => ({ uploads, queueUploads, retryUpload: retry, discardUpload: discard }), [uploads, queueUploads, retry, discard]);
  return <UploadsContext.Provider value={value}>{children}</UploadsContext.Provider>;
}

export function useUploads(): Uploads {
  const value = useContext(UploadsContext);
  if (!value) throw new Error('useUploads outside UploadsProvider');
  return value;
}
