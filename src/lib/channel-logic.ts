// When the paired phone's channel opens again and when it closes, apart from the native modules so channel-logic.check.ts runs it in Node. No imports.

/** A session that lived this long was healthy: the next drop starts the backoff again from its first step. */
export const STABLE_SESSION_MS = 60_000;
/** Behind the app, the channel closes this long after its last request (a push wake's or the background check's reads). */
export const BACKGROUND_IDLE_MS = 10_000;

/** 5 s, 10 s, 20 s ... up to 5 minutes between reopens after drops in a row (13/11: a fixed 5 s reopened all day and drained the phone). */
export function reconnectDelay(dropsInARow: number): number {
  return Math.min(5_000 * 2 ** Math.max(0, dropsInARow), 300_000);
}
