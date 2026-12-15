import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { colors, space } from '@/lib/theme';
import { Quotas } from '@/app/(views)/quotas';
import { Button, text } from '@/ui/kit';

/**
 * One provider in full (operator 9/11 00:01 BKK, nous_msg:d818e183), opened from its card in Quotas: its quota windows or balance, then
 * its token usage by day, week or month, by process and by model. "Back to Quotas" and Android's back close it.
 */
export default function ProviderScreen() {
  const t = useT();
  const router = useRouter();
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.head}>
        <Button label={t('Back to {where}', { where: t('Quotas') })} icon="arrow-left" onPress={() => (router.canGoBack() ? router.back() : router.navigate('/quotas'))} />
        <Text accessibilityRole="header" style={[text.title, styles.title]} numberOfLines={1}>{t('Provider usage')}</Text>
      </View>
      <Quotas only={id} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, paddingTop: space.md },
  title: { flex: 1, textAlign: 'right', paddingRight: space.md },
});
