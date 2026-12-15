// SpaceApp requests with the app's device session (step4-app-contract.md §5). No imports: app-signin.check.ts runs it in Node.

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) { super(message); this.status = status; this.code = code; }
}

export interface Connection { server: string; token: string }

export const CSRF_HEADER = 'x-space-csrf-token';
export const SESSION_ENDED = 'Your session ended. Sign in again.';

// The session goes as SpaceApp's cookie; stable reads space_session, dev space_session_dev, and each ignores the other.
export const cookieOf = (token: string) => `space_session=${token}; space_session_dev=${token}`;
let csrf: { token: string; for: string } | null = null;
let refused: ((token: string) => void) | null = null;
let unreachable: (() => Promise<boolean>) | null = null;
let client: (() => string) | null = null;
let channel: ((conn: Connection, method: string, path: string, init: RequestInit) => Promise<{ status: number; body: Uint8Array }>) | null = null;
/** A connection whose token starts so goes over the paired phone channel (mobile-link.ts), never as a cookie. */
export const CHANNEL_TOKEN = 'mobile:';

/** Called with the token a server answered 401 to (expired, revoked in Settings, signed out everywhere). */
export function onUnauthorized(handler: (token: string) => void): void { refused = handler; }

/** Called when SpaceApp cannot be reached or does not answer in time; true when a way there is up (the WireGuard fallback) and a read may try once more. */
export function onUnreachable(handler: () => Promise<boolean>): void { unreachable = handler; }

/** The app's X-Space-Client value (client-context.ts), sent on every request; set by registration so this file keeps no imports. */
export function onClientHeader(read: () => string): void { client = read; }

/** That header for a request made outside call() (an image source, a raw fetch); empty before registration. */
export const clientHeaders = (): Record<string, string> => (client ? { 'X-Space-Client': client() } : {});

let requestLog: ((event: string, data: Record<string, string | number>) => void) | null = null;
/** The diagnostic log's note of a request that failed (diag-log.ts), set by registration as above; the path goes without its query. */
export function onRequestLog(log: typeof requestLog): void { requestLog = log; }
const noteFailure = (event: string, method: string, path: string, extra: Record<string, string | number> = {}) =>
  requestLog?.(event, { method, path: path.split('?')[0]!, ...extra });

/** The phone channel's request (mobile-link.ts, Nous Pro 1c), set by registration as above. */
export function onChannel(send: typeof channel): void { channel = send; }

/**
 * CODE-2 (MASVS L2, SpaceApp be031ca0ab): the minimum Nous version SpaceApp named in a 426 APP_UPDATE_REQUIRED or a channel close 4426;
 * '' when it named none, null while nothing was refused. The blocking update screen (update-required.tsx) shows while it is set.
 */
let updateMin: string | null = null;
const updateListeners = new Set<() => void>();
export const updateRequired = (): string | null => updateMin;
export function onUpdateRequired(listener: () => void): () => void { updateListeners.add(listener); return () => { updateListeners.delete(listener); }; }
/** Sets the update screen, or clears it with null ("Try again": the next refusal sets it again). */
export function requireUpdate(minVersion: string | null): void {
  if (updateMin === minVersion) return;
  updateMin = minVersion;
  updateListeners.forEach((listener) => listener());
}
/** The minimum version in a 426 body ({error: {code, details: {minVersion}}}) or a 4426 close reason ({code, minVersion}): '' without a valid one, null when it is not APP_UPDATE_REQUIRED. */
export function minVersionOf(payload: unknown): string | null {
  const p = payload as { error?: { code?: unknown; details?: { minVersion?: unknown } }; code?: unknown; minVersion?: unknown } | null;
  const [code, min] = p?.error ? [p.error.code, p.error.details?.minVersion] : [p?.code, p?.minVersion];
  if (code !== 'APP_UPDATE_REQUIRED') return null;
  return typeof min === 'string' && /^\d{1,4}\.\d{1,2}\.\d{1,2}$/.test(min) ? min : '';
}
const noteUpdate = (status: number, payload: unknown) => {
  const min = status === 426 ? minVersionOf(payload) : null;
  if (min !== null) requireUpdate(min);
};

export function sessionRefused(token: string): void {
  if (csrf?.for === token) csrf = null;
  refused?.(token);
}

/** Whether the stored session (secure store JSON) is the refused one, so a late 401 never signs out a newer sign-in. */
export function isRefused(stored: string | null, token: string): boolean {
  if (!stored) return false;
  try { return (JSON.parse(stored) as { token?: unknown }).token === token; } catch { return true; }
}

/**
 * No answer by then counts as out of reach: the first request after the tunnel came up can hang on a socket opened before it until
 * Android's TCP timeout (1-2 minutes). Uploads get longer, as a photo on a slow link takes more than 8 s.
 */
export const REQUEST_TIMEOUT_MS = 8_000;
export const UPLOAD_TIMEOUT_MS = 120_000;
/** Technical bound: the slowest link an upload is given time for (32 KiB/s, a weak signal over WireGuard); a faster one ends long before. */
const SLOW_LINK_BYTES_PER_S = 32 * 1024;
/** A fixed 120 s cut a phone video off mid-way and every retry again (Cody, 13/11): the time grows with the bytes sent. */
export const uploadTimeoutMs = (bytes: number) => UPLOAD_TIMEOUT_MS + Math.ceil(bytes / SLOW_LINK_BYTES_PER_S) * 1000;

/** `timeoutMs`: a write the server takes long over, so the app never calls a done one failed (Sign stamps every page, then tells Nous).
 *  `idempotent`: a write that is safe to send twice, so it too goes again once the WireGuard tunnel is up. */
export async function call<T>(conn: Connection, path: string, init: RequestInit & { timeoutMs?: number; idempotent?: boolean } = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  if (conn.token.startsWith(CHANNEL_TOKEN)) {
    if (!channel) throw new ApiError('The phone channel is not available in this build.', 0);
    // The phone channel carries it too (mobile-link.ts puts it in the req frame's h).
    const answer = await channel(conn, method, path, { ...init, headers: { ...clientHeaders(), ...(init.headers as Record<string, string>) } });
    let payload: { error?: { code?: string; message?: string } } | null = null;
    try { payload = answer.body.length ? JSON.parse(new TextDecoder().decode(answer.body)) : null; } catch { payload = null; }
    noteUpdate(answer.status, payload);
    if (answer.status >= 400) noteFailure('channel answer', method, path, { status: answer.status, code: payload?.error?.code ?? '' });
    if (answer.status >= 400) throw new ApiError(payload?.error?.message ?? `SpaceApp answered ${answer.status}.`, answer.status, payload?.error?.code);
    return payload as T;
  }
  const headers: Record<string, string> = {
    Accept: 'application/json', Cookie: cookieOf(conn.token), ...clientHeaders(), ...(init.headers as Record<string, string>),
  };
  if (typeof init.body === 'string') headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && method !== 'HEAD') {
    if (csrf?.for !== conn.token) csrf = { token: (await call<{ csrfToken: string }>(conn, '/api/auth/csrf')).csrfToken, for: conn.token };
    headers[CSRF_HEADER] = csrf.token;
  }
  // credentials 'omit' keeps the native cookie jar out, so a Set-Cookie from the server is never stored or sent back.
  const send = () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? (init.body instanceof FormData ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS));
    return fetch(`${conn.server}${path}`, { ...init, headers, credentials: 'omit', signal: controller.signal })
      .then((ok) => ok, () => null).finally(() => clearTimeout(timer));
  };
  let response = await send();
  // Out of reach: the fallback may bring the WireGuard tunnel up (SpaceApp Android's direct-then-WireGuard). Only a read or an idempotent
  // write tries again at once; another write that failed in flight may have reached SpaceApp already, so it is the operator's to send again.
  if (!response) noteFailure('no answer (out of reach or timed out)', method, path);
  if (!response && unreachable && await unreachable().catch(() => false)) {
    if (method !== 'GET' && method !== 'HEAD' && !init.idempotent) throw new ApiError('SpaceApp could not be reached directly; the WireGuard tunnel is up now. Send it again.', 0);
    response = await send();
  }
  if (!response) throw new ApiError('SpaceApp could not be reached. Check the server address and the WireGuard tunnel.', 0);
  const payload = await response.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
  if (response.status === 403) csrf = null;
  if (!response.ok) noteFailure('answer', method, path, { status: response.status, code: payload?.error?.code ?? '' });
  noteUpdate(response.status, payload);
  // STEP_UP_REQUIRED is a 401 for one answer that wants the operator's password (Space 7d72e55c49), not an ended session.
  if (response.status === 401 && payload?.error?.code !== 'STEP_UP_REQUIRED') {
    sessionRefused(conn.token);
    throw new ApiError(SESSION_ENDED, 401, payload?.error?.code);
  }
  if (!response.ok) throw new ApiError(payload?.error?.message ?? `SpaceApp answered ${response.status}.`, response.status, payload?.error?.code);
  return payload as T;
}
