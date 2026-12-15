import * as Application from 'expo-application';
import { useCallback, useEffect, useState } from 'react';

import { NousWireguard, type TunnelStatus } from '../../modules/nous-wireguard';
import { messageOf, whileBusy } from './busy';
import { logDiag, logNetwork } from './diag-log';
import { onUnreachable } from './http';
import { SERVER_KEY } from './keys';
import { secure } from './secure';
import { useForeground } from './foreground';
import { autoConnectDecision, handshakeStale, handshakeVerdict, probeVerdict } from './tunnel-logic';
import { hostRoutes, isFullTunnel, parseWireGuardConfig, probeAddress, storeWireGuardConfig, toNativeConfig } from './wireguard';

export const WG_CONF_KEY = 'nous.wg.conf';
export const WG_ON_KEY = 'nous.wg.on';
/** "Connect on its own when SpaceApp is out of reach": on unless it holds 'false'. */
export const WG_AUTO_KEY = 'nous.wg.auto';
/** "Send the whole phone through the tunnel": off unless it holds 'true'; off, the tunnel carries Nous alone. */
export const WG_WHOLE_KEY = 'nous.wg.whole';
export const tunnelAvailable = NousWireguard !== null;
const STATUS_POLL_MS = 2_000;

/** Saves a config the operator gave (WireGuardCard, a Shared .conf). A tunnel that is up goes down first, as Remove tunnel does,
 *  so it never runs the old config under the new one's name; the operator turns it on again. */
export const saveTunnelConfig = (text: string) => storeWireGuardConfig(text, async (conf) => {
  if (NousWireguard && (await NousWireguard.status()).state === 'UP') { await NousWireguard.disconnect(); await secure.set(WG_ON_KEY, 'false'); }
  await secure.set(WG_CONF_KEY, conf);
}).then((saved) => {
  // Never the keys: the summary has none, and the log redacts any that slip in.
  const { address, dns, endpoint, allowedIps, fullTunnel } = saved.summary;
  logDiag('wireguard', 'config imported', { address, dns, endpoint, allowedIps, fullTunnel, dropped: saved.dropped.join(', ') || undefined });
  return saved;
}, (error: unknown) => { logDiag('wireguard', 'config refused', { error: messageOf(error, 'invalid') }); throw error; });

export const NO_HANDSHAKE = 'The WireGuard server did not answer (no handshake), so the tunnel was turned off and the phone keeps its own internet. Check the config\'s Endpoint and keys, or that this phone\'s key is not in use on another device.';

export const NO_INTERNET = 'The WireGuard server answered, but no internet or name lookup got through it, so the tunnel was turned off and the phone keeps its own internet. Check the server\'s forwarding and NAT, and the config\'s DNS.';

const appFilter = async () => ((await secure.get(WG_WHOLE_KEY)) === 'true' ? null : Application.applicationId);
/** The AllowedIPs the tunnel runs with when Nous narrowed them (null: the file's own). */
let narrowed: string | null = null;

/** Nous alone on a full-tunnel file: only SpaceApp's addresses go in, so YouTube's player and Google leave by the phone's own
 *  network (a server's address gets YouTube's bot wall, nous_msg:79e72adb). Null keeps the file's routes. */
async function spaceRoutes(conf: string, onlyApp: string | null): Promise<string | null> {
  if (!onlyApp || !parseWireGuardConfig(conf).fullTunnel || (conf.match(/^\s*\[peer\]/gim) ?? []).length !== 1) return null;
  let host = '';
  try { host = new URL((await secure.get(SERVER_KEY)) ?? '').hostname.replace(/^\[|\]$/g, ''); } catch { /* no server yet */ }
  const routes = host && NousWireguard?.resolve ? hostRoutes(await NousWireguard.resolve(host).catch(() => [])) : '';
  if (!routes) logDiag('wireguard', 'SpaceApp\'s address not found: the tunnel keeps the file\'s routes', { host: host || null });
  return routes || null;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const PROBE_TIMEOUT_MS = 5_000;
const reaches = async (url: string) => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), PROBE_TIMEOUT_MS);
  try { return (await fetch(url, { signal: abort.signal, cache: 'no-store' })).status < 500; } catch { return false; } finally { clearTimeout(timer); }
};

/** After the handshake of a full tunnel: one request by IP and one by name through it (the app's own traffic always goes in). */
async function probeInternet(): Promise<void> {
  const started = Date.now();
  const [byIp, byName] = await Promise.all([reaches('https://1.1.1.1/cdn-cgi/trace'), reaches('https://connectivitycheck.gstatic.com/generate_204')]);
  const verdict = probeVerdict(byIp, byName);
  logDiag('wireguard', 'probe', { internet: verdict.internet, dns: verdict.dns, latencyMs: Date.now() - started });
  if (verdict.keep) return;
  logDiag('wireguard', 'probe failed: tunnel turned off', { internet: verdict.internet, dns: verdict.dns });
  await secure.set(WG_ON_KEY, 'false');
  await NousWireguard!.disconnect();
  void logNetwork('after the failed probe');
  throw new Error(NO_INTERNET);
}
/** One packet into the tunnel: WireGuard makes its handshake only once traffic goes in (there is no PersistentKeepalive). */
function probe(host: string | null) {
  if (!host) return;
  const abort = new AbortController();
  setTimeout(() => abort.abort(), 1_000);
  void fetch(`https://${host.includes(':') ? `[${host}]` : host}/`, { signal: abort.signal }).catch(() => undefined);
}

let confirming: Promise<TunnelStatus> | null = null;
/** Waits for a handshake newer than `since`; with none in HANDSHAKE_WAIT_MS the tunnel goes down (and stays off at the next start).
 *  One check at a time: the connect's, the poll's and the fallback's share it. */
function confirmHandshake(conf: string, since: number): Promise<TunnelStatus> {
  confirming ??= waitForHandshake(conf, since).finally(() => { confirming = null; });
  return confirming;
}

async function waitForHandshake(conf: string, since: number): Promise<TunnelStatus> {
  const host = probeAddress(narrowed ?? parseWireGuardConfig(conf).allowedIps);
  for (let tries = 0; ; tries += 1) {
    const status = await NousWireguard!.status();
    if (status.state !== 'UP') return status;
    const verdict = handshakeVerdict(status.lastHandshakeAt, since, Date.now());
    if (verdict === 'FRESH') { logDiag('wireguard', 'handshake ok', { afterMs: status.lastHandshakeAt! - since, rxBytes: status.rxBytes, txBytes: status.txBytes }); return status; }
    if (verdict === 'NONE') break;
    if (tries % 4 === 0) probe(host);
    await sleep(1_000);
  }
  logDiag('wireguard', 'handshake failed: none in time, tunnel turned off', { waitedMs: Date.now() - since, probe: host, rxBytes: (await NousWireguard!.status().catch(() => null))?.rxBytes });
  await secure.set(WG_ON_KEY, 'false');
  await NousWireguard!.disconnect();
  void logNetwork('after the failed handshake');
  throw new Error(NO_HANDSHAKE);
}

/** connect, then the handshake check: a server that never answers never keeps the phone's traffic. */
async function connectChecked(conf: string): Promise<TunnelStatus> {
  const since = Date.now() - 1_000;
  const onlyApp = await appFilter();
  narrowed = await spaceRoutes(conf, onlyApp);
  const native = toNativeConfig(conf, onlyApp, narrowed);
  const summary = parseWireGuardConfig(conf);
  const routes = narrowed ?? summary.allowedIps;
  await logNetwork('before tunnel connect');
  logDiag('wireguard', 'connect', { endpoint: summary.endpoint, routes, fileRoutes: narrowed ? summary.allowedIps : undefined, apps: onlyApp ?? 'all (whole phone)', dns: /^DNS = (.*)$/m.exec(native.config)?.[1] ?? null, fullTunnel: summary.fullTunnel, dropped: native.dropped.join(', ') || undefined });
  const status = await NousWireguard!.connect(native.config).catch((error: unknown) => { logDiag('wireguard', 'connect failed', { error: messageOf(error, 'unknown') }); throw error; });
  logDiag('wireguard', 'connect answered', { state: status.state, error: status.error });
  if (status.state !== 'UP') return status;
  const confirmed = await confirmHandshake(conf, since);
  if (confirmed.state !== 'UP') return confirmed;
  if (!isFullTunnel(routes)) { logDiag('wireguard', 'probe skipped: split tunnel, the internet stays on the phone\'s own network'); return confirmed; }
  await probeInternet();
  return NousWireguard!.status();
}

/** An up tunnel with an old or missing handshake: probe it once; it goes down if the server does not answer. */
async function recheckTunnel(status: TunnelStatus): Promise<TunnelStatus> {
  const conf = await secure.get(WG_CONF_KEY);
  if (status.state !== 'UP' || !conf || !handshakeStale(status.lastHandshakeAt, Date.now())) return status;
  narrowed ??= await spaceRoutes(conf, await appFilter()); // the VPN outlived the app: same routes as its connect
  logDiag('wireguard', 'handshake old or missing, probing', { lastHandshakeAgoMs: status.lastHandshakeAt === null ? null : Date.now() - status.lastHandshakeAt });
  return confirmHandshake(conf, Date.now() - 1_000);
}

/** Brings the saved tunnel up: asks Android for the VPN permission first (no dialog once it was given). */
async function bringUp(): Promise<TunnelStatus> {
  if (!NousWireguard) throw new Error('The WireGuard tunnel runs only in the Android app.');
  const conf = await secure.get(WG_CONF_KEY);
  if (!conf) throw new Error('Save a WireGuard config first.');
  if (!(await NousWireguard.requestPermission())) throw new Error('Android did not allow Nous to run a VPN.');
  return connectChecked(conf);
}

/** Whether Nous's own tunnel is up with a config that takes all of the phone's traffic (the player's bot-wall text names it). */
export async function fullTunnelUp(): Promise<boolean> {
  if (!NousWireguard || (await NousWireguard.status()).state !== 'UP') return false;
  const conf = await secure.get(WG_CONF_KEY);
  try { return Boolean(conf) && isFullTunnel(narrowed ?? parseWireGuardConfig(conf!).allowedIps); } catch { return false; }
}

/** The switch was left on: bring the tunnel back when the app starts (the VPN itself survives the app being closed). */
export async function autoConnectTunnel(): Promise<void> {
  if (!NousWireguard || (await secure.get(WG_ON_KEY)) !== 'true') return;
  const status = await NousWireguard.status();
  if (status.state === 'UP') { await recheckTunnel(status).catch(() => undefined); return; }
  await bringUp().catch(() => undefined);
}

let lastAutoTry: number | null = null;
/**
 * SpaceApp Android's fallback: a request that finds SpaceApp out of reach brings the saved tunnel up, never asking Android for the
 * VPN (only once it was allowed), at most once a minute. True when the tunnel is up after it.
 */
onUnreachable(async () => {
  if (!NousWireguard) return false;
  const [auto, conf, status] = await Promise.all([secure.get(WG_AUTO_KEY), secure.get(WG_CONF_KEY), NousWireguard.status()]);
  // Already up: the request may have hung on a socket opened before the tunnel, so a read tries once more; unless the server stopped
  // answering, and then the tunnel goes down rather than hold the phone's traffic.
  if (status.state === 'UP') return (await recheckTunnel(status).catch(() => null))?.state === 'UP';
  const permitted = NousWireguard.hasPermission ? await NousWireguard.hasPermission() : false;
  const now = Date.now();
  const fullTunnel = conf ? (() => { try { return parseWireGuardConfig(conf).fullTunnel; } catch { return true; } })() : false;
  const decision = autoConnectDecision({ auto: auto !== 'false', hasConfig: Boolean(conf), fullTunnel, permitted, state: status.state, lastTryAt: lastAutoTry, now });
  logDiag('wireguard', 'SpaceApp out of reach: automatic tunnel', decision.connect ? { connect: true } : { connect: false, reason: decision.reason });
  if (!decision.connect) return false;
  lastAutoTry = now;
  return (await connectChecked(conf!).catch(() => null))?.state === 'UP';
});

/** Calls `listener` each time the tunnel goes from down to up (the operator's Connect or the fallback); returns its removal. */
export function onTunnelUp(listener: () => void): () => void {
  if (!NousWireguard) return () => undefined;
  let up = false;
  const sub = NousWireguard.addListener('onStateChange', ({ state }) => { if (state === 'UP' && !up) listener(); up = state === 'UP'; });
  return () => sub.remove();
}

export function useTunnel() {
  const [status, setStatus] = useState<TunnelStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auto, setAutoState] = useState(true);
  useEffect(() => { void secure.get(WG_AUTO_KEY).then((value) => setAutoState(value !== 'false'), () => undefined); }, []);
  const setAuto = async (on: boolean) => { setAutoState(on); await secure.set(WG_AUTO_KEY, on ? 'true' : 'false'); };
  const [whole, setWholeState] = useState(false);
  useEffect(() => { void secure.get(WG_WHOLE_KEY).then((value) => setWholeState(value === 'true'), () => undefined); }, []);

  const refresh = useCallback(async () => { if (NousWireguard) setStatus(await NousWireguard.status()); }, []);
  useEffect(() => {
    if (!NousWireguard) return;
    void refresh();
    const sub = NousWireguard.addListener('onStateChange', () => void refresh());
    return () => sub.remove();
  }, [refresh]);
  const active = useForeground();
  // Handshake and rx/tx move only while the tunnel is up; read only in front (13/11: Settings left open behind the app with the tunnel up woke it every 2 s).
  useEffect(() => {
    if (status?.state !== 'UP' || !active) return;
    // In front with the tunnel up: an old handshake is probed, and a server that stopped answering takes the tunnel down with a message.
    const timer = setInterval(() => void NousWireguard!.status().then((next) => {
      setStatus(next);
      if (next.state === 'UP' && handshakeStale(next.lastHandshakeAt, Date.now())) void run(() => recheckTunnel(next));
    }, () => undefined), STATUS_POLL_MS);
    return () => clearInterval(timer);
  }, [status?.state, active, refresh]);

  const run = async (work: () => Promise<TunnelStatus | void>) => {
    setError(null);
    const done = await whileBusy(setBusy, work);
    if (done.ok) { if (done.value) setStatus(done.value); return; }
    setError(messageOf(done.error, 'The tunnel could not change.'));
    await refresh().catch(() => undefined);
  };
  const connect = () => run(async () => { await secure.set(WG_ON_KEY, 'true'); return bringUp(); });
  const disconnect = () => run(async () => { logDiag('wireguard', 'disconnect (operator)'); await secure.set(WG_ON_KEY, 'false'); return NousWireguard?.disconnect(); });
  // An up tunnel takes the new app filter only by connecting again.
  const setWhole = (on: boolean) => run(async () => {
    setWholeState(on);
    await secure.set(WG_WHOLE_KEY, on ? 'true' : 'false');
    logDiag('wireguard', 'whole phone through the tunnel', { on });
    if (NousWireguard && (await NousWireguard.status()).state === 'UP') return bringUp();
  });
  return { available: tunnelAvailable, status, busy, error: error ?? status?.error ?? null, connect, disconnect, auto, setAuto, whole, setWhole };
}
