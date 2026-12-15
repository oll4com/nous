import { Directory, DownloadTask, File, Paths, type DownloadProgress } from 'expo-file-system';

import { NousFileHash } from '../../modules/nous-file-hash';
import { withResume, type ApkRelease } from './app-update';
import { cookieOf, type Connection } from './http';
import { channelDownload, deviceIdOf, isChannel } from './mobile-link';

/**
 * The update: the APK streams from Agent Files with the app's session straight into a file, resuming after a dropped connection (Range)
 * up to 8 times over about 70 s, and from the part on disk when Update is tapped again; its SHA-256, read from the file in pieces, must
 * match SpaceApp's record; then Android's package installer opens on it (expo-file-system's FileProvider grants it the file). Signed with the same release key, it updates in place; the first time Android
 * asks to allow installs from Nous. The APK is never read into memory whole (operator 6/11: OutOfMemoryError at 72 MB).
 * A paired phone has no session cookie: it reads the APK over the channel in byte ranges, resuming from the part on disk (13/11: 413).
 */
const updatesFolder = () => new Directory(Paths.document, 'updates');
/** On start: the APK of the version now running is installed, so it goes (a newer one's part stays to resume); and 0.3.2's in the cache. */
export function clearInstalledApk(running: string) {
  for (const file of [new File(updatesFolder(), `Nous-Android-${running}.apk`), new Directory(Paths.cache, 'updates')]) {
    try { if (file.exists) file.delete(); } catch (error) { console.warn(`nous: ${file.uri} could not be cleared: ${String(error)}`); }
  }
}

export async function installApk(conn: Connection, release: ApkRelease, onProgress: (share: number) => void): Promise<void> {
  // Only this version's download stays (an APK is 60-70 MB); a part left by a lost connection continues on the next tap.
  // The app's files, not its cache: Android emptied the cache mid-download when storage ran low (0.3.2 emulator checks).
  const folder = updatesFolder();
  const file = new File(folder, `Nous-Android-${release.version}.apk`);
  if (folder.exists) for (const item of folder.list()) { if (item.uri !== file.uri) item.delete(); }
  else folder.create({ intermediates: true });
  const url = `${conn.server}/api/artifacts/${encodeURIComponent(release.id)}/file`;
  const headers = { Cookie: cookieOf(conn.token) };
  const progress = ({ bytesWritten, totalBytes }: DownloadProgress) => onProgress(Math.min(1, bytesWritten / (totalBytes > 0 ? totalBytes : release.byteSize)));
  const overChannel = async () => {
    const have = file.exists ? file.size : 0;
    if (have >= release.byteSize) return;
    if (!file.exists) file.create();
    await channelDownload(deviceIdOf(conn), `/api/artifacts/${encodeURIComponent(release.id)}/file`, file, have, onProgress);
  };
  const fetchRest = async () => {
    const have = file.exists ? file.size : 0;
    // Everything arrived before the drop: the hash below decides (and deletes a wrong file).
    if (have >= release.byteSize) return null;
    if (have === 0) return new DownloadTask(url, file, { headers, onProgress: progress }).downloadAsync();
    onProgress(have / release.byteSize);
    return DownloadTask.fromSavable({ url, fileUri: file.uri, isDirectory: false, headers, resumeData: String(have) }, { onProgress: progress }).resumeAsync();
  };
  if (isChannel(conn)) await withResume(overChannel, overChannel); else await withResume(fetchRest, fetchRest);
  if (!NousFileHash) throw new Error('This build cannot check the download (no SHA-256 module), so it was not installed.');
  if (await NousFileHash.sha256(file.uri) !== release.sha256) {
    file.delete();
    throw new Error('The download does not match the APK in Agent Files (SHA-256), so it was not installed. Try again.');
  }
  await File.preview(file, { mimeType: 'application/vnd.android.package-archive' });
}
