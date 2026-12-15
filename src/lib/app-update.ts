// Which Nous APK is newest, apart from the download so app-update.check.ts runs it in Node. No imports; the download's retry rule too.

/** Every Nous APK is kept in Agent Files › Apps/Android as Nous-Android-X.Y.Z.apk (the operator's rule). */
export const APK_FOLDER = 'Apps/Android';
const APK_NAME = /^Nous-Android-(\d+)\.(\d+)\.(\d+)\.apk$/i;

/** scripts/bump-version.mjs: versionCode = MAJOR * 10000 + MINOR * 100 + PATCH. */
export const versionCodeOf = (version: string): number | null => {
  const parts = version.split('.').map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part) || part < 0) || parts[1]! > 99 || parts[2]! > 99) return null;
  return parts[0]! * 10_000 + parts[1]! * 100 + parts[2]!;
};

export interface ApkRelease { id: string; version: string; versionCode: number; byteSize: number; sha256: string }
interface AgentFile { id: string; byteSize: number; sha256: string; deletedAt: string | null; metadata: Record<string, unknown> }

/** The newest Nous APK among the Agent Files (any page order); null when Apps/Android holds none. */
export function newestApk(files: readonly AgentFile[]): ApkRelease | null {
  let newest: ApkRelease | null = null;
  for (const file of files) {
    const folder = typeof file.metadata.folder === 'string' ? file.metadata.folder.trim().replace(/^\/+|\/+$/g, '') : '';
    const name = typeof file.metadata.originalFilename === 'string' ? file.metadata.originalFilename.trim() : '';
    const match = APK_NAME.exec(name);
    if (file.deletedAt || folder.toLowerCase() !== APK_FOLDER.toLowerCase() || !match) continue;
    const version = `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}`;
    const versionCode = versionCodeOf(version);
    if (versionCode !== null && (!newest || versionCode > newest.versionCode)) newest = { id: file.id, version, versionCode, byteSize: file.byteSize, sha256: file.sha256 };
  }
  return newest;
}

/** Agent Files come newest first, so the first page holding a Nous APK holds the newest release: one read instead of every page (17 on 19/11,
 * about 25 s, so 0.6.1's banner and check missed 0.6.2).
 * shortcut: an older APK filed again after a newer one would hide the newer one on a later page; read every page if releases are ever re-filed. */
export const holdsRelease = (page: readonly AgentFile[]): boolean => newestApk(page) !== null;

/** Resumes after a dropped connection (operator 6/11: «Software caused connection abort» stopped 0.2.15 → 0.2.17 three times);
 * 8 resumes with growing pauses (2 s, 4 s … 16 s) ride out about 70 s without network. */
export const DOWNLOAD_RETRIES = 8;
/** An answer the server gave (HTTP 4xx: signed out, gone) does not change by asking again; a dropped connection may. */
const retryable = (error: unknown) => {
  const status = (error as { status?: number } | null)?.status ?? 0; // an ApiError over the phone channel
  return !(status >= 400 && status < 500) && !/\bHTTP 4\d\d\b/.test(error instanceof Error ? error.message : String(error));
};

/** `first()`, then after each failure `resume()` from what is already on disk, up to `retries` times with a growing pause; the last failure is thrown. */
export async function withResume<T>(first: () => Promise<T>, resume: () => Promise<T>, retries = DOWNLOAD_RETRIES,
  pause = (attempt: number) => new Promise<void>((done) => setTimeout(done, 2_000 * attempt))): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await (attempt === 0 ? first() : resume());
    } catch (error) {
      if (attempt >= retries || !retryable(error)) throw error;
      await pause(attempt + 1);
    }
  }
}

/** One ranged read over the phone channel: technical, well under SpaceApp's 32 MiB single-answer limit and the channel's 64 MiB. */
export const CHANNEL_PART_BYTES = 16 * 1024 * 1024;
interface RangedAnswer { status: number; body: Uint8Array; contentRange?: string | null }
/** A file over the phone channel in byte ranges from `from` (a part already on disk resumes), each piece written at its offset, so a
 * 70 MB APK or a long video never sits whole in memory (13/11: one whole GET of the 0.2.38 APK got 413). `read` throws on a refusal. */
export async function readInRanges(read: (range: string) => Promise<RangedAnswer>, write: (at: number, bytes: Uint8Array) => Promise<void>,
  from = 0, onProgress?: (share: number) => void): Promise<void> {
  for (let at = from; ;) {
    const answer = await read(`bytes=${at}-${at + CHANNEL_PART_BYTES - 1}`);
    // A 200 is the whole file (a server that ignores the range).
    if (answer.status !== 206) { await write(0, answer.body); onProgress?.(1); return; }
    await write(at, answer.body);
    at += answer.body.length;
    const total = Number(/\/(\d+)$/.exec(answer.contentRange ?? '')?.[1]);
    if (!answer.body.length || !Number.isFinite(total) || at >= total) { onProgress?.(1); return; }
    onProgress?.(at / total);
  }
}
