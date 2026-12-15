// Self-check: node src/lib/mobile-vectors.check.ts. The vendored channel crypto passes SpaceApp's own vectors (phase-1c contract §0):
// Cacophony for XXpsk3 and IK, then the fixed psk, fingerprint, content hashes and signing input of contracts/tests.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MobileNoiseHandshake, mobileInstanceFingerprint, mobilePairingPsk, noiseKeyPair, type MobileNoisePattern } from '@space/contracts/mobile-noise';
import { adminOpSigningInput } from './admin-op.ts';
import { mobileAnswerSigningInput, mobileAskContentHash, mobileDecisionContentHash, mobileGoalContentHash } from '@space/contracts/mobile-channel';

const hex = (text: string) => Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));
const toHex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
const bytes = (start: number, length: number) => Uint8Array.from({ length }, (_, index) => start + index);
type Vector = { protocol_name: string; init_prologue: string; resp_prologue: string; init_static: string; init_ephemeral: string; resp_static: string; resp_ephemeral: string;
  init_remote_static?: string; init_psks?: string[]; resp_psks?: string[]; handshake_hash: string; messages: Array<{ payload: string; ciphertext: string }> };
const { vectors } = JSON.parse(readFileSync(new URL('./fixtures/noise-vectors.json', import.meta.url), 'utf8')) as { vectors: Vector[] };

assert.ok(vectors.length > 0);
for (const vector of vectors) {
  const pattern = vector.protocol_name.split('_')[1] as MobileNoisePattern;
  const initiator = new MobileNoiseHandshake({ pattern, initiator: true, prologue: hex(vector.init_prologue), s: noiseKeyPair(hex(vector.init_static)),
    e: noiseKeyPair(hex(vector.init_ephemeral)), ...(vector.init_remote_static ? { rs: hex(vector.init_remote_static) } : {}), ...(vector.init_psks ? { psk: hex(vector.init_psks[0]!) } : {}) });
  const responder = new MobileNoiseHandshake({ pattern, initiator: false, prologue: hex(vector.resp_prologue), s: noiseKeyPair(hex(vector.resp_static)),
    e: noiseKeyPair(hex(vector.resp_ephemeral)), ...(vector.resp_psks ? { psk: hex(vector.resp_psks[0]!) } : {}) });
  let index = 0;
  for (; !initiator.complete; index++) {
    const { payload, ciphertext } = vector.messages[index]!;
    const [writer, reader] = index % 2 === 0 ? [initiator, responder] : [responder, initiator];
    assert.equal(toHex(writer.writeMessage(hex(payload))), ciphertext, `${vector.protocol_name} message ${index}`);
    assert.equal(toHex(reader.readMessage(hex(ciphertext))), payload);
  }
  assert.equal(toHex(initiator.handshakeHash), vector.handshake_hash);
  const [app, instance] = [initiator.split(), responder.split()];
  for (; index < vector.messages.length; index++) {
    const { payload, ciphertext } = vector.messages[index]!;
    const [writer, reader] = index % 2 === 0 ? [app, instance] : [instance, app];
    assert.equal(toHex(writer.encrypt(hex(payload))), ciphertext, `${vector.protocol_name} transport ${index}`);
    assert.equal(toHex(reader.decrypt(hex(ciphertext))), payload);
  }
}

// contracts/tests/mobile-noise.test.ts and mobile-channel.test.ts (values computed independently there with Python).
assert.equal(toHex(mobilePairingPsk(bytes(100, 16), bytes(0, 32), bytes(32, 32), bytes(0, 8))), 'e68ce97d0f7af28e314da7295cf89eb4acc0fb2225554a58b7d511598a7b6e66');
assert.equal(mobileInstanceFingerprint(bytes(0, 32), bytes(32, 32)), '3XEN-WSR7-6KCS-N62K-UWP6-AV54');
const decision = { id: 'nous_decision:abc123', category: 'RELEASE', title: 'Publish 1.2.0', body: 'Candidate 0123abcd.', recommendation: 'Approve',
  action: { kind: 'RELEASE_APPROVE', train: 'rt:1' } };
assert.equal(mobileDecisionContentHash(decision), 'd0df6cf382ef4227bca6b5c988a50680d909253923fdb5fe36d7f94dd5f68cf2');
assert.equal(mobileAskContentHash({ id: 'notif:1', question: 'Send the invoice?', options: ['Send', 'Hold'], recommended: 'Send' }), '39be0ead49e0122c2280fa25d780082bfe7f36366ea5abce31ba68d2996f3df9');
assert.equal(new TextDecoder().decode(mobileAnswerSigningInput('decide', decision.id, mobileDecisionContentHash(decision), { answer: 'approve', note: 'ok' })),
  'spaceapp-decide-v1\nnous_decision:abc123\nd0df6cf382ef4227bca6b5c988a50680d909253923fdb5fe36d7f94dd5f68cf2\nf80020aca9e0f94642b85fa9c1822d246ddbf20a2395cc23684104364f1a32e2');
// C9: a goal delete signs the answer "delete" over the goal's id and text (hashes computed independently with Python's json and hashlib).
assert.equal(new TextDecoder().decode(mobileAnswerSigningInput('goal-delete', 'nous_goal:g1', mobileGoalContentHash({ id: 'nous_goal:g1', text: 'Ship Nous Pro.' }), 'delete')),
  'spaceapp-goal-delete-v1\nnous_goal:g1\n0206529ce3fff6b9c89671316d6024f91d4475f1edb98352fb45d6de4e7458f8\nb05a18f448a1d2ebeb4812c35e8978201e645044185f821f7511a5c3b62c7e14');
// Ε13: a raise of Nous's autonomy signs the new level over the shown one; SpaceApp verifies these exact bytes (hash with Python's json and hashlib).
// shortcut: the cast goes with the next sync:contracts (vendor predates the "autonomy" kind).
assert.equal(new TextDecoder().decode(mobileAnswerSigningInput('autonomy' as 'decide', 'nous-autonomy', 'small', 'category')),
  'spaceapp-autonomy-v1\nnous-autonomy\nsmall\nde46a45ced4697015845d3f118403fe727f9bb926139ef920a5832f8e96b7274');
// A plan delete (operator nous_msg:fc0a97db) signs the same way under its own kind (hashes computed with Python's json and hashlib).
assert.equal(new TextDecoder().decode(mobileAnswerSigningInput('plan-delete', 'clipboard:p1', mobileGoalContentHash({ id: 'clipboard:p1', text: '# Plan\n1. Ship.' }), 'delete')),
  'spaceapp-plan-delete-v1\nclipboard:p1\n06de3c9d472ee3b84557e9a5f2bb23da841e3d47c759390ea3f98b90db07fe5b\nb05a18f448a1d2ebeb4812c35e8978201e645044185f821f7511a5c3b62c7e14');
// The ADMIN op signing input, byte for byte as SpaceApp's mobileAdminOpSigningInput (contracts c94082d547) answers it.
assert.equal(new TextDecoder().decode(adminOpSigningInput('post', '/api/admin/server-ops/clean-disk', undefined)),
  'spaceapp-admin-op-v1\nPOST /api/admin/server-ops/clean-disk\n74234e98afe7498fb5daf1f36ac2d78acc339464f950703b8c019892f982b90b');
assert.equal(new TextDecoder().decode(adminOpSigningInput('POST', '/api/admin/server-ops/restart', { service: 'pane-hosts' })),
  'spaceapp-admin-op-v1\nPOST /api/admin/server-ops/restart\n13b5159b6a97865ec6ea809e7d1d42c7bfa18b4a8f59d3465674bcccdfc3c978');
console.log(`mobile-vectors: ok (${vectors.length} Cacophony vectors)`);

// Plan step 5/6 (brief asevt:DT0xMgQOQeNX): SpaceApp's own close through the relay (+100, oll4-cloud ca5f986) is SpaceApp's verdict.
{
  const { relayClosed } = await import('./mobile-channel.ts');
  const unpaired = relayClosed(4503);
  assert.ok(unpaired.code === 4403 && unpaired.unpaired && !unpaired.relay, 'relay 4503 is the red re-pair screen');
  assert.equal(relayClosed(4526).code, 4426, 'relay 4526 is the update screen');
  assert.ok(relayClosed(4403).relay && !relayClosed(4403).unpaired, "the relay's own 4403 (licence revoked) keeps the pairing");
  console.log('mobile-channel relay close: ok (4503 unpaired, 4526 update, relay 4403 licence)');
}
// Review A2: one answer is capped at RESPONSE_MAX; past it the request is refused and its later chunks are dropped.
{
  const { MobileSession, RESPONSE_MAX } = await import('./mobile-channel.ts');
  const { encodeMobileFrame, mobileFrames } = await import('@space/contracts/mobile-channel');
  let feed: (data: Uint8Array) => void = () => undefined;
  const socket = { ws: { send() {}, close() {} }, attach(frame: (data: Uint8Array) => void) { feed = frame; } };
  const plain = { encrypt: (data: Uint8Array) => data, decrypt: (data: Uint8Array) => data, rekeyReceive() {} };
  const session = new MobileSession(socket as never, plain as never, ['read']);
  const small = session.request('GET', '/api/nous');
  feed(encodeMobileFrame({ type: 'res', header: { id: 1, s: 200, more: true }, body: new Uint8Array(10) }));
  feed(encodeMobileFrame({ type: 'chunk', header: { id: 1, seq: 1, more: false }, body: new Uint8Array(5) }));
  assert.equal((await small).body.length, 15);
  const big = session.request('GET', '/api/artifacts/x/file');
  // A body one byte past the cap, framed as SpaceApp frames it (res, then chunks of the same id): refused before the last chunk lands.
  const frames = mobileFrames('res', { id: 2, s: 200 }, new Uint8Array(RESPONSE_MAX + 1));
  frames.forEach((frame) => feed(encodeMobileFrame(frame)));
  await assert.rejects(big, /more than 64 MiB/);
  console.log('mobile-channel response cap: ok');
}

// Nous Pro 1c pinned key: IK against a stand-in SpaceApp (the WebSocket replaced, no network). A message 2 from any key but the pinned one
// is the red screen (wrongKey, unpaired); a rotation signed by the pinned identity re-pins, one signed by another identity is refused.
{
  const { MobileClosed, connectPhone } = await import('./mobile-channel.ts');
  const { mobileHandshakePrologue, signMobileRotation } = await import('@space/contracts/mobile-channel');
  const { vaultBase64url: b64 } = await import('@space/contracts/vault-crypto');
  const { ed25519 } = await import('@noble/curves/ed25519.js');
  let answer: (message: Uint8Array) => Uint8Array = () => new Uint8Array(0);
  class StandIn {
    binaryType = ''; onopen?: () => void; onmessage?: (event: { data: ArrayBuffer }) => void; onclose?: (event: { code: number }) => void; onerror?: () => void;
    constructor() { setTimeout(() => this.onopen?.(), 0); }
    send(data: Uint8Array) { const reply = answer(data); if (reply.length) setTimeout(() => this.onmessage?.({ data: reply.slice().buffer }), 0); }
    close() { setTimeout(() => this.onclose?.({ code: 1000 }), 0); }
  }
  (globalThis as { WebSocket: unknown }).WebSocket = StandIn;
  const k1 = noiseKeyPair(bytes(1, 32)), i1 = bytes(33, 32), k2 = noiseKeyPair(bytes(65, 32)), i2 = bytes(97, 32);
  const device = noiseKeyPair(bytes(129, 32));
  const pairing = { deviceId: 'mobdev:1', deviceKey: b64.encode(device.privateKey), k: b64.encode(k1.publicKey), i: b64.encode(ed25519.getPublicKey(i1)),
    origin: 'https://spaceapp.test', label: 'SpaceApp test', decideAlias: null, scopes: ['read'], pairedAt: new Date().toISOString() };
  const statement = { v: 1 as const, oldFp: mobileInstanceFingerprint(k1.publicKey, ed25519.getPublicKey(i1)), newIS: b64.encode(k2.publicKey),
    newII: b64.encode(ed25519.getPublicKey(i2)), at: new Date().toISOString() };
  const instance = (signer: Uint8Array | null) => (message: Uint8Array) => {
    const responder = new MobileNoiseHandshake({ pattern: 'IK', initiator: false, prologue: mobileHandshakePrologue('ik', null, null), s: k1 });
    responder.readMessage(message);
    const rotation = signer ? JSON.stringify({ statement, signature: signMobileRotation(statement, signer) }) : undefined;
    return responder.writeMessage(new TextEncoder().encode(JSON.stringify({ sessionId: 'mobsess:t', scopes: ['read'], serverTime: Date.now(),
      ...(rotation ? { rotation } : {}), limits: { maxFrame: 65535, maxInFlight: 16 } })));
  };
  answer = () => crypto.getRandomValues(new Uint8Array(96));
  const wrong = await connectPhone(pairing, { appVersion: 'check' }).then(() => null, (error: unknown) => error);
  assert.ok(wrong instanceof MobileClosed && wrong.wrongKey && wrong.unpaired, 'a message 2 from another key is the red screen');
  answer = instance(i1);
  const rotated = await connectPhone(pairing, { appVersion: 'check' });
  assert.deepEqual(rotated.repinned, { k: statement.newIS, i: statement.newII });
  assert.equal(rotated.rotationRefused, false);
  answer = instance(i2);
  const forged = await connectPhone(pairing, { appVersion: 'check' });
  assert.equal(forged.repinned, null);
  assert.equal(forged.rotationRefused, true, 'a rotation the pinned identity did not sign keeps the old pin and warns');
  answer = instance(null);
  const plain = await connectPhone(pairing, { appVersion: 'check' });
  assert.equal(plain.repinned, null);
  assert.equal(plain.rotationRefused, false);
  console.log('mobile-channel pinned key: ok (wrong key, rotation re-pin, forged rotation)');
  process.exit(0);
}
