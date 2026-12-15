// Self-check: node src/lib/pairing-hold.check.ts. MASVS P3-3 (brief asevt:bKNaDfLjYe00): an unsigned "unpaired" verdict holds a pairing,
// only a completed new pairing with the same SpaceApp replaces it, and a cancelled re-pair leaves it whole.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { holdPairing, releaseHold, replacedBy, type HeldPairing } from './pairing-hold.ts';
// @ts-ignore: as above.
import { relayClosed } from './mobile-channel.ts';

const relayOnly: HeldPairing = { deviceId: 'appdev:old', deviceKey: 'dk-old', k: 'k-1', i: 'i-1', origin: '', label: 'SpaceApp home', decideAlias: 'nous-decide-old', scopes: ['read', 'act'], pairedAt: '2026-11-01T10:00:00Z', rid: 'rid-1' };
const other: HeldPairing = { ...relayOnly, deviceId: 'appdev:work', deviceKey: 'dk-work', k: 'k-9', i: 'i-9', label: 'SpaceApp work', rid: 'rid-9' };

// The relay's 4503 still says "unpaired" (the red screen), and is what mobile-link now holds instead of deleting.
assert.equal(relayClosed(4503).unpaired, true, 'pairing-hold: relay 4503 is an unpaired verdict');
const held = holdPairing([relayOnly, other], relayOnly.deviceId, '2026-11-03T05:00:00Z');
const kept = held.find((entry) => entry.deviceId === relayOnly.deviceId)!;
assert.equal(kept.unpairedAt, '2026-11-03T05:00:00Z');
assert.deepEqual({ ...kept, unpairedAt: undefined }, { ...relayOnly, unpairedAt: undefined }, 'pairing-hold: pinned key, identity, device key and decide key all stay');
assert.equal(held.find((entry) => entry.deviceId === other.deviceId)!.unpairedAt, undefined, 'pairing-hold: another SpaceApp is untouched');

// Path 1, the re-pair is cancelled: no new pairing, nothing replaced; Use tries the old pairing once more with its keys.
assert.deepEqual(replacedBy(held, other), [], 'pairing-hold: pairing another SpaceApp replaces nothing');
const retried = releaseHold(held, relayOnly.deviceId);
assert.deepEqual(retried.find((entry) => entry.deviceId === relayOnly.deviceId), relayOnly, 'pairing-hold: a cancelled re-pair leaves the old pairing whole');

// Path 2, a new pairing with the same SpaceApp completes: only then the held one goes (same identity key, or same name and address
// after a real key change).
const fresh = { ...relayOnly, deviceId: 'appdev:new', deviceKey: 'dk-new', decideAlias: 'nous-decide-new', rid: 'rid-2', pairedAt: '2026-11-03T05:02:00Z' };
assert.deepEqual(replacedBy([...held, fresh], fresh).map((entry) => entry.deviceId), [relayOnly.deviceId], 'pairing-hold: the new pairing replaces the held one');
assert.deepEqual(replacedBy([...held, fresh], { ...fresh, k: 'k-2', i: 'i-2' }).map((entry) => entry.deviceId), [relayOnly.deviceId], 'pairing-hold: also after a real key change');
assert.deepEqual(replacedBy([relayOnly, other, fresh], fresh), [], 'pairing-hold: a pairing that is not held is never replaced');
console.log('pairing-hold: ok (unpaired holds, cancelled re-pair keeps it, a new pairing replaces it)');
