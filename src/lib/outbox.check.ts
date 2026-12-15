// Self-check: node src/lib/outbox.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { changes, drain, enqueueWrite, goneIsDone, readOutbox, retry, retryable, unconfirmed, withoutAcked, withReactions, withRead, withSeen, withWrites, type OutboxItem, type OutboxWrite } from './outbox.ts';
import type { NousMessage, NousState, SpaceNotification } from './nous-types';
// @ts-ignore: Node needs the extension. Reactions' own self-check runs with this one (nous_msg:b1e70172).
import './reactions.check.ts';

const item = (n: number, files: OutboxItem['files'] = []): OutboxItem =>
  ({ clientId: `client-000${n}`, content: `#${n}`, files, createdAt: `2026-11-13T01:00:0${n}.000Z`, state: 'waiting', error: null });
const fail = (status: number) => Object.assign(new Error(`status ${status}`), { status });

/** A phone (the saved file) and a SpaceApp that keeps one message per clientId, as POST /api/nous/messages does. */
function world(start: OutboxItem[]) {
  let saved = JSON.stringify(start);
  const server = new Map<string, { content: string; ids: string[] }>();
  const plan: Array<{ on: 'upload' | 'send'; error: Error; stored?: boolean }> = [];
  let uploads = 0;
  const io = {
    items: () => readOutbox(saved),
    set: async (items: OutboxItem[]) => { saved = JSON.stringify(items); },
    upload: async () => { if (plan[0]?.on === 'upload') throw plan.shift()!.error; return `nous_file:f${++uploads}`; },
    send: async (sent: OutboxItem, ids: string[]) => {
      const next = plan[0]?.on === 'send' ? plan.shift()! : null;
      // `stored`: SpaceApp took it but the answer never reached the phone.
      if (next && !next.stored) throw next.error;
      if (!server.has(sent.clientId)) server.set(sent.clientId, { content: sent.content, ids });
      if (next) throw next.error;
    },
    refusal: (error: unknown) => (retryable(error) ? null : (error as Error).message),
  };
  return { io, plan, server, saved: () => readOutbox(saved), uploads: () => uploads };
}

// Persists: what is saved reads back as it was (after an app kill); junk reads as an empty queue.
assert.deepEqual(readOutbox(JSON.stringify([item(1)])), [item(1)]);
assert.deepEqual(readOutbox('not json'), []);
assert.deepEqual(readOutbox(null), []);
assert.deepEqual(readOutbox(JSON.stringify([{ clientId: 1 }, item(2)])), [item(2)]);

// Ordered drain: the network holds #1, so #2 never overtakes it; once it is back both go, oldest first.
{
  const w = world([item(1), item(2)]);
  w.plan.push({ on: 'send', error: fail(0) });
  await drain(w.io);
  assert.equal(w.server.size, 0);
  assert.deepEqual(w.saved().map((entry) => entry.state), ['waiting', 'waiting']);
  await drain(w.io);
  assert.deepEqual([...w.server.values()].map((entry) => entry.content), ['#1', '#2']);
  assert.deepEqual(w.saved(), []);
}

// No duplicates on retry: SpaceApp stored #1 but the answer was lost; the retry carries the same clientId, so one message.
{
  const w = world([item(1, [{ name: 'a.png', mimeType: 'image/png', size: 1, uri: 'file:///a.png', attachmentId: null }])]);
  w.plan.push({ on: 'send', error: fail(0), stored: true });
  await drain(w.io);
  assert.equal(w.saved()[0]!.files[0]!.attachmentId, 'nous_file:f1', 'the upload is kept for the retry');
  await drain(w.io);
  assert.equal(w.server.size, 1);
  assert.equal(w.uploads(), 1, 'the file is not uploaded twice');
  assert.deepEqual(w.server.get('client-0001')!.ids, ['nous_file:f1']);
}

// Failure state: a 4xx is kept as failed with its reason and the next message still goes; a 5xx, 429 or 401 waits for the next try.
{
  const w = world([item(1), item(2)]);
  w.plan.push({ on: 'send', error: fail(422) });
  await drain(w.io);
  assert.deepEqual(w.saved(), [{ ...item(1), state: 'failed', error: 'status 422' }]);
  assert.deepEqual([...w.server.keys()], ['client-0002']);
  await drain(w.io);
  assert.equal(w.saved().length, 1, 'a failed message is never sent again on its own, nor lost');
  // Tap to retry: back in the queue, then sent.
  await w.io.set(retry(w.saved(), 'client-0001'));
  await drain(w.io);
  assert.deepEqual(w.saved(), []);
  assert.deepEqual([...w.server.keys()], ['client-0002', 'client-0001']);
  for (const status of [0, 401, 408, 429, 500, 503]) assert.equal(retryable(fail(status)), true, String(status));
  for (const status of [400, 403, 404, 413, 422]) assert.equal(retryable(fail(status)), false, String(status));
  assert.equal(retryable(new Error('file gone')), false);
}

// A refused upload fails the message, and the retry uploads its files again.
{
  const w = world([item(1, [{ name: 'a.png', mimeType: 'image/png', size: 1, uri: 'file:///a.png', attachmentId: null }])]);
  w.plan.push({ on: 'upload', error: fail(413) });
  await drain(w.io);
  assert.equal(w.saved()[0]!.state, 'failed');
  await w.io.set(retry(w.saved(), 'client-0001'));
  await drain(w.io);
  assert.deepEqual(w.server.get('client-0001')!.ids, ['nous_file:f1']);
}

// Changes (nous_msg:b6803eac): a SpaceApp that keeps the settings and counts every request, and a phone whose screen is base + overlay.
function settingsWorld() {
  let saved = '[]';
  let taps = 0;
  const server = { settings: { dockTabs: { panes: false, plans: false } } as Record<string, unknown>, away: false, requests: [] as OutboxWrite[] };
  const plan: Array<Error | Promise<void>> = [];
  const io = {
    items: () => readOutbox(saved),
    set: async (items: OutboxItem[]) => { saved = JSON.stringify(items); },
    upload: async () => 'unused',
    send: async (sent: OutboxItem) => {
      const next = plan.shift();
      if (next instanceof Promise) await next; else if (next) throw next;
      server.requests.push(sent.write!);
      if (sent.write!.path === '/api/nous/settings') Object.assign(server.settings, sent.write!.body);
      if (sent.write!.path === '/api/nous/away') server.away = Boolean(sent.write!.body?.away);
    },
    refusal: (error: unknown) => (retryable(error) ? null : (error as Error).message),
  };
  const base = { settings: { dockTabs: { panes: false, plans: false } }, away: null } as unknown as NousState;
  const screen = () => withWrites(base, unconfirmed([], io.items()));
  /** What a switch does: the full set from what the screen shows, queued; the tap never waits for SpaceApp. */
  const tap = (key: 'panes' | 'plans', on: boolean) => {
    const write = changes.nousSettings({ dockTabs: { ...screen().settings.dockTabs, [key]: on } });
    saved = JSON.stringify(enqueueWrite(io.items(), { clientId: `tap-${++taps}`, content: '', files: [], createdAt: '2026-11-13T07:00:00.000Z', state: 'waiting', error: null, write }));
  };
  return { io, plan, server, screen, tap, saved: () => saved, restart: () => readOutbox(saved) };
}

// Fast toggles offline: every tap shows at once, they end in one queued change, and once the network is back SpaceApp gets it once.
{
  const w = settingsWorld();
  w.tap('panes', true); w.tap('panes', false); w.tap('panes', true); w.tap('plans', true);
  assert.deepEqual(w.screen().settings.dockTabs, { panes: true, plans: true }, 'shown on tap, the earlier tab is kept');
  assert.equal(w.io.items().length, 1, 'last write wins');
  w.plan.push(fail(0));
  await drain(w.io);
  assert.equal(w.server.requests.length, 0);
  assert.equal(w.restart()[0]!.state, 'waiting', 'it survives the network and an app restart');
  assert.deepEqual(withWrites({ settings: { dockTabs: {} } } as unknown as NousState, unconfirmed([], w.restart())).settings.dockTabs, { panes: true, plans: true });
  await drain(w.io);
  assert.equal(w.server.requests.length, 1, 'reaches SpaceApp once');
  assert.deepEqual(w.server.settings.dockTabs, { panes: true, plans: true });
  assert.deepEqual(w.io.items(), []);
}

// A tap while the previous change is on its way: the newer one replaces it in the queue and goes right after, so SpaceApp ends on it.
{
  const w = settingsWorld();
  let land!: () => void;
  w.plan.push(new Promise<void>((resolve) => { land = resolve; }));
  w.tap('panes', true);
  const running = drain(w.io);
  await Promise.resolve();
  w.tap('panes', false);
  land();
  await running;
  assert.deepEqual(w.server.requests.map((write) => (write.body as { dockTabs: { panes: boolean } }).dockTabs.panes), [true, false]);
  assert.deepEqual(w.server.settings.dockTabs, { panes: false, plans: false });
  assert.deepEqual(w.io.items(), []);
}

// A refusal: kept as failed with its reason, gone from the screen (the switch goes back), and the tap to retry sends it.
{
  const w = settingsWorld();
  w.tap('plans', true);
  w.plan.push(fail(403));
  await drain(w.io);
  assert.deepEqual(w.io.items().map((entry) => [entry.state, entry.error]), [['failed', 'status 403']]);
  assert.deepEqual(w.screen().settings.dockTabs, { panes: false, plans: false });
  await w.io.set(retry(w.io.items(), 'tap-1'));
  await drain(w.io);
  assert.deepEqual(w.server.settings.dockTabs, { panes: false, plans: true });
  // A new tap on a refused change replaces it.
  w.tap('plans', false); w.plan.push(fail(422)); await drain(w.io); w.tap('plans', true);
  assert.deepEqual(w.io.items().map((entry) => entry.state), ['waiting']);
}

// SpaceApp took it but has not been read since: it still shows, under anything newer that waits.
{
  const sent = { clientId: 's', content: '', files: [], createdAt: '', state: 'waiting' as const, error: null, write: changes.away(true) };
  const waiting = { ...sent, clientId: 'w', write: changes.away(false) };
  const base = { settings: {}, away: null } as unknown as NousState;
  assert.equal(withWrites(base, unconfirmed([sent], [])).away?.grant.length, 0, 'Away from the switch has no grant');
  assert.equal(withWrites(base, unconfirmed([sent], [waiting])).away, null);
  assert.equal(withWrites(base, unconfirmed([sent], [{ ...waiting, state: 'failed' }])).away?.id, '');
}

// Got it, read and a removed share leave the lists at once; a 404 for them is done, not a refusal.
{
  const note = (id: string) => ({ id, status: 'OPEN' }) as SpaceNotification;
  const queued = [changes.ack('a'), changes.read('b')].map((write, n) => ({ clientId: `c${n}`, content: '', files: [], createdAt: '', state: 'waiting' as const, error: null, write }));
  assert.deepEqual(withoutAcked([note('a'), note('b')], queued)!.map((entry) => entry.id), ['b']);
  assert.deepEqual(withRead([note('a'), note('b')], queued)!.map((entry) => entry.status), ['OPEN', 'READ']);
  assert.equal(withoutAcked(null, queued), null);
  assert.deepEqual(withSeen([note('a'), note('b')], queued)!.map((entry) => entry.status), ['ACKED', 'READ'], 'the Completed history keeps a received card');
  assert.deepEqual([changes.ack('x'), changes.read('x'), changes.unshare('x'), changes.away(true), changes.historyDays(30)].map(goneIsDone), [true, true, true, false, false]);
  assert.equal(changes.unshare('a/b').path, '/api/nous/shared-files/a%2Fb');
  // Saved changes read back; one pointing outside SpaceApp's API or without a key is dropped.
  const good = queued[0]!;
  assert.deepEqual(readOutbox(JSON.stringify([good, { ...good, write: { ...good.write, path: 'https://elsewhere/' } }, { ...good, write: { path: '/api/x' } }])), [good]);
}

// Reactions (nous_msg:b1e70172): one waiting change per message, laid over SpaceApp's rows; null takes it away; a 404 (not an answer) is done.
{
  const answer = { id: 'nous_msg:ans00001', ownerUserId: 'u', turnId: null, kind: 'ANSWER', status: 'DONE', content: 'Hi', meta: { replyTo: ['x'], reaction: { emoji: '👍', at: 'a' } }, createdAt: 'a', updatedAt: 'a' } as NousMessage;
  const write = (emoji: string | null): OutboxItem => ({ ...item(1), content: '', write: changes.react(answer.id, emoji) });
  assert.deepEqual(changes.react(answer.id, '❤️'), { key: 'react:nous_msg:ans00001', method: 'PUT', path: '/api/nous/messages/nous_msg%3Aans00001/reaction', body: { emoji: '❤️' } });
  assert.equal(enqueueWrite([write('😆')], write('❤️')).length, 1);
  assert.deepEqual(withReactions([answer], [write('❤️')])![0]!.meta, { replyTo: ['x'], reaction: { emoji: '❤️', at: item(1).createdAt } });
  assert.deepEqual(withReactions([answer], [write(null)])![0]!.meta, { replyTo: ['x'] });
  assert.equal(withReactions([answer], [])![0], answer);
  assert.equal(goneIsDone(changes.react(answer.id, null)), true);
}

console.log('outbox: ok');
