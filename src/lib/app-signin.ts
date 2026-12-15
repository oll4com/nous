// SpaceApp's app sign-in, RFC 8252 + PKCE S256 (step4-app-contract.md, server apps/api/src/app-signin.ts). No imports:
// app-signin.check.ts runs it in Node; sign-in.ts supplies the phone's random bytes and SHA-256.

export const APP_ID = 'nous';
export const REDIRECT_URI = 'com.oll4.spaceapp.nous:/oauth2redirect';

export interface StoredSession { token: string; email: string; expiresAt?: string }
/** One attempt's secrets: kept in memory until the attempt ends, never logged or stored. */
export interface Attempt { verifier: string; challenge: string; state: string }

export const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const challengeOf = async (verifier: string, sha256: (data: Uint8Array<ArrayBuffer>) => Promise<Uint8Array>) =>
  base64url(await sha256(new TextEncoder().encode(verifier)));

export async function newAttempt(random: (count: number) => Uint8Array, sha256: (data: Uint8Array<ArrayBuffer>) => Promise<Uint8Array>): Promise<Attempt> {
  const verifier = base64url(random(32));
  return { verifier, challenge: await challengeOf(verifier, sha256), state: base64url(random(16)) };
}

/** No redirect URI and no method: the server knows the app's redirect, and S256 is the only method. */
export const startUrl = (server: string, attempt: Attempt) =>
  `${server}/api/auth/google/start?app=${APP_ID}&challenge=${attempt.challenge}&state=${attempt.state}`;

/** The redirect's code, or null when the answer is not this attempt's (another state, another address, no code). */
export function codeFrom(url: string, state: string): string | null {
  if (!url.startsWith(`${REDIRECT_URI}?`)) return null;
  const query = new URLSearchParams(url.slice(REDIRECT_URI.length + 1));
  const code = query.get('code');
  return code && query.get('state') === state ? code : null;
}

/** A linked decision's Google step-up (Space R10b ticket): true only for stepUp=done at this address with this attempt's state. */
/** The token of a mailed step-up link (`…/#space-step-up=<token>`), pasted whole or alone; null if it is neither (web StepUpConfirm's rule). */
export function mailedStepUpToken(pasted: string): string | null {
  return /(?:space-step-up=)?([A-Za-z0-9_-]{32,})\s*$/.exec(pasted.trim())?.[1] ?? null;
}

export function stepUpDone(url: string | undefined, state: string): boolean {
  if (!url?.startsWith(`${REDIRECT_URI}?`)) return false;
  const query = new URLSearchParams(url.slice(REDIRECT_URI.length + 1));
  return query.get('stepUp') === 'done' && query.get('state') === state;
}

export type Redeemed = { kind: 'ok'; session: StoredSession } | { kind: 'start-over' } | { kind: 'wait' };

/** POST /api/auth/app-handoff: no cookie, no CSRF header; a failed try burns the code. */
export async function redeem(server: string, code: string, codeVerifier: string, deviceName: string): Promise<Redeemed> {
  let response: Response;
  try {
    response = await fetch(`${server}/api/auth/app-handoff`, {
      method: 'POST', credentials: 'omit',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ app: APP_ID, code, codeVerifier, deviceName }),
    });
  } catch {
    throw new Error('SpaceApp could not be reached. Check the server address and the WireGuard tunnel.');
  }
  if (response.status === 429) return { kind: 'wait' };
  if (!response.ok) throw new Error(`SpaceApp answered ${response.status}.`);
  const body = await response.json().catch(() => null) as { authenticated?: boolean; token?: unknown; user?: { email?: string }; expiresAt?: string } | null;
  if (body?.authenticated !== true || typeof body.token !== 'string' || !body.token) return { kind: 'start-over' };
  return { kind: 'ok', session: { token: body.token, email: body.user?.email ?? '', expiresAt: body.expiresAt } };
}

export interface SignInDeps {
  random(count: number): Uint8Array;
  sha256(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array>;
  /** The system browser's auth session (expo-web-browser openAuthSessionAsync). */
  open(url: string, redirectUrl: string): Promise<{ type: string; url?: string }>;
  deviceName: string;
}

/** Steps 1-4; errors carry the text to show, never a code, verifier or token. The attempt's secrets end with this call. */
export async function signIn(server: string, deps: SignInDeps): Promise<StoredSession> {
  const attempt = await newAttempt(deps.random, deps.sha256);
  const result = await deps.open(startUrl(server, attempt), REDIRECT_URI);
  if (result.type !== 'success' || !result.url) throw new Error('Sign-in did not finish. Try again.');
  const code = codeFrom(result.url, attempt.state);
  if (!code) throw new Error('That answer was not for this sign-in, so Nous did not use it. Try again.');
  const redeemed = await redeem(server, code, attempt.verifier, deps.deviceName);
  if (redeemed.kind === 'wait') throw new Error('Too many sign-in tries from this address. Wait 15 minutes, then try again.');
  if (redeemed.kind === 'start-over') throw new Error('SpaceApp did not accept that sign-in. Start again.');
  return redeemed.session;
}
