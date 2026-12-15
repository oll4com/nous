import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { installApk } from '@/lib/apk-install';
import type { ApkRelease } from '@/lib/app-update';
import { attempt, messageOf } from '@/lib/busy';
import { notifyRelease } from '@/lib/notify';
import { newerRelease } from '@/lib/release-check';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { Button, text } from '@/ui/kit';
import { useT } from '@/lib/i18n';

/**
 * Operator 31/10 10:38: each time the app opens or comes back, it looks for a newer release; "New version X.Y.Z" offers Update now and
 * Later, which hides it only until the next open. The first sight of a version also posts its one notification.
 */
export function UpdateBanner() {
  const router = useRouter();
  const { conn } = useSession();
  const [release, setRelease] = useState<ApkRelease | null>(null);
  const [later, setLater] = useState(false);
  const [stage, setStage] = useState<'downloading' | 'opened' | null>(null);
  const [share, setShare] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const t = useT();
  useEffect(() => {
    if (!conn) return;
    let live = true;
    const check = () => {
      setLater(false);
      void newerRelease(conn).then((found) => {
        if (!live) return;
        setRelease(found);
        if (found) void notifyRelease(found).catch(() => undefined);
      }, () => undefined);
    };
    check();
    const sub = AppState.addEventListener('change', (next) => { if (next === 'active') check(); });
    return () => { live = false; sub.remove(); };
  }, [conn]);

  if (!conn || !release || later) return null;
  const update = async () => {
    // The APK installs only in the Android app; elsewhere Settings says so.
    if (Platform.OS !== 'android') { router.push('/settings'); return; }
    setError(null);
    setShare(0);
    setStage('downloading');
    const done = await attempt(() => installApk(conn, release, setShare));
    setStage(done.ok ? 'opened' : null);
    if (!done.ok) setError(messageOf(done.error, t('The update could not be installed.')));
  };
  return (
    <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={styles.title}>{t('New version {version}', { version: release.version })}</Text>
      {stage === 'opened' ? <Text style={text.muted}>{t('Android’s installer is open: tap Update there. The first time, Android asks you to allow installs from Nous.')}</Text> : null}
      {error ? <Text style={[text.muted, { color: colors.danger }]}>{error}</Text> : null}
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button label={stage === 'downloading' ? t('Downloading… {percent} %', { percent: Math.round(share * 100) }) : t('Update now')} icon="download" tone="primary"
            busy={stage === 'downloading'} onPress={() => void update()} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Later')} onPress={() => setLater(true)} hitSlop={4} style={({ pressed }) => [styles.later, pressed && styles.pressed]}>
          <Text style={styles.laterText}>{t('Later')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { marginHorizontal: space.lg, marginBottom: space.sm, padding: space.md, gap: space.sm, borderRadius: radius.md, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  // Wraps in the tablet rail (232 pt), where Later goes under Update now; one row on phones.
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  flex: { flexGrow: 1, flexBasis: 160 },
  later: { minHeight: 44, minWidth: 72, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  laterText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
