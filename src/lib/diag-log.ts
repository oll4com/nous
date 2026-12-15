import * as Application from 'expo-application';
import * as Device from 'expo-device';
import { File, Paths } from 'expo-file-system';
import { AppState, Platform } from 'react-native';

import { NousWireguard } from '../../modules/nous-wireguard';
import { call, onRequestLog, uploadTimeoutMs, type Connection } from './http';
import {
  entryLine, keepNewest, LOG_CAP_BYTES, newClientId, redact, REPORT_PATH, resendPending, sendOrQueue, supportReport,
  type DiagContext, type DiagValue, type SendResult, type SupportReport,
} from './diag-log-logic';
import { shareLocal } from './save-file';

// Settings › Diagnostics (operator 13/12, engproj:Kuz22BfEgXOC): a rolling log file in the app's own storage, redacted line by line,
// that goes to the person's own SpaceApp as a support report (or out through the share sheet when SpaceApp is out of reach).

const native = Platform.OS !== 'web';
const logFile = () => new File(Paths.document, 'diagnostics.log');
const pendingFile = () => new File(Paths.document, 'diagnostics-report.json');
let memory = '';

export const diagContext = (): DiagContext => ({
  appVersion: Application.nativeApplicationVersion ?? 'web', versionCode: Application.nativeBuildVersion ?? '0',
  device: Device.modelName ?? 'unknown', osVersion: Device.osVersion ?? 'unknown',
});

/** One event into the log. Never throws: the log must not break what it watches. */
export function logDiag(area: string, event: string, data?: Record<string, DiagValue>): void {
  try {
    const line = `${entryLine(new Date(), diagContext(), area, event, data)}\n`;
    if (!native) { memory = keepNewest(memory + line, LOG_CAP_BYTES); return; }
    const file = logFile();
    if (!file.exists) file.create();
    file.writeSync(line, { append: true });
    // Rolling: past the cap the file keeps its newest three quarters, so it is not rewritten on every line.
    if (file.size > LOG_CAP_BYTES) file.writeSync(keepNewest(file.textSync(), (LOG_CAP_BYTES * 3) / 4));
  } catch { /* a full disk or a missing folder: the event is lost, the app goes on */ }
}

export async function readDiagLog(): Promise<string> {
  if (!native) return memory;
  const file = logFile();
  return file.exists ? file.text() : '';
}

export function clearDiagLog(): void {
  memory = '';
  if (native && logFile().exists) logFile().delete();
  logDiag('diagnostics', 'log cleared');
}

/** The phone's own network (transports, internet validated), for WireGuard's events before and after. */
export async function logNetwork(when: string): Promise<void> {
  const network = await NousWireguard?.network?.().catch(() => null);
  logDiag('network', when, network ? { connected: network.connected, transports: network.transports.join('+') || 'none', validated: network.validated } : { known: false });
}

async function pending(): Promise<SupportReport | null> {
  const file = pendingFile();
  if (!native || !file.exists) return null;
  try { return JSON.parse(await file.text()) as SupportReport; } catch { return null; }
}
async function setPending(report: SupportReport | null): Promise<void> {
  if (!native) return;
  const file = pendingFile();
  if (!report) { if (file.exists) file.delete(); return; }
  if (!file.exists) file.create();
  file.writeSync(JSON.stringify(report));
}
export const hasPendingReport = async () => (await pending()) !== null;

const io = (conn: Connection) => ({
  post: (report: SupportReport) => call<{ reportId: string }>(conn, REPORT_PATH, {
    method: 'POST', body: JSON.stringify(report), idempotent: true, timeoutMs: uploadTimeoutMs(report.logText.length),
  }),
  pending, setPending,
});

const noted = (result: SendResult | null) => {
  if (result?.state === 'sent') logDiag('diagnostics', 'support report sent', { reportId: result.reportId });
  else if (result?.state === 'queued') logDiag('diagnostics', 'support report waits for SpaceApp');
  else if (result?.state === 'failed') logDiag('diagnostics', 'support report refused', { error: (result.error as Error)?.message });
  return result;
};

/** Send to support: the log so far and the person's words; with no connection (or SpaceApp out of reach) it waits and goes later. */
export async function sendDiagReport(conn: Connection | null, comment: string): Promise<SendResult> {
  const report = supportReport(newClientId(Date.now()), diagContext(), await readDiagLog(), comment);
  if (!conn) { await setPending(report); return noted({ state: 'queued' })!; }
  return noted(await sendOrQueue(io(conn), report))!;
}

/** A waiting report goes again: at sign-in, at start and when the WireGuard tunnel comes up. */
export const resendDiagReport = (conn: Connection) => resendPending(io(conn)).then(noted, () => null);

/** The share sheet (mail, Files) for when SpaceApp cannot be reached: a redacted copy in the app's cache. */
export async function shareDiagLog(): Promise<void> {
  const name = `Nous-diagnostics-${new Date().toISOString().slice(0, 10)}.txt`;
  const copy = new File(Paths.cache, name);
  if (copy.exists) copy.delete();
  copy.create();
  copy.writeSync(redact(await readDiagLog()));
  await shareLocal(copy.uri, name, 'text/plain');
  logDiag('diagnostics', 'log shared through Android');
}

let started = false;
/** Once per process: app start, crashes, foreground and background, failed requests and the tunnel's state changes. */
export function startDiagnostics(): void {
  if (started) return;
  started = true;
  logDiag('app', 'start', { channel: Application.applicationId ?? undefined });
  void logNetwork('at start');
  onRequestLog((event, data) => logDiag('api', event, data));
  // React Native only (the web preview has no ErrorUtils); Sentry, started later, wraps this handler and calls it.
  if (typeof ErrorUtils !== 'undefined') {
    const previous = ErrorUtils.getGlobalHandler();
    ErrorUtils.setGlobalHandler((error: unknown, fatal?: boolean) => {
      const e = error as Error | null;
      logDiag('crash', fatal ? 'fatal JS error' : 'JS error', { type: e?.name, message: e?.message, stack: e?.stack?.split('\n').slice(0, 6).join(' | ') });
      previous(error, fatal);
    });
  }
  AppState.addEventListener('change', (state) => logDiag('app', state));
  NousWireguard?.addListener('onStateChange', ({ state }) => { logDiag('wireguard', 'state', { state }); void logNetwork(`after tunnel ${state}`); });
}
