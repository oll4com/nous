// Self-check: node src/lib/license-logic.check.ts. A SAL1 licence reads only when signed by a pinned key, for this phone's DL, and in date.
import assert from 'node:assert/strict';
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { vaultBase64url as b64 } from '@space/contracts/vault-crypto';
// @ts-ignore: Node needs the extension.
import { dlPublicOf, newDlKey, parsePinnedKeys, proOfferText, pushHandleRequest, readLicense, renewDue } from './license-logic.ts';

const issuer = ed25519.utils.randomSecretKey();
const keys = parsePinnedKeys(`lic-1:${b64.encode(ed25519.getPublicKey(issuer))}, bad:xyz`);
assert.deepEqual([...keys.keys()], ['lic-1']);
const dl = dlPublicOf(newDlKey());
const now = 1_800_000_000;
const sign = (fields: Record<string, unknown>, key = issuer) => {
  const body = b64.encode(new TextEncoder().encode(JSON.stringify({ v: 1, kid: 'lic-1', jti: 'j', plan: 'PRO', iat: now, nbf: now, exp: now + 7 * 86400, dk: b64.encode(sha256(dl)), inst: 1, ...fields })));
  return `SAL1.${body}.${b64.encode(ed25519.sign(new TextEncoder().encode(`SAL1.${body}`), key))}`;
};
assert.equal(readLicense(sign({}), keys, dl, now)?.plan, 'PRO');
assert.equal(readLicense(sign({ nbf: now + 200 }), keys, dl, now)?.plan, 'PRO', 'clock skew allowed');
assert.equal(readLicense(sign({ nbf: now + 400 }), keys, dl, now), null, 'not yet valid');
assert.equal(readLicense(sign({}), keys, dl, now + 7 * 86400), null, 'expired: Free');
assert.equal(readLicense(sign({}), keys, dlPublicOf(newDlKey()), now), null, 'another phone\'s licence');
assert.equal(readLicense(sign({}, ed25519.utils.randomSecretKey()), keys, dl, now), null, 'unpinned signer');
assert.equal(readLicense(sign({ kid: 'other' }), keys, dl, now), null, 'unknown kid');
assert.equal(readLicense(sign({ extra: 1 }), keys, dl, now), null, 'extra field');
const [head, body, sig] = sign({}).split('.');
assert.equal(readLicense(`${head}.${body}x.${sig}`, keys, dl, now), null, 'tampered');
const payload = readLicense(sign({}), keys, dl, now)!;
assert.equal(renewDue(payload, now + 2 * 86400), false);
assert.equal(renewDue(payload, now + 4 * 86400), true);
// proOfferText: the 14-day trial on the subscription button (plan clipboard:kTV3y2lwO-99 step 6), Play's ISO 8601 periods.
assert.equal(proOfferText({ title: 'Nous Pro', price: '$6.00', period: 'P1M', trialPeriod: 'P14D' }), 'Nous Pro · 14 days free, then $6.00 a month', 'proOfferText: trial');
assert.equal(proOfferText({ title: 'Nous Pro', price: '$6.00', period: 'P1M', trialPeriod: 'P2W' }), 'Nous Pro · 14 days free, then $6.00 a month', 'proOfferText: trial in weeks');
assert.equal(proOfferText({ title: 'Nous Pro', price: '$49.00', period: 'P1Y', trialPeriod: null }), 'Nous Pro · $49.00 a year', 'proOfferText: no trial (used, or none offered)');
assert.equal(proOfferText({ title: 'Nous Pro', price: '$6.00', period: 'P3M' }), 'Nous Pro · $6.00', 'proOfferText: unknown period, the price alone');
const greek: Record<string, string> = { '{days} days free, then {price}': '{days} ημέρες δωρεάν, μετά {price}', '{price} a month': '{price} τον μήνα' };
assert.equal(proOfferText({ title: 'Nous Pro', price: '6,00 €', period: 'P1M', trialPeriod: 'P14D' }, (text, vars) => (greek[text] ?? text).replace(/\{(\w+)\}/g, (_, key: string) => String(vars?.[key]))),
  'Nous Pro · 14 ημέρες δωρεάν, μετά 6,00 € τον μήνα', 'proOfferText: translated');
console.log('license-logic: ok');

// Push wake (design §8.1): the handle request proves DL over "spaceapp-push-v1" ‖ the FCM token, as oll4-cloud push verifyPop checks it.
{
  const dl = newDlKey();
  const request = pushHandleRequest('fcm:token_1-x', 'SAL1.a.b', dl);
  assert.deepEqual(Object.keys(request), ['fcmToken', 'license', 'dl', 'pop'], 'the push service refuses any other field');
  assert.equal(request.dl, b64.encode(dlPublicOf(dl)));
  assert.ok(ed25519.verify(b64.decode(request.pop), new TextEncoder().encode('spaceapp-push-v1fcm:token_1-x'), b64.decode(request.dl)));
  assert.ok(!ed25519.verify(b64.decode(request.pop), new TextEncoder().encode('spaceapp-license-v1fcm:token_1-x'), b64.decode(request.dl)), 'bound to push');
  console.log('license-logic push handle: ok');
}
