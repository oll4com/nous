// Self-check: node src/lib/history-logic.check.ts. Operator 31/10: the up arrow showed only his last message; questions must never be lost.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { mergeMessages, mineStep, olderTarget, searchHits, searchStep } from './history-logic.ts';

const tops = [100, 400, 900, 1500];
// Three presses from the end: three different messages, newest first. The jump's own scroll may leave the list at its end (the bug
// reset the count there); only a scroll by hand starts over.
let last: number | null = null;
const seen: Array<number | 'OLDER'> = [];
for (let press = 0; press < 3; press += 1) {
  const step = mineStep(tops, { y: 2000, atEnd: true }, last, false);
  seen.push(step);
  last = step === 'OLDER' ? null : step;
}
assert.deepEqual(seen, [3, 2, 1]);
assert.equal(new Set(seen).size, 3, '3 presses = 3 different messages');
assert.equal(mineStep(tops, { y: 0, atEnd: false }, 1, false), 0, 'then the oldest loaded');
assert.equal(mineStep(tops, { y: 0, atEnd: false }, 0, false), 3, 'after the oldest the newest again');
assert.equal(mineStep(tops, { y: 0, atEnd: false }, 0, true), 'OLDER', 'older ones on the server load first');
assert.equal(mineStep(tops, { y: 1000, atEnd: false }, null, false), 2, 'scrolled by hand: the nearest above the view');
assert.equal(mineStep(tops, { y: 50, atEnd: false }, null, false), 3);
assert.equal(mineStep([], { y: 0, atEnd: true }, null, false), -1);
assert.equal(mineStep([], { y: 0, atEnd: true }, null, true), 'OLDER', 'a window of answers only: the questions are further back');

const index = [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }];
assert.equal(olderTarget(index, 'q3'), 'q2');
assert.equal(olderTarget(index, 'q1'), 'q4', 'past the oldest the newest');
assert.equal(olderTarget(index, undefined), 'q4');
assert.equal(olderTarget([], 'q1'), null);

const row = (id: string, at: number) => ({ id, createdAt: new Date(at * 1000).toISOString(), v: 'old' });
const latest = [row('c', 3), row('d', 4)];
assert.deepEqual(mergeMessages(latest, [{ ...row('d', 4), v: 'new' }, row('e', 5)]).map((m) => `${m.id}${m.v === 'new' ? '*' : ''}`), ['c', 'd*', 'e'], 'the page copy wins, nothing twice');
assert.deepEqual(mergeMessages(latest, [row('a', 1), row('b', 2)], true).map((m) => m.id), ['a', 'b', 'c', 'd'], 'an older page goes first');
assert.deepEqual(mergeMessages(null, [row('x', 1)]).map((m) => m.id), ['x']);

// A `since` poll (16/11: the whole page was 2.8 MB every 3 s): nothing new keeps the same array, a changed row replaces its copy in place.
const held = [{ id: 'a', createdAt: '2026-11-16T10:00:00.000Z', v: 1 }, { id: 'b', createdAt: '2026-11-16T10:01:00.000Z', v: 1 }];
assert.equal(mergeMessages(held, []), held, 'an empty delta keeps the array (no re-render)');
assert.deepEqual(mergeMessages(held, [{ id: 'b', createdAt: '2026-11-16T10:01:00.000Z', v: 2 }]).map((m) => `${m.id}${m.v}`), ['a1', 'b2']);
assert.deepEqual(mergeMessages(null, []), [], 'the first read with nothing yet is an empty list');

// Conversation search (nous_msg:c591996d): every word, case- and accent-free (Greek final sigma too), newest first; empty query finds nothing.
const said = [{ id: 'a', text: 'Το Δελτίο της Δευτέρας' }, { id: 'b', text: 'step: read DELTIO.md' }, { id: 'c', text: 'δελτίο τύπου, Τρίτη' }, { id: 'd', text: 'nothing' }];
const textOf = (message: { text: string }) => message.text;
assert.deepEqual(searchHits(said, 'δελτιο', textOf), ['c', 'a']);
assert.deepEqual(searchHits(said, '  ΔΕΛΤΊΟ   τυπου ', textOf), ['c'], 'every word, accents and case ignored');
assert.deepEqual(searchHits(said, 'δευτερας', textOf), ['a']);
assert.deepEqual(searchHits([{ id: 'e', text: 'τους λόγους' }], 'λογουσ', textOf), ['e'], 'final sigma');
assert.deepEqual(searchHits(said, 'deltio', textOf), ['b']);
assert.deepEqual(searchHits(said, '   ', textOf), []);
// Older from the newest, then the server's older pages, then the newest again; newer from the newest wraps to the oldest loaded.
assert.equal(searchStep(3, -1, 1, false), 0, 'a new query starts at the newest');
assert.equal(searchStep(0, -1, 1, true), 'OLDER', 'nothing loaded matches: page back');
assert.equal(searchStep(3, 0, 1, true), 1);
assert.equal(searchStep(3, 2, 1, true), 'OLDER');
assert.equal(searchStep(3, 2, 1, false), 0);
assert.equal(searchStep(3, 0, -1, true), 2);
assert.equal(searchStep(3, 2, -1, false), 1);
assert.equal(searchStep(0, -1, 1, false), 0, 'nothing anywhere: the caller finds no hit at 0');
console.log('history-logic: ok');
