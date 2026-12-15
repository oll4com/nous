// Self-check: node src/lib/integrity.check.ts. Play Integrity's client side (MASVS L2, SpaceApp be031ca0ab): the token is asked for only
// with a Cloud project number, bound to SpaceApp's own request hash, and anything Play or SpaceApp's schema would not take becomes "no
// token" (pairing goes on); the pair request and the req frame carry it in the fields SpaceApp reads.
import assert from 'node:assert/strict';
import { decodeMobileFrame, encodeMobileFrame, mobileIntegrityRequestHash, mobilePairRequestSchema } from '@space/contracts/mobile-channel';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { integrityToken, PLAY_CLOUD_PROJECT } from './integrity.ts';

const token = ['eyJhbGciOiJBMjU2S1ciLCJlbmMiOiJBMjU2R0NNIn0', 'k'.repeat(54), 'iv0123456789', 'c'.repeat(300), 't'.repeat(22)].join('.');
const hash = new Uint8Array(32).fill(7);
const asked: Array<[string, string]> = [];
const play = async (project: string, requestHash: string) => { asked.push([project, requestHash]); return token; };

// No project number (this build: the operator has no Cloud project yet): no call at all, no token, no throw.
assert.equal(PLAY_CLOUD_PROJECT, '');
assert.equal(await integrityToken('pair', hash, play), undefined);
assert.equal(await integrityToken('pair', hash, play, 'not-a-number'), undefined);
assert.equal(await integrityToken('pair', hash, undefined, '123456789012'), undefined, 'no native module (web, old build)');
assert.equal(asked.length, 0);

// With one: SpaceApp's request hash for that purpose and data.
assert.equal(await integrityToken('pair', hash, play, '123456789012'), token);
assert.equal(await integrityToken('decide', hash, play, '123456789012'), token);
assert.deepEqual(asked, [['123456789012', mobileIntegrityRequestHash('pair', hash)], ['123456789012', mobileIntegrityRequestHash('decide', hash)]]);
assert.notEqual(asked[0]![1], asked[1]![1]);

// Play refuses (no Play services, a network error, an invalid provider): no token, no throw.
const warned = console.warn;
console.warn = () => undefined;
assert.equal(await integrityToken('pair', hash, async () => { throw new Error('-100 Play Store not found'); }, '1'), undefined);
console.warn = warned;
// A token SpaceApp's schema refuses would fail the whole pair request: dropped instead.
assert.equal(await integrityToken('pair', hash, async () => 'not a token', '1'), undefined);
assert.equal(await integrityToken('pair', hash, async () => `${token}.extra.parts`, '1'), undefined);

// Where it rides: integrityToken in the pair request, `int` in a signed answer's req frame (the vendored contracts SpaceApp checks with).
const pair = { deviceName: 'Pixel', app: 'nous', appVersion: '0.2.22', platform: 'android', wantScopes: ['read', 'act', 'decide'] } as const;
assert.equal(mobilePairRequestSchema.parse({ ...pair, integrityToken: token }).integrityToken, token);
const frame = { type: 'req', header: { id: 3, m: 'POST', p: '/api/nous/decisions/x/answer', sig: 's'.repeat(96), int: token }, body: new Uint8Array(0) } as const;
assert.deepEqual(decodeMobileFrame(encodeMobileFrame(frame)), frame);
console.log('integrity: ok');
