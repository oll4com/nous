// Self-check: node src/lib/diag-log-logic.check.ts. The diagnostic log never keeps a secret, stays under its cap, and a support report
// reaches a stub of SpaceApp's contract through http.ts's call(), or waits and goes again with the same clientId.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
// @ts-ignore: Node needs the extension.
import { entryLine, keepNewest, newClientId, redact, REPORT_PATH, resendPending, sendOrQueue, supportReport, type ReportIo, type SupportReport } from './diag-log-logic.ts';
// @ts-ignore: Node needs the extension.
import { call } from './http.ts';

const ctx = { appVersion: '0.6.13', versionCode: '613', device: 'sdk_gphone64_x86_64', osVersion: '15' };
const wgPrivate = 'yAnz5TF+lXXJte14tji3zlMNq+hd2rYUIgJBgB3fBmk=';
const wgPsk = 'FpCyhws9cxwWoV4xELtfJvjJN+zQVRPISllRWgeopVE=';

// Redaction: everything the brief names.
const dirty = [
  `[Interface]\nPrivateKey = ${wgPrivate}\nAddress = 10.8.0.2/32\n[Peer]\nPresharedKey=${wgPsk}\nEndpoint = vpn.example.test:51820`,
  'Authorization: Bearer sk-live-0123456789abcdef', 'Cookie: space_session=abc123def; other=1', 'set-cookie: space_session_dev=zzz; Path=/',
  '{"token":"tok-123456","password":"hunter2-pass","csrfToken":"csrf-999"}', 'GET /api/files?token=query-secret&x=1', 'password=p4ss-word otp=482913',
  'jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXZhbHVl', `a key pasted alone ${wgPrivate} in a message`, // gitleaks:allow (fixture JWT, the redaction test)
  'x-space-csrf-token: abcdef0123', 'session=raw-session-cookie',
].join('\n');
const clean = redact(dirty);
for (const secret of [wgPrivate, wgPsk, 'sk-live-0123456789abcdef', 'abc123def', 'zzz', 'tok-123456', 'hunter2-pass', 'csrf-999', 'query-secret', 'p4ss-word', '482913',
  'eyJhbGciOiJIUzI1NiJ9', 'abcdef0123', 'raw-session-cookie']) assert.ok(!clean.includes(secret), `redacted: ${secret}\n${clean}`);
// What support needs stays: AllowedIPs, DNS, the endpoint host, handshake words.
for (const kept of ['Address = 10.8.0.2/32', 'Endpoint = vpn.example.test:51820', 'x=1', 'PrivateKey = [redacted]']) assert.ok(clean.includes(kept), `kept: ${kept}\n${clean}`);

// A line: context in every entry, values quoted, one line, redacted.
const line = entryLine(new Date('2026-12-13T10:00:00Z'), ctx, 'wireguard', 'handshake failed', { endpoint: 'vpn.example.test:51820', allowedIps: '10.8.0.1/32', dns: '10.8.0.1', waitedMs: 12000, conf: `PrivateKey = ${wgPrivate}\nx` });
assert.match(line, /^2026-12-13T10:00:00\.000Z \[0\.6\.13\/613 sdk_gphone64_x86_64 Android 15\] wireguard: handshake failed endpoint="vpn\.example\.test:51820" allowedIps="10\.8\.0\.1\/32" dns="10\.8\.0\.1" waitedMs=12000/);
assert.ok(!line.includes('\n') && !line.includes(wgPrivate), line);
// The app's own areas and events stay readable (an area named like a secret, e.g. "session:", would lose its event).
for (const area of ['connection', 'wireguard', 'api', 'screen', 'settings', 'live', 'alarms', 'notifications', 'crash', 'app', 'network', 'diagnostics']) {
  assert.match(entryLine(new Date(), ctx, area, 'event words', { key: 'nous-settings:mode' }), new RegExp(` ${area}: event words key="nous-settings:mode"$`), area);
}

// The cap keeps the newest whole lines.
const lines = Array.from({ length: 100 }, (_, i) => `line ${i} ${'x'.repeat(40)}`).join('\n') + '\n';
const kept = keepNewest(lines, 500);
assert.ok(new TextEncoder().encode(kept).length <= 500 && kept.endsWith('line 99 ' + 'x'.repeat(40) + '\n') && kept.startsWith('line '), kept);
assert.equal(keepNewest('short\n', 500), 'short\n');

// The report: contract shape and bounds.
const id = newClientId(Date.now());
assert.match(id, /^[A-Za-z0-9][A-Za-z0-9:_-]{5,99}$/);
const report = supportReport(id, ctx, `${'y'.repeat(3 * 1024 * 1024)}\nnewest PrivateKey = ${wgPrivate}\n`, `  ${'c'.repeat(2500)} `);
assert.equal(report.app, 'nous-android');
assert.equal(report.comment!.length, 2000);
assert.ok(new TextEncoder().encode(report.logText).length <= 2 * 1024 * 1024 && report.logText.startsWith('newest PrivateKey = [redacted]'));
assert.equal(supportReport(id, ctx, 'x\n', '   ').comment, undefined);

// A stub of SpaceApp's contract: CSRF, the signed-in cookie, one report per clientId.
const stored = new Map<string, string>();
let down = true;
const server = createServer((req, res) => {
  const reply = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (req.url === '/api/auth/csrf') return reply(200, { csrfToken: 'stub-csrf' });
  if (req.url !== REPORT_PATH || req.method !== 'POST') return reply(404, {});
  if (!req.headers.cookie?.includes('space_session=stub-session') || req.headers['x-space-csrf-token'] !== 'stub-csrf') return reply(401, {});
  if (down) return reply(503, { error: { message: 'busy' } });
  let raw = '';
  req.on('data', (chunk) => { raw += chunk; });
  req.on('end', () => {
    const body = JSON.parse(raw) as SupportReport;
    assert.match(body.clientId, /^[A-Za-z0-9][A-Za-z0-9:_-]{5,99}$/);
    assert.ok(body.app === 'nous-android' && body.appVersion && Number.isInteger(body.versionCode) && body.device && body.osVersion && typeof body.logText === 'string');
    if (!stored.has(body.clientId)) stored.set(body.clientId, `diagrep:${stored.size + 1}`);
    reply(201, { reportId: stored.get(body.clientId) });
  });
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const conn = { server: `http://127.0.0.1:${(server.address() as { port: number }).port}`, token: 'stub-session' };
let waiting: SupportReport | null = null;
const io: ReportIo = {
  post: (body) => call(conn, REPORT_PATH, { method: 'POST', body: JSON.stringify(body), idempotent: true }),
  pending: async () => waiting,
  setPending: async (next) => { waiting = next; },
};
const small = supportReport(id, ctx, clean, 'WireGuard did not connect');
assert.deepEqual(await sendOrQueue(io, small), { state: 'queued' });
assert.equal(waiting!.clientId, id);
down = false;
assert.deepEqual(await resendPending(io), { state: 'sent', reportId: 'diagrep:1' });
assert.equal(waiting, null);
assert.equal(await resendPending(io), null);
// The same clientId again is the same report.
assert.deepEqual(await sendOrQueue(io, small), { state: 'sent', reportId: 'diagrep:1' });
// A refusal that is not the network does not wait.
const refused = await sendOrQueue({ ...io, post: () => call({ ...conn, token: 'x' }, '/nope', { method: 'POST', body: '{}' }) }, small);
assert.equal(refused.state, 'failed');
assert.equal(waiting, null);
server.close();
console.log('diag-log-logic: ok');
