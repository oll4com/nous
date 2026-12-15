// Self-check: node src/lib/app-signin.check.ts (Node 22.18+ strips the types). Sign-in (PKCE, state, redeem) and the session's
// requests (cookie, CSRF, Set-Cookie ignored, 401) against step4-app-contract.md.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { base64url, challengeOf, codeFrom, mailedStepUpToken, stepUpDone, newAttempt, REDIRECT_URI, signIn, startUrl, type SignInDeps } from './app-signin.ts';
// @ts-ignore: as above.
import { ApiError, call, CSRF_HEADER, isRefused, onUnauthorized, SESSION_ENDED } from './http.ts';

const sha256 = async (data: Uint8Array) => new Uint8Array(createHash('sha256').update(data).digest());
const random = (count: number) => new Uint8Array(randomBytes(count));
const UNRESERVED_43 = /^[A-Za-z0-9_-]{43}$/;

// RFC 7636 Appendix B: these 32 bytes give this verifier, whose S256 challenge is this.
const rfcBytes = new Uint8Array([116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187, 186, 22, 212, 37, 77, 105, 214, 191, 240, 91, 88, 5, 88, 83, 132, 141, 121]);
assert.equal(base64url(rfcBytes), 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
assert.equal(await challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk', sha256), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');

// Fresh attempts: 32-byte verifier and SHA-256 challenge of 43 characters, 16-byte state, the server's alphabets, never repeated.
const asked: number[] = [];
const seen = new Set<string>();
for (let i = 0; i < 500; i += 1) {
  const attempt = await newAttempt((count) => { asked.push(count); return random(count); }, sha256);
  assert.match(attempt.verifier, UNRESERVED_43);
  assert.match(attempt.challenge, UNRESERVED_43);
  assert.match(attempt.state, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(attempt.challenge, await challengeOf(attempt.verifier, sha256));
  for (const value of [attempt.verifier, attempt.state]) { assert.ok(!seen.has(value)); seen.add(value); }
}
assert.deepEqual([...new Set(asked)], [32, 16]);

// Start URL: app, challenge and state only (no redirect URI, no method).
const attempt = await newAttempt(random, sha256);
const start = new URL(startUrl('https://space.example.com:4911', attempt));
assert.equal(`${start.origin}${start.pathname}`, 'https://space.example.com:4911/api/auth/google/start');
assert.deepEqual([...start.searchParams], [['app', 'nous'], ['challenge', attempt.challenge], ['state', attempt.state]]);

// The redirect: only this address with this attempt's state gives the code.
const redirect = (query: string) => `${REDIRECT_URI}?${query}`;
assert.equal(codeFrom(redirect(`code=c0de&state=${attempt.state}`), attempt.state), 'c0de');
assert.equal(codeFrom(redirect(`state=${attempt.state}&code=c%2Bde`), attempt.state), 'c+de');
assert.equal(codeFrom(redirect('code=c0de&state=other-state-value'), attempt.state), null);
assert.equal(codeFrom(redirect('code=c0de'), attempt.state), null);
assert.equal(codeFrom(redirect(`state=${attempt.state}`), attempt.state), null);
assert.equal(codeFrom(`spaceapp://auth/callback?code=c0de&state=${attempt.state}`, attempt.state), null);
assert.equal(codeFrom(`${REDIRECT_URI}x?code=c0de&state=${attempt.state}`, attempt.state), null);
// The step-up's return: only done, with this attempt's state, at this address.
assert.equal(stepUpDone(redirect(`stepUp=done&state=${attempt.state}`), attempt.state), true);
assert.equal(stepUpDone(redirect(`stepUp=failed&state=${attempt.state}`), attempt.state), false);
assert.equal(stepUpDone(redirect('stepUp=done&state=other-state-value'), attempt.state), false);
assert.equal(stepUpDone(`spaceapp://auth/callback?stepUp=done&state=${attempt.state}`, attempt.state), false);
assert.equal(stepUpDone(undefined, attempt.state), false);
// A mailed step-up link pasted whole, its token alone, or something else.
assert.equal(mailedStepUpToken(' https://space.example/#space-step-up=AAAAAAAAAAAAAAAAAAAAb_-99999999999999999999\n'), 'AAAAAAAAAAAAAAAAAAAAb_-99999999999999999999');
assert.equal(mailedStepUpToken('AAAAAAAAAAAAAAAAAAAAb_-99999999999999999999'), 'AAAAAAAAAAAAAAAAAAAAb_-99999999999999999999');
assert.equal(mailedStepUpToken('https://space.example/'), null);
assert.equal(mailedStepUpToken('short-token'), null);

// A stub server: records every request and answers from `answer`.
interface Sent { url: string; init: RequestInit & { headers: Record<string, string> } }
let sent: Sent[] = [];
let answer: (url: string) => Response = () => new Response('{}');
globalThis.fetch = (async (url: string, init: Sent['init']) => { sent.push({ url, init }); return answer(url); }) as typeof fetch;
const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const SERVER = 'https://space.example.com:4911';
const flow = (open: SignInDeps['open']): SignInDeps => ({ random, sha256, open, deviceName: 'Pixel 9 (Android 16)' });
// The browser comes back with the state it was started with (`?state=` of the start URL) unless told otherwise.
const browser = (query: (state: string) => string) => async (url: string, redirectUrl: string) => {
  assert.equal(redirectUrl, REDIRECT_URI);
  return { type: 'success', url: `${REDIRECT_URI}?${query(new URL(url).searchParams.get('state')!)}` };
};

// Success: one redeem with the verifier behind the challenge, no cookie, no CSRF header, no stored cookies.
sent = [];
let challenge = '';
answer = () => reply(200, { authenticated: true, token: 'tok-1', user: { id: 'user:1', email: 'op@example.invalid' }, deviceSessionId: 'appdev:abcdef', expiresAt: '2026-11-23T00:00:00.000Z' });
const session = await signIn(SERVER, flow(async (url, redirectUrl) => {
  challenge = new URL(url).searchParams.get('challenge')!;
  return browser((state) => `code=one-time&state=${state}`)(url, redirectUrl);
}));
assert.deepEqual(session, { token: 'tok-1', email: 'op@example.invalid', expiresAt: '2026-11-23T00:00:00.000Z' });
assert.equal(sent.length, 1);
assert.equal(sent[0]!.url, `${SERVER}/api/auth/app-handoff`);
assert.equal(sent[0]!.init.method, 'POST');
assert.equal(sent[0]!.init.credentials, 'omit');
assert.ok(!Object.keys(sent[0]!.init.headers).some((name) => /cookie|csrf/i.test(name)));
const body = JSON.parse(sent[0]!.init.body as string) as Record<string, string>;
assert.deepEqual(Object.keys(body), ['app', 'code', 'codeVerifier', 'deviceName']);
assert.equal(body.app, 'nous');
assert.equal(body.code, 'one-time');
assert.equal(await challengeOf(body.codeVerifier!, sha256), challenge);

// Wrong state: refused before any redeem. Cancel and dismiss: "did not finish". None of the messages carry a secret.
for (const [open, message] of [
  [browser(() => 'code=one-time&state=AAAAAAAAAAAAAAAAAAAAAA'), /not for this sign-in/],
  [async () => ({ type: 'cancel' }), /Sign-in did not finish/],
  [async () => ({ type: 'dismiss' }), /Sign-in did not finish/],
] as const) {
  sent = [];
  await assert.rejects(signIn(SERVER, flow(open)), (err: Error) => message.test(err.message) && !err.message.includes('one-time'));
  assert.equal(sent.length, 0, 'no redeem');
}

// authenticated:false (used, expired or wrong code) starts over; 429 asks to wait; a server error says so.
for (const [response, message] of [
  [() => reply(200, { authenticated: false }), /Start again/],
  [() => reply(429, { error: { code: 'RATE_LIMITED' } }), /Wait 15 minutes/],
  [() => reply(500, {}), /answered 500/],
] as const) {
  answer = response;
  await assert.rejects(signIn(SERVER, flow(browser((state) => `code=one-time&state=${state}`))), (err: Error) => message.test(err.message) && !err.message.includes('one-time'));
}

// Requests: the token as the session cookie; a write first reads the CSRF token once; Set-Cookie changes nothing.
const refusedTokens: string[] = [];
onUnauthorized((token) => refusedTokens.push(token));
const conn = { server: SERVER, token: 'tok-1' };
sent = [];
answer = (url) => url.endsWith('/api/auth/csrf')
  ? reply(200, { csrfToken: 'csrf-1', headerName: 'x-other' }, { 'set-cookie': 'space_session=from-server; Path=/' })
  : reply(200, { ok: true }, { 'set-cookie': 'space_session=from-server; Path=/' });
await call(conn, '/api/nous');
await call(conn, '/api/nous/messages', { method: 'POST', body: '{}' });
await call(conn, '/api/nous/stop', { method: 'POST' });
assert.deepEqual(sent.map((request) => request.url.slice(SERVER.length)), ['/api/nous', '/api/auth/csrf', '/api/nous/messages', '/api/nous/stop']);
for (const request of sent) {
  assert.match(request.init.headers.Cookie!, /^space_session=tok-1(;|$)/);
  assert.ok(!request.init.headers.Cookie!.includes('from-server'));
  assert.equal(request.init.credentials, 'omit');
}
assert.equal(sent[0]!.init.headers[CSRF_HEADER], undefined);
assert.equal(sent[2]!.init.headers[CSRF_HEADER], 'csrf-1');
assert.equal(sent[3]!.init.headers[CSRF_HEADER], 'csrf-1');

// 401 STEP_UP_REQUIRED (a linked decision's Approve, Space 7d72e55c49) asks for the password and keeps the session.
answer = () => reply(401, { error: { code: 'STEP_UP_REQUIRED', message: 'Confirm it is you.' } });
await assert.rejects(call(conn, '/api/nous'), (err: unknown) => err instanceof ApiError && err.status === 401 && err.code === 'STEP_UP_REQUIRED' && err.message === 'Confirm it is you.');
assert.deepEqual(refusedTokens, []);

// 401: the refused token is reported (the app deletes it and asks to sign in again); the next write reads a fresh CSRF token.
answer = () => reply(401, { error: { code: 'UNAUTHORIZED', message: 'Sign in required.' } });
await assert.rejects(call(conn, '/api/nous'), (err: unknown) => err instanceof ApiError && err.status === 401 && err.message === SESSION_ENDED);
assert.deepEqual(refusedTokens, ['tok-1']);
sent = [];
answer = (url) => reply(200, url.endsWith('/api/auth/csrf') ? { csrfToken: 'csrf-2' } : {});
await call({ server: SERVER, token: 'tok-2' }, '/api/nous/stop', { method: 'POST' });
assert.deepEqual(sent.map((request) => request.url.slice(SERVER.length)), ['/api/auth/csrf', '/api/nous/stop']);
assert.equal(sent[1]!.init.headers[CSRF_HEADER], 'csrf-2');

// Only the refused session is deleted from the store: a newer sign-in survives a late 401.
assert.equal(isRefused(JSON.stringify({ token: 'tok-1', email: '' }), 'tok-1'), true);
assert.equal(isRefused(JSON.stringify({ token: 'tok-2', email: '' }), 'tok-1'), false);
assert.equal(isRefused(null, 'tok-1'), false);
assert.equal(isRefused('not json', 'tok-1'), true);

console.log('app-signin: ok');
