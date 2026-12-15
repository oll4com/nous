// Nous Pro 1c pinned key against a test SpaceApp (the pane's tools/mobile-test-server.mjs: /srv/space-dev's real routes in memory): pair and
// Allow, then Settings' Rotate keys. Routine: the next IK gets the signed statement and the app re-pins to the new fingerprint; compromised:
// the old key no longer answers and every phone is revoked, so IK closes 4403 (the app's red screen).
// Usage: node scripts/mobile-channel-rotation.ts [control=http://127.0.0.1:18913]
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { MobileClosed, connectPhone, pairPhone, readPairingCode } from '../src/lib/mobile-channel.ts';
import { mobileInstanceFingerprint } from '@space/contracts/mobile-noise';
import { vaultBase64url as b64 } from '@space/contracts/vault-crypto';

const control = process.argv[2] ?? 'http://127.0.0.1:18913';
const get = async (path: string) => (await fetch(`${control}${path}`)).json();
const fp = (pin: { k: string; i: string }) => mobileInstanceFingerprint(b64.decode(pin.k), b64.decode(pin.i));

const { qr } = readPairingCode((await get('/offer?host=127.0.0.1:18912')).qr);
const { pairing, session } = await pairPhone(qr, { deviceName: 'Rotation phone', appVersion: '0.3.0' });
await get(`/allow?id=${encodeURIComponent(pairing.deviceId)}`);
session.close();
console.log('paired and allowed, pinned', fp(pairing));

const routine = await get('/rotate');
console.log('rotate (routine):', routine.fingerprint, routine.status ?? '');
const first = await connectPhone(pairing, { appVersion: '0.3.0' });
assert.ok(first.repinned, 'the retiring key answers with the signed statement');
assert.equal(fp(first.repinned), routine.fingerprint);
console.log('IK on the retiring key: re-pinned to', fp(first.repinned), '| GET /api/auth/me', (await first.session.request('GET', '/api/auth/me')).status);
first.session.close();
const repinned = { ...pairing, ...first.repinned };
const second = await connectPhone(repinned, { appVersion: '0.3.0' });
assert.equal(second.repinned, null);
assert.equal(second.rotationRefused, false);
console.log('IK on the new key: no statement, GET /api/auth/me', (await second.session.request('GET', '/api/auth/me')).status);
second.session.close();

const exposed = await get('/rotate?compromised=1');
console.log('rotate (compromised):', exposed.fingerprint);
const gone = await connectPhone(repinned, { appVersion: '0.3.0' }).then(() => null, (error: unknown) => error);
assert.ok(gone instanceof MobileClosed && gone.unpaired && !gone.wrongKey);
console.log('IK after Keys exposed:', gone.code, gone.message);
console.log('mobile-channel rotation: ok');
process.exit(0);
