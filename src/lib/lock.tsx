import { Image } from 'expo-image';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Platform, StyleSheet, Text, View } from 'react-native';

import { LOCK_KEY } from './keys';
import { respond } from './notify';
import { useNous } from './nous-store';
import { secure } from './secure';
import { useSession } from './session';
import { colors, space } from './theme';
import { Button, text } from '@/ui/kit';
import { useOpenLink } from '@/ui/open-link';
import { decisionSig } from './mobile-link';
import { useT, type Translate } from './i18n';

/** Back from the background after this long, the app locks again (a sign-in tab or a file picker is shorter). */
const RELOCK_AFTER_MS = 30_000;
/** An unlock this recent counts for a notification's Approve; older ones ask again. */
const FRESH_UNLOCK_MS = 15_000;
const native = Platform.OS !== 'web';

interface LockValue { available: boolean; enabled: boolean; required: boolean; setEnabled(on: boolean): Promise<void> }
const LockContext = createContext<LockValue>({ available: false, enabled: false, required: false, setEnabled: async () => undefined });
export const useLock = () => useContext(LockContext);

const authenticate = (t: Translate, promptMessage: string) => LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: t('Cancel') }).then((result) => result.success);

/**
 * Step-up before a write in his name (MASVS 0.2.25 AUTH-3: signing a document, replacing the saved signature): fingerprint, face or the
 * phone's PIN every time, also right after an unlock and with the lock off. shortcut: event-bound, as the lock (AUTH-2); a server-checked
 * key signature needs SpaceApp's sign API to take one. A phone with no screen lock at all has only the confirm.
 */
export async function stepUp(t: Translate, promptMessage: string): Promise<boolean> {
  if (!native) return true;
  if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) return true;
  return authenticate(t, promptMessage);
}

/** The biometric lock on open (on by default when biometrics are enrolled), and what notification taps open. */
export function LockGate({ children }: { children: ReactNode }) {
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabledState] = useState<boolean | null>(native ? null : false);
  const [locked, setLocked] = useState(native);
  const unlockedAt = useRef(0);
  const backgroundAt = useRef<number | null>(null);
  const t = useT();
  // While a SpaceApp is paired over the channel the lock cannot be turned off (MASVS-AUTH-2, design §9 E): its keys and copy are on the phone.
  const { ready, pairing } = useSession();
  const required = available && Boolean(pairing);
  const on = Boolean(enabled) || required;

  useEffect(() => {
    if (!native || !ready) return;
    void (async () => {
      const [hardware, enrolled, stored] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync(), secure.get(LOCK_KEY)]);
      const can = hardware && enrolled;
      setAvailable(can);
      setEnabledState(can && (stored === null ? true : stored === 'on'));
      setLocked(can && (stored !== 'off' || Boolean(pairing)));
    })();
    // Once, when the session (and so the pairing in use) is known.
  }, [ready]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') backgroundAt.current = Date.now();
      if (next === 'active' && on && backgroundAt.current !== null && Date.now() - backgroundAt.current > RELOCK_AFTER_MS) setLocked(true);
      if (next === 'active') backgroundAt.current = null;
    });
    return () => sub.remove();
  }, [on]);

  const unlock = useCallback(async () => {
    if (await authenticate(t, t('Unlock Nous'))) { unlockedAt.current = Date.now(); setLocked(false); }
  }, [t]);
  const setEnabled = useCallback(async (on: boolean) => {
    // Turning the lock off is itself behind the lock.
    if (!on && !(await authenticate(t, t('Turn off the lock')))) return;
    await secure.set(LOCK_KEY, on ? 'on' : 'off');
    setEnabledState(on);
  }, [t]);
  const authorize = useCallback(async (title: string) => {
    if (on && Date.now() - unlockedAt.current < FRESH_UNLOCK_MS) return true;
    return authenticate(t, t('Approve: {title}', { title }));
  }, [on, t]);

  return (
    <LockContext.Provider value={{ available, enabled: on, required, setEnabled }}>
      {children}
      {native ? <NotificationRouter ready={enabled !== null && !locked} authorize={authorize} /> : null}
      {enabled === null || locked ? <LockScreen waiting={enabled === null} onUnlock={unlock} /> : null}
    </LockContext.Provider>
  );
}

function LockScreen({ waiting, onUnlock }: { waiting: boolean; onUnlock(): Promise<void> }) {
  const t = useT();
  useEffect(() => { if (!waiting) void onUnlock(); }, [waiting, onUnlock]);
  return (
    <View style={styles.lock} accessibilityViewIsModal>
      <Image source={require('@/assets/images/splash-icon.png')} style={styles.mark} accessibilityIgnoresInvertColors />
      <Text style={text.title}>{t('Nous is locked')}</Text>
      {waiting ? null : <Button label={t('Unlock')} icon="unlock" tone="primary" onPress={() => void onUnlock()} />}
    </View>
  );
}

/** Opens what a notification points at; a notification's Approve runs only after the lock (or a fresh authentication). */
function NotificationRouter({ ready, authorize }: { ready: boolean; authorize(title: string): Promise<boolean> }) {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  const { conn, client } = useSession();
  const { decisions, act } = useNous();
  const [approve, setApprove] = useState<string | null>(null);
  const t = useT();
  const link = useOpenLink();

  useEffect(() => {
    if (!ready || !response) return;
    void respond(response).then((result) => {
      if (result.kind === 'open') { router.navigate(result.route as never); if (result.approveDecisionId) setApprove(result.approveDecisionId); }
      if (result.kind === 'done') Alert.alert('Nous', result.message);
      // MASVS-PLATFORM-3: the appointment's link opens after the confirm that shows its host.
      if (result.kind === 'url') void link.open(result.url).catch(() => undefined);
    });
  }, [ready, response]);

  useEffect(() => {
    if (!ready || !approve || !conn) return;
    const decision = decisions.find((entry) => entry.id === approve);
    if (!decision) return;
    setApprove(null);
    if (decision.status !== 'OPEN') { Alert.alert('Nous', t('This decision was already answered.')); return; }
    void (async () => {
      if (!(await authorize(decision.title))) return;
      if (await act(async () => client.answerDecision(conn, decision.id, { answer: 'APPROVE' }, await decisionSig(conn, decision, { answer: 'APPROVE' }, t)), t('Your approval could not be saved.'))) Alert.alert(t('Approved'), decision.title);
    })();
  }, [ready, approve, conn, client, decisions, act, authorize, t]);
  return link.dialog;
}

const styles = StyleSheet.create({
  lock: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
  mark: { width: 160, height: 160 },
});
