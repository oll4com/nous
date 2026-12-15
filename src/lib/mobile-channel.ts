// The phone channel to SpaceApp (Nous Pro phase 1c, phase-1c-app-contract.md): pairing by QR over Noise XXpsk3, later sessions over
// Noise IK, and requests as frames on wss /api/mobile/channel. Protocol only (no storage, no UI), so the same file runs on the phone and
// in node against a test SpaceApp. The crypto and the frames are SpaceApp's own contracts, vendored unchanged.
import {
  decodeMobileFrame, decodeMobilePairQr, encodeMobileFrame, mobileFrames, mobileHandshakePrologue, mobilePairedSchema, mobileRotationStatementSchema,
  mobileWelcomeSchema, verifyMobileRotation, type MobileFrame, type MobilePairQr,
} from '@space/contracts/mobile-channel';
import { MobileNoiseHandshake, mobileInstanceFingerprint, mobilePairingPsk, noiseKeyPair, type MobileNoiseTransport } from '@space/contracts/mobile-noise';
import { vaultBase64url as b64 } from '@space/contracts/vault-crypto';

/** What the phone keeps after `paired` (§1 step 11): nothing is kept before it. `deviceKey` is the Noise private key. */
export interface MobilePairing {
  deviceId: string; deviceKey: string; k: string; i: string;
  /** The direct address; '' for a SpaceApp the phone reaches only through the relay (a QR with no address). */
  origin: string;
  label: string; decideAlias: string | null; scopes: string[]; pairedAt: string;
  /** The relay rendezvous id SpaceApp gave this phone (a RELAY offer), base64url; null or absent: direct only. */
  rid?: string | null;
}
/** Nous Pro (phase 2b): the SpaceApp relay, the licence token, and the device licence key DL that proves it: its public key and its
 * Ed25519 signature over a message, both base64url (design §5, oll4-cloud README). */
export interface RelayAccess { url: string; license: string; dl: string; prove(message: Uint8Array): string }
export interface MobileResponse { status: number; contentType: string | null; body: Uint8Array;
  /** A 206's `bytes a-b/total`: how a file over the response limit is read in parts (fetchToCache). */
  contentRange?: string | null }
/** The decide key the pairing asks Android for (§4), with the handshake hash as the attestation challenge; null without one. */
export type MakeDecideKey = (challenge: Uint8Array) => Promise<{ alias: string; spki: string; chain: string[] } | null>;

/** A close code with what the app should do (§1 pairing codes, §2 connect and session codes). */
export class MobileClosed extends Error {
  readonly code: number;
  /** The SpaceApp at the pinned origin answered IK without the pinned key: its keys were replaced, or someone is in between. */
  readonly wrongKey: boolean;
  /** Closed by the relay (its codes: licence, rate, instance offline), never SpaceApp's verdict on this phone. */
  readonly relay: boolean;
  /** The socket never opened: the address is unreachable from here (the relay may still reach it). */
  readonly unreachable: boolean;
  /** SpaceApp's close reason: 4426 carries {code, minVersion} as JSON (CODE-2 update floor). */
  readonly reason: string;
  constructor(code: number, message: string, flags: { wrongKey?: boolean; relay?: boolean; unreachable?: boolean; reason?: string } = {}) {
    super(message); this.code = code; this.wrongKey = Boolean(flags.wrongKey); this.relay = Boolean(flags.relay); this.unreachable = Boolean(flags.unreachable);
    this.reason = flags.reason ?? '';
  }
  /** This phone is no longer paired: revoked, unknown, held past 10 minutes, the instance's key gone, or a wrong key answered. */
  get unpaired() { return (this.code === 4403 && !this.relay) || this.wrongKey; }
}
const CLOSE_TEXT: Record<number, string> = {
  4401: 'This pairing code is used, expired or wrong. Show a new one in SpaceApp and scan it again.',
  4400: 'SpaceApp refused a malformed message.',
  4429: 'SpaceApp already has 10 paired phones. Remove one under Settings > Account > Devices.',
  4408: 'The connection timed out.',
  4403: 'This phone is no longer paired with SpaceApp. Pair it again with a new code.',
  4409: 'SpaceApp saw a repeated hello; connecting again.',
  4410: 'The session reached its 24-hour limit; connecting again.',
  4426: 'This SpaceApp needs a newer Nous. Update the app.',
};
const closed = (code: number, reason = '') => new MobileClosed(code, CLOSE_TEXT[code] ?? `SpaceApp closed the channel (${code}).`, { reason });
// The relay's own closes (oll4-cloud: before `ready` they are its verdict). SpaceApp's own 4400-4499 close reaches the phone through the
// relay as 4500-4599, the code only (oll4-cloud PEER_CLOSE_OFFSET): SpaceApp's verdict, e.g. 4503 = unpaired, the red screen as direct.
const RELAY_TEXT: Record<number, string> = {
  4401: 'The SpaceApp relay refused the Nous Pro licence (expired, or not this phone\'s).',
  4402: 'Nous Pro reaches up to 5 SpaceApps through the relay. Remove one you no longer use under Settings > Paired SpaceApps; its place frees after 7 days unused.',
  4403: 'The Nous Pro licence was revoked.',
  4404: 'SpaceApp is not connected to the SpaceApp relay right now.',
  4408: 'The SpaceApp relay timed out.',
  4429: 'The SpaceApp relay is busy; try again in a minute.',
};
export const relayClosed = (code: number) => (code >= 4500 && code <= 4599 ? closed(code - 100)
  : new MobileClosed(code, RELAY_TEXT[code] ?? `The SpaceApp relay closed the channel (${code}).`, { relay: true }));

const utf8 = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const randomBytes = (length: number) => crypto.getRandomValues(new Uint8Array(length));
const socketUrl = (origin: string, query: string) => `${origin.replace(/^http/, 'ws')}/api/mobile/channel?${query}`;

/**
 * One WebSocket as a queue of binary messages, ending with its close code. Through the relay (`relay`), `opened` waits for its challenge,
 * answers it with the licence and its proof, and resolves on `ready`; from then on the socket carries the same Noise messages as the direct
 * route (64 KiB frames at most), and every close is the relay's.
 */
function openSocket(url: string, relay?: { connect(nonce: Uint8Array): string }) {
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  const inbox: Uint8Array[] = [];
  let code: number | null = null;
  let reason = '';
  let ready = !relay;
  let wake: (() => void) | null = null;
  let onFrame: ((data: Uint8Array) => void) | null = null;
  let onClose: ((code: number) => void) | null = null;
  let opening: { resolve(): void; reject(error: Error): void } | null = null;
  const opened = new Promise<void>((resolve, reject) => { opening = { resolve, reject }; });
  let connected = false;
  const fail = (at: number) => (relay ? relayClosed(at) : closed(at, reason));
  ws.onopen = () => { connected = true; if (!relay) opening?.resolve(); };
  ws.onmessage = (event) => {
    if (typeof event.data === 'string') {
      // Text is only the relay's handshake; anything else (or text after `ready`) ends the socket.
      let message: { t?: unknown; nonce?: unknown } = {};
      try { message = JSON.parse(event.data) as typeof message; } catch { /* closed below */ }
      if (relay && !ready && message.t === 'challenge' && typeof message.nonce === 'string') ws.send(relay.connect(b64.decode(message.nonce)));
      else if (relay && !ready && message.t === 'ready') { ready = true; opening?.resolve(); }
      else ws.close();
      return;
    }
    if (!ready) { ws.close(); return; }
    const data = new Uint8Array(event.data as ArrayBuffer);
    if (onFrame) onFrame(data); else { inbox.push(data); wake?.(); }
  };
  ws.onclose = (event) => {
    code = event.code || 1006;
    reason = event.reason ?? '';
    opening?.reject(connected ? fail(code) : new MobileClosed(code, relay ? 'The SpaceApp relay could not be reached.' : 'SpaceApp could not be reached.', { unreachable: true, relay: Boolean(relay) }));
    wake?.(); onClose?.(code);
  };
  ws.onerror = () => undefined;
  return {
    ws, opened, fail,
    /** The next message, or the close as a MobileClosed. */
    async next(timeoutMs = 30_000): Promise<Uint8Array> {
      const deadline = Date.now() + timeoutMs;
      while (!inbox.length) {
        if (code !== null) throw fail(code);
        if (Date.now() > deadline) { ws.close(); throw fail(4408); }
        await new Promise<void>((resolve) => { wake = resolve; setTimeout(resolve, 250); });
        wake = null;
      }
      return inbox.shift()!;
    },
    /** Hands the socket's later messages to the session (any already queued go first). */
    attach(frame: (data: Uint8Array) => void, close: (code: number) => void) {
      onFrame = frame; onClose = close;
      inbox.splice(0).forEach(frame);
      if (code !== null) close(code);
    },
  };
}

/** The QR's label and the fingerprint the operator compares with Settings > Account > Mobile app (§1 step 1). Throws on any other text. */
export function readPairingCode(qrText: string, nowSeconds = Math.floor(Date.now() / 1000)): { qr: MobilePairQr; label: string; fingerprint: string } {
  const qr = decodeMobilePairQr(qrText.trim(), nowSeconds);
  return { qr, label: qr.n, fingerprint: mobileInstanceFingerprint(b64.decode(qr.k), b64.decode(qr.i)) };
}

/** The socket to SpaceApp: its direct address, or through the relay on `rid`, claiming the instance identity the phone pins (design §5). */
function routeSocket(direct: { origin: string; query: string }, relay: (RelayAccess & { rid: string; identity: string }) | null) {
  if (!relay) return openSocket(socketUrl(direct.origin, direct.query));
  const rid = b64.decode(relay.rid);
  // pop = Ed25519(DL, "spaceapp-relay-connect-v1" ‖ nonce ‖ rid): this connection's nonce, so a captured connect never works twice.
  const pop = (nonce: Uint8Array) => relay.prove(new Uint8Array([...new TextEncoder().encode('spaceapp-relay-connect-v1'), ...nonce, ...rid]));
  return openSocket(`${relay.url.replace(/\/+$/, '')}/v1/connect?rid=${relay.rid}`, { connect: (nonce) => JSON.stringify({ t: 'connect', license: relay.license,
    dl: relay.dl, pop: pop(nonce), claim: { identity: relay.identity } }) });
}

/**
 * Pairs this phone (§1): XXpsk3 as initiator, the pair request in message 3, then the `paired` frame; the socket stays open as the session.
 * With `relay` (Nous Pro) it pairs through the relay on the QR's rendezvous id, which the handshake's prologue then binds.
 */
export async function pairPhone(qr: MobilePairQr, options: { deviceName: string; appVersion: string; makeDecideKey?: MakeDecideKey; relay?: RelayAccess | null;
  /** A Play Integrity token for the handshake hash (integrity.ts), or undefined; SpaceApp checks it beside the decide key's attestation. */
  integrity?: (challenge: Uint8Array) => Promise<string | undefined> }): Promise<{ pairing: MobilePairing; session: MobileSession }> {
  const offerId = b64.decode(qr.o), k = b64.decode(qr.k), i = b64.decode(qr.i);
  const relay = options.relay && qr.r ? { ...options.relay, rid: qr.r, identity: qr.i } : null;
  if (!relay && !qr.u.length) throw new Error('This code pairs only through the SpaceApp relay, which needs Nous Pro.');
  // shortcut: the Noise device key is software-held (SecureStore, Keystore-wrapped), not non-exportable Keystore (review A3, fine for L2: decide
  // is hardware-bound); move it to Keystore ECDH when Noise P-256 is an option.
  const device = noiseKeyPair();
  const handshake = new MobileNoiseHandshake({ pattern: 'XXpsk3', initiator: true, prologue: mobileHandshakePrologue('pair', offerId, relay ? b64.decode(relay.rid) : null), s: device,
    psk: mobilePairingPsk(b64.decode(qr.c), k, i, offerId) });
  const socket = routeSocket({ origin: qr.u[0] ?? '', query: `m=pair&o=${qr.o}` }, relay);
  await socket.opened;
  socket.ws.send(handshake.writeMessage());
  const payload = JSON.parse(text(handshake.readMessage(await socket.next()))) as { i?: string };
  // The instance must be the one the QR names, by both keys (§1 step 6).
  if (!handshake.remoteStatic || b64.encode(handshake.remoteStatic) !== qr.k || payload.i !== qr.i) {
    socket.ws.close();
    throw new Error('This SpaceApp is not the one in the code. Nothing was paired.');
  }
  const [decide, integrityToken] = await Promise.all([options.makeDecideKey?.(handshake.handshakeHash).catch(() => null) ?? null,
    options.integrity?.(handshake.handshakeHash).catch(() => undefined)]);
  socket.ws.send(handshake.writeMessage(utf8({ deviceName: options.deviceName.slice(0, 80) || 'Android phone', app: 'nous', appVersion: options.appVersion, platform: 'android',
    ...(decide ? { decidePubSpki: decide.spki, decideAttestation: decide.chain } : {}), ...(integrityToken ? { integrityToken } : {}), wantScopes: ['read', 'act', 'decide'] })));
  const transport = handshake.split();
  const first = decodeMobileFrame(transport.decrypt(await socket.next()));
  const paired = mobilePairedSchema.parse(first.header.op === 'paired' ? (({ op: _op, ...rest }) => rest)(first.header) : {});
  const pairing: MobilePairing = { deviceId: paired.deviceId, deviceKey: b64.encode(device.privateKey), k: qr.k, i: qr.i, origin: qr.u[0] ?? '', label: paired.instanceLabel,
    decideAlias: decide?.alias ?? null, scopes: paired.scopes, pairedAt: new Date().toISOString(), rid: paired.rid };
  return { pairing, session: new MobileSession(socket, transport, paired.scopes) };
}

/** A later session (§2): IK with the pinned instance key, direct or (with `relay`) through the relay on the pairing's rendezvous id; a valid
 * rotation re-pins it (returned as `repinned`). */
export async function connectPhone(pairing: MobilePairing, options: { appVersion: string; clockSkewMs?: number; relay?: RelayAccess | null }): Promise<{ session: MobileSession; repinned: Pick<MobilePairing, 'k' | 'i'> | null; rotationRefused: boolean; skewMs: number }> {
  const relay = options.relay && pairing.rid ? { ...options.relay, rid: pairing.rid, identity: pairing.i } : null;
  if (!relay && !pairing.origin) throw new MobileClosed(0, 'This SpaceApp is reached only through the SpaceApp relay, which needs Nous Pro.', { relay: true, unreachable: true });
  const handshake = new MobileNoiseHandshake({ pattern: 'IK', initiator: true, prologue: mobileHandshakePrologue('ik', null, relay ? b64.decode(relay.rid) : null),
    s: noiseKeyPair(b64.decode(pairing.deviceKey)), rs: b64.decode(pairing.k) });
  const socket = routeSocket({ origin: pairing.origin, query: 'm=ik' }, relay);
  await socket.opened;
  socket.ws.send(handshake.writeMessage(utf8({ deviceId: pairing.deviceId, appVersion: options.appVersion, ts: Date.now() + (options.clockSkewMs ?? 0), nonce: b64.encode(randomBytes(16)) })));
  const reply = await socket.next();
  let hello: Uint8Array;
  // Message 2 that does not authenticate came from a key other than the pinned one: never go on with it (the red screen).
  try { hello = handshake.readMessage(reply); } catch {
    socket.ws.close();
    throw new MobileClosed(4403, 'This SpaceApp answered with a key this phone did not pair with. Pair again from its Settings > Account > Mobile app.', { wrongKey: true });
  }
  const welcome = mobileWelcomeSchema.parse(JSON.parse(text(hello)));
  let repinned: Pick<MobilePairing, 'k' | 'i'> | null = null;
  if (welcome.rotation) {
    const { statement, signature } = JSON.parse(welcome.rotation) as { statement: unknown; signature: string };
    const parsed = mobileRotationStatementSchema.safeParse(statement);
    // Only a statement signed by the pinned identity, naming the pinned fingerprint, moves the pin; otherwise the old pin stays.
    if (parsed.success && verifyMobileRotation(parsed.data, signature, b64.decode(pairing.i)) && parsed.data.oldFp === mobileInstanceFingerprint(b64.decode(pairing.k), b64.decode(pairing.i))) {
      repinned = { k: parsed.data.newIS, i: parsed.data.newII };
    }
  }
  return { session: new MobileSession(socket, handshake.split(), welcome.scopes), repinned, rotationRefused: Boolean(welcome.rotation) && !repinned, skewMs: welcome.serverTime - Date.now() };
}

const MAX_IN_FLIGHT = 16;
/** `client` is the app's X-Space-Client (client-context.ts): the req frame carries it as `x-space-client` (SpaceApp accepts it from 1/11). */
export interface MobileRequestOptions { body?: Uint8Array; contentType?: string; sig?: string; client?: string; range?: string;
  /** A signed answer's Play Integrity token (requestHash over its signing input), the req frame's `int`. */
  int?: string }
export function frameHeaders(options: MobileRequestOptions): Record<string, string> | undefined {
  const h = { ...(options.contentType ? { 'content-type': options.contentType } : {}), ...(options.range ? { range: options.range } : {}), ...(options.client ? { 'x-space-client': options.client } : {}) };
  return Object.keys(h).length ? h : undefined;
}
/** A req frame; contracts synced from a SpaceApp before 1/11 refuse x-space-client (and so would that SpaceApp), so it goes without it. */
export function reqFrames(header: { id: number; h?: Record<string, string> } & Record<string, unknown>, body: Uint8Array): MobileFrame[] {
  if (header.h?.['x-space-client']) {
    try { encodeMobileFrame({ type: 'req', header, body: new Uint8Array(0) }); } catch {
      const { 'x-space-client': _client, ...rest } = header.h;
      const { h: _h, ...bare } = header;
      return mobileFrames('req', Object.keys(rest).length ? { ...bare, h: rest } : bare, body);
    }
  }
  return mobileFrames('req', header, body);
}
type Pending = { resolve(response: MobileResponse): void; reject(error: Error): void; status: number; contentType: string | null; contentRange?: string | null; parts: Uint8Array[]; size: number; frames: MobileFrame[] };
/** Review A2: the most one answer may hold on the phone; a SpaceApp that sends more (a compromised one) gets that request refused. */
export const RESPONSE_MAX = 64 * 1024 * 1024;

/** An open session (§3): requests as frames, with chunked bodies both ways, pings, rekeys, scope changes and events. */
export class MobileSession {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  // SpaceApp takes 16 requests in flight per session (§3, else 429 MOBILE_BUSY): the rest wait here, in order.
  private inFlight = 0;
  private readonly queue: Array<() => void> = [];
  private ended: MobileClosed | null = null;
  private readonly listeners = new Set<(event: { type: string; scopes?: string[]; closed?: MobileClosed; evt?: string }) => void>();

  private readonly socket: ReturnType<typeof openSocket>;
  private readonly transport: MobileNoiseTransport;
  scopes: string[];

  constructor(socket: ReturnType<typeof openSocket>, transport: MobileNoiseTransport, scopes: string[]) {
    this.socket = socket; this.transport = transport; this.scopes = scopes;
    socket.attach((data) => this.receive(data), (code) => this.finish(socket.fail(code)));
  }

  get open() { return this.ended === null; }
  /** Scope changes, live events (ids only: refetch) and the close. */
  listen(listener: (event: { type: string; scopes?: string[]; closed?: MobileClosed; evt?: string }) => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }

  async request(method: string, path: string, options: MobileRequestOptions = {}): Promise<MobileResponse> {
    if (this.inFlight >= MAX_IN_FLIGHT) await new Promise<void>((resolve) => this.queue.push(resolve));
    this.inFlight += 1;
    try { return await this.send1(method, path, options); } finally { this.inFlight -= 1; this.queue.shift()?.(); }
  }

  private send1(method: string, path: string, options: MobileRequestOptions): Promise<MobileResponse> {
    if (this.ended) return Promise.reject(this.ended);
    const id = this.nextId++;
    const h = frameHeaders(options);
    const header = { id, m: method, p: path, ...(h ? { h } : {}), ...(options.sig ? { sig: options.sig } : {}), ...(options.int ? { int: options.int } : {}) };
    const frames = reqFrames(header, options.body ?? new Uint8Array(0));
    return new Promise<MobileResponse>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, status: 0, contentType: null, parts: [], size: 0, frames });
      frames.forEach((frame) => this.send(frame));
    });
  }

  subscribeEvents() { this.send({ type: 'ctl', header: { op: 'sub', topic: 'events' }, body: new Uint8Array(0) }); }
  /** A Pro phone's push handle for the instance's wake (design §8.1, core channel.ts `push-handle`); null forgets it. */
  pushHandle(handle: string | null) { this.send({ type: 'ctl', header: { op: 'push-handle', handle }, body: new Uint8Array(0) }); }
  close() { if (this.open) { this.send({ type: 'ctl', header: { op: 'bye' }, body: new Uint8Array(0) }); this.socket.ws.close(1000); } }

  private send(frame: MobileFrame) { if (this.open) this.socket.ws.send(this.transport.encrypt(encodeMobileFrame(frame))); }
  private emit(event: Parameters<Parameters<MobileSession['listen']>[0]>[0]) { this.listeners.forEach((listener) => listener(event)); }

  private receive(data: Uint8Array) {
    let frame: MobileFrame;
    // A frame that fails to decrypt was replayed, reordered or altered: drop the socket, never resync (§3).
    try { frame = decodeMobileFrame(this.transport.decrypt(data)); } catch { this.socket.ws.close(); this.finish(this.socket.fail(4400)); return; }
    const h = frame.header as Record<string, unknown>;
    if (frame.type === 'res' || frame.type === 'chunk') {
      const entry = this.pending.get(h.id as number);
      if (!entry) return;
      if (frame.type === 'res') { const rh = h.h as Record<string, string> | undefined; entry.status = h.s as number; entry.contentType = rh?.['content-type'] ?? null; entry.contentRange = rh?.['content-range'] ?? null; }
      entry.size += frame.body.length;
      // Its later chunks find no entry and are dropped.
      if (entry.size > RESPONSE_MAX) { this.pending.delete(h.id as number); entry.reject(new Error('SpaceApp sent more than 64 MiB for one answer; it was refused.')); return; }
      entry.parts.push(frame.body);
      if (!h.more) {
        this.pending.delete(h.id as number);
        const body = new Uint8Array(entry.parts.reduce((size, part) => size + part.length, 0));
        entry.parts.reduce((at, part) => (body.set(part, at), at + part.length), 0);
        entry.resolve({ status: entry.status, contentType: entry.contentType, contentRange: entry.contentRange, body });
      }
    } else if (frame.type === 'ctl') {
      if (h.op === 'ping') this.send({ type: 'ctl', header: { op: 'pong' }, body: new Uint8Array(0) });
      else if (h.op === 'rekey') this.transport.rekeyReceive();
      else if (h.op === 'scopes') { this.scopes = h.scopes as string[]; this.emit({ type: 'scopes', scopes: this.scopes }); }
      else if (h.op === 'busy') {
        // The server did not take that request: send it again after a short wait.
        const entry = this.pending.get(h.id as number);
        if (entry) setTimeout(() => entry.frames.forEach((again) => this.send(again)), 500);
      } else if (h.op === 'bye') this.socket.ws.close(1000);
    } else if (frame.type === 'evt') this.emit({ type: 'evt', evt: h.type as string });
  }

  private finish(error: MobileClosed) {
    if (this.ended) return;
    this.ended = error;
    // Queued requests go on and reject at once against the ended session.
    this.queue.splice(0).forEach((resume) => resume());
    this.pending.forEach((entry) => entry.reject(error));
    this.pending.clear();
    this.emit({ type: 'closed', closed: error });
  }
}
