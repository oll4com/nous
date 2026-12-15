// Nous Pro licence (design §8.2, oll4-cloud src/shared/token.ts): SAL1 tokens from the licence service, read here for display and for
// turning the relay on; the relay and push check them for real, so a patched app gains nothing. Pure, so `node` checks it.
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { vaultBase64url as b64 } from '@space/contracts/vault-crypto';

export interface LicensePayload { v: 1; kid: string; jti: string; plan: 'PRO' | 'TEAM'; iat: number; nbf: number; exp: number; dk: string; inst: number }
/** What the phone keeps: the token, and the purchase it came from (renewal asks again with it). */
export interface StoredLicense { token: string; purchaseToken: string; productId: string }

/** The licence service's own allowance for clocks: a token is good from nbf - 300 s. */
export const LICENSE_SKEW_S = 300;
/** Renew with less than 4 days left (design §8.2); a token lives 7. */
export const RENEW_BEFORE_S = 4 * 86400;
/** The Play subscriptions the licence service maps to Pro (oll4-cloud PRODUCTS; placeholders until Play Console has them). */
export const PRO_PRODUCTS = ['spaceapp_pro_monthly', 'spaceapp_pro_yearly'] as const;

const utf8 = new TextEncoder();
const PAYLOAD_KEYS = 'dk,exp,iat,inst,jti,kid,nbf,plan,v';

/** `kid:<b64u raw Ed25519 key>,…` → pinned keys; an entry that is not a 32-byte key is skipped. */
export function parsePinnedKeys(spec: string | undefined): Map<string, Uint8Array> {
  const keys = new Map<string, Uint8Array>();
  for (const entry of (spec ?? '').split(',').map((part) => part.trim()).filter(Boolean)) {
    const [kid, raw] = entry.split(':');
    try { const key = b64.decode(raw ?? ''); if (kid && key.length === 32) keys.set(kid, key); } catch { /* skipped */ }
  }
  return keys;
}

const int = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;

/**
 * The token's payload when it is a SAL1 token signed by a pinned key, for this phone's licence key (`dk`), and not yet expired; else
 * null. Pro ends at `exp` here (no skew after it): the phone falls to Free a few minutes early rather than late.
 */
export function readLicense(token: string | null | undefined, keys: ReadonlyMap<string, Uint8Array>, dlPublic: Uint8Array, nowS: number): LicensePayload | null {
  if (!token || token.length > 2048) return null;
  const [head, body, sig, extra] = token.split('.');
  if (head !== 'SAL1' || !body || !sig || extra !== undefined) return null;
  let payload: LicensePayload;
  try { payload = JSON.parse(new TextDecoder().decode(b64.decode(body))) as LicensePayload; } catch { return null; }
  if (!payload || typeof payload !== 'object' || Object.keys(payload).sort().join(',') !== PAYLOAD_KEYS) return null;
  if (payload.v !== 1 || (payload.plan !== 'PRO' && payload.plan !== 'TEAM') || ![payload.iat, payload.nbf, payload.exp, payload.inst].every(int)) return null;
  const key = keys.get(payload.kid);
  if (!key) return null;
  try { if (!ed25519.verify(b64.decode(sig), utf8.encode(`SAL1.${body}`), key)) return null; } catch { return null; }
  if (payload.dk !== b64.encode(sha256(dlPublic))) return null;
  if (payload.nbf > nowS + LICENSE_SKEW_S || nowS >= payload.exp) return null;
  return payload;
}

export const renewDue = (payload: LicensePayload, nowS: number) => payload.exp - nowS < RENEW_BEFORE_S;

/** The device licence key's signature over a message, base64url: the relay's connect proof (mobile-channel RelayAccess.prove). */
export const proveWith = (dlPrivate: Uint8Array) => (message: Uint8Array) => b64.encode(ed25519.sign(message, dlPrivate));
/** Its proof of possession over context ‖ text: Ed25519(DL, "spaceapp-license-v1" ‖ purchaseToken) for a licence request. */
export const licensePop = (dlPrivate: Uint8Array, context: string, text: string) => proveWith(dlPrivate)(utf8.encode(context + text));

export const dlPublicOf = (dlPrivate: Uint8Array) => ed25519.getPublicKey(dlPrivate);
/** What the relay needs from this phone (mobile-channel RelayAccess). */
/** The push service's handle request (design §8.1, oll4-cloud push /v1/handles): the licence, DL and DL's proof over "spaceapp-push-v1" ‖ the FCM token. */
export const pushHandleRequest = (fcmToken: string, license: string, dlPrivate: Uint8Array) =>
  ({ fcmToken, license, dl: b64.encode(dlPublicOf(dlPrivate)), pop: licensePop(dlPrivate, 'spaceapp-push-v1', fcmToken) });
export const relayAccessOf = (url: string, license: string, dlPrivate: Uint8Array) =>
  ({ url, license, dl: b64.encode(dlPublicOf(dlPrivate)), prove: proveWith(dlPrivate) });
export const newDlKey = () => ed25519.utils.randomSecretKey();

type Translate = (text: string, vars?: Record<string, string | number>) => string;
const fill: Translate = (text, vars) => text.replace(/\{(\w+)\}/g, (slot, key: string) => String(vars?.[key] ?? slot));

/**
 * A subscription offer's button: "Nous Pro · 14 days free, then $6.00 a month" (plan step 6: a 14-day trial), "Nous Pro · $49.00 a year"
 * without one. Play's ISO 8601 periods; an unknown period shows the price alone.
 */
export function proOfferText(offer: { title: string; price: string; period?: string; trialPeriod?: string | null }, t: Translate = fill): string {
  const every: Record<string, string> = { P1W: t('{price} a week', { price: offer.price }), P1M: t('{price} a month', { price: offer.price }),
    P1Y: t('{price} a year', { price: offer.price }) };
  const price = every[offer.period ?? ''] ?? offer.price;
  const trial = /^P(\d+)([DW])$/.exec(offer.trialPeriod ?? '');
  const days = trial ? Number(trial[1]) * (trial[2] === 'W' ? 7 : 1) : 0;
  return `${offer.title} · ${days ? t('{days} days free, then {price}', { days, price }) : price}`;
}
