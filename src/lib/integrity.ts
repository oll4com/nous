// Play Integrity (MASVS L2 RESILIENCE-1/2/4, plan clipboard:kTV3y2lwO-99 step 7, SpaceApp be031ca0ab mobile/integrity.ts): a standard
// integrity token whose requestHash binds Google's verdict to one pairing (the Noise handshake hash) or one signed answer (its signing
// input). Only the contracts are imported, so integrity.check.ts runs it in Node.
import { mobileIntegrityRequestHash, mobilePairRequestSchema } from '@space/contracts/mobile-channel';

/** The Cloud project linked to the Play Console app (a build-time number). shortcut: none yet (the operator's), so no token is asked for; set EXPO_PUBLIC_PLAY_CLOUD_PROJECT_NUMBER once it exists. */
export const PLAY_CLOUD_PROJECT = process.env.EXPO_PUBLIC_PLAY_CLOUD_PROJECT_NUMBER ?? '';

/**
 * The token for `purpose` over `data`, or undefined: no project number, no native module, Play refused, or a token SpaceApp's schema would
 * refuse (it would fail the whole pairing). Never throws: SpaceApp decides what a missing token means (nothing while its check is off).
 */
export async function integrityToken(purpose: 'pair' | 'decide', data: Uint8Array, request: ((project: string, requestHash: string) => Promise<string>) | undefined,
  project = PLAY_CLOUD_PROJECT): Promise<string | undefined> {
  if (!request || !/^\d{1,20}$/.test(project)) return undefined;
  const token = await request(project, mobileIntegrityRequestHash(purpose, data)).catch((error: unknown) => {
    console.warn(`nous: Play Integrity refused: ${String(error).slice(0, 160)}`);
    return undefined;
  });
  return token !== undefined && mobilePairRequestSchema.shape.integrityToken.safeParse(token).success ? token : undefined;
}
