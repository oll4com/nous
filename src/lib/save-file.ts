import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { NousFileHash } from '../../modules/nous-file-hash';
import { downloadsMime } from './agent-files';

import { fetchToCache } from './mobile-link';

/**
 * The dock's Download: the file comes to the app's cache with the session cookie, then Android's share sheet lets the operator
 * save it (Files, Drive) or open it in another app. The cached copy goes with the app's cache.
 */
/** Android's "open with": the file comes to the cache with the session cookie, then an app that opens its type shows it. */
export async function openFile(source: { uri: string; headers: Record<string, string> }, filename: string, mimeType: string): Promise<void> {
  // A `channel:` source (a paired phone) comes over the channel; a URL with its cookie.
  await File.preview(new File(await fetchToCache(source, filename)), { mimeType });
}

/** A file still on the phone (picked or shared, not sent yet) in an app that opens its type. */
export async function openLocal(uri: string, mimeType: string): Promise<void> {
  await File.preview(new File(uri), { mimeType });
}

/** A text file still on the phone, for the preview. */
export const readLocalText = (uri: string): Promise<string> => new File(uri).text();

export async function saveFile(source: { uri: string; headers: Record<string, string> }, filename: string, mimeType: string,
  onProgress?: (share: number) => void): Promise<void> {
  const uri = await fetchToCache(source, filename, 'downloads', onProgress);
  if (!(await Sharing.isAvailableAsync())) throw new Error('This phone cannot share or save files.');
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: filename });
}

/** Shared's Save: the file goes to the phone's Downloads under its own name; the name it got there, or null where Android
 *  before 10 has no Downloads collection and the share sheet saves it instead. The cached copy goes at once (a .conf holds a key). */
export async function saveToDownloads(source: { uri: string; headers: Record<string, string> }, filename: string, mimeType: string,
  onProgress?: (share: number) => void): Promise<string | null> {
  if (!NousFileHash || Number(Platform.Version) < 29) { await saveFile(source, filename, mimeType, onProgress); return null; }
  const cached = new File(await fetchToCache(source, filename, 'downloads', onProgress));
  try { return await NousFileHash.saveToDownloads(cached.uri, filename, downloadsMime(filename, mimeType)); } finally { cached.delete(); }
}

/** Saves an image directly to the phone's gallery (Pictures/Nous on Android 10+); falls back to the share sheet otherwise. */
export async function saveToGallery(source: { uri: string; headers: Record<string, string> }, filename: string, mimeType: string,
  onProgress?: (share: number) => void): Promise<string | null> {
  if (!NousFileHash || Number(Platform.Version) < 29) { await saveFile(source, filename, mimeType, onProgress); return null; }
  const cached = new File(await fetchToCache(source, filename, 'downloads', onProgress));
  try { return await NousFileHash.saveToGallery(cached.uri, filename, mimeType); } finally { cached.delete(); }
}

/** Shares a local file still on the phone through the system share sheet. */
export async function shareLocal(uri: string, filename: string, mimeType: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('This phone cannot share or save files.');
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: filename });
}

/** Saves a local image (file://) directly to the phone's gallery; falls back to the share sheet otherwise. */
export async function saveLocalToGallery(uri: string, filename: string, mimeType: string): Promise<string | null> {
  if (!NousFileHash || Number(Platform.Version) < 29 || !uri.startsWith('file://')) { await shareLocal(uri, filename, mimeType); return null; }
  return NousFileHash.saveToGallery(uri, filename, mimeType);
}

/** A text file's contents, for Shared's Import into WireGuard; the cached copy goes at once (a .conf holds a private key). */
export async function readFileText(source: { uri: string; headers: Record<string, string> }, filename: string): Promise<string> {
  const cached = new File(await fetchToCache(source, filename));
  try { return await cached.text(); } finally { cached.delete(); }
}
