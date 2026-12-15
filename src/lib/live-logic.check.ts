// Self-check: node src/lib/live-logic.check.ts. Nous Live's states, spoken sentences and session summary (plan clipboard:f5TgJ4IIJF1m).
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { bestVoice, handoffAnswer, liveRun, liveSessionOf, liveStep, micOpen, sentences, type LiveEvent, type LiveState } from './live-logic.ts';

const run = (events: LiveEvent[], from: LiveState = 'idle') => events.reduce(liveStep, from);
// A whole turn, then barge-in by tap while Nous speaks.
assert.equal(run(['open', 'granted', 'opened', 'heard', 'answered']), 'speaking');
assert.equal(run(['open', 'granted', 'opened', 'heard', 'answered', 'tap']), 'listening');
assert.equal(run(['open', 'granted', 'opened', 'heard', 'answered', 'spoken']), 'listening');
// A handoff waits for Nous, then reads its answer.
assert.equal(run(['open', 'granted', 'opened', 'heard', 'handedOff']), 'working');
assert.equal(run(['open', 'granted', 'opened', 'heard', 'handedOff', 'answered', 'spoken']), 'listening');
// An error never leaves by itself: only the operator's "Again" (open) does.
for (const event of ['opened', 'heard', 'answered', 'spoken', 'tap', 'resume', 'unmute'] as const) assert.equal(liveStep('error', event), 'error');
assert.equal(liveStep('error', 'open'), 'permission');
// The microphone prompt backgrounds the app: Live keeps waiting for the grant, then listens without a tap (0.6.0 opened «Paused»).
assert.equal(run(['open', 'background', 'granted', 'opened']), 'listening');
for (const event of ['opened', 'heard', 'tap', 'resume', 'background'] as const) assert.equal(liveStep('permission', event), 'permission');
assert.equal(run(['open', 'fail']), 'error');
// After the grant a real trip to the background still pauses.
assert.equal(run(['open', 'granted', 'background', 'opened']), 'paused');
// Background pauses; only resume (the operator's tap) reopens the mic.
assert.equal(run(['open', 'granted', 'opened', 'background']), 'paused');
assert.equal(run(['open', 'granted', 'opened', 'heard', 'answered', 'background']), 'paused');
for (const event of ['opened', 'heard', 'answered', 'spoken', 'tap'] as const) assert.equal(liveStep('paused', event), 'paused');
assert.equal(liveStep('paused', 'resume'), 'listening');
assert.equal(liveStep('idle', 'background'), 'idle');
// Mute closes the mic and keeps the session; close always ends it.
assert.equal(run(['open', 'granted', 'opened', 'mute']), 'paused');
assert.equal(micOpen('paused'), false);
assert.equal(micOpen('listening'), true);
assert.equal(micOpen('speaking'), false);
assert.equal(liveStep('working', 'close'), 'idle');
assert.equal(liveStep('idle', 'fail'), 'idle');

assert.deepEqual(sentences('Two panes work. **One** waits!\nAsk me; or not… `x`'), ['Two panes work.', 'One waits!', 'Ask me;', 'or not…', 'x']);
assert.deepEqual(sentences('Τι ώρα είναι; Είναι 3.'), ['Τι ώρα είναι;', 'Είναι 3.']);
assert.deepEqual(sentences('See [the plan](https://x/y).'), ['See the plan.']);
assert.deepEqual(sentences('  '), []);

const line = (id: string, kind: string, at: string, meta: Record<string, unknown> = { via: 'live', liveSession: 's1' }) => ({ id, kind, createdAt: at, content: id, meta });
const lines = [line('a', 'OPERATOR', '2026-11-15T10:00:00Z'), line('b', 'ANSWER', '2026-11-15T10:00:02Z'), line('c', 'OPERATOR', '2026-11-15T10:03:40Z'), line('d', 'ANSWER', '2026-11-15T10:04:00Z')];
assert.deepEqual({ ...liveRun(lines), lines: undefined }, { session: 's1', lines: undefined, turns: 2, minutes: 4 });
assert.equal(liveRun([lines[0]!]).minutes, 1);
assert.equal(liveSessionOf(line('x', 'OPERATOR', '2026-11-15T10:00:00Z', { person: true })), null);
assert.equal(handoffAnswer([line('n', 'ANSWER', '2026-11-15T10:05:00Z', { replyTo: ['h1'] })], 'h1')?.id, 'n');
assert.equal(handoffAnswer([line('n', 'ANSWER', '2026-11-15T10:05:00Z', { replyTo: ['h2'] })], 'h1'), null);
// The best Greek voice: Greek first, then Enhanced, then network; another language never.
const voices = [
  { identifier: 'en-us-x-iol-network', language: 'en-US', quality: 'Enhanced' },
  { identifier: 'el-gr-x-vfz-local', language: 'el-GR', quality: 'Default' },
  { identifier: 'el-gr-x-vfz-network', language: 'el-GR', quality: 'Enhanced' },
];
assert.equal(bestVoice(voices, 'el-GR'), 'el-gr-x-vfz-network');
assert.equal(bestVoice(voices, 'en_GB'), 'en-us-x-iol-network');
assert.equal(bestVoice(voices, 'de-DE'), undefined);
console.log('live-logic: ok');
