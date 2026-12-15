import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';
import { Button } from '@/ui/kit';

/**
 * The red screen (Nous Pro design §1, ADR-013): a paired SpaceApp no longer answers to its pinned key, or turned this phone away (4403). Its
 * keys are already gone from the phone; there is no "continue" (Back does nothing), only pairing again or the Google sign-in.
 */
export function KeyAlert() {
  const router = useRouter();
  const { keyAlert, dismissKeyAlert, googleEmail } = useSession();
  const t = useT();
  if (!keyAlert) return null;
  const leave = (to: '/settings/paired' | '/') => { dismissKeyAlert(); router.navigate(to); };
  return (
    <Modal visible animationType="fade" onRequestClose={() => undefined} statusBarTranslucent>
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body}>
          <View accessible accessibilityRole="alert" style={styles.message}>
            <Feather name="alert-octagon" size={56} color={WHITE} accessibilityElementsHidden importantForAccessibility="no" />
            <Text style={styles.title}>
              {keyAlert.wrongKey ? t('{label} answered with another key', { label: keyAlert.label }) : t('{label} no longer knows this phone', { label: keyAlert.label })}
            </Text>
            <Text style={styles.text}>
              {keyAlert.wrongKey
                ? t('The SpaceApp at {origin} did not prove the key this phone paired with: its keys were replaced, or someone is in between. Nothing readable was sent to it.', { origin: keyAlert.origin })
                : t('Its key changed (restored without its keys, or replaced as exposed), or this phone was removed or not allowed in time.')}
            </Text>
            <Text style={styles.text}>{t("This phone keeps its old pairing until a new one with it completes. Pair again from its Settings > Account > Mobile app, after comparing the fingerprint.")}</Text>
          </View>
          <View style={styles.actions}>
            <Button label={t('Pair again')} icon="link" tone="primary" onPress={() => leave('/settings/paired')} />
            {googleEmail ? <Button label={t('Use the Google sign-in instead')} icon="log-in" onPress={() => leave('/')} /> : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const WHITE = '#ffffff';
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#7a0f1f' },
  body: { flexGrow: 1, justifyContent: 'center', gap: space.xl, padding: space.xl },
  message: { alignItems: 'center', gap: space.lg },
  title: { color: WHITE, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  text: { color: WHITE, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  actions: { alignSelf: 'stretch', gap: space.sm },
});
