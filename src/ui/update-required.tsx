import { Feather } from '@expo/vector-icons';
import { useSyncExternalStore } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { onUpdateRequired, requireUpdate, updateRequired } from '@/lib/http';
import { useT } from '@/lib/i18n';
import { isChannel } from '@/lib/mobile-link';
import { installedVersionCode, installedVersionName } from '@/lib/release-check';
import { DEMO, useSession } from '@/lib/session';
import { colors, space } from '@/lib/theme';
import { Button } from '@/ui/kit';
import { UpdateCard } from '@/ui/settings-cards';

// App Studio preview of this screen: the demo export opened with ?state=update.
if (DEMO && /[?&]state=update\b/.test(globalThis.location?.search ?? '')) requireUpdate('0.3.0');

/**
 * CODE-2 (MASVS L2, SpaceApp be031ca0ab): SpaceApp refused this Nous as older than its update floor (426 APP_UPDATE_REQUIRED, or the
 * channel's close 4426). It blocks like the red screen (Back does nothing) and offers the update: the APK from Agent Files over the Google
 * sign-in (SpaceApp still serves those two routes to an old app), or a browser. The channel serves nothing below the floor.
 */
export function UpdateRequired() {
  const min = useSyncExternalStore(onUpdateRequired, updateRequired, updateRequired);
  const { conn, googleEmail, choosePairing } = useSession();
  const t = useT();
  if (min === null) return null;
  const version = installedVersionName();
  return (
    <Modal visible animationType="fade" onRequestClose={() => undefined} statusBarTranslucent>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body}>
          <View accessible accessibilityRole="alert" style={styles.message}>
            <Feather name="download-cloud" size={56} color={colors.accent} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={styles.title}>{t('Update required')}</Text>
            <Text style={styles.text}>
              {min ? t('This SpaceApp needs Nous {min} or newer. This phone has {version}.', { min, version }) : t('This SpaceApp needs a newer Nous. This phone has {version}.', { version })}
            </Text>
          </View>
          {conn ? <UpdateCard installedCode={installedVersionCode()} /> : null}
          {isChannel(conn) && googleEmail ? <Button label={t('Download it with the Google sign-in')} icon="log-in" tone="primary" onPress={() => void choosePairing(null)} /> : null}
          <Text style={styles.hint}>{t('Or open SpaceApp in a browser: Agent Files › Apps/Android has the newest Nous APK.')}</Text>
          <Button label={t('Try again')} icon="refresh-cw" onPress={() => requireUpdate(null)} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { flexGrow: 1, justifyContent: 'center', gap: space.lg, padding: space.xl },
  message: { alignItems: 'center', gap: space.lg },
  title: { color: colors.text, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  text: { color: colors.text, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  hint: { color: colors.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
