import assert from 'node:assert/strict';
// @ts-expect-error Node requires the source extension.
import { coalesceMoves, goNowRoute, inputBatch, paneRoute, pollFrames, toPage, typedKeys } from './teleport-logic.ts';

assert.deepEqual(toPage(195, 422, { width: 390, height: 844 }, { width: 412, height: 892 }), { x: 206, y: 446 });
assert.deepEqual(toPage(-5, 900, { width: 390, height: 844 }, { width: 390, height: 844 }), { x: 0, y: 844 }, 'a finger past the edge stays on the page');

const move = (x: number) => ({ type: 'TOUCH', eventType: 'touchMove', x });
assert.deepEqual(coalesceMoves([{ type: 'TOUCH', eventType: 'touchStart' }, move(1), move(2), move(3), { type: 'TOUCH', eventType: 'touchEnd' }, move(4)]).map((input) => input.eventType),
  ['touchStart', 'touchMove', 'touchEnd', 'touchMove']);
assert.equal(coalesceMoves([move(1), move(2)])[0]?.x, 2, 'the newest move wins');
const queued = [{ input: { type: 'TOUCH', eventType: 'touchStart' }, at: 10 }, { input: move(1), at: 26 }, { input: move(2), at: 41 }];
assert.deepEqual(inputBatch(queued, true), { inputs: queued.map((entry) => entry.input), at: [10, 26, 41] }, 'Captcha mode keeps every move and its time');
assert.deepEqual(inputBatch(queued, false), { inputs: [queued[0]!.input, move(2)] }, 'otherwise the passed moves drop and no time goes');

assert.deepEqual(typedKeys('', 'a'), [{ type: 'KEY', eventType: 'char', key: 'a', text: 'a' }]);
assert.deepEqual(typedKeys('ab', 'abc def').at(-1), { type: 'KEY', eventType: 'char', key: 'Unidentified', text: 'c def' }, 'a paste goes whole');
assert.deepEqual(typedKeys('abc', 'a').map((key) => `${key.eventType}:${key.key}`), ['keyDown:Backspace', 'keyUp:Backspace', 'keyDown:Backspace', 'keyUp:Backspace']);
const corrected = typedKeys('teh', 'the ');
assert.equal(corrected.filter((key) => key.eventType === 'keyDown').length, 2, 'autocorrect deletes back to where it differs');
assert.deepEqual(corrected.at(-1), { type: 'KEY', eventType: 'char', key: 'Unidentified', text: 'he ' });

assert.equal(paneRoute('pane:a b', 'JOB_APPLY'), '/teleport/pane%3Aa%20b', 'Go to a browser pane opens the teleport');
assert.equal(paneRoute('pane:x', 'CLAUDE'), '/pane/pane%3Ax');
assert.equal(paneRoute('pane:x', undefined), '/pane/pane%3Ax', 'an unknown mode keeps the details');

// pollFrames against a server that holds a poll until a newer frame, as pane-browser-teleport.ts does (one wake, then null).
const tick = () => new Promise((resolve) => setImmediate(resolve));
function server() {
  let latest: { sequence: number } | null = null;
  const waiters = new Set<() => void>();
  const fake = {
    sent: 0,
    publish() { latest = { sequence: (latest?.sequence ?? 0) + 1 }; for (const wake of [...waiters]) wake(); },
    restart() { latest = null; },
    async get(after: number) {
      if (!(latest && latest.sequence > after)) await new Promise<void>((resolve) => { const done = () => { waiters.delete(done); resolve(); }; waiters.add(done); });
      const frame = latest && latest.sequence > after ? latest : null;
      if (frame) fake.sent += 1;
      return frame;
    },
  };
  return fake;
}
{
  const fake = server();
  const seen: number[] = [];
  let live = true;
  void pollFrames((after) => fake.get(after), (frame) => seen.push(frame.sequence), () => live);
  for (let n = 0; n < 5; n += 1) { await tick(); fake.publish(); }
  await tick();
  live = false;
  assert.deepEqual(seen, [1, 2, 3, 4, 5]);
  assert.equal(fake.sent, 5, 'a still page sends each change once, though two polls are out');
}
{
  // Both lanes bring frame 3 (the page moved on before either asked): it shows once, and the twin lane waits half its trip.
  const slept: number[] = [];
  const seen: number[] = [];
  let live = true;
  let clock = 0;
  void pollFrames(async () => { clock += 200; await tick(); return { sequence: 3 }; }, (frame) => seen.push(frame.sequence), () => live,
    { now: () => clock, sleep: async (ms) => { slept.push(ms); live = false; } });
  for (let n = 0; n < 4; n += 1) await tick();
  assert.deepEqual(seen, [3], 'a frame shows once');
  assert.equal(slept.length, 1);
  assert.ok(slept[0]! > 0, 'the twin lane steps out of the other lane\'s beat');
}
{
  // Captcha mode's four lanes: all bring frame 7, it shows once and each twin waits a quarter of its trip.
  const slept: number[] = [];
  const seen: number[] = [];
  let live = true;
  let clock = 0;
  void pollFrames(async () => { await tick(); clock = 800; return { sequence: 7 }; }, (frame) => seen.push(frame.sequence), () => live,
    { lanes: 4, now: () => clock, sleep: async (ms) => { slept.push(ms); if (slept.length === 3) live = false; } });
  for (let n = 0; n < 4; n += 1) await tick();
  assert.deepEqual(seen, [7]);
  assert.deepEqual(slept, [200, 200, 200], 'each twin waits a quarter of its 800 ms trip');
}
{
  // The teleport opened again: its frames count from 1 and still show.
  const fake = server();
  const seen: number[] = [];
  let live = true;
  let restart = false;
  void pollFrames((after) => (restart ? (restart = false, Promise.resolve('restart' as const)) : fake.get(after)), (frame) => seen.push(frame.sequence), () => live);
  await tick(); fake.publish(); await tick(); fake.publish(); await tick();
  fake.restart(); restart = true; fake.publish(); await tick(); await tick();
  fake.publish(); await tick();
  live = false;
  assert.deepEqual(seen, [1, 2, 1, 2], 'after a reopen the new frames show');
}

assert.equal(goNowRoute('notification:a', { paneId: 'pane:kate' }, { paneId: 'pane:nik', mode: 'CLAUDE' }), '/teleport/pane%3Akate?card=notification%3Aa', 'the page found now wins');
assert.equal(goNowRoute('notification:a', null, { paneId: 'pane:kate', mode: 'BROWSER' }), '/teleport/pane%3Akate?card=notification%3Aa');
assert.equal(goNowRoute('notification:a', null, { paneId: 'pane:nik', mode: 'CLAUDE' }), '/pane/pane%3Anik', 'no page: the pane itself');
assert.equal(goNowRoute('notification:a', undefined, undefined), null, 'nowhere to go is the caller\'s error, never a silent tap');
