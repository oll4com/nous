// Self-check: node src/lib/answer-play-logic.check.ts. Nous's space_media_play answer starts once, only while fresh.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { ANSWER_PLAY_FRESH_MS, answerToPlay } from './answer-play-logic.ts';

const at = Date.parse('2026-12-01T00:00:30+07:00');
const play = { url: 'https://www.youtube.com/watch?v=DDDDDDDDDDD', title: 'Astronomy to fall asleep to' };
const messages = [
  { id: 'nous_msg:1', kind: 'OPERATOR', createdAt: '2026-11-30T17:00:00.000Z', meta: {} },
  { id: 'nous_msg:2', kind: 'ANSWER', createdAt: '2026-11-30T17:00:20.000Z', meta: { play } },
  { id: 'nous_msg:3', kind: 'ANSWER', createdAt: '2026-11-30T17:00:25.000Z', meta: {} },
];
assert.deepEqual(answerToPlay(messages, null, at), { id: 'nous_msg:2', ...play }, 'the newest answer with a play order, past a later plain answer');
assert.equal(answerToPlay(messages, 'nous_msg:2', at), null, 'never twice');
assert.equal(answerToPlay(messages, null, Date.parse('2026-11-30T17:00:20.000Z') + ANSWER_PLAY_FRESH_MS + 1), null, 'an old answer in the history never starts');
assert.equal(answerToPlay(messages.slice(0, 1), null, at), null);
assert.equal(answerToPlay([{ ...messages[1]!, meta: { play: { title: 'x' } } }], null, at), null, 'no url, nothing');
assert.equal(answerToPlay(null, null, at), null);
console.log('answer-play-logic: ok');
