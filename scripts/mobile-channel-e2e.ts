// End to end: the app's phone-channel client (src/lib/mobile-channel.ts) against a test SpaceApp (the pane's tools/mobile-test-server.mjs,
// /srv/space's real routes in memory). Pair, read while held, act refused while held, Allow, IK reconnect, read, Revoke, refused.
// Usage: node scripts/mobile-channel-e2e.ts [control=http://127.0.0.1:18913]
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { MobileClosed, connectPhone, pairPhone, readPairingCode } from '../src/lib/mobile-channel.ts';

const control = process.argv[2] ?? 'http://127.0.0.1:18913';
const get = async (path: string) => (await fetch(`${control}${path}`)).json();
const json = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes));
const body = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

const offer = await get('/offer?host=127.0.0.1:18912');
const { qr, label, fingerprint } = readPairingCode(offer.qr);
assert.equal(fingerprint, offer.fingerprint, 'the fingerprint the phone shows is the one Settings shows');
console.log('code:', label, fingerprint);

// CODE-2 (SpaceApp be031ca0ab and later): an app below the update floor is closed 4426 with the minimum in the reason, before pairing.
const old = await pairPhone(readPairingCode((await get('/offer?host=127.0.0.1:18912')).qr).qr, { deviceName: 'Old phone', appVersion: '0.2.17' }).then(() => null, (error: unknown) => error);
console.log('pair at 0.2.17:', old instanceof MobileClosed ? `${old.code} ${old.reason}` : old);
assert.ok(old instanceof MobileClosed && old.code === 4426);
assert.equal(JSON.parse(old.reason).minVersion, '0.2.18');

// A Play Integrity token in the pair request: SpaceApp without a Cloud project ignores it and pairs (the gate is off).
let integrityAsked = 0;
const token = ['eyJhbGciOiJBMjU2S1cifQ', 'k'.repeat(54), 'iv0123456789', 'c'.repeat(300), 't'.repeat(22)].join('.');
const { pairing, session } = await pairPhone(qr, { deviceName: 'E2E phone', appVersion: '0.3.0', integrity: async () => { integrityAsked += 1; return token; } });
assert.equal(integrityAsked, 1);
console.log('paired:', pairing.deviceId, pairing.scopes);
assert.deepEqual(pairing.scopes, ['read']);
const me = await session.request('GET', '/api/auth/me');
assert.equal(me.status, 200);
console.log('held read /api/auth/me:', me.status, json(me.body).user?.email);
const held = await session.request('POST', '/api/nous/messages', { body: body({ content: 'from the phone' }), contentType: 'application/json' });
console.log('held act POST /api/nous/messages:', held.status, json(held.body).error?.code);
assert.equal(held.status, 403);

await get(`/allow?id=${encodeURIComponent(pairing.deviceId)}`);
await get('/say?text=Hello%20over%20the%20channel');
session.close();

const { session: next } = await connectPhone(pairing, { appVersion: '0.3.0' });
console.log('IK scopes after Allow:', next.scopes);
assert.ok(next.scopes.includes('act'));
const messages = await next.request('GET', '/api/nous/messages', { int: token });
assert.equal(messages.status, 200);
console.log('read /api/nous/messages:', messages.status, json(messages.body).messages?.map((message: { content: string }) => message.content));
const sent = await next.request('POST', '/api/nous/messages', { body: body({ content: 'Sent from the phone channel' }), contentType: 'application/json' });
console.log('act POST /api/nous/messages:', sent.status);
assert.ok(sent.status < 300);

const stale = await connectPhone(pairing, { appVersion: '0.2.17' }).then(() => null, (error: unknown) => error);
console.log('connect at 0.2.17:', stale instanceof MobileClosed ? `${stale.code} ${stale.reason}` : stale);
assert.ok(stale instanceof MobileClosed && stale.code === 4426 && !stale.unpaired, 'too old is not unpaired: the pairing stays for after the update');

await get(`/revoke?id=${encodeURIComponent(pairing.deviceId)}`);
const refused = await next.request('GET', '/api/nous/messages').then(() => null, (error: unknown) => error);
const again = await connectPhone(pairing, { appVersion: '0.3.0' }).then(() => null, (error: unknown) => error);
console.log('after Revoke:', refused instanceof MobileClosed ? refused.code : refused, '| connect:', again instanceof MobileClosed ? `${again.code} ${again.message}` : again);
assert.ok(again instanceof MobileClosed && again.unpaired);
console.log('mobile-channel e2e: ok');
process.exit(0);
