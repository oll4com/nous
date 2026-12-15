import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { api, onSessionEnded, type Connection } from './api';
import type { StoredSession } from './app-signin';
import { SERVER_KEY, SESSION_KEY } from './keys';
import type { MobilePairing } from './mobile-channel';
import type { HeldPairing } from './pairing-hold';
import { activePairing, channelConn, clearDownloads, listPairings, onLinkEvent, setActivePairing } from './mobile-link';
import { clearLocalData } from './notify';
import { unregisterPush } from './push';
import { secure } from './secure';
import { switchSpace } from './ui-state';
import { signInWithGoogle } from './sign-in';
import { WG_CONF_KEY } from './tunnel';

export const DEFAULT_SERVER = 'https://space.oll4.com:4911';

// App Studio previews: a web export built with EXPO_PUBLIC_DEMO=1 is signed in to its own origin, where the preview answers /api/...
// from preview-api/ (recorded sample data, scripts/preview-api.mts); never on a phone.
export const DEMO = Platform.OS === 'web' && process.env.EXPO_PUBLIC_DEMO === '1';
if (DEMO) {
  // The Tunnel page's saved state for the preview; the keys are dummies (valid shape, no real tunnel).
  const dummy = (c: string) => `${c.repeat(42)}A=`;
  void secure.set(WG_CONF_KEY, `[Interface]\nPrivateKey = ${dummy('A')}\nAddress = 10.8.0.2/32\nDNS = 10.8.0.1\nPostUp = echo up\n\n[Peer]\nPublicKey = ${dummy('B')}\nEndpoint = vpn.example.com:51820\nAllowedIPs = 10.8.0.1/32\nPersistentKeepalive = 25\n`);
}
// A preview of the operator's real answers (tools/snapshot-api.mjs, one file per query): the preview server ignores the query string,
// so this build folds it into the path, /api/x?a=1 → /api/x@a=1.
if (DEMO && process.env.EXPO_PUBLIC_PREVIEW_QUERY === '1') {
  const fetchPlain = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => fetchPlain(typeof input === 'string' && input.startsWith('/api/') ? input.replace('?', '@') : input, init)) as typeof fetch;
}

export function normalizeServer(input: string): string | null {
  const url = input.trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/?#]+$/i.test(url) ? url : null;
}

interface SessionValue {
  ready: boolean;
  server: string;
  email: string | null;
  /** The server refused the stored session (401): the token is gone and the screens ask to sign in again. */
  ended: boolean;
  conn: Connection | null;
  client: typeof api;
  setServer(url: string): Promise<void>;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  /** The paired SpaceApp in use (Nous Pro 1c): then every request goes over the phone channel. */
  pairing: MobilePairing | null;
  pairings: HeldPairing[];
  /** A paired SpaceApp moves to a key its pinned identity did not sign: the old pin stays (contract §2.5), until dismissed. */
  linkNotice: string | null;
  dismissLinkNotice(): void;
  /** The red screen: a pairing ended (4403) or a wrong key answered; its keys are gone and there is no "continue", only pair again. */
  keyAlert: { label: string; origin: string; wrongKey: boolean } | null;
  dismissKeyAlert(): void;
  /** The Google sign-in's account on this phone, whichever SpaceApp is in use. */
  googleEmail: string | null;
  /** Uses a paired SpaceApp, or the https sign-in with null. */
  choosePairing(deviceId: string | null): Promise<void>;
  reloadPairings(): Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(DEMO);
  const [server, setServerState] = useState(DEMO ? '' : DEFAULT_SERVER);
  const [session, setSession] = useState<StoredSession | null>(DEMO ? { token: 'demo', email: 'operator@example.invalid' } : null);
  const [ended, setEnded] = useState(false);
  const [pairings, setPairings] = useState<HeldPairing[]>([]);
  const [pairing, setPairing] = useState<MobilePairing | null>(null);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  // The web preview (?state=unpaired) shows the red re-pair screen a relay-only phone now gets (relay 4503).
  const [keyAlert, setKeyAlert] = useState<SessionValue['keyAlert']>(DEMO && /[?&]state=unpaired\b/.test(globalThis.location?.search ?? '') ? { label: 'SpaceApp dev', origin: '', wrongKey: false } : null);
  const reloadPairings = useCallback(async () => {
    if (DEMO) return;
    const [list, active] = await Promise.all([listPairings(), activePairing()]);
    // Before the connection changes: the views of the next SpaceApp read and write its own files (Nous Pro 1c-2).
    switchSpace(active?.deviceId ?? null);
    setPairings(list);
    setPairing(active);
  }, []);
  useEffect(() => onLinkEvent((event) => {
    if (event.unpaired) setKeyAlert({ label: event.unpaired.label, origin: event.unpaired.origin, wrongKey: Boolean(event.wrongKey) });
    if (event.rotationRefused) setLinkNotice(`${event.rotationRefused.label} is moving to a new key that the key this phone paired with did not sign. The old key keeps working for up to 30 days; then pair again from its Settings > Account > Mobile app.`);
    void reloadPairings();
  }), [reloadPairings]);
  const choosePairing = useCallback(async (deviceId: string | null) => {
    await setActivePairing(deviceId);
    await reloadPairings();
  }, [reloadPairings]);

  useEffect(() => onSessionEnded((token) => setSession((current) => {
    if (current?.token !== token) return current;
    setEnded(true);
    return null;
  })), []);

  useEffect(() => {
    if (DEMO) return;
    void (async () => {
      const [storedServer, stored] = await Promise.all([secure.get(SERVER_KEY), secure.get(SESSION_KEY)]);
      if (storedServer) setServerState(storedServer);
      try { if (stored) setSession(JSON.parse(stored)); } catch { await secure.remove(SESSION_KEY); }
      await reloadPairings().catch(() => undefined);
      setReady(true);
    })();
  }, []);

  const setServer = useCallback(async (url: string) => {
    if (url === server) return;
    // A session belongs to the server that signed it.
    await Promise.all([secure.set(SERVER_KEY, url), secure.remove(SESSION_KEY), clearLocalData().catch(() => undefined)]);
    setServerState(url);
    setEnded(false);
    setSession(null);
  }, [server]);

  const signIn = useCallback(async () => {
    const result = await signInWithGoogle(server);
    await secure.set(SESSION_KEY, JSON.stringify(result));
    setEnded(false);
    setSession(result);
  }, [server]);

  const signOut = useCallback(async () => {
    if (session && !DEMO) {
      // SpaceApp stops pushing to this phone first; the token is only good for the session that registered it.
      await unregisterPush({ server, token: session.token }).catch(() => undefined);
      await api.logout({ server, token: session.token }).catch(() => undefined);
    }
    clearDownloads();
    await Promise.all([secure.remove(SESSION_KEY), clearLocalData().catch(() => undefined)]);
    setEnded(false);
    setSession(null);
  }, [server, session]);

  const token = session?.token ?? null;
  const conn = useMemo(() => (pairing ? channelConn(pairing) : token ? { server, token } : null), [pairing, server, token]);
  const dismissLinkNotice = useCallback(() => setLinkNotice(null), []);
  const dismissKeyAlert = useCallback(() => setKeyAlert(null), []);
  const value = useMemo<SessionValue>(() => ({
    ready, server, email: pairing ? pairing.label : session?.email ?? null, ended, conn,
    client: api,
    setServer, signIn, signOut, pairing, pairings, linkNotice, dismissLinkNotice, keyAlert, dismissKeyAlert, googleEmail: session?.email ?? null, choosePairing, reloadPairings,
  }), [ready, server, session, ended, conn, setServer, signIn, signOut, pairing, pairings, linkNotice, dismissLinkNotice, keyAlert, dismissKeyAlert, choosePairing, reloadPairings]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}
