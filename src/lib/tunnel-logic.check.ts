// Self-check: node src/lib/tunnel-logic.check.ts. The WireGuard fallback (SpaceApp Android's direct-then-WireGuard): when it connects,
// and how a request that finds SpaceApp out of reach tries again through it.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { AUTO_RETRY_MS, HANDSHAKE_STALE_MS, HANDSHAKE_WAIT_MS, autoConnectDecision, handshakeStale, handshakeVerdict, probeVerdict, type AutoInput } from './tunnel-logic.ts';
// @ts-ignore: as above.
import { ApiError, call, onUnreachable, REQUEST_TIMEOUT_MS } from './http.ts';

const base: AutoInput = { auto: true, hasConfig: true, fullTunnel: false, permitted: true, state: 'DOWN', lastTryAt: null, now: 1_000_000 };
assert.deepEqual(autoConnectDecision(base), { connect: true });
assert.deepEqual(autoConnectDecision({ ...base, auto: false }), { connect: false, reason: 'OFF' });
assert.deepEqual(autoConnectDecision({ ...base, hasConfig: false }), { connect: false, reason: 'NO_CONFIG' });
// 13/12: the fallback never brings up a tunnel that takes all of the phone's traffic; only the operator's switch does.
assert.deepEqual(autoConnectDecision({ ...base, fullTunnel: true }), { connect: false, reason: 'FULL_TUNNEL' });
// After connect: a handshake since then keeps the tunnel; none in HANDSHAKE_WAIT_MS takes it down.
const since = 5_000_000;
assert.equal(handshakeVerdict(since + 300, since, since + 400), 'FRESH');
assert.equal(handshakeVerdict(null, since, since + HANDSHAKE_WAIT_MS - 1), 'WAIT');
assert.equal(handshakeVerdict(since - 60_000, since, since + 1_000), 'WAIT', 'an old handshake from before the connect does not count');
assert.equal(handshakeVerdict(null, since, since + HANDSHAKE_WAIT_MS), 'NONE');
assert.equal(handshakeVerdict(since - 1, since, since + 20_000), 'NONE');
// Up: a missing or session-old handshake is probed again.
assert.equal(handshakeStale(null, since), true);
assert.equal(handshakeStale(since - HANDSHAKE_STALE_MS, since), false);
assert.equal(handshakeStale(since - HANDSHAKE_STALE_MS - 1, since), true);
// Never Android's VPN dialog from a background request: only once the operator allowed it.
assert.deepEqual(autoConnectDecision({ ...base, permitted: false }), { connect: false, reason: 'NOT_PERMITTED' });
assert.deepEqual(autoConnectDecision({ ...base, state: 'UP' }), { connect: false, reason: 'ALREADY' });
assert.deepEqual(autoConnectDecision({ ...base, state: 'TOGGLE' }), { connect: false, reason: 'ALREADY' });
// At most once a minute, so a server that is down does not toggle the VPN on every poll.
assert.deepEqual(autoConnectDecision({ ...base, lastTryAt: base.now - AUTO_RETRY_MS + 1 }), { connect: false, reason: 'TOO_SOON' });
assert.deepEqual(autoConnectDecision({ ...base, lastTryAt: base.now - AUTO_RETRY_MS }), { connect: true });

// A request out of reach: the fallback runs; a read tries once more through the tunnel, a write never twice.
const conn = { server: 'https://space.example', token: 'tok' };
let reachable = false;
const sent: string[] = [];
globalThis.fetch = (async (url: string, init: { method?: string }) => {
  sent.push(`${init.method ?? 'GET'} ${url}`);
  if (!reachable) throw new TypeError('Network request failed');
  if (url.endsWith('/api/auth/csrf')) return new Response(JSON.stringify({ csrfToken: 'c' }), { status: 200 });
  return new Response(JSON.stringify({ ok: true }), { status: 200 });
}) as typeof fetch;

let fallbacks = 0;
onUnreachable(async () => { fallbacks += 1; reachable = true; return true; });
assert.deepEqual(await call(conn, '/api/nous'), { ok: true });
assert.equal(fallbacks, 1);
assert.deepEqual(sent, ['GET https://space.example/api/nous', 'GET https://space.example/api/nous']);

// A write that finds SpaceApp out of reach is never sent twice: the tunnel comes up and the operator sends it again.
let failedWrite: unknown = null;
const writeConn = { server: 'https://space.example', token: 'other' };
reachable = true;
await call(writeConn, '/api/nous/messages', { method: 'POST', body: '{}' });  // a first write keeps this session's CSRF token
reachable = false; sent.length = 0;
onUnreachable(async () => { fallbacks += 1; return true; });
await call(writeConn, '/api/nous/messages', { method: 'POST', body: '{}' }).catch((error: unknown) => { failedWrite = error; });
assert.ok(failedWrite instanceof ApiError && failedWrite.status === 0 && /tunnel is up now/.test(failedWrite.message), 'the write asks to be sent again');
assert.deepEqual(sent.filter((line) => line.startsWith('POST')), ['POST https://space.example/api/nous/messages'], 'the write went once');

// No fallback (it declined, or none): the usual "could not be reached".
onUnreachable(async () => false);
reachable = false;
await assert.rejects(call(conn, '/api/nous'), (error: unknown) => error instanceof ApiError && error.status === 0 && /Check the server address/.test(error.message));
// A read that hangs (a socket opened before the tunnel came up) times out, counts as out of reach and tries once more through the
// tunnel; a write that times out is never sent twice. The 8 s wait is made instant here.
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((fn: () => void, ms?: number) => realSetTimeout(fn, ms === REQUEST_TIMEOUT_MS ? 0 : ms)) as typeof setTimeout;
let hang = true;
globalThis.fetch = (async (url: string, init: { method?: string; signal?: AbortSignal }) => {
  sent.push(`${init.method ?? 'GET'} ${url}`);
  if (hang) return new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
  return new Response(JSON.stringify({ ok: true }), { status: 200 });
}) as typeof fetch;
fallbacks = 0; sent.length = 0;
onUnreachable(async () => { fallbacks += 1; hang = false; return true; });
assert.deepEqual(await call(conn, '/api/nous/messages'), { ok: true }, 'the timed-out read answered on its retry');
assert.equal(fallbacks, 1);
assert.deepEqual(sent, ['GET https://space.example/api/nous/messages', 'GET https://space.example/api/nous/messages']);
hang = true; sent.length = 0;
await assert.rejects(call(writeConn, '/api/nous/messages', { method: 'POST', body: '{}' }), (error: unknown) => error instanceof ApiError && /tunnel is up now/.test(error.message));
assert.deepEqual(sent, ['POST https://space.example/api/nous/messages'], 'the timed-out write went once');
globalThis.setTimeout = realSetTimeout;

// 13/12: a full tunnel stays only when the probe through it reached the internet by IP and by name.
assert.deepEqual(probeVerdict(true, true), { internet: true, dns: true, keep: true });
assert.deepEqual(probeVerdict(true, false), { internet: true, dns: false, keep: false }, 'DNS through the tunnel fails');
assert.deepEqual(probeVerdict(false, true), { internet: true, dns: true, keep: true }, 'the IP host blocked, names work');
assert.deepEqual(probeVerdict(false, false), { internet: false, dns: false, keep: false });

console.log('tunnel-logic: ok');
