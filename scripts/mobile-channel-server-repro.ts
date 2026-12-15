// Two server-side refusals seen while building Nous Pro 1c, reproduced with the app's channel client against a test SpaceApp (the pane's
// tools/mobile-test-server.mjs: /srv/space's built API in memory). Both end with 401 MOBILE_SESSION on an injected request, then close 4403.
// A: a second IK session of an allowed phone. B: requests between Allow and the channel's 10 s row re-check, then the re-check.
// 1/11 09:10 UTC: both came from the in-memory store keeping the gate's `mobile` mark on the user (Postgres keeps columns only), not from
// stable; tools/mobile-test-server.mjs now upserts the user's columns only, and A and B answer 200 (findings file, Correction).
// Usage: node scripts/mobile-channel-server-repro.ts [control=http://127.0.0.1:18913]
// @ts-ignore: Node needs the extension.
import { connectPhone, pairPhone, readPairingCode } from '../src/lib/mobile-channel.ts';

const control = process.argv[2] ?? 'http://127.0.0.1:18913';
const get = async (path: string) => (await fetch(`${control}${path}`)).json();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const status = (promise: Promise<{ status: number }>) => promise.then((response) => response.status, (error: { code?: number }) => `closed ${error.code}`);
const pair = async (name: string) => pairPhone(readPairingCode((await get('/offer?host=127.0.0.1:18912')).qr).qr, { deviceName: name, appVersion: '0.2.17' });

// A
const a = await pair('repro A');
await get(`/allow?id=${encodeURIComponent(a.pairing.deviceId)}`);
a.session.close();
for (let n = 1; n <= 2; n++) {
  const { session } = await connectPhone(a.pairing, { appVersion: '0.2.17' });
  console.log(`A: IK session ${n}, GET /api/nous/overview ->`, await status(session.request('GET', '/api/nous/overview')));
  session.close();
  await wait(1500);
}
// B
const b = await pair('repro B');
console.log('B: held, GET /api/auth/me ->', await status(b.session.request('GET', '/api/auth/me')));
await wait(10_200);
console.log('B: held after the 10 s re-check ->', await status(b.session.request('GET', '/api/auth/me')));
await get(`/allow?id=${encodeURIComponent(b.pairing.deviceId)}`);
await wait(1500);
console.log('B: right after Allow (before the re-check) ->', await status(b.session.request('GET', '/api/nous/overview')));
await wait(9000);
console.log('B: after the re-check ->', await status(b.session.request('GET', '/api/auth/me')));
process.exit(0);
