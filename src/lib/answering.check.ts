// Self-check: node src/lib/answering.check.ts. The header's "Thinking…" and the emblem's loop last from the sent message to its answer.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { notStopped, withAnswering } from './answering.ts';

assert.equal(withAnswering({ status: 'IDLE' }, ['nous_msg:a'])?.status, 'THINKING', 'a sent message read before its turn shows as thinking');
assert.equal(withAnswering({ status: 'OFF' }, ['nous_msg:a'])?.status, 'THINKING', 'Off still answers the operator');
assert.equal(withAnswering({ status: 'IDLE' }, [])?.status, 'IDLE', 'answered: it stops');
assert.equal(withAnswering({ status: 'THINKING' }, [])?.status, 'THINKING', 'a running turn stays thinking');
for (const status of ['PAUSED_MODEL', 'WAITING_QUOTA', 'UNAVAILABLE']) assert.equal(withAnswering({ status }, ['nous_msg:a'])?.status, status, `${status} is not shown as thinking`);
assert.equal(withAnswering(null, ['nous_msg:a']), null);

// Stop (nous_msg:4e9fee56): the stopped message stays in SpaceApp's `waiting`, yet the header, emblem and Stop button go back at once.
const asked = { id: 'nous_msg:a', kind: 'OPERATOR', content: 'hi', createdAt: '2026-11-30T10:00:00.000Z' };
const stoppedLine = { id: 'nous_msg:s', kind: 'ERROR', content: 'Stopped.', createdAt: '2026-11-30T10:00:05.000Z' };
const thinkingAfter = (waiting: string[], messages: typeof asked[] | null, stopped: string[]) => withAnswering({ status: 'IDLE' }, notStopped(waiting, messages, new Set(stopped)))?.status;
assert.equal(thinkingAfter(['nous_msg:a'], [asked], ['nous_msg:a']), 'IDLE', 'pressing Stop here ends "Thinking…" before any read');
assert.equal(thinkingAfter(['nous_msg:a'], [asked, stoppedLine], []), 'IDLE', 'a "Stopped." line ends it after a restart or another screen\'s Stop');
assert.equal(withAnswering({ status: 'OFF' }, notStopped(['nous_msg:a'], [asked, stoppedLine], new Set()))?.status, 'OFF', 'Off returns to OFF after Stop');
assert.equal(thinkingAfter(['nous_msg:a'], [asked, { ...stoppedLine, content: 'This turn took too long and was stopped.' }], []), 'THINKING', 'only Stop, not a failed turn that retries');
const next = { id: 'nous_msg:b', kind: 'OPERATOR', content: 'again', createdAt: '2026-11-30T10:01:00.000Z' };
assert.equal(thinkingAfter(['nous_msg:a', 'nous_msg:b'], [asked, stoppedLine, next], ['nous_msg:a']), 'THINKING', 'a new message after Stop thinks again');
assert.deepEqual(notStopped(['nous_msg:a', 'nous_msg:b'], [asked, stoppedLine, next], new Set()), ['nous_msg:b']);
assert.deepEqual(notStopped(['nous_msg:a'], null, new Set()), ['nous_msg:a'], 'nothing read yet: still waiting');
console.log('answering.check: ok');
