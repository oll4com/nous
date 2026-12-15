// Self-check: node src/lib/app-update.check.ts. Settings › Check for updates finds the newest Nous APK in Agent Files › Apps/Android.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { CHANNEL_PART_BYTES, holdsRelease, newestApk, readInRanges, versionCodeOf, withResume } from './app-update.ts';

assert.equal(versionCodeOf('0.2.4'), 204);
assert.equal(versionCodeOf('1.0.0'), 10_000);
assert.equal(versionCodeOf('0.100.0'), null, 'MINOR and PATCH stay under 100, as in bump-version.mjs');
assert.equal(versionCodeOf('0.2'), null);

const file = (id: string, name: string, folder: unknown = 'Apps/Android', deletedAt: string | null = null) =>
  ({ id, byteSize: 66_000_000, sha256: 'a'.repeat(64), deletedAt, metadata: { originalFilename: name, folder } });
const files = [
  file('artifact:old', 'Nous-Android-0.2.4.apk'),
  file('artifact:new', 'Nous-Android-0.10.0.apk'), // 0.10.0 is newer than 0.9.9: versionCode, not text order
  file('artifact:mid', 'Nous-Android-0.9.9.apk', '/apps/android/'),
  file('artifact:elsewhere', 'Nous-Android-9.0.0.apk', 'Downloads'),
  file('artifact:other-app', 'SpaceApp-Android-9.0.0.apk'),
  file('artifact:gone', 'Nous-Android-8.0.0.apk', 'Apps/Android', '2026-10-30T00:00:00.000Z'),
  file('artifact:nofolder', 'Nous-Android-7.0.0.apk', null),
];
assert.deepEqual(newestApk(files), { id: 'artifact:new', version: '0.10.0', versionCode: 1000, byteSize: 66_000_000, sha256: 'a'.repeat(64) });
assert.equal(newestApk(files.filter((entry) => entry.id !== 'artifact:new'))?.id, 'artifact:mid', 'the folder matches with slashes and any case');
assert.equal(newestApk([files[3]!, files[4]!, files[5]!]), null, 'only Nous APKs in Apps/Android that are not deleted');
// The update check stops paging at the first page with a release (19/11: 17 pages hid 0.6.2 from 0.6.1); a test build or a deleted APK does not stop it.
assert.equal(holdsRelease([files[3]!, files[1]!]), true);
assert.equal(holdsRelease([files[3]!, files[5]!, file('artifact:test', 'Nous-Android-9.9.9.apk', 'Apps/Android/Builds')]), false);

// The download resumes (here up to 3 times; the app 8) after a dropped connection, never after a server's 4xx answer (operator 6/11).
const drops = (fails: number, message = 'Software caused connection abort') => {
  const calls: string[] = [];
  const step = (kind: string) => async () => { calls.push(kind); if (calls.length <= fails) throw new Error(message); return 'file'; };
  return { calls, run: withResume(step('first'), step('resume'), 3, async () => {}) };
};
const twice = drops(2);
assert.equal(await twice.run, 'file');
assert.deepEqual(twice.calls, ['first', 'resume', 'resume']);
const always = drops(9);
await assert.rejects(always.run, /connection abort/);
assert.deepEqual(always.calls, ['first', 'resume', 'resume', 'resume'], 'the first try and 3 resumes, then the error');
const signedOut = drops(9, 'HTTP 401');
await assert.rejects(signedOut.run, /HTTP 401/);
assert.deepEqual(signedOut.calls, ['first'], 'a 4xx answer is not asked again');
console.log('app-update: ok');

// 13/11 (0.2.37: «SpaceApp answered 413» on the 69 MB APK in Shared): a file over 32 MiB comes over the phone channel in byte ranges
// under SpaceApp's single-answer limit, with progress, and resumes from the part already on disk.
{
  const LIMIT = 32 * 1024 * 1024;
  const file = new Uint8Array(40 * 1024 * 1024 + 123).map((_, index) => (index * 31 + 7) & 255);
  const server = async (range?: string) => {
    const match = /^bytes=(\d+)-(\d+)$/.exec(range ?? '');
    const start = match ? Number(match[1]) : 0;
    const end = match ? Math.min(file.length - 1, Number(match[2])) : file.length - 1;
    if (end - start + 1 > LIMIT) { const error = Object.assign(new Error('SpaceApp answered 413.'), { status: 413 }); throw error; }
    return match ? { status: 206, body: file.subarray(start, end + 1), contentRange: `bytes ${start}-${end}/${file.length}` } : { status: 200, body: file };
  };
  await assert.rejects(server(), { status: 413 }, 'one whole answer over 32 MiB is still refused (the guard stays)');
  assert.ok(CHANNEL_PART_BYTES <= LIMIT);
  const read = async (from: number) => {
    const disk = new Uint8Array(file.length);
    disk.set(file.subarray(0, from));
    const shares: number[] = [];
    await readInRanges(server, async (at, bytes) => { disk.set(bytes, at); }, from, (share) => shares.push(share));
    return { disk, shares };
  };
  const whole = await read(0);
  assert.deepEqual(whole.disk, file, 'the pieces reassemble the file byte for byte');
  assert.equal(whole.shares.length, 3, 'three 16 MiB pieces for 40 MiB');
  assert.ok(whole.shares.every((share, index) => index === 0 || share > whole.shares[index - 1]!) && whole.shares.at(-1) === 1, 'progress rises to 1');
  const resumed = await read(CHANNEL_PART_BYTES);
  assert.deepEqual(resumed.disk, file, 'a resume from the part on disk completes the file');
  assert.equal(resumed.shares.length, 2);
  // A refusal (4xx) is not asked again; a dropped connection is.
  let tries = 0;
  await assert.rejects(withResume(async () => { tries += 1; throw Object.assign(new Error('SpaceApp answered 413.'), { status: 413 }); },
    async () => { tries += 1; return 'never'; }, 3, async () => {}), { status: 413 });
  assert.equal(tries, 1);
}
