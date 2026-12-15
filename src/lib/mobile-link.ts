// The paired SpaceApps (Nous Pro 1c) on this phone: the pairings in the Keystore-backed secure store, the one open session per pairing,
// and the channel route for every `call()` of a connection whose token is CHANNEL_TOKEN + deviceId (http.ts onChannel).
import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { AppState } from 'react-native';

import { ApiError, CHANNEL_TOKEN, clientHeaders, minVersionOf, onChannel, requireUpdate, type Connection } from './http';
import { BACKGROUND_IDLE_MS, STABLE_SESSION_MS, reconnectDelay } from './channel-logic';
import { integrityToken } from './integrity';
import { MobileClosed, connectPhone, pairPhone, type MobilePairing, type MobileRequestOptions, type MobileSession } from './mobile-channel';
import type { InboxActInput } from '@space/contracts/inbox';
import { mobileAnswerSigningInput, mobileAskContentHash, mobileDecisionContentHash, mobileGoalContentHash, type MobilePairQr } from '@space/contracts/mobile-channel';
import { needsYouAsk, needsYouAskRisk } from '@space/contracts/notifications';
import { mobileInstanceFingerprint } from '@space/contracts/mobile-noise';
import { vaultBase64url as b64 } from '@space/contracts/vault-crypto';
import { adminOpSigningInput } from './admin-op';
import { readInRanges } from './app-update';
import { signedAnswer } from './needs-logic';
import type { NotificationAnswerInput, NousDecision, NousDecisionAnswer, SpaceNotification } from './nous-types';
import { NousDecideKey } from '../../modules/nous-decide-key';
import { relayAccess } from './license';
import { holdPairing, releaseHold, replacedBy, type HeldPairing } from './pairing-hold';
import { ACTIVE_KEY } from './keys';
import { instanceSpace, localFiles } from './local-files';
import { SIGNED_DECISIONS } from './notify-logic';
import { secure } from './secure';
import { switchSpace } from './ui-state';

// Hermes has no Web Crypto: the Noise keys and nonces come from Android's SecureRandom through expo-crypto.
if (!globalThis.crypto?.getRandomValues) {
  (globalThis as { crypto?: unknown }).crypto = { ...(globalThis.crypto ?? {}), getRandomValues: Crypto.getRandomValues };
}
// The contracts decode base64url (no padding) with atob, as browsers allow (forgiving base64); Hermes' atob wants the padding back.
const strictAtob = globalThis.atob;
globalThis.atob = (data: string) => strictAtob(data.length % 4 ? data + '='.repeat(4 - (data.length % 4)) : data);

const PAIRINGS_KEY = 'mobile.pairings';
/** The request header the app sets for a decide signature; the channel sends it as the frame's `sig`, never as a header. */
export const SIG_HEADER = 'x-nous-decide-sig';
/** A signature's Play Integrity token, sent as the req frame's `int` with the request that carries that signature (the callers pass only the signature). */
const integrityFor = new Map<string, string>();
/** Play Integrity through the native module, when this build has it. */
const playIntegrity = NousDecideKey ? (project: string, requestHash: string) => NousDecideKey!.integrityToken(project, requestHash) : undefined;
/** CODE-2: SpaceApp closed 4426 (this Nous is below its update floor), its reason {code, minVersion}: the blocking update screen. */
function noteClose(error: unknown) {
  if (!(error instanceof MobileClosed) || error.code !== 4426 || error.relay) return;
  let reason: unknown = null;
  try { reason = JSON.parse(error.reason); } catch { /* no reason: the screen names no version */ }
  requireUpdate(minVersionOf(reason) ?? '');
}
/** Nous Pro shows in Settings only in builds made with EXPO_PUBLIC_PHONE_CHANNEL=1 (test-build only, brief asevt:Fm_J6RF9R7LE); the pairing rows show in every build (operator decision 29a5afd6). */
export const PHONE_CHANNEL = process.env.EXPO_PUBLIC_PHONE_CHANNEL === '1';
export const appVersion = () => Application.nativeApplicationVersion ?? '0.0.0';
export const channelConn = (pairing: MobilePairing): Connection => ({ server: pairing.origin, token: `${CHANNEL_TOKEN}${pairing.deviceId}` });
export const isChannel = (conn: Connection | null) => Boolean(conn?.token.startsWith(CHANNEL_TOKEN));
export const deviceIdOf = (conn: Connection) => conn.token.slice(CHANNEL_TOKEN.length);

// One copy in memory, read from the secure store once and written in order: concurrent Keystore reads can fail on Android, and a failed
// read must never come back as "no pairings" (an update made from it would erase them). A failed first read throws instead.
let pairingsCache: HeldPairing[] | null = null;
let activeCache: string | null | undefined;
let writes: Promise<unknown> = Promise.resolve();
const persist = (work: () => Promise<unknown>) => (writes = writes.then(work, work));
export async function listPairings(): Promise<HeldPairing[]> {
  if (pairingsCache) return pairingsCache;
  const raw = await secure.get(PAIRINGS_KEY);
  let parsed: HeldPairing[] = [];
  try { parsed = raw ? (JSON.parse(raw) as HeldPairing[]) : []; } catch { parsed = []; }
  return (pairingsCache ??= parsed);
}
async function updatePairings(change: (pairings: HeldPairing[]) => HeldPairing[]): Promise<void> {
  const next = change(await listPairings());
  pairingsCache = next;
  await persist(() => secure.set(PAIRINGS_KEY, JSON.stringify(next)));
}
export async function activePairing(): Promise<MobilePairing | null> {
  if (activeCache === undefined) activeCache = await secure.get(ACTIVE_KEY);
  const id = activeCache;
  return id ? (await listPairings()).find((pairing) => pairing.deviceId === id) ?? null : null;
}
export async function setActivePairing(deviceId: string | null): Promise<void> {
  if (deviceId && (await listPairings()).some((entry) => entry.deviceId === deviceId && entry.unpairedAt)) await updatePairings((pairings) => releaseHold(pairings, deviceId));
  activeCache = deviceId;
  await persist(() => (deviceId ? secure.set(ACTIVE_KEY, deviceId) : secure.remove(ACTIVE_KEY)));
}

/** `unpaired`: SpaceApp (or the relay) said this phone is unpaired, its pairing is held (pairing-hold.ts), `wrongKey` when a key other than the pinned one answered; `rotationRefused`: the
 * SpaceApp is moving to a new key that the pinned identity did not sign (the old pin stays, contract §2.5). */
type LinkEvent = { unpaired?: MobilePairing; wrongKey?: boolean; rotationRefused?: MobilePairing; scopes?: { deviceId: string; scopes: string[] } };
const linkListeners = new Set<(event: LinkEvent) => void>();
/** A pairing SpaceApp ended (4403: revoked, unknown, held past 10 minutes, key gone; or a wrong key), a refused rotation or a change of scopes. */
export function onLinkEvent(listener: (event: LinkEvent) => void) { linkListeners.add(listener); return () => { linkListeners.delete(listener); }; }

/** Removes a pairing from this phone (by hand, or replaced by a new pairing): its keys go, SpaceApp's device row stays until it is removed there. */
export async function forgetPairing(deviceId: string): Promise<void> {
  console.warn('nous channel: forgetting a pairing');
  const gone = (await listPairings()).find((pairing) => pairing.deviceId === deviceId);
  await updatePairings((pairings) => pairings.filter((pairing) => pairing.deviceId !== deviceId));
  if ((await activePairing())?.deviceId === deviceId || activeCache === deviceId) await setActivePairing(null);
  if (live?.deviceId === deviceId) { live.session.close(); live = null; }
  if (gone?.decideAlias) await NousDecideKey?.remove(gone.decideAlias).catch(() => undefined);
  // Its own space goes with it: the offline copy, what was notified and what was opened (Nous Pro 1c-2); leave it first if in use.
  if (localFiles.current() === instanceSpace(deviceId)) switchSpace(null);
  await localFiles.drop(instanceSpace(deviceId)).catch(() => undefined);
  clearDownloads();
}

/** SpaceApp's (or the relay's) word that this phone is unpaired, or a reply without the pinned key: the red screen, but the pairing and its
 * keys stay until a new pairing with that SpaceApp completes (pairing-hold.ts, MASVS P3-3). It is no longer the one in use. */
async function holdUnpaired(deviceId: string, wrongKey: boolean): Promise<void> {
  console.warn(`nous channel: holding a pairing${wrongKey ? ' (a wrong key answered)' : ' (SpaceApp or the relay said unpaired)'}`);
  const held = (await listPairings()).find((pairing) => pairing.deviceId === deviceId);
  if (!held) return;
  await updatePairings((pairings) => holdPairing(pairings, deviceId, new Date().toISOString()));
  if ((await activePairing())?.deviceId === deviceId) await setActivePairing(null);
  if (live?.deviceId === deviceId) { live.session.close(); live = null; }
  linkListeners.forEach((listener) => listener({ unpaired: held, wrongKey }));
}

/** Pairs with the scanned code; the pairing is kept only after SpaceApp's `paired` frame (§1 step 11) and becomes the active one. */
export async function pairWith(qr: MobilePairQr): Promise<MobilePairing> {
  const decideKey = NousDecideKey;
  const makeDecideKey = decideKey ? async (challenge: Uint8Array) => {
    const alias = `nous-decide-${Crypto.randomUUID()}`;
    // No secure lock screen, no StrongBox or TEE, or no attestation: the phone pairs without decide (§1 step 9).
    const made = await decideKey.create(alias, toB64url(challenge)).catch(() => null);
    return made ? { alias, spki: made.spki, chain: made.chain } : null;
  } : undefined;
  // A code with no address pairs through the relay (Nous Pro); one with an address pairs directly, as before.
  const relay = qr.u.length ? null : await relayAccess();
  const { pairing, session } = await pairPhone(qr, { deviceName: Device.deviceName ?? Device.modelName ?? 'Android phone', appVersion: appVersion(), makeDecideKey, relay,
    integrity: (challenge) => integrityToken('pair', challenge, playIntegrity) }).catch((error: unknown) => { noteClose(error); throw error; });
  await updatePairings((pairings) => [...pairings.filter((entry) => entry.deviceId !== pairing.deviceId), pairing]);
  await setActivePairing(pairing.deviceId);
  adopt(pairing.deviceId, session);
  // Only now do the held pairings with this SpaceApp go, keys and offline copy with them.
  for (const old of replacedBy(await listPairings(), pairing)) await forgetPairing(old.deviceId).catch(() => undefined);
  return pairing;
}

let live: { deviceId: string; session: MobileSession } | null = null;
let connecting: { deviceId: string; promise: Promise<MobileSession> } | null = null;
let skewMs = 0;
const eventListeners = new Set<(type: string) => void>();
let drops = 0;
let inFlight = 0;
let idleClose: ReturnType<typeof setTimeout> | null = null;
const inFront = () => AppState.currentState === 'active';

/** Behind the app nothing keeps the channel open: its pings and reopens kept the phone awake all day (13/11). */
function closeWhenIdle() {
  if (idleClose) clearTimeout(idleClose);
  idleClose = setTimeout(() => { idleClose = null; if (!inFront() && !inFlight) live?.session.close(); }, BACKGROUND_IDLE_MS);
}
AppState.addEventListener('change', (next) => { if (next === 'active') drops = 0; else closeWhenIdle(); });

function adopt(deviceId: string, session: MobileSession) {
  live = { deviceId, session };
  const openedAt = Date.now();
  session.listen((event) => {
    if (event.type === 'evt' && event.evt) eventListeners.forEach((listener) => listener(event.evt!));
    if (event.type === 'scopes' && event.scopes) {
      const scopes = event.scopes;
      // Kept first, then told: the screens read the pairings again on the event.
      void updatePairings((pairings) => pairings.map((entry) => (entry.deviceId === deviceId ? { ...entry, scopes } : entry)))
        .then(() => linkListeners.forEach((listener) => listener({ scopes: { deviceId, scopes } })));
    }
    if (event.type === 'closed') {
      // Close codes only (never keys, codes or signatures): the logcat trail for a dropped channel.
      console.warn(`nous channel: session closed ${event.closed?.code ?? '?'}`);
      if (live?.session === session) live = null;
      noteClose(event.closed);
      if (event.closed?.unpaired) void holdUnpaired(deviceId, event.closed.wrongKey);
      // Live events need a session: in front only, open the next one after a pause that grows with drops in a row (the screens also poll).
      else if (eventListeners.size && inFront()) {
        if (Date.now() - openedAt >= STABLE_SESSION_MS) drops = 0;
        setTimeout(() => { if (eventListeners.size && inFront()) void sessionFor(deviceId).catch(() => undefined); }, reconnectDelay(drops++));
      }
    }
  });
  if (eventListeners.size) session.subscribeEvents();
}

async function sessionFor(deviceId: string): Promise<MobileSession> {
  if (live?.deviceId === deviceId && live.session.open) return live.session;
  if (connecting?.deviceId === deviceId) return connecting.promise;
  const promise = (async () => {
    const pairing = (await listPairings()).find((entry) => entry.deviceId === deviceId);
    if (!pairing) throw new ApiError('This phone is no longer paired with SpaceApp. Pair it again with a new code.', 403, 'MOBILE_UNPAIRED');
    try {
      const { session, repinned, rotationRefused, skewMs: skew } = await connectOver(pairing);
      skewMs = skew;
      if (repinned) {
        await updatePairings((pairings) => pairings.map((entry) => (entry.deviceId === deviceId ? { ...entry, ...repinned } : entry)));
        // Public keys only: the fingerprint the operator sees in SpaceApp's Settings > Account > Mobile app after a rotation.
        console.warn(`nous channel: re-pinned to the rotated key ${mobileInstanceFingerprint(b64.decode(repinned.k), b64.decode(repinned.i))}`);
      }
      if (rotationRefused) { console.warn('nous channel: a rotation not signed by the pinned key was refused'); linkListeners.forEach((listener) => listener({ rotationRefused: pairing })); }
      if (pairing.scopes.join() !== session.scopes.join()) {
        await updatePairings((pairings) => pairings.map((entry) => (entry.deviceId === deviceId ? { ...entry, scopes: session.scopes } : entry)));
        linkListeners.forEach((listener) => listener({ scopes: { deviceId, scopes: session.scopes } }));
      }
      adopt(deviceId, session);
      return session;
    } catch (error) {
      console.warn(`nous channel: connect failed ${error instanceof MobileClosed ? `${error.code}${error.wrongKey ? ' wrong key' : ''}` : messageOfError(error)}`);
      noteClose(error);
      if (error instanceof MobileClosed && error.unpaired) await holdUnpaired(deviceId, error.wrongKey);
      throw error instanceof MobileClosed ? new ApiError(error.message, error.unpaired ? 403 : 0, error.unpaired ? 'MOBILE_UNPAIRED' : 'MOBILE_CLOSED') : error;
    } finally { connecting = null; }
  })();
  connecting = { deviceId, promise };
  return promise;
}

/**
 * IK by the direct address first; when it cannot be reached (or there is none) and the pairing has a rendezvous id, through the relay
 * while Nous Pro holds. Free never touches the relay.
 */
async function connectOver(pairing: MobilePairing) {
  const options = { appVersion: appVersion(), clockSkewMs: skewMs };
  if (pairing.origin) {
    try { return await connectPhone(pairing, options); } catch (error) {
      if (!(error instanceof MobileClosed && error.unreachable && pairing.rid)) throw error;
      const relay = await relayAccess();
      if (!relay) throw error;
      console.warn('nous channel: direct address unreachable, through the relay');
      return connectPhone(pairing, { ...options, relay });
    }
  }
  return connectPhone(pairing, { ...options, relay: await relayAccess() });
}

/** One request over the channel; a read whose session dropped (timeout, 24 h limit, network) tries once more on a new session. */
async function send(deviceId: string, method: string, path: string, options: MobileRequestOptions) {
  const attempt = async () => (await sessionFor(deviceId)).request(method, path, options);
  inFlight += 1;
  try { return await attempt(); } catch (error) {
    if (!(error instanceof MobileClosed) || error.unpaired || method !== 'GET') throw error instanceof MobileClosed ? new ApiError(error.message, error.unpaired ? 403 : 0, 'MOBILE_CLOSED') : error;
    return attempt();
  } finally {
    inFlight -= 1;
    if (!inFront()) closeWhenIdle();
  }
}

// Answers the phone's refusals say in the app's words (contract §4).
const REFUSALS: Record<string, string> = {
  MOBILE_DECIDE_REQUIRED: 'Answer this on a computer: this phone may not decide it.',
  DECIDE_SIGNATURE: 'This changed since it was shown, or the signature did not match. Look at it again and answer again.',
  MOBILE_SCOPE_DENIED: 'Not open to a paired phone: allow it on a computer (Settings > Account > Devices) if it waits, or use the Google sign-in or a computer for this part.',
};

onChannel(async (conn, method, path, init) => {
  const headers = (init.headers ?? {}) as Record<string, string>;
  const body = typeof init.body === 'string' ? new TextEncoder().encode(init.body) : init.body instanceof Uint8Array ? init.body : undefined;
  const sig = headers[SIG_HEADER];
  const int = sig ? integrityFor.get(sig) : undefined;
  if (sig) integrityFor.delete(sig);
  const answer = await send(deviceIdOf(conn), method, path, { body, contentType: typeof init.body === 'string' ? 'application/json' : headers['content-type'], sig, int, client: headers['X-Space-Client'] });
  if (answer.status >= 400) {
    try {
      const code = (JSON.parse(new TextDecoder().decode(answer.body)) as { error?: { code?: string } }).error?.code;
      if (code && REFUSALS[code]) return { status: answer.status, body: new TextEncoder().encode(JSON.stringify({ error: { code, message: REFUSALS[code] } })) };
    } catch { /* the server's own answer below */ }
  }
  return answer;
});

/** Gives the paired SpaceApp this phone's push handle, so it can wake the phone (null: no more wakes). */
export async function sendPushHandle(conn: Connection, handle: string | null): Promise<void> {
  (await sessionFor(deviceIdOf(conn))).pushHandle(handle);
}

/** Live events over the channel (ids only; the screens read again), as the event stream does over https. */
export function channelEvents(conn: Connection, onEvent: (type: string) => void): () => void {
  eventListeners.add(onEvent);
  const deviceId = deviceIdOf(conn);
  void sessionFor(deviceId).then((session) => session.subscribeEvents(), () => undefined);
  return () => { eventListeners.delete(onEvent); };
}

/** Every folder fetchToCache writes: Agent Files, images and texts over the channel, the PDFs to sign with their drawn pages. They live in
 * the app's files, not its cache: Android empties the cache when storage runs low, mid-download too (0.3.2 emulator checks, 14/11). */
const CACHE_FOLDERS = ['downloads', 'media', 'text', 'signatures'] as const;
const FETCHED = 'fetched';
/** Nothing reads a fetched file twice (every read fetches anew) and Android never trims the app's files: they go on each start, and with
 * them what 0.3.2 and older left in the cache. */
export function clearFetched() {
  for (const folder of [new Directory(Paths.document, FETCHED), ...CACHE_FOLDERS.map((name) => new Directory(Paths.cache, name))]) {
    try { if (folder.exists) folder.delete(); } catch (error) { console.warn(`nous: ${folder.uri} could not be cleared: ${String(error)}`); }
  }
}
/** Review A5 (MASVS 0.2.25 STORAGE-2: only 'downloads' went before): all of them and the image cache go on unpair and sign-out. */
export function clearDownloads() {
  clearFetched();
  void Image.clearDiskCache().catch(() => undefined);
  void Image.clearMemoryCache().catch(() => undefined);
}

/** A `channel:` source (api.ts for a channel connection) or a URL with its cookie, written to the app's files (CACHE_FOLDERS); the local file's uri. */
export async function fetchToCache(source: { uri: string; headers?: Record<string, string> }, filename: string, folderName: typeof CACHE_FOLDERS[number] = 'downloads',
  onProgress?: (share: number) => void): Promise<string> {
  const folder = new Directory(Paths.document, FETCHED, folderName);
  if (!folder.exists) folder.create({ intermediates: true });
  const target = new File(folder, filename.replace(/[\\/:*?"<>|]+/g, '_') || 'file');
  const channel = /^channel:([^/]+)(\/api\/.*)$/.exec(source.uri);
  if (!channel) return (await File.downloadFileAsync(source.uri, target, { headers: source.headers ?? {}, idempotent: true })).uri;
  if (target.exists) target.delete();
  target.create();
  try { await channelDownload(channel[1]!, channel[2]!, target, 0, onProgress); } catch (error) { target.delete(); throw error; }
  return target.uri;
}
/** A file over the channel into `target` from byte `from`, in byte ranges under SpaceApp's 32 MiB answer limit (readInRanges). Attachment
 * and image reads over the channel carry X-Space-Client too, as call() does. */
export async function channelDownload(deviceId: string, path: string, target: File, from = 0, onProgress?: (share: number) => void): Promise<void> {
  await readInRanges(async (range) => {
    const answer = await send(deviceId, 'GET', path, { client: clientHeaders()['X-Space-Client'], range });
    if (answer.status >= 400) throw new ApiError(`SpaceApp answered ${answer.status}.`, answer.status);
    return answer;
  }, async (at, bytes) => {
    const handle = target.open();
    try { handle.offset = at; await handle.writeBytes(bytes); } finally { handle.close(); }
  }, from, onProgress);
}
/** What api.ts hands images, players and downloads for a channel connection: fetchToCache reads it over the channel. */
export const channelSource = (conn: Connection, path: string) => ({ uri: `channel:${deviceIdOf(conn)}${path}`, headers: {} as Record<string, string> });

/** One file part as multipart/form-data bytes, for an upload over the channel (§3: up to 25 MiB, sent in chunks). */
export function multipartBody(name: string, filename: string, type: string, bytes: Uint8Array): { body: Uint8Array; contentType: string } {
  const boundary = `nous${Crypto.randomUUID().replace(/-/g, '')}`;
  const head = new TextEncoder().encode(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${filename.replace(/["\r\n]/g, '_')}"\r\nContent-Type: ${type}\r\n\r\n`);
  const tail = new TextEncoder().encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

/** The decide signature for an answer (§4): a biometric prompt, then ECDSA P-256 over the signing input, DER as base64url. */
export async function signForDecide(pairing: MobilePairing, input: Uint8Array, title: string, answer: string): Promise<string> {
  if (!NousDecideKey || !pairing.decideAlias) throw new ApiError('Answer this on a computer: this phone may not decide it.', 403, 'MOBILE_DECIDE_REQUIRED');
  // Google's verdict for this exact answer (requestHash over the signing input) is fetched while the biometric prompt is up.
  const [sig, int] = await Promise.all([NousDecideKey.sign(pairing.decideAlias, toB64url(input), title, answer), integrityToken('decide', input, playIntegrity)]);
  if (int) integrityFor.set(sig, int);
  return sig;
}

async function pairingOf(conn: Connection | null) {
  if (!conn || !isChannel(conn)) return null;
  return (await listPairings()).find((entry) => entry.deviceId === deviceIdOf(conn)) ?? null;
}
/** A decision answer's signature when this phone may decide and the category needs one (§4); else none (the server says why). */
export async function decisionSig(conn: Connection | null, decision: NousDecision, body: NousDecisionAnswer | InboxActInput, say: (text: string) => string): Promise<string | undefined> {
  const pairing = await pairingOf(conn);
  if (!pairing?.scopes.includes('decide') || !SIGNED_DECISIONS.has(decision.category)) return undefined;
  return signForDecide(pairing, mobileAnswerSigningInput('decide', decision.id, mobileDecisionContentHash(decision), body), decision.title, signedAnswer(body, say));
}
/** A needs-you answer's signature when its ask is risky and this phone may decide (§4). */
export async function askSig(conn: Connection | null, notification: SpaceNotification, body: NotificationAnswerInput | InboxActInput, say: (text: string) => string): Promise<string | undefined> {
  const pairing = await pairingOf(conn);
  if (!pairing?.scopes.includes('decide') || needsYouAskRisk(notification) === 'NONE') return undefined;
  const ask = needsYouAsk(notification);
  return signForDecide(pairing, mobileAnswerSigningInput('ask', notification.id,
    mobileAskContentHash({ id: notification.id, question: ask.question, options: ask.options, recommended: ask.recommended, body: notification.body }), body), notification.title, signedAnswer(body, say));
}
/** A goal delete's signature when this phone may decide (C9): the answer "delete" over the goal's id and text; else none (the server says why). */
export async function goalSig(conn: Connection | null, goal: { id: string; text: string }, say: (text: string) => string): Promise<string | undefined> {
  const pairing = await pairingOf(conn);
  if (!pairing?.scopes.includes('decide')) return undefined;
  return signForDecide(pairing, mobileAnswerSigningInput('goal-delete', goal.id, mobileGoalContentHash(goal), 'delete'),
    goal.text.length > 120 ? `${goal.text.slice(0, 119)}…` : goal.text, say('Delete'));
}
/** A plan delete's signature when this phone may decide: the answer "delete" over the plan's id and text, as a goal's (SpaceApp planDeleteSignature). */
export async function planSig(conn: Connection | null, plan: { id: string; text: string }, title: string, say: (text: string) => string): Promise<string | undefined> {
  const pairing = await pairingOf(conn);
  if (!pairing?.scopes.includes('decide')) return undefined;
  return signForDecide(pairing, mobileAnswerSigningInput('plan-delete', plan.id, mobileGoalContentHash(plan), 'delete'), title, say('Delete'));
}
/** A raise of Nous's autonomy level (SpaceApp autonomySignature): the new level over the one shown; none when this phone may not decide (the server says why). */
export async function autonomySig(conn: Connection | null, from: string, to: string, title: string, say: (text: string) => string): Promise<string | undefined> {
  const pairing = await pairingOf(conn);
  if (!pairing?.scopes.includes('decide')) return undefined;
  // shortcut: vendor/space-contracts predates the "autonomy" kind (SpaceApp dev 105bb1a4d5); drop this cast at the next sync:contracts.
  return signForDecide(pairing, mobileAnswerSigningInput('autonomy' as 'decide', 'nous-autonomy', from, to), title, say('Allow'));
}
/** An ADMIN operation's signature over the channel (Settings › Operations); none over a direct sign-in, where the server needs none. */
export async function adminOpSig(conn: Connection | null, method: string, path: string, body: unknown, title: string, say: (text: string) => string): Promise<string | undefined> {
  const pairing = await pairingOf(conn);
  return pairing ? signForDecide(pairing, adminOpSigningInput(method, path, body), title, say('Confirm')) : undefined;
}

const messageOfError = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);

function toB64url(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
