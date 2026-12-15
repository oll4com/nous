// Self-check: node src/lib/offline-cache.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { OFFLINE_LIMIT, readSnapshot, snapshotOf } from './offline-cache.ts';

const message = (n: number) => ({ id: `nous_msg:m${String(n).padStart(4, '0')}`, turnId: null, kind: 'ANSWER' as const, status: 'DONE' as const, content: `#${n}`, meta: {}, createdAt: new Date(Date.UTC(2026, 9, 23, 0, 0, n)).toISOString() });
const all = Array.from({ length: 250 }, (_, n) => message(n)).reverse();
const files = { [all[0]!.id]: [{ id: 'nous_file:f1', kind: 'IMAGE' as const, filename: 'a.png', mimeType: 'image/png', byteSize: 1 }], [all[249]!.id]: [] };
const snap = snapshotOf(all, files, new Date('2026-10-23T12:00:00Z'));
assert.equal(snap.messages.length, OFFLINE_LIMIT);
assert.equal(snap.messages[0]!.content, '#50', 'keeps the newest, oldest first');
assert.equal(snap.messages.at(-1)!.content, '#249');
assert.deepEqual(Object.keys(snap.attachments), [all[0]!.id], 'only kept messages keep their attachment records');
assert.deepEqual(readSnapshot(JSON.stringify(snap)), snap);
assert.equal(readSnapshot(null), null);
assert.equal(readSnapshot('not json'), null);
assert.equal(readSnapshot(JSON.stringify({ ...snap, version: 2 })), null);
assert.equal(readSnapshot(JSON.stringify({ ...snap, messages: [{ id: 1 }] })), null);
assert.equal(snapshotOf([], {}).messages.length, 0);
console.log('offline-cache: ok');
