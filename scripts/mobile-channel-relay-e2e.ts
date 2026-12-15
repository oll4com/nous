// Nous Pro phase 2b end to end: the app's channel client through the LOCAL oll4-cloud relay (tools/oll4-lab.mjs: relay 18920, licence
// 18921 with a fake Play) to a test SpaceApp listening on it (tools/mobile-test-server.mjs with SPACE_MOBILE_RELAY_URL, /srv/space-dev's
// routes in memory). Licence from a fake purchase, pair by a relay-only QR, held then Allow, IK through the relay, reads and a send, an
// answer of more than 64 KiB in chunks, the relay's refusals (no licence, another phone's licence key), SpaceApp unpairing the phone through
// the relay (4503 -> unpaired), then a revoked purchase.
// Usage: NOUS_LICENSE_KEYS=lic-lab-1:<b64u> node scripts/mobile-channel-relay-e2e.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { MobileClosed, connectPhone, pairPhone, readPairingCode } from '../src/lib/mobile-channel.ts';
// @ts-ignore: Node needs the extension.
import { dlPublicOf, licensePop, newDlKey, parsePinnedKeys, readLicense, relayAccessOf } from '../src/lib/license-logic.ts';
import { vaultBase64url as b64 } from '@space/contracts/vault-crypto';

const control = 'http://127.0.0.1:18913', cloud = 'http://127.0.0.1:18922', licenseUrl = 'http://127.0.0.1:18921', relayUrl = 'ws://127.0.0.1:18920';
const get = async (base: string, path: string) => (await fetch(`${base}${path}`)).json();
const json = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes));
const body = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const keys = parsePinnedKeys(process.env.NOUS_LICENSE_KEYS);
assert.ok(keys.size, 'NOUS_LICENSE_KEYS (the lab licence key, printed by tools/oll4-lab.mjs)');

async function license(dlPrivate: Uint8Array, purchaseToken: string) {
  const answer = await fetch(`${licenseUrl}/v1/licenses`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ purchaseToken, dl: b64.encode(dlPublicOf(dlPrivate)), pop: licensePop(dlPrivate, 'spaceapp-license-v1', purchaseToken) }) });
  return { status: answer.status, ...(await answer.json()) } as { status: number; license?: string; plan?: string; exp?: number; error?: string };
}

const dl = newDlKey();
const purchase = `fake-e2e-${b64.encode(crypto.getRandomValues(new Uint8Array(9)))}`;
const issued = await license(dl, purchase);
assert.equal(issued.status, 200);
const payload = readLicense(issued.license, keys, dlPublicOf(dl), Math.floor(Date.now() / 1000));
assert.ok(payload, 'the token is SAL1, signed by the pinned key, for this phone');
console.log(`licence: ${payload.plan}, ${Math.round((payload.exp - payload.iat) / 86400)} days, kid ${payload.kid}`);
assert.equal(readLicense(issued.license, keys, dlPublicOf(newDlKey()), Math.floor(Date.now() / 1000)), null, 'not for another phone');
const relay = relayAccessOf(relayUrl, issued.license!, dl);

const offer = await get(control, '/offer?relay=only');
const { qr, fingerprint } = readPairingCode(offer.qr);
assert.equal(qr.u.length, 0, 'a relay-only code names no address');
assert.ok(qr.r);
await assert.rejects(pairPhone(qr, { deviceName: 'Relay phone', appVersion: '0.3.0' }), /needs Nous Pro/);
await wait(1500);
const { pairing, session } = await pairPhone(qr, { deviceName: 'Relay phone', appVersion: '0.3.0', relay });
console.log('paired through the relay:', fingerprint, pairing.deviceId, pairing.scopes, 'rid kept:', pairing.rid === qr.r, 'origin:', JSON.stringify(pairing.origin));
assert.equal(pairing.rid, qr.r);
console.log('held read /api/auth/me:', (await session.request('GET', '/api/auth/me')).status);
await get(control, `/allow?id=${encodeURIComponent(pairing.deviceId)}`);
session.close();
await wait(1500);

const { session: next } = await connectPhone(pairing, { appVersion: '0.3.0', relay });
console.log('IK through the relay, scopes:', next.scopes);
assert.ok(next.scopes.includes('act'));
const sent = await next.request('POST', '/api/nous/messages', { body: body({ content: 'Sent through the SpaceApp relay' }), contentType: 'application/json' });
console.log('act POST /api/nous/messages:', sent.status);
assert.ok(sent.status < 300);
for (let n = 0; n < 12; n++) await get(control, `/say?text=${encodeURIComponent(`${n} ${'relay-chunk-test.'.repeat(400)}`)}`);
const big = await next.request('GET', '/api/nous/messages');
console.log(`read /api/nous/messages: ${big.status}, ${big.body.length} bytes in 64 KiB frames, ${json(big.body).messages.length} messages`);
assert.equal(big.status, 200);
assert.ok(big.body.length > 65_535);
next.close();
await wait(500);

const refused = async (label: string, access: typeof relay) => {
  const error = await connectPhone(pairing, { appVersion: '0.3.0', relay: access }).then(() => null, (failure: unknown) => failure);
  assert.ok(error instanceof MobileClosed && error.relay && !error.unpaired, label);
  console.log(`${label}: ${error.code} ${error.message} (pairing kept)`);
};
await refused('no licence', { ...relay, license: 'SAL1.e30.AAAA' });
await refused("another phone's licence key", relayAccessOf(relayUrl, issued.license!, newDlKey()));
// SpaceApp removes this phone while it is connected through the relay: its 4403 reaches the phone as the relay's 4503 (oll4-cloud
// PEER_CLOSE_OFFSET), which is SpaceApp's verdict: unpaired, the red screen (brief asevt:DT0xMgQOQeNX; before it, 1000 "peer-closed").
const { session: last } = await connectPhone(pairing, { appVersion: '0.3.0', relay });
const ended = new Promise<MobileClosed>((resolve) => last.listen((event) => { if (event.type === 'closed' && event.closed) resolve(event.closed); }));
await get(control, `/revoke?id=${encodeURIComponent(pairing.deviceId)}`);
// SpaceApp's single revoke does not close an open channel (only the compromised rotation does): the phone's next request meets its 4403.
await last.request('GET', '/api/auth/me').catch(() => undefined);
const gone = await Promise.race([ended, wait(10_000).then(() => null)]);
assert.ok(gone instanceof MobileClosed && gone.unpaired && gone.code === 4403 && !gone.relay, `unpaired through the relay (got ${gone?.code} relay=${gone?.relay})`);
console.log(`SpaceApp unpaired the phone through the relay: ${gone.code} unpaired=${gone.unpaired}: ${gone.message}`);
await get(cloud, `/revoke?token=${encodeURIComponent(purchase)}`);
await refused('purchase revoked', relay);
const again = await license(dl, purchase);
console.log('licence after the revoke:', again.status, again.error);
console.log('mobile-channel relay e2e: ok');
process.exit(0);
