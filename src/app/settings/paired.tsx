import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { api } from '@/lib/api';
import { attempt, messageOf, whileBusy } from '@/lib/busy';
import { useT, type Translate } from '@/lib/i18n';
import type { MobilePairQr } from '@space/contracts/mobile-channel';
import { readPairingCode } from '@/lib/mobile-channel';
import { channelConn, forgetPairing, pairWith } from '@/lib/mobile-link';
import { useForeground } from '@/lib/foreground';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { dateClock } from '@/lib/when';
import { useConfirm } from '@/ui/confirm';
import { Button, Card, Notice, text } from '@/ui/kit';
import { QrScanner, SettingsPage } from '@/ui/settings-cards';

const HELD_POLL_MS = 10_000;
const hostOf = (url: string) => url.replace(/^https?:\/\//, '');
const scopeText = (scopes: string[], t: Translate) => t(scopes.includes('decide') ? 'Reads, acts and decides' : scopes.includes('act') ? 'Reads and acts' : 'Reads only (waiting for Allow)');

/**
 * Paired SpaceApps (Nous Pro phase 1c): this phone reaches SpaceApp over its own end-to-end encrypted channel instead of the https
 * sign-in. Pair by scanning the code in SpaceApp's Settings > Account > Mobile app; compare the fingerprint first. The https sign-in
 * keeps working beside it.
 */
export default function PairedScreen() {
  const router = useRouter();
  const { pairing, pairings, linkNotice, dismissLinkNotice, choosePairing, reloadPairings, conn, server, googleEmail } = useSession();
  const { confirm, dialog } = useConfirm();
  const t = useT();
  const [scanning, setScanning] = useState(false);
  const [pasted, setPasted] = useState('');
  const [code, setCode] = useState<{ qr: MobilePairQr; label: string; fingerprint: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const held = pairing && !pairing.scopes.includes('act');
  const active = useForeground();

  // While held, ask every 10 s: Allow on a computer brings the new scopes with the next request (contract §1).
  useEffect(() => {
    if (!held || !pairing || !active) return;
    const timer = setInterval(() => { void api.me(channelConn(pairing)).then(() => reloadPairings(), () => undefined); }, HELD_POLL_MS);
    return () => clearInterval(timer);
  }, [held, pairing, active, reloadPairings]);

  const read = (value: string) => {
    setError(null);
    const parsed = attempt(async () => readPairingCode(value));
    void parsed.then((result) => {
      if (result.ok) { setCode(result.value); return; }
      // The parser's own words when they are a sentence ("expired", "not a pairing code"); a schema dump reads as not a code.
      const reason = messageOf(result.error, '');
      setError(reason && reason.length < 120 && !/^[[{]/.test(reason) ? reason : t('This is not a SpaceApp pairing code. Show a new one in SpaceApp and scan it.'));
    });
  };
  const pair = async () => {
    if (!code) return;
    const done = await whileBusy(setBusy, () => pairWith(code.qr));
    setCode(null);
    setPasted('');
    if (!done.ok) { setError(t(messageOf(done.error, 'The phone could not be paired.'))); return; }
    await reloadPairings();
  };
  const remove = async (deviceId: string, label: string) => {
    if (!(await confirm({ title: t('Remove {label}?', { label }), message: t('Its keys leave this phone. To end it in SpaceApp too, remove the device under Settings > Account > Devices.'), confirmLabel: t('Remove') }))) return;
    await forgetPairing(deviceId);
    await reloadPairings();
  };

  return (
    <SettingsPage title="Paired SpaceApps">
      {linkNotice ? <Notice text={linkNotice} onDismiss={dismissLinkNotice} /> : null}
      {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
      <Card title={t('On this phone')}>
        <Text style={text.muted}>{t('Nous reaches a paired SpaceApp over its own encrypted channel, with no session cookie. The Google sign-in keeps working beside it.')}</Text>
        <Text style={text.muted}>{t('Each SpaceApp keeps its own conversation copy, notifications and open sections on this phone.')}</Text>
        {/* The Google sign-in is the first instance (design 1c-2): today's server, as before any pairing. */}
        <View style={[styles.instance, !pairing && styles.inUse]} accessibilityLabel={`${hostOf(server)}${pairing ? '' : `, ${t('in use')}`}: ${googleEmail ? t('Google sign-in: {email}', { email: googleEmail }) : t('Google sign-in, not signed in')}`}>
          <Text style={styles.label}>{hostOf(server)}{pairing ? '' : ` · ${t('in use')}`}</Text>
          <Text style={text.muted}>{googleEmail ? t('Google sign-in: {email}', { email: googleEmail }) : t('Google sign-in, not signed in')}</Text>
          {pairing ? <Button label={t('Use')} icon="check" tone="primary" onPress={() => void choosePairing(null)} /> : null}
        </View>
        {pairings.map((entry) => {
          const inUse = pairing?.deviceId === entry.deviceId;
          return (
            <View key={entry.deviceId} style={[styles.instance, inUse && styles.inUse]} accessibilityLabel={`${entry.label}${inUse ? `, ${t('in use')}` : ''}: ${scopeText(entry.scopes, t)}`}>
              <Text style={styles.label}>{entry.label}{inUse ? ` · ${t('in use')}` : ''}</Text>
              <Text style={text.muted}>{scopeText(entry.scopes, t)} · {t('paired {at}', { at: dateClock(entry.pairedAt) })}</Text>
              <Text style={text.muted} numberOfLines={1}>{entry.origin || t('Through the SpaceApp relay (Nous Pro)')}</Text>
              {entry.unpairedAt ? <Text style={[text.body, { color: colors.danger }]}>{t('SpaceApp said this phone is no longer paired. Its keys stay here until a new pairing with it completes; Use tries it once more.')}</Text> : null}
              <View style={styles.row}>
                {inUse ? null : <View style={styles.flex}><Button label={t('Use')} icon="check" tone="primary" onPress={() => void choosePairing(entry.deviceId)} /></View>}
                <View style={styles.flex}><Button label={t('Remove')} icon="trash-2" tone="danger" onPress={() => void remove(entry.deviceId, entry.label)} /></View>
              </View>
            </View>
          );
        })}
        {!pairings.length ? <Text style={text.body}>{t('No SpaceApp is paired yet.')}</Text> : null}
      </Card>
      {held ? (
        <Card title={t('Waiting for Allow')}>
          <Text style={text.body}>{t('Allow this phone on a computer: Settings > Account > Devices, within 10 minutes.')}</Text>
          <Text style={text.muted}>{t('Until then it can only read. Nous checks every 10 seconds.')}</Text>
        </Card>
      ) : null}
      <Card title={t('Pair with a code')}>
        {code ? (
          <View style={styles.confirm} accessibilityLabel={t('Pair with {label}, fingerprint {fingerprint}', { label: code.label, fingerprint: code.fingerprint })}>
            <Text style={styles.label}>{code.label}</Text>
            <Text style={text.muted}>{t('Compare this fingerprint with SpaceApp: Settings > Account > Mobile app.')}</Text>
            <Text style={styles.fingerprint} selectable>{code.fingerprint}</Text>
            <View style={styles.row}>
              <View style={styles.flex}><Button label={t('Cancel')} icon="x" disabled={busy} onPress={() => setCode(null)} /></View>
              <View style={styles.flex}><Button label={t('It matches: pair')} icon="link" tone="primary" busy={busy} onPress={() => void pair()} /></View>
            </View>
          </View>
        ) : (
          <>
            <Text style={text.muted}>{t('In SpaceApp on a computer: Settings > Account > Mobile app > Pair a phone. The code lasts 2 minutes.')}</Text>
            <Button label={t('Scan the code')} icon="camera" tone="primary" disabled={Platform.OS === 'web'} onPress={() => setScanning(true)} />
            <TextInput value={pasted} onChangeText={setPasted} style={styles.input} placeholder={t('Or paste the code (SPACEAPP-PAIR:1:…)')} placeholderTextColor={colors.muted}
              // A code, not words: no suggestions or autocorrect (Android's visible-password keyboard), nothing for autofill to keep.
              autoCapitalize="none" autoCorrect={false} keyboardType={Platform.OS === 'android' ? 'visible-password' : 'default'} importantForAutofill="no" autoComplete="off"
              accessibilityLabel={t('Pairing code')} onSubmitEditing={() => read(pasted)} />
            <Button label={t('Read the pasted code')} icon="clipboard" disabled={!pasted.trim()} onPress={() => read(pasted)} />
          </>
        )}
        {busy ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Pairing')} /> : null}
      </Card>
      {conn && !held ? (
        <Pressable accessibilityRole="button" onPress={() => router.navigate('/')} style={styles.link}><Text style={styles.linkText}>{t('Back to Nous')}</Text></Pressable>
      ) : null}
      {scanning ? <QrScanner onClose={() => setScanning(false)} onScanned={(data) => { setScanning(false); read(data); }} /> : null}
      {dialog}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: space.sm },
  instance: { gap: space.xs, padding: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  inUse: { borderColor: colors.accent },
  label: { color: colors.text, fontSize: 16, fontWeight: '700' },
  confirm: { gap: space.sm },
  fingerprint: { color: colors.text, fontSize: 17, fontWeight: '700', fontFamily: Platform.select({ android: 'monospace', default: 'monospace' }) },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 14 },
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  linkText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
});
