import { requireOptionalNativeModule } from 'expo';

interface NousDecideKeyModule {
  /** Makes the decide key with the pairing's challenge (Nous Pro 1c §4); the leaf SPKI and the attestation chain, DER as base64url, leaf first. */
  create(alias: string, challenge: string): Promise<{ spki: string; chain: string[] }>;
  /** A biometric prompt (the title, and the answer it signs as subtitle), then ECDSA P-256/SHA-256 over `data` (base64url); the DER signature as base64url. */
  sign(alias: string, data: string, title: string, subtitle: string): Promise<string>;
  /** Where the decide key lives (secure hardware or software) and whether a new biometric voids it; null without the key. */
  keyFacts(alias: string): Promise<{ hardware: boolean; invalidatedByBiometricEnrollment: boolean } | null>;
  /** su on the usual paths or a test-keys build: a warning only (review A7). */
  rooted(): boolean;
  /** MASVS RESILIENCE-2/4, warn only: the signing certificate's SHA-256 (hex, null if unread), a debugger attached, Frida's agent loaded. */
  tamper(): { signer: string | null; debugger: boolean; hooked: boolean };
  /** Whether Android lets this build open http:// (lab builds only; a release build allows none). */
  cleartextAllowed(): boolean;
  remove(alias: string): Promise<void>;
  /** A Play Integrity standard token for the Cloud project, bound to `requestHash`; rejects when Play cannot give one. */
  integrityToken(cloudProjectNumber: string, requestHash: string): Promise<string>;
  /** FLAG_SECURE on the app's window: no screenshots, screen recordings or Recents thumbnail while on. */
  secureScreen(on: boolean): Promise<void>;
}

/** Null where there is no native module (the web preview): the phone pairs without decide. */
export const NousDecideKey = requireOptionalNativeModule<NousDecideKeyModule>('NousDecideKey');
