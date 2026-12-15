// Self-check: node src/lib/uploads.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { CHUNK_BYTES, drainUploads, progressOf, readUploads, retryUpload, type UploadItem } from './uploads.ts';
// @ts-ignore: Node needs the extension.
import { retryable } from './outbox.ts';

const file = (n: number, size: number): UploadItem => ({ id: `upload-000${n}`, roomId: 'room:1', roomName: 'Space', folder: n === 1 ? 'Videos' : null,
  name: `clip-${n}.mp4`, mimeType: 'video/mp4', size, uri: `file:///cache/clip-${n}.mp4`, received: 0, createdAt: `2026-11-13T09:00:0${n}.000Z`, state: 'waiting', error: null });
const fail = (status: number) => Object.assign(new Error(`status ${status}`), { status });

/** The phone's saved queue and a SpaceApp that appends a piece only at the size it holds, as the chunks route does. */
function world(start: UploadItem[]) {
  let saved = JSON.stringify(start);
  const parts = new Map<string, number>();
  const kept: string[] = [];
  const finished: string[] = [];
  const plan: Array<{ error: Error; stored?: boolean }> = [];
  const pieces: number[] = [];
  const io = {
    items: () => readUploads(saved),
    set: async (items: UploadItem[]) => { saved = JSON.stringify(items); },
    piece: async (item: UploadItem, offset: number, length: number) => {
      const next = plan.shift();
      if (next && !next.stored) throw next.error;
      pieces.push(length);
      assert.ok(length > 0 && length <= CHUNK_BYTES, 'a piece is never empty or larger than CHUNK_BYTES');
      const have = parts.get(item.id) ?? 0;
      if (offset === have) parts.set(item.id, have + length);
      const now = parts.get(item.id)!;
      // `stored`: SpaceApp appended the piece but its answer never reached the phone.
      if (next) throw next.error;
      if (now === item.size && !kept.includes(item.id)) kept.push(item.id);
      return now === item.size ? { received: now, artifactId: `artifact:${item.id}` } : { received: now };
    },
    finished: async (item: UploadItem, artifactId: string | null) => { finished.push(`${item.id}=${artifactId}`); },
    refusal: (error: unknown) => (retryable(error) ? null : (error as Error).message),
  };
  return { io, plan, parts, kept, finished, pieces, saved: () => readUploads(saved) };
}

// Saved and read back after an app kill; junk is an empty queue.
assert.deepEqual(readUploads(JSON.stringify([file(1, 10)])), [file(1, 10)]);
assert.deepEqual(readUploads('{'), []);
assert.deepEqual(readUploads(JSON.stringify([{ id: 'x' }, file(2, 5)])), [file(2, 5)]);

// A large video goes in CHUNK_BYTES pieces, every byte once, and lands as one Agent File; then the next file goes.
{
  const big = 2 * CHUNK_BYTES + 123;
  const w = world([file(1, big), file(2, 10)]);
  await drainUploads(w.io);
  assert.deepEqual(w.pieces, [CHUNK_BYTES, CHUNK_BYTES, 123, 10]);
  assert.deepEqual(w.kept, ['upload-0001', 'upload-0002']);
  assert.deepEqual(w.finished, ['upload-0001=artifact:upload-0001', 'upload-0002=artifact:upload-0002']);
  assert.deepEqual(w.saved(), []);
}

// Offline mid-file: the lane stops with the confirmed bytes saved; back online it resumes there, not from 0.
{
  const w = world([file(1, 3 * CHUNK_BYTES)]);
  const io = { ...w.io, piece: async (item: UploadItem, offset: number, length: number) => {
    if (w.pieces.length === 1) throw fail(0);
    return w.io.piece(item, offset, length);
  } };
  await drainUploads(io);
  assert.equal(w.saved()[0]!.received, CHUNK_BYTES);
  assert.equal(progressOf(w.saved()[0]!), 1 / 3);
  await drainUploads(w.io);
  assert.deepEqual(w.pieces, [CHUNK_BYTES, CHUNK_BYTES, CHUNK_BYTES]);
  assert.deepEqual(w.kept, ['upload-0001']);
}

// A piece SpaceApp stored whose answer was lost: the retry sends it again, SpaceApp ignores the copy and answers its size.
{
  const w = world([file(1, CHUNK_BYTES + 5)]);
  w.plan.push({ error: fail(0), stored: true });
  await drainUploads(w.io);
  assert.equal(w.saved()[0]!.received, 0, 'the phone never heard the answer');
  await drainUploads(w.io);
  assert.equal(w.parts.get('upload-0001'), CHUNK_BYTES + 5, 'no byte appended twice');
  assert.deepEqual(w.kept, ['upload-0001']);
}

// SpaceApp refuses one (a 4xx): it waits as failed with the reason, the next file still goes; a tap retries it from where it was.
{
  const w = world([file(1, 10), file(2, 10)]);
  w.plan.push({ error: fail(413) });
  await drainUploads(w.io);
  assert.deepEqual(w.saved().map((item) => [item.id, item.state, item.error]), [['upload-0001', 'failed', 'status 413']]);
  assert.deepEqual(w.kept, ['upload-0002']);
  await w.io.set(retryUpload(w.saved(), 'upload-0001'));
  await drainUploads(w.io);
  assert.deepEqual(w.kept, ['upload-0002', 'upload-0001']);
}

// Discarded while a piece was on its way: it never comes back into the queue.
{
  const w = world([file(1, 3 * CHUNK_BYTES)]);
  const io = { ...w.io, piece: async (item: UploadItem, offset: number, length: number) => {
    const answer = await w.io.piece(item, offset, length);
    await w.io.set([]);
    return answer;
  } };
  await drainUploads(io);
  assert.deepEqual(w.saved(), []);
  assert.deepEqual(w.pieces.length, 1);
}

console.log('uploads: ok');
