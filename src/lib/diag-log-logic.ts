// Settings › Diagnostics (operator 13/12, engproj:Kuz22BfEgXOC): the diagnostic log's lines, its redaction, its size cap and the support
// report's send-or-queue. No imports, so diag-log-logic.check.ts runs it in Node.

/** Technical bound: the log file keeps its newest lines under this size; the oldest go first. */
export const LOG_CAP_BYTES = 1024 * 1024;
/** SpaceApp's contract (POST /api/app-diagnostics/support-reports). */
export const REPORT_PATH = '/api/app-diagnostics/support-reports';
export const REPORT_LOG_MAX_BYTES = 2 * 1024 * 1024;
export const REPORT_COMMENT_MAX = 2000;
export const REPORT_APP = 'nous-android';

const SECRET_NAMES = 'private[_ -]?key|preshared[_ -]?key|password|passwd|passphrase|secret|token|access[_-]?token|refresh[_-]?token|id[_-]?token|csrf[_-]?token|api[_-]?key|session|cookie|authorization|otp|code[_-]?verifier';
const RULES: Array<[RegExp, string]> = [
  // A whole header or wg-quick line: everything after the name goes.
  [/\b(PrivateKey|PresharedKey)\s*=\s*[^\r\n]*/gi, '$1 = [redacted]'],
  [/\b(set-cookie|cookie|authorization|x-space-csrf-token)\s*:\s*[^\r\n]*/gi, '$1: [redacted]'],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/g, '$1 [redacted]'],
  [/\bspace_session(_dev)?=[^;\s]+/g, 'space_session$1=[redacted]'],
  // JSON, query strings and key=value: "token": "…", ?token=…, password=…
  [new RegExp(`(["']?\\b(?:${SECRET_NAMES})\\b["']?\\s*[:=]\\s*)("[^"]*"|'[^']*'|[^\\s,;&}]+)`, 'gi'), '$1[redacted]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/g, '[jwt]'],
  // Any WireGuard-shaped key (44 base64 chars): the log never needs one, so a private key pasted anywhere goes too.
  [/(?<![A-Za-z0-9+/])[A-Za-z0-9+/]{42}[AEIMQUYcgkosw480]=(?![A-Za-z0-9+/=])/g, '[key]'],
];

/** Secrets out of any text bound for the log or a report: keys, tokens, passwords, cookies, Authorization. */
export const redact = (text: string) => RULES.reduce((out, [pattern, to]) => out.replace(pattern, to), text);

export interface DiagContext { appVersion: string; versionCode: string; device: string; osVersion: string }
export type DiagValue = string | number | boolean | null | undefined;

/** One line: time, the app version, device and Android (operator: in every entry), the area, the event and its values, redacted. */
export function entryLine(at: Date, ctx: DiagContext, area: string, event: string, data: Record<string, DiagValue> = {}): string {
  const values = Object.entries(data).filter(([, value]) => value !== undefined).map(([key, value]) => `${key}=${typeof value === 'string' ? JSON.stringify(value) : String(value)}`);
  const line = `${at.toISOString()} [${ctx.appVersion}/${ctx.versionCode} ${ctx.device} Android ${ctx.osVersion}] ${area}: ${event}${values.length ? ` ${values.join(' ')}` : ''}`;
  return redact(line.replace(/[\r\n]+/g, ' ⏎ '));
}

/** The newest whole lines that fit in `cap` UTF-8 bytes. */
export function keepNewest(text: string, cap: number): string {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length <= cap) return text;
  const tail = new TextDecoder().decode(bytes.subarray(bytes.length - cap));
  const cut = tail.indexOf('\n');
  return cut < 0 ? '' : tail.slice(cut + 1);
}

/** A fresh idempotency key in the contract's shape (^[A-Za-z0-9][A-Za-z0-9:_-]{5,99}$). */
export const newClientId = (now: number, random: () => number = Math.random) =>
  `diag-${now.toString(36)}-${Math.floor(random() * 36 ** 8).toString(36).padStart(8, '0')}`;

export interface SupportReport {
  clientId: string; app: typeof REPORT_APP; appVersion: string; versionCode: number; device: string; osVersion: string;
  comment?: string; logText: string;
}

/** The report SpaceApp takes: redacted again, the comment and the log within the contract's bounds (the log keeps its newest lines). */
export function supportReport(clientId: string, ctx: DiagContext, logText: string, comment: string): SupportReport {
  const words = redact(comment.trim()).slice(0, REPORT_COMMENT_MAX);
  // The contract's versionCode is a number; Android gives it as a string (a string got 400 from SpaceApp, lab 13/12).
  return { clientId, app: REPORT_APP, ...ctx, versionCode: Number(ctx.versionCode) || 0, ...(words ? { comment: words } : {}), logText: keepNewest(redact(logText), REPORT_LOG_MAX_BYTES) };
}

export interface ReportIo {
  post(report: SupportReport): Promise<{ reportId: string }>;
  /** The report that waits for SpaceApp, null when none. */
  pending(): Promise<SupportReport | null>;
  setPending(report: SupportReport | null): Promise<void>;
}

/** Network, session, timeout, too many requests, SpaceApp's own failure: the report waits and goes again. Another 4xx does not. */
const retryable = (error: unknown) => {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500);
};

export type SendResult = { state: 'sent'; reportId: string } | { state: 'queued' } | { state: 'failed'; error: unknown };

/** Sends it; one SpaceApp could not take now waits (same clientId, so a resend never makes a second report). */
export async function sendOrQueue(io: ReportIo, report: SupportReport): Promise<SendResult> {
  try {
    const { reportId } = await io.post(report);
    await io.setPending(null);
    return { state: 'sent', reportId };
  } catch (error) {
    if (!retryable(error)) { await io.setPending(null); return { state: 'failed', error }; }
    await io.setPending(report);
    return { state: 'queued' };
  }
}

/** The waiting report goes again (app start, sign-in, the tunnel up); null when none waited. */
export async function resendPending(io: ReportIo): Promise<SendResult | null> {
  const report = await io.pending();
  return report ? sendOrQueue(io, report) : null;
}
