import { useRouter } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSession } from '@/lib/session';
import { colors, space } from '@/lib/theme';
import { Button, text } from '@/ui/kit';
import { useT } from '@/lib/i18n';

export function SignedOut() {
  const router = useRouter();
  const { ended, linkNotice } = useSession();
  const t = useT();
  return (
    <SafeAreaView style={styles.screen}>
      <Text style={text.title}>{ended ? t('Sign in again') : 'Nous'}</Text>
      {linkNotice ? <Text style={[text.body, styles.center]}>{linkNotice}</Text> : null}
      <Text style={[text.muted, styles.center]}>
        {t(ended
          ? 'Your session ended: it expired, was revoked in SpaceApp Settings, or you signed out everywhere.'
          : 'Set the server and the tunnel, then sign in to talk to Nous.')}
      </Text>
      {ended
        ? <Button label={t('Sign in again')} icon="log-in" tone="primary" onPress={() => router.navigate('/settings/account')} />
        : <Button label={t('Open Settings')} icon="settings" tone="primary" onPress={() => router.navigate('/settings')} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
  center: { textAlign: 'center' },
});
