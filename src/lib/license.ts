// Nous Pro on this phone (plan clipboard:kTV3y2lwO-99 phase 2b, design §8.2): the device licence key DL (Ed25519, one per install, in the
// Keystore-backed secure store), the SAL1 licence the licence service issues for a Play purchase, its renewal, and the relay it opens.
// Without a valid licence the phone is Free: direct pairings keep working and nothing is lost.
import { vaultBase64url as b64 } from '@space/contracts/vault-crypto';

import { dlPublicOf, licensePop, newDlKey, parsePinnedKeys, pushHandleRequest, readLicense, relayAccessOf, renewDue, type LicensePayload, type StoredLicense } from './license-logic';
import type { RelayAccess } from './mobile-channel';
import { secure } from './secure';

// shortcut: no production licence key is pinned until the operator's KMS key exists (open point 3), so release builds stay Free; set
// EXPO_PUBLIC_LICENSE_KEYS ("kid:b64u,…", current and next) with it.
const KEYS = parsePinnedKeys(process.env.EXPO_PUBLIC_LICENSE_KEYS);
export const RELAY_URL = process.env.EXPO_PUBLIC_RELAY_URL || 'wss://relay.oll4.com';
const LICENSE_URL = process.env.EXPO_PUBLIC_LICENSE_URL || 'https://license.oll4.com';
const PUSH_URL = process.env.EXPO_PUBLIC_PUSH_URL || 'https://push.oll4.com';
const DL_KEY = 'nous.license.dl';
const LICENSE_KEY = 'nous.license';

let dlCache: Uint8Array | null = null;
async function dlKey(): Promise<Uint8Array> {
  if (dlCache) return dlCache;
  const stored = await secure.get(DL_KEY);
  if (stored) return (dlCache = b64.decode(stored));
  const made = newDlKey();
  await secure.set(DL_KEY, b64.encode(made));
  return (dlCache = made);
}

async function stored(): Promise<StoredLicense | null> {
  try { const raw = await secure.get(LICENSE_KEY); return raw ? (JSON.parse(raw) as StoredLicense) : null; } catch { return null; }
}

export interface ProState { payload: LicensePayload | null; stored: StoredLicense | null }
/** The licence as this phone reads it: a payload while Pro holds, else null (Free); `stored` stays for renewal and Restore. */
export async function proState(nowS = Math.floor(Date.now() / 1000)): Promise<ProState> {
  const kept = await stored();
  return { payload: kept ? readLicense(kept.token, KEYS, dlPublicOf(await dlKey()), nowS) : null, stored: kept };
}

const REFUSED: Record<string, string> = {
  'not-entitled': 'Google Play does not show this subscription as active and acknowledged yet.',
  'purchase-revoked': 'This purchase was refunded or revoked.',
  'device-limit': 'This subscription already serves 10 phones.',
  'rate-limit': 'Too many licence requests for this purchase; try again in an hour.',
  'unknown-product': 'This product is not Nous Pro.',
  'play-unavailable': 'Google Play could not be asked; try again shortly.',
};
/** Asks the licence service for a token for this Play purchase (pop by DL over the purchase token) and keeps it. */
export async function obtainLicense(purchaseToken: string, productId: string): Promise<LicensePayload> {
  const dl = await dlKey();
  const answer = await fetch(`${LICENSE_URL}/v1/licenses`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ purchaseToken, dl: b64.encode(dlPublicOf(dl)), pop: licensePop(dl, 'spaceapp-license-v1', purchaseToken) }) });
  const body = (await answer.json().catch(() => ({}))) as { license?: string; error?: string };
  if (!answer.ok || !body.license) throw new Error(REFUSED[body.error ?? ''] ?? `The licence service answered ${answer.status}.`);
  const payload = readLicense(body.license, KEYS, dlPublicOf(dl), Math.floor(Date.now() / 1000));
  if (!payload) throw new Error('The licence service sent a licence this app cannot check (its key is not pinned in this build).');
  await secure.set(LICENSE_KEY, JSON.stringify({ token: body.license, purchaseToken, productId } satisfies StoredLicense));
  return payload;
}

// One renewal at a time, and none for 10 minutes after one failed: every connection asks, and the licence service rate-limits a purchase.
let renewAt = 0;
/** With less than 4 days left, asks again with the same purchase; a refusal or no network keeps the token until it ends (then Free). */
export async function renewLicense(): Promise<void> {
  const { payload, stored: kept } = await proState();
  if (!kept || (payload && !renewDue(payload, Math.floor(Date.now() / 1000))) || Date.now() < renewAt) return;
  renewAt = Date.now() + 10 * 60_000;
  await obtainLicense(kept.purchaseToken, kept.productId).then(() => { renewAt = 0; },
    (error: unknown) => console.warn(`nous pro: renewal refused: ${error instanceof Error ? error.message : String(error)}`));
}

/** The push service's handle for this phone's FCM token while Pro holds (design §8.1); null on Free. The same token keeps its handle. */
export async function pushHandleFor(fcmToken: string): Promise<string | null> {
  await renewLicense();
  const { payload, stored: kept } = await proState();
  if (!payload || !kept) return null;
  const answer = await fetch(`${PUSH_URL}/v1/handles`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(pushHandleRequest(fcmToken, kept.token, await dlKey())) });
  const body = (await answer.json().catch(() => ({}))) as { pushHandle?: string; error?: string };
  if (!answer.ok || !body.pushHandle) throw new Error(`The push service answered ${answer.status}${body.error ? ` (${body.error})` : ''}.`);
  return body.pushHandle;
}

/** The relay for this phone while Pro holds; null on Free. */
export async function relayAccess(): Promise<RelayAccess | null> {
  await renewLicense();
  const { payload, stored: kept } = await proState();
  return payload && kept ? relayAccessOf(RELAY_URL, kept.token, await dlKey()) : null;
}
