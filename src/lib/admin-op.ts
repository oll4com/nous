import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { vaultCanonicalJson } from '@space/contracts/vault';

// shortcut: mirrors mobileAdminOpSigningInput (SpaceApp contracts c94082d547, pinned in mobile-vectors.check.ts); import it from
// '@space/contracts/mobile-channel' once vendor/space-contracts is synced past that commit.
/** The bytes the decide key signs for an ADMIN operation over the channel: method, path (no query) and the exact body, null for none. */
export const adminOpSigningInput = (method: string, path: string, body: unknown): Uint8Array =>
  new TextEncoder().encode(`spaceapp-admin-op-v1\n${method.toUpperCase()} ${path}\n${bytesToHex(sha256(new TextEncoder().encode(vaultCanonicalJson(body ?? null))))}`);
