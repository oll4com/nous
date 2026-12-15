import { CameraView, useCameraPermissions } from 'expo-camera';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';
import Feather from '@expo/vector-icons/Feather';
import { useRouter, type Href } from 'expo-router';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { installApk } from '@/lib/apk-install';
import { holdsRelease, newestApk, type ApkRelease } from '@/lib/app-update';
import { attempt, messageOf, whileBusy } from '@/lib/busy';
import { caps, useT, type Translate } from '@/lib/i18n';
import { useLock } from '@/lib/lock';
import { signedAnswer } from '@/lib/needs-logic';
import { NousDecideKey } from '../../modules/nous-decide-key';
import { disableNotifications, enableNotifications, notificationsEnabled } from '@/lib/notify';
import { phoneRisks } from '@/lib/phone-risk';
import { pushInBuild, registerPush, type PushState } from '@/lib/push';
import { labCrash } from '@/lib/sentry';
import type { GoogleAccount, NousAwayGrant, NousState, UserSettings } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { changes } from '@/lib/outbox';
import { STATUS_LABELS, executionLabel } from '@/lib/nous-types';
import { characterOf } from '@/lib/character-mode';
import { autonomyOf, autonomyRaises, type AutonomyLevel } from '@/lib/autonomy';
import { autonomySig } from '@/lib/mobile-link';
import { SESSION_ENDED } from '@/lib/http';
import { DEFAULT_SERVER, DEMO, normalizeServer, useSession } from '@/lib/session';
import { secure } from '@/lib/secure';
import { colors, radius, space } from '@/lib/theme';
import { WG_CONF_KEY, WG_ON_KEY, saveTunnelConfig, useTunnel } from '@/lib/tunnel';
import { parseWireGuardConfig, toNativeConfig, type TunnelSummary } from '@/lib/wireguard';
import { Button, Card, Field, IconButton, Notice, text } from '@/ui/kit';
import { NotSaved } from '@/ui/not-saved';


export function ServerCard() {
  const { server, setServer } = useSession();
  const t = useT();
  const [draft, setDraft] = useState(server);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(server), [server]);
  const save = async () => {
    const url = normalizeServer(draft);
    if (!url) { setError(t('Enter an address like https://space.example.com:4911 (no path).')); return; }
    // MASVS L2 NETWORK-1: a release build permits no cleartext, so Android would refuse every http request later with no clear reason.
    if (/^http:/i.test(url) && NousDecideKey?.cleartextAllowed() === false) { setError(t('This build of Nous talks to SpaceApp only over https: enter its https:// address.')); return; }
    setError(null);
    await setServer(url);
  };
  return (
    <Card title={t('Server')}>
      <Text style={text.muted}>{t("SpaceApp's address. Stable is {server}. Changing it signs you out.", { server: DEFAULT_SERVER })}</Text>
      <TextInput value={draft} onChangeText={setDraft} style={styles.input} autoCapitalize="none" autoCorrect={false}
        keyboardType="url" inputMode="url" placeholder={DEFAULT_SERVER} placeholderTextColor={colors.muted} accessibilityLabel={t('Server address')} />
      {error ? <Notice text={error} /> : null}
      <Button label={t('Save server')} icon="check" onPress={() => void save()} disabled={draft.trim() === server} />
    </Card>
  );
}

export function WireGuardCard() {
  const [summary, setSummary] = useState<TunnelSummary | null>(null);
  const [dropped, setDropped] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const tunnel = useTunnel();
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    void (async () => {
      const conf = await secure.get(WG_CONF_KEY);
      if (!conf) return;
      const read = await attempt(async () => ({ summary: parseWireGuardConfig(conf), dropped: toNativeConfig(conf).dropped }));
      if (read.ok) { setSummary(read.value.summary); setDropped(read.value.dropped); } else await secure.remove(WG_CONF_KEY);
    })();
  }, []);

  const save = useCallback(async (conf: string) => {
    const saved = await attempt(() => saveTunnelConfig(conf));
    if (!saved.ok) { setError(messageOf(saved.error, t('This config could not be saved.'))); return; }
    setSummary(saved.value.summary);
    setDropped(saved.value.dropped);
    setDraft('');
    setError(null);
  }, [t]);

  const importFile = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return;
    const read = await attempt(() => (asset.file ? asset.file.text() : new File(asset.uri).text()));
    if (read.ok) await save(read.value); else setError(messageOf(read.error, t('The file could not be read.')));
  };

  const remove = async () => {
    if (tunnel.status?.state === 'UP') await tunnel.disconnect();
    await Promise.all([secure.remove(WG_CONF_KEY), secure.set(WG_ON_KEY, 'false')]);
    setSummary(null);
  };
  const up = tunnel.status?.state === 'UP';

  return (
    <Card title="WireGuard">
      <Text style={text.muted}>{t("The app reaches SpaceApp through this tunnel. Only Nous's own traffic to its Allowed IPs goes through it; every other app keeps the phone's own internet unless you send the whole phone through it below. The private key stays in the phone's keystore and is never shown again.")}</Text>
      {summary ? (
        <>
          <Field label={t('Interface address')} value={summary.address} />
          {summary.dns ? <Field label="DNS" value={summary.dns} /> : null}
          <Field label={t('Peer endpoint')} value={summary.endpoint} />
          <Field label="Allowed IPs" value={summary.allowedIps} />
          {summary.fullTunnel && tunnel.whole ? <Notice text={t("This tunnel takes all of the phone's traffic (Allowed IPs 0.0.0.0/0 or ::/0): while it is on, every app goes through the WireGuard server. Nous never turns it on by itself, and turns it off when the server does not answer. For SpaceApp alone, use its addresses, e.g. 10.8.0.1/32.")} /> : null}
          {dropped.length ? <Text style={text.muted}>{t('Left out on the phone: {list}. The Android tunnel takes no wg-quick hooks or per-app filters; it routes by Allowed IPs only.', { list: dropped.join(', ') })}</Text> : null}
          <View style={styles.switchRow}>
            <Text style={[text.body, styles.flex, styles.bold]}>{t('Connect through WireGuard')}</Text>
            <Switch value={up} disabled={!tunnel.available || tunnel.busy} onValueChange={(next) => void (next ? tunnel.connect() : tunnel.disconnect())}
              accessibilityLabel={t('Connect through WireGuard')} trackColor={{ true: colors.accent, false: colors.soft }} thumbColor={colors.text} />
          </View>
          <View style={styles.switchRow}>
            <Text style={[text.body, styles.flex, styles.bold]}>{t('Send the whole phone through the tunnel')}</Text>
            <Switch value={tunnel.whole} disabled={tunnel.busy} onValueChange={(next) => void tunnel.setWhole(next)} accessibilityLabel={t('Send the whole phone through the tunnel')}
              trackColor={{ true: colors.accent, false: colors.soft }} thumbColor={colors.text} />
          </View>
          <Text style={text.muted}>{t('Off: only Nous goes through the tunnel. On: every app goes through it, e.g. so the Google sign-in in the browser reaches SpaceApp; if no internet gets through, the tunnel turns off on its own.')}</Text>
          <View style={styles.switchRow}>
            <Text style={[text.body, styles.flex, styles.bold]}>{t('Connect on its own when SpaceApp is out of reach')}</Text>
            <Switch value={tunnel.auto} onValueChange={(next) => void tunnel.setAuto(next)} accessibilityLabel={t('Connect on its own when SpaceApp is out of reach')}
              trackColor={{ true: colors.accent, false: colors.soft }} thumbColor={colors.text} />
          </View>
          <Text style={text.muted}>{t('As SpaceApp Android does: when SpaceApp cannot be reached directly, Nous brings this tunnel up and reads again (at most once a minute). It never asks Android for the VPN by itself: allow it once with the switch above.')}</Text>
          {tunnel.available ? (
            <>
              <Field label={t('Tunnel')} value={t(tunnel.busy ? 'Changing…' : up ? 'Connected' : 'Off')} />
              {up ? <Field label={t('Last handshake')} value={tunnel.status?.lastHandshakeAt ? ago(tunnel.status.lastHandshakeAt, t) : t('None yet')} /> : null}
              {up ? <Field label={t('Received · sent')} value={`${bytes(tunnel.status!.rxBytes)} · ${bytes(tunnel.status!.txBytes)}`} /> : null}
              {tunnel.error ? <Notice text={tunnel.error} /> : null}
            </>
          ) : <Text style={text.muted}>{t('The tunnel runs in the Android app: this preview and Expo Go have no VPN, so it stays off here.')}</Text>}
          <Button label={t('Remove tunnel')} icon="trash-2" tone="danger" onPress={() => void remove()} />
        </>
      ) : (
        <>
          <TextInput value={draft} onChangeText={setDraft} style={[styles.input, styles.conf]} multiline autoCapitalize="none" autoCorrect={false}
            placeholder={'[Interface]\nPrivateKey = …\nAddress = …\n\n[Peer]\nPublicKey = …\nEndpoint = host:51820'} placeholderTextColor={colors.muted}
            accessibilityLabel={t('WireGuard config text')} />
          <Button label={t('Save tunnel')} icon="check" tone="primary" onPress={() => void save(draft)} disabled={!draft.trim()} />
          <View style={styles.row}>
            <View style={styles.flex}><Button label={t('Import file')} icon="file-plus" onPress={() => void importFile()} /></View>
            <View style={styles.flex}><Button label={t('Scan QR')} icon="maximize" onPress={() => setScanning(true)} disabled={Platform.OS === 'web'} /></View>
          </View>
          {Platform.OS === 'web' ? <Text style={text.muted}>{t('QR scanning works in the Android app only.')}</Text> : null}
        </>
      )}
      {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
      {scanning ? <QrScanner onClose={() => setScanning(false)} onScanned={(data) => { setScanning(false); void save(data); }} /> : null}
    </Card>
  );
}

export function QrScanner({ onClose, onScanned }: { onClose(): void; onScanned(data: string): void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const t = useT();
  // The camera reports the same code on every frame until the modal closes.
  const scanned = useRef(false);
  useEffect(() => { if (permission && !permission.granted && permission.canAskAgain) void requestPermission(); }, [permission, requestPermission]);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.scanner}>
        {permission?.granted ? (
          <CameraView style={styles.flex} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => { if (!scanned.current) { scanned.current = true; onScanned(data); } }} />
        ) : (
          <View style={[styles.flex, styles.center]}>
            <Text style={text.body}>{t(permission?.canAskAgain === false ? 'Camera access is off for Nous. Turn it on in Android settings.' : 'Nous needs the camera to scan the QR code.')}</Text>
          </View>
        )}
        <View style={styles.content}><Button label={t('Cancel')} icon="x" onPress={onClose} /></View>
      </SafeAreaView>
    </Modal>
  );
}

export function AccountCard() {
  const { conn, email, ended, client, signIn, signOut } = useSession();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{ role: string; accounts: GoogleAccount[]; settings: Partial<UserSettings> | null } | null>(null);

  const load = useCallback(async () => {
    if (!conn) { setInfo(null); return; }
    setError(null);
    const read = await attempt(() => Promise.all([client.me(conn), client.googleAccounts(conn)]));
    if (!read.ok) { setError(messageOf(read.error, t('SpaceApp could not be read.'))); return; }
    const [me, accounts] = read.value;
    setInfo({ role: me.user?.role ?? '—', accounts: accounts.accounts, settings: me.settings });
  }, [conn, client, t]);
  useEffect(() => { void load(); }, [load]);

  const run = async (work: () => Promise<void>, fallback: string) => {
    setError(null);
    const done = await whileBusy(setBusy, work);
    if (!done.ok) setError(messageOf(done.error, fallback));
  };

  if (!conn) {
    return (
      <Card title={t('Account')}>
        <Text style={text.muted}>{t('Sign in with one of your Google accounts linked to SpaceApp; Google asks which one. This phone gets its own sign-in for 30 days, listed in SpaceApp under Settings › Account & Google › Devices.')}</Text>
        {ended && !error ? <Notice text={t(SESSION_ENDED)} tone="muted" /> : null}
        {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
        <Button label={t(ended ? 'Sign in again' : 'Sign in with Google')} icon="log-in" tone="primary" busy={busy} onPress={() => void run(signIn, t('Sign-in did not finish. Try again.'))} />
      </Card>
    );
  }

  const quiet = info?.settings?.notifications?.quietHours;
  return (
      <Card title={t('Account')}>
        <Field label={t('Signed in as')} value={email || '—'} />
        {info ? <Field label={t('Role')} value={info.role} /> : null}
        {info?.accounts.length ? (
          <View style={styles.accounts}>
            <Text style={styles.label}>{caps(t('Google accounts linked to SpaceApp'))}</Text>
            {info.accounts.map((account) => (
              <Text key={account.id} style={text.body}>
                {account.email}{account.isPrimary ? ` · ${t('primary')}` : ''}{account.email === email ? ` · ${t('this app')}` : ''}
              </Text>
            ))}
          </View>
        ) : null}
        {info ? <Field label={t('Time zone')} value={info.settings?.dateTime?.timeZone ?? 'UTC'} /> : null}
        {info ? <Field label={t('Quiet hours')} value={quiet ? (quiet.enabled ? `${quiet.start}–${quiet.end}` : t('Off')) : '23:00–09:00'} /> : null}
        {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
        <Button label={t('Sign out')} icon="log-out" tone="danger" busy={busy} onPress={() => void run(signOut, t('Sign-out failed.'))} />
      </Card>
  );
}

/** Nous's character with the person (operator 30/11 nous_msg:84b23c2a): Default is Nous as it is today; saved in SpaceApp, Nous follows it. */
export function CharacterCard() {
  const { conn } = useSession();
  const { state, queueWrite } = useNous();
  const t = useT();
  const current = characterOf(state?.settings);
  const options = [
    { mode: 'default', label: t('Default (as today)'), detail: t('Nous as it is today, without changes.') },
    { mode: 'friendly', label: t('Friendly'), detail: t('Relaxed and warm, in plain words.') },
    { mode: 'professional', label: t('Professional'), detail: t('Concise and formal, no small talk.') },
    { mode: 'companion', label: t('Companion'), detail: t('Warm, personal and encouraging, like a close companion.') },
  ] as const;
  return (
    <Card title={t('Character')}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('Character')}>
        {options.map((option) => {
          const selected = option.mode === current;
          return (
            <Pressable key={option.mode} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: !conn || !state }} accessibilityLabel={`${option.label}. ${option.detail}`}
              disabled={!conn || !state} onPress={() => { if (!selected) queueWrite(changes.nousSettings({ characterMode: option.mode })); }}
              style={({ pressed }) => [styles.option, selected && styles.selected, pressed && styles.pressed]}>
              <View style={styles.flex}>
                <Text style={[text.body, selected && styles.bold]}>{option.label}</Text>
                <Text style={text.muted}>{option.detail}</Text>
              </View>
              {selected ? <Feather name="check" size={20} color={colors.accent} /> : null}
            </Pressable>
          );
        })}
      </View>
      <NotSaved match={(key) => key === 'nous-settings:characterMode'} />
    </Card>
  );
}

/** How much Nous does on its own (SpaceApp plan lIJvTm_bz0ck step Ε13, operator 1/12 option A): lowering is one tap; raising asks for the fingerprint. */
export function AutonomyCard() {
  const { conn, client } = useSession();
  const { state, queueWrite, refresh } = useNous();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useT();
  const current = autonomyOf(state?.settings as { autonomy?: string } | undefined);
  const options = [
    { level: 'observe', label: t('Observe'), detail: t('Nous only tells you what it sees. On its own it changes nothing and asks nothing.') },
    { level: 'propose', label: t('Propose'), detail: t('Nous prepares things and asks you. It changes nothing on its own before your yes.') },
    { level: 'small', label: t('Does the small things (as today)'), detail: t('Nous does the safe things on its own (filing, notes, reminders) and asks you about the important ones.') },
    { level: 'category', label: t('Does what you approved'), detail: t('As above, and it also sends to others the kinds of things you already approved, without asking again.') },
  ] as const;
  const choose = async (level: AutonomyLevel) => {
    if (!conn || level === current) return;
    setError(null);
    // shortcut: vendor/space-contracts predates autonomy (SpaceApp dev 105bb1a4d5); drop these casts at the next sync:contracts.
    const patch = { autonomy: level } as Partial<NousState['settings']>;
    // Lowering is queued like any setting; a raise goes now, so the fingerprint prompt belongs to it.
    if (!autonomyRaises(current, level)) { queueWrite(changes.nousSettings(patch)); return; }
    const done = await whileBusy(setBusy, async () => client.updateSettings(conn, patch, await autonomySig(conn, current, level, t('Let Nous do more on its own?'), t)));
    if (done.ok) void refresh().catch(() => undefined);
    else setError(messageOf(done.error, t('Nous could not be given more freedom. Try again.')));
  };
  return (
    <Card title={t('What Nous does on its own')}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('What Nous does on its own')}>
        {options.map((option) => {
          const selected = option.level === current;
          return (
            <Pressable key={option.level} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: !conn || !state || busy }} accessibilityLabel={`${option.label}. ${option.detail}`}
              disabled={!conn || !state || busy} onPress={() => void choose(option.level)}
              style={({ pressed }) => [styles.option, selected && styles.selected, pressed && styles.pressed]}>
              <View style={styles.flex}>
                <Text style={[text.body, selected && styles.bold]}>{option.label}</Text>
                <Text style={text.muted}>{option.detail}</Text>
              </View>
              {selected ? <Feather name="check" size={20} color={colors.accent} /> : null}
            </Pressable>
          );
        })}
      </View>
      <Text style={text.muted}>{t('What you ask in the chat, or approve, Nous does at every level. Giving it more freedom asks for your fingerprint.')}</Text>
      {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
      <NotSaved match={(key) => key === 'nous-settings:autonomy'} />
    </Card>
  );
}

/** Nous's state and its two switches here: Work on my behalf, and Away (its grant widens only in SpaceApp's Settings). */
export function NousCard() {
  const { conn } = useSession();
  const { state, overview, queueWrite, refresh, refreshBoard } = useNous();
  const t = useT();
  const away = state?.away ?? null;
  return (
    <Card title={t('Nous')}>
      {state ? (
        <>
          <Field label={t('Status')} value={t(STATUS_LABELS[state.status])} />
          <Field label={t('Model')} value={executionLabel(state, t)} />
          <Field label={t('Waiting for you')} value={`${state.openDecisions === 1 ? t('1 decision') : t('{count} decisions', { count: state.openDecisions })}${overview ? ` · ${t('{count} need your hands', { count: overview.needsHands.length })} · ${t('{count} open plans', { count: overview.plans.length })}` : ''}`} />
          <SwitchRow label={t('Work on my behalf')} value={state.settings.enabled} disabled={!conn}
            detail={t('Nous answers panes and copilots in every room, moves the plans on and holds your notifications. Releases, irreversible actions and anything to third parties still come to you.')}
            onChange={(enabled) => {
              queueWrite(changes.nousSettings({ enabled }));
              // Turning it on starts a first review at once: look again shortly so the header shows it thinking.
              if (enabled) setTimeout(() => void refresh().catch(() => undefined), 1_500);
            }} />
          {/* Space 05f893de5b; a server without the field (older stable) gets no row. shortcut: typed here, not in vendor/space-contracts, until the next sync-contracts. */}
          {'neverBuy' in state.settings ? (
            <SwitchRow label={t('Never buy: take the free route')} value={Boolean(state.settings.neverBuy)} disabled={!conn}
              detail={t('A question whether to buy, top up, subscribe to or renew something paid (Connects, credits, a licence, a subscription) never reaches you: Space answers no purchase at once and the task takes the free route.')}
              onChange={(neverBuy) => queueWrite(changes.nousSettings({ neverBuy } as Partial<NousState['settings']>))} />
          ) : null}
          <SwitchRow label={away ? t('Away since {time}', { time: clock(away.startedAt) }) : t('Away')} value={Boolean(away)} disabled={!conn}
            detail={t('Nous keeps working while you are away: no chat replies, alerts held for one summary, a briefing when you write again. Your next message ends it.')}
            onChange={(next) => queueWrite(changes.away(next))} />
          <NotSaved match={(key) => key === 'nous-settings:enabled' || key === 'nous-settings:neverBuy' || key === 'away'} />
          {away ? (
            <Text style={text.muted}>
              {away.until ? `${t('Until {at}.', { at: clock(away.until) })} ` : ''}
              {away.grant.length ? t('While away Nous may: {grants}.', { grants: away.grant.map((grant) => t(GRANT_LABELS[grant])).join('; ') }) : t('No away grant: every decision waits for you.')}
              {' '}{t("The grant changes only in SpaceApp's Settings → Assistants & AI → Nous.")}
            </Text>
          ) : null}
          {state.lastError ? <Text style={text.muted}>{t('Last problem: {error}', { error: state.lastError })}</Text> : null}
        </>
      ) : <Text style={text.muted}>{t('Reading Nous…')}</Text>}
      <Button label={t('Refresh')} icon="refresh-cw" onPress={() => void Promise.all([refresh(), refreshBoard()]).catch(() => undefined)} />
    </Card>
  );
}

/** Settings › Check for updates: the newest Nous APK in Agent Files › Apps/Android, installed over this one on Android. */
export function UpdateCard({ installedCode }: { installedCode: number | null }) {
  const { conn, client } = useSession();
  // undefined until checked; null when Apps/Android holds no Nous APK.
  const [newest, setNewest] = useState<ApkRelease | null | undefined>(undefined);
  const [stage, setStage] = useState<'checking' | 'downloading' | 'opened' | null>(null);
  const [share, setShare] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const t = useT();
  const check = async () => {
    if (!conn) return;
    setError(null);
    setStage('checking');
    const read = await attempt(() => client.agentFiles(conn, holdsRelease));
    setStage(null);
    if (read.ok) setNewest(newestApk(read.value)); else setError(messageOf(read.error, t('Agent Files could not be read.')));
  };
  const update = async (release: ApkRelease) => {
    if (!conn) return;
    setError(null);
    setShare(0);
    setStage('downloading');
    const done = await attempt(() => installApk(conn, release, setShare));
    setStage(done.ok ? 'opened' : null);
    if (!done.ok) setError(messageOf(done.error, t('The update could not be installed.')));
  };
  const newer = newest && installedCode !== null && newest.versionCode > installedCode ? newest : null;
  return (
    <Card title={t('Updates')}>
      {newer ? (
        <>
          <Text style={text.body}>{t('Nous {version} is ready ({size}).', { version: newer.version, size: bytes(newer.byteSize) })}</Text>
          {Platform.OS === 'android' ? (
            <Button label={stage === 'downloading' ? t('Downloading… {percent} %', { percent: Math.round(share * 100) }) : t('Update to {version}', { version: newer.version })} icon="download" tone="primary"
              busy={stage === 'downloading'} onPress={() => void update(newer)} />
          ) : <Text style={text.muted}>{t('The update installs in the Android app.')}</Text>}
          {stage === 'opened' ? <Text style={text.muted}>{t('Android’s installer is open: tap Update there. The first time, Android asks you to allow installs from Nous.')}</Text> : null}
        </>
      ) : newest !== undefined ? (
        <Text style={text.muted}>{newest ? t('This is the newest Nous (Agent Files › Apps/Android has {version}).', { version: newest.version }) : t('Agent Files › Apps/Android has no Nous APK yet.')}</Text>
      ) : null}
      {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
      {!newer ? <Button label={t(newest === undefined ? 'Check for updates' : 'Check again')} icon="refresh-cw" busy={stage === 'checking'} disabled={!conn} onPress={() => void check()} /> : null}
    </Card>
  );
}

const ago = (at: number, t: Translate) => { const s = Math.max(0, Math.round((Date.now() - at) / 1000)); return s < 120 ? t('{count} s ago', { count: s }) : t('{count} min ago', { count: Math.round(s / 60) }); };
const bytes = (n: number) => (n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

/** This phone: the biometric lock and the notifications (local until FCM push comes in phase 2). */
export function PhoneCard() {
  const lock = useLock();
  const [notify, setNotify] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { conn, pairing } = useSession();
  const { masked, setMasked, hideScreen, setHideScreen } = useNous();
  const t = useT();
  const [push, setPush] = useState<PushState | null>(null);
  // Review A7 and MASVS L2 RESILIENCE-2/4 (warn only): root, a software decide key, a foreign signer, a debugger or Frida.
  const [risks, setRisks] = useState<string[]>([]);
  useEffect(() => {
    // The web preview (?state=risks) shows every warning at once; it has no native module to ask.
    if (DEMO && /[?&]state=risks\b/.test(globalThis.location?.search ?? '')) setRisks(phoneRisks({ rooted: true, softwareKey: true, signer: '', debugger: true, hooked: false }));
    if (!NousDecideKey) return;
    const native = NousDecideKey;
    void (pairing?.decideAlias ? native.keyFacts(pairing.decideAlias).catch(() => null) : Promise.resolve(null))
      .then((facts) => setRisks(phoneRisks({ rooted: native.rooted(), softwareKey: facts ? !facts.hardware : false, ...native.tamper() })));
  }, [pairing?.decideAlias]);
  useEffect(() => { void notificationsEnabled().then(setNotify, () => setNotify(false)); }, []);
  // Registering again is harmless (the server keeps one row per token) and tells whether SpaceApp can push at all.
  useEffect(() => {
    if (!notify || !conn) { setPush(null); return; }
    void attempt(() => registerPush(conn)).then((done) => setPush(done.ok ? done.value : null));
  }, [notify, conn]);
  const toggleNotify = async (on: boolean) => {
    setError(null);
    if (!on) { await disableNotifications(); setNotify(false); return; }
    const granted = await enableNotifications();
    setNotify(granted);
    if (!granted) setError(t(Platform.OS === 'web' ? 'Notifications work in the Android app.' : 'Android did not allow notifications. Turn them on for Nous in Android settings.'));
  };
  return (
    <Card title={t('This phone')}>
      {risks.map((risk) => <Text key={risk} style={[text.body, { color: colors.warning }]} accessibilityRole="alert">{t(risk)}</Text>)}
      <SwitchRow label={t('Lock with fingerprint or face')} value={lock.enabled} disabled={!lock.available || lock.required}
        detail={t(lock.required ? 'A SpaceApp is paired with this phone, so the lock stays on: Nous asks for your fingerprint, face or screen lock when it opens and after 30 seconds in the background.'
          : lock.available ? 'Nous asks for your fingerprint, face or screen lock when it opens and after 30 seconds in the background. Approving from a notification always passes it first.'
          : 'No fingerprint or face unlock is set up on this phone (or this is the preview), so the lock stays off. Approving from a notification still asks for your screen lock.')}
        onChange={(on) => void lock.setEnabled(on)} />
      <SwitchRow label={t('Hide sensitive data')} value={masked} disabled={false} onChange={setMasked}
        detail={t("For screenshots: the requests' and goals' own words are covered on Needs you (its decision cards whole) and Goals; Space's labels and buttons stay readable.")} />
      <SwitchRow label={t('Hide the screen from screenshots')} value={hideScreen} disabled={false} onChange={setHideScreen}
        detail={t('Off: screenshots and screen recording work in Nous. On: while you are signed in they show a black screen, and so does the Recents thumbnail.')} />
      <SwitchRow label={t('Notifications')} value={Boolean(notify)} disabled={notify === null}
        detail={t(pushInBuild
          ? "New answers, decisions and Nous's cards. While Nous is open they arrive at once; in the background SpaceApp pushes them at once (FCM), and Android also checks about every 15 minutes. Decline and Reply work from the notification; Approve opens Nous first."
          : "New answers, decisions and Nous's cards. While Nous is open they arrive at once; in the background Android checks about every 15 minutes (this build has no push). Decline and Reply work from the notification; Approve opens Nous first.")}
        onChange={(on) => void toggleNotify(on)} />
      {push ? <Text style={text.muted}>{t(push.serverCanPush ? 'Push: on for this phone.' : 'Push: this phone is registered, but SpaceApp cannot push yet (no FCM account on the server).')}</Text> : null}
      {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
      {process.env.EXPO_PUBLIC_LAB_CAPTURE === '1' && NousDecideKey ? <LabDecideTest /> : null}
      {process.env.EXPO_PUBLIC_LAB_CAPTURE === '1' ? <Button label="Lab: Sentry JS error" onPress={() => labCrash('js')} /> : null}
      {process.env.EXPO_PUBLIC_LAB_CAPTURE === '1' ? <Button label="Lab: Sentry native crash" onPress={() => labCrash('native')} /> : null}
    </Card>
  );
}

// Lab emulator builds only (EXPO_PUBLIC_LAB_CAPTURE=1): a throwaway decide key, its facts and the real signing prompt, to prove review A4/A6
// where no SpaceApp grants decide (an emulator's attestation is not Google's).
function LabDecideTest() {
  const t = useT();
  const [lines, setLines] = useState<string[]>([]);
  const run = async () => {
    const key = NousDecideKey!;
    const alias = 'nous-decide-labtest';
    const say = (line: string) => setLines((before) => [...before, line]);
    setLines([]);
    try {
      await key.create(alias, 'bGFiLXRlc3QtY2hhbGxlbmdl');
      const facts = await key.keyFacts(alias);
      say(`key: ${facts?.hardware ? 'secure hardware' : 'software'}; a new fingerprint voids it: ${facts?.invalidatedByBiometricEnrollment ? 'yes' : 'no'}`);
      await key.sign(alias, 'bGFiLXRlc3Q', 'Να σταλούν οι 3 αιτήσεις partner;', signedAnswer({ answer: 'APPROVE', text: 'μόνο OpenAI και Google' }, t));
      say('signed after the prompt');
    } catch (error) { say(`failed: ${messageOf(error, 'unknown')}`); } finally { await key.remove(alias).catch(() => undefined); }
  };
  return (
    <View style={{ gap: space.xs }}>
      <Button label="Lab: test the decide key" onPress={() => void run()} />
      {lines.map((line) => <Text key={line} style={text.muted} selectable>{line}</Text>)}
    </View>
  );
}

const GRANT_LABELS: Record<NousAwayGrant, string> = { PROMOTE: 'promote dev to stable after live:verify:dev', TEST_PANES: 'restart or close your test panes' };
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function SwitchRow({ label, detail, value, disabled, onChange }: { label: string; detail?: string; value: boolean; disabled: boolean; onChange(next: boolean): void }) {
  return (
    <View style={styles.switchBlock}>
      <View style={styles.switchRow}>
        <Text style={[text.body, styles.flex, styles.bold]}>{label}</Text>
        <Switch value={value} disabled={disabled} onValueChange={onChange} accessibilityLabel={label}
          trackColor={{ true: colors.accent, false: colors.soft }} thumbColor={colors.text} />
      </View>
      {detail ? <Text style={text.muted}>{detail}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  input: {
    minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised,
    color: colors.text, paddingHorizontal: space.md, paddingVertical: space.sm, fontSize: 15,
  },
  conf: { minHeight: 140, textAlignVertical: 'top', fontFamily: Platform.select({ android: 'monospace', default: 'monospace' }), fontSize: 13 },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: space.md },
  switchBlock: { gap: space.xs },
  bold: { fontWeight: '600' },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48, padding: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, marginTop: space.sm },
  selected: { borderColor: colors.accent, backgroundColor: colors.raised },
  pressed: { opacity: 0.7 },
  row: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.xl },
  scanner: { flex: 1, backgroundColor: colors.bg },
  accounts: { gap: space.xs },
  label: { color: colors.muted, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
});

/** A Settings sub-page: its own title (callers pass the English; translated here), a way back, and the cards. */
export function SettingsPage({ title, children }: { title: string; children: React.ReactNode }) {
  const router = useRouter();
  const t = useT();
  return (
    <SafeAreaView style={page.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={page.head}>
        <IconButton label={t('Back to Settings')} icon="arrow-left" onPress={() => (router.canGoBack() ? router.back() : router.navigate('/settings'))} />
        <Text accessibilityRole="header" style={[text.title, page.flex]} numberOfLines={1}>{t(title)}</Text>
      </View>
      <ScrollView contentContainerStyle={page.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </SafeAreaView>
  );
}

/** One row of the Settings list: what it is, its state, and a chevron to its page. */
export function SettingsRow({ title, value, href }: { title: string; value: string; href: Href }) {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}: ${value}`} onPress={() => router.push(href)}
      style={({ pressed }) => [page.row, pressed && { opacity: 0.75 }]}>
      <View style={page.flex}>
        <Text style={[text.body, page.rowTitle]}>{title}</Text>
        <Text style={text.muted} numberOfLines={1}>{value}</Text>
      </View>
      <Feather name="chevron-right" size={20} color={colors.muted} />
    </Pressable>
  );
}

const page = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, paddingTop: space.md },
  content: { padding: space.lg, gap: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  rowTitle: { fontWeight: '600' },
});
