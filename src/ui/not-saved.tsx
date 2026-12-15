import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { colors, space } from '@/lib/theme';
import { IconButton, text } from '@/ui/kit';

/** The changes SpaceApp refused whose key `match`es (nous_msg:b6803eac): the screen went back to SpaceApp's value; a tap sends it again. */
export function NotSaved({ match }: { match(key: string): boolean }) {
  const t = useT();
  const { unsaved, retrySend, discardSend } = useNous();
  return unsaved.filter((item) => match(item.write!.key)).map((item) => (
    <View key={item.clientId} style={styles.row} accessibilityRole="alert">
      <Pressable accessibilityRole="button" accessibilityLabel={t('Not saved, tap to retry')} onPress={() => retrySend(item.clientId)}
        style={({ pressed }) => [styles.flex, pressed && styles.pressed]}>
        <Text style={[text.muted, { color: colors.danger }]}>{t('Not saved, tap to retry')}</Text>
        {item.error ? <Text style={text.muted}>{item.error}</Text> : null}
      </Pressable>
      <IconButton label={t('Dismiss')} icon="x" onPress={() => discardSend(item.clientId)} />
    </View>
  ));
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
});
