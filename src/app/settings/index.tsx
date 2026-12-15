import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { useRouter, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image } from 'expo-image';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { useLock } from '@/lib/lock';
import { installedVersionCode, installedVersionName } from '@/lib/release-check';
import { notificationsEnabled } from '@/lib/notify';
import { PHONE_CHANNEL } from '@/lib/mobile-link';
import { proState } from '@/lib/license';
import { dateClock } from '@/lib/when';
import { useNous } from '@/lib/nous-store';
import { LANGUAGE_NAMES } from '@/lib/ui-language';
import { executionLabel } from '@/lib/nous-types';
import { NOUS_PROVIDER_NAMES, nousProvider } from '@space/contracts/nous';
import { useSession } from '@/lib/session';
import { colors, space } from '@/lib/theme';
import { useTunnel } from '@/lib/tunnel';
import { IconButton, text } from '@/ui/kit';
import { AutonomyCard, CharacterCard, NousCard, SettingsRow, UpdateCard } from '@/ui/settings-cards';
import { ServerOperations } from '@/ui/server-operations';

export default function SettingsScreen() {
  const router = useRouter();
  const { conn, email, server, pairing, pairings } = useSession();
  const { historyDays, state, admin, uiLanguage, agentLanguage } = useNous();
  const t = useT();
  const paired = pairing ? t('In use: {label}', { label: pairing.label }) : pairings.length ? t('{count} paired, not in use', { count: pairings.length }) : t('Pair this phone with a SpaceApp code');
  const tunnel = useTunnel();
  const lock = useLock();
  const [notify, setNotify] = useState(false);
  const [proUntil, setProUntil] = useState<number | null>(null);
  useFocusEffect(useCallback(() => {
    void notificationsEnabled().then(setNotify, () => undefined);
    if (PHONE_CHANNEL) void proState().then((state) => setProUntil(state.payload?.exp ?? null), () => undefined);
  }, []));
  const tunnelState = t(!tunnel.available ? 'Runs in the Android app' : tunnel.status?.state === 'UP' ? 'Connected' : 'Off');
  const language = `${LANGUAGE_NAMES[uiLanguage]} · ${t('Nous: {language}', { language: LANGUAGE_NAMES[agentLanguage] })}`;
  const phone = `${t(lock.enabled ? 'Lock on' : 'Lock off')} · ${t(notify ? 'Notifications on' : 'Notifications off')}`;
  // The installed package's own version and versionCode (the APK's manifest); the web preview has only the config's version.
  const version = installedVersionName();
  const code = Application.nativeBuildVersion;
  const build = `${code ? `versionCode ${code} · ` : ''}${Application.applicationId ?? Constants.expoConfig?.android?.package ?? 'com.oll4.spaceapp.nous'}`;
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.head}>
        <IconButton label={t('Back')} icon="arrow-left" onPress={() => (router.canGoBack() ? router.back() : router.navigate('/'))} />
        <Text accessibilityRole="header" style={text.title}>{t('Settings')}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Operator 31/10 14:08: which build is installed, at the top and big enough to read, with the app's icon. */}
        <View style={styles.about} accessible accessibilityLabel={`${t('Nous version {version}', { version })}${code ? `, versionCode ${code}` : ''}`}>
          <Image source={require('@/assets/images/icon.png')} style={styles.icon} accessibilityIgnoresInvertColors />
          <View style={styles.flex}>
            <Text style={styles.version} selectable>{t('Version {version}', { version })}</Text>
            <Text style={text.muted} numberOfLines={1} selectable>{build}</Text>
          </View>
        </View>
        {conn ? (
          <>
            <NousCard />
            <CharacterCard />
            <AutonomyCard />
            <SettingsRow title={t('Tabs')} value={t('Which tabs show at the top')} href="/settings/tabs" />
            {state ? <SettingsRow title={t('Provider and models')} value={`${NOUS_PROVIDER_NAMES[nousProvider(state.settings)]} · ${executionLabel(state, t)}`} href="/settings/models" /> : null}
            <SettingsRow title={t('Live voice')} value={t('Provider, model and voice of Nous Live')} href="/settings/live" />
            <UpdateCard installedCode={installedVersionCode()} />
            {admin ? <ServerOperations /> : null}
            <SettingsRow title={t('WireGuard tunnel')} value={tunnelState} href="/settings/tunnel" />
            <SettingsRow title={t('Language')} value={language} href="/settings/language" />
            <SettingsRow title={t('Help')} value={t('What Nous and SpaceApp are, and the tabs')} href="/settings/help" />
            <SettingsRow title={t('Diagnostics')} value={t('Log and send to support')} href="/settings/diagnostics" />
            <SettingsRow title={t('This phone')} value={phone} href="/settings/phone" />
            <SettingsRow title={t('History')} value={t('{days} days back', { days: historyDays })} href="/settings/history" />
            {/* Pairing shows in every build (operator decision 29a5afd6, 8/11); Nous Pro stays test-build only. */}
            <SettingsRow title={t('Paired SpaceApps')} value={paired} href="/settings/paired" />
            {PHONE_CHANNEL ? <SettingsRow title={t('Nous Pro')} value={proUntil ? t('Nous Pro until {date}', { date: dateClock(new Date(proUntil * 1000).toISOString()) }) : t('Free')} href="/settings/pro" /> : null}
            <SettingsRow title={t('Account')} value={email || t('Signed in')} href="/settings/account" />
            <SettingsRow title={t('Server')} value={server} href="/settings/server" />
          </>
        ) : (
          <>
            {/* First run: the server, then the tunnel that reaches it, then the Google sign-in. */}
            <Text style={text.muted}>{t('Set up Nous in three steps.')}</Text>
            <SettingsRow title={t('1. Server')} value={server} href="/settings/server" />
            <SettingsRow title={t('2. WireGuard tunnel')} value={tunnelState} href="/settings/tunnel" />
            <SettingsRow title={t('3. Sign in with Google')} value={t('Choose one of your SpaceApp accounts')} href="/settings/account" />
            <SettingsRow title={t('Or pair with a code')} value={paired} href="/settings/paired" />
            <SettingsRow title={t('Language')} value={language} href="/settings/language" />
            <SettingsRow title={t('Help')} value={t('What Nous and SpaceApp are, and the tabs')} href="/settings/help" />
            <SettingsRow title={t('Diagnostics')} value={t('Log and send to support')} href="/settings/diagnostics" />
            <SettingsRow title={t('This phone')} value={phone} href="/settings/phone" />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, paddingTop: space.md },
  content: { padding: space.lg, gap: space.md },
  flex: { flex: 1 },
  about: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  icon: { width: 56, height: 56, borderRadius: 14 },
  version: { color: colors.text, fontSize: 24, fontWeight: '700' },
});
