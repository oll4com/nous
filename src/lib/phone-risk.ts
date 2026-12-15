// Settings > This phone's warnings (review A7; MASVS L2 RESILIENCE-1/2/4, brief asevt:DT0xMgQOQeNX): warn only, never block. The server's
// checks (decide key attestation, signatures, scopes, Play Integrity once on) do not rely on them: a hooked app can hide all of these.

/** The kept Nous release certificate (build scripts/space-app-studio-build.mjs RELEASE_KEYS). shortcut: one signer; add Play's app signing certificate here if Play App Signing ever re-signs Nous. */
export const RELEASE_SIGNERS: readonly string[] = ['fd4581c014540252394c80a0584404b02846d2379562aafd1e3e3c9fe314beb6'];

export interface PhoneFacts { rooted: boolean; softwareKey: boolean; signer: string | null; debugger: boolean; hooked: boolean }

/** The warnings for these facts, most serious first (English keys, translated where shown); none on a clean phone with the release build. */
export function phoneRisks(facts: PhoneFacts): string[] {
  const risks: string[] = [];
  if (facts.debugger || facts.hooked) risks.push('A debugger or an instrumentation tool (such as Frida) is attached to Nous: whoever runs it can read and change what Nous does. Close it unless you started it.');
  if (facts.signer !== null && !RELEASE_SIGNERS.includes(facts.signer.toLowerCase())) risks.push('This copy of Nous is not signed by oll4.com, so it may have been changed. Install Nous from Agent Files › Apps/Android.');
  if (facts.rooted) risks.push('This phone looks rooted. Apps with root can read what Nous keeps on it and get around its locks; keep SpaceApp pairing off unless you trust it.');
  if (facts.softwareKey) risks.push('This phone keeps its decide key in software, not in a TEE or StrongBox: answers it signs are less protected than on a phone with secure hardware.');
  return risks;
}
