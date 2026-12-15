// MASVS P3-3 (brief asevt:bKNaDfLjYe00): "this phone is unpaired" (SpaceApp's 4403, the relay's 4503, or a reply without the pinned key)
// is never signed by the pinned key, so a hostile relay or anyone in between can say it. It shows the red screen but deletes nothing: the
// pairing is held with its pinned key, device key, decide key and offline copy, and only a completed new pairing with the same SpaceApp
// replaces it. Removing it by hand still deletes it at once.
import type { MobilePairing } from './mobile-channel';

export type HeldPairing = MobilePairing & { unpairedAt?: string };

/** Marks the pairing as unpaired by its SpaceApp's (or the relay's) word; everything else in it stays. */
export const holdPairing = (pairings: HeldPairing[], deviceId: string, at: string): HeldPairing[] =>
  pairings.map((entry) => (entry.deviceId === deviceId ? { ...entry, unpairedAt: at } : entry));

/** Using a held pairing again tries it once more (a forged verdict then simply works); a real one holds it again. */
export const releaseHold = (pairings: HeldPairing[], deviceId: string): HeldPairing[] =>
  pairings.map((entry) => {
    if (entry.deviceId !== deviceId || !entry.unpairedAt) return entry;
    const { unpairedAt: _held, ...kept } = entry;
    return kept;
  });

/** The same SpaceApp: its identity key, or (after a real key change, restored without its keys) its name at the same address. */
const sameSpaceApp = (a: MobilePairing, b: MobilePairing) => a.i === b.i || (a.label === b.label && a.origin === b.origin);

/** After `fresh` paired (the XXpsk3 handshake and SpaceApp's `paired` frame done): the held pairings it replaces. */
export const replacedBy = (pairings: HeldPairing[], fresh: MobilePairing): HeldPairing[] =>
  pairings.filter((entry) => entry.deviceId !== fresh.deviceId && entry.unpairedAt && sameSpaceApp(entry, fresh));
