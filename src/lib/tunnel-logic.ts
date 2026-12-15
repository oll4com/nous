// The WireGuard fallback's decision, apart from the native module so tunnel-logic.check.ts runs it in Node. No imports.

/** At most one automatic try a minute, so a server that is down does not toggle the VPN on every request. */
export const AUTO_RETRY_MS = 60_000;

export interface AutoInput {
  /** The "Connect on its own when SpaceApp is out of reach" switch (on unless turned off). */
  auto: boolean;
  hasConfig: boolean;
  /** The saved config takes all of the phone's traffic: only the operator turns that on, never the fallback. */
  fullTunnel: boolean;
  /** Android already lets the app run a VPN: the fallback never opens Android's dialog. */
  permitted: boolean;
  state: 'UP' | 'DOWN' | 'TOGGLE' | null;
  lastTryAt: number | null;
  now: number;
}

/**
 * SpaceApp Android tries SpaceApp directly and starts WireGuard when that fails; the Nous app does the same when a request finds
 * SpaceApp out of reach. The reason says why not, for the tests and the tunnel card.
 */
export function autoConnectDecision(input: AutoInput): { connect: true } | { connect: false; reason: 'OFF' | 'NO_CONFIG' | 'FULL_TUNNEL' | 'NOT_PERMITTED' | 'ALREADY' | 'TOO_SOON' } {
  if (!input.auto) return { connect: false, reason: 'OFF' };
  if (!input.hasConfig) return { connect: false, reason: 'NO_CONFIG' };
  if (input.fullTunnel) return { connect: false, reason: 'FULL_TUNNEL' };
  if (!input.permitted) return { connect: false, reason: 'NOT_PERMITTED' };
  if (input.state === 'UP' || input.state === 'TOGGLE') return { connect: false, reason: 'ALREADY' };
  if (input.lastTryAt !== null && input.now - input.lastTryAt < AUTO_RETRY_MS) return { connect: false, reason: 'TOO_SOON' };
  return { connect: true };
}

/** A tunnel with no handshake this long after it came up goes down again (13/12: one that never answered held the phone's traffic). */
export const HANDSHAKE_WAIT_MS = 12_000;
/** WireGuard drops a session this old (REJECT_AFTER_TIME); an idle tunnel gets there too, so an old one is probed before it counts. */
export const HANDSHAKE_STALE_MS = 180_000;

/** FRESH: a handshake since `since`; WAIT: none yet, still in time; NONE: none in HANDSHAKE_WAIT_MS, the tunnel goes down. */
export function handshakeVerdict(lastHandshakeAt: number | null, since: number, now: number): 'FRESH' | 'WAIT' | 'NONE' {
  if (lastHandshakeAt !== null && lastHandshakeAt >= since) return 'FRESH';
  return now - since < HANDSHAKE_WAIT_MS ? 'WAIT' : 'NONE';
}

/** An up tunnel whose newest handshake is missing or older than a session lives: probe it, and it goes down if none comes. */
export const handshakeStale = (lastHandshakeAt: number | null, now: number) => lastHandshakeAt === null || now - lastHandshakeAt > HANDSHAKE_STALE_MS;

/** What the probe through a full tunnel found after the handshake: an IP answer is internet, a name answer is DNS as well. */
export function probeVerdict(byIp: boolean, byName: boolean): { internet: boolean; dns: boolean; keep: boolean } {
  const internet = byIp || byName;
  // A handshake alone proved nothing (13/12): a tunnel that carries no internet or resolves no names goes down.
  return { internet, dns: byName, keep: internet && byName };
}
