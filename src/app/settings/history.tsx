import Feather from '@expo/vector-icons/Feather';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/lib/i18n';
import { HISTORY_PERIOD_DAYS, type HistoryPeriodDays } from '@space/contracts/history-period';
import { isChannel } from '@/lib/mobile-link';
import { useNous } from '@/lib/nous-store';
import { changes } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { Card, text } from '@/ui/kit';
import { NotSaved } from '@/ui/not-saved';
import { SettingsPage } from '@/ui/settings-cards';

/**
 * Settings > History (operator 1/11 03:37 BKK «Χρονικό διάστημα ιστορικών … μέγιστο 3 μήνες»): how far back every history reaches, the
 * same `history.periodDays` as SpaceApp's Settings > Personal > History. SpaceApp filters every history answer to it, so the lists
 * shrink by themselves; the app's range pickers offer nothing longer.
 */
export default function HistoryScreen() {
  const { conn } = useSession();
  const { historyDays, queueWrite } = useNous();
  const t = useT();
  // A paired phone never changes settings (Nous Pro contract §5): it shows the period only.
  const readOnly = isChannel(conn);
  const choose = (days: HistoryPeriodDays) => { if (days !== historyDays && !readOnly) queueWrite(changes.historyDays(days)); };
  return (
    <SettingsPage title="History">
      <Card title={t('History period')}>
        <Text style={text.muted}>{t('How far back every history goes: Nous, notifications, Live, logs, Task runs and usage charts. What still waits for you always shows.')}</Text>
        {readOnly ? <Text style={text.body}>{t('On a paired phone this is shown only; change it with the Google sign-in or on a computer.')}</Text> : null}
        <View accessibilityRole="radiogroup" accessibilityLabel={t('History period')}>
          {HISTORY_PERIOD_DAYS.map((days) => {
            const selected = days === historyDays;
            return (
              <Pressable key={days} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: readOnly }} accessibilityLabel={t('{days} days', { days })}
                disabled={readOnly} onPress={() => choose(days)} style={({ pressed }) => [styles.option, selected && styles.selected, pressed && styles.pressed]}>
                <Text style={[text.body, styles.flex, selected && styles.selectedText]}>{t(days === 90 ? '{days} days (the most)' : '{days} days', { days })}</Text>
                {selected ? <Feather name="check" size={20} color={colors.accent} /> : null}
              </Pressable>
            );
          })}
        </View>
        <NotSaved match={(key) => key === 'user-settings:history'} />
      </Card>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, marginTop: space.sm },
  selected: { borderColor: colors.accent, backgroundColor: colors.raised },
  selectedText: { fontWeight: '700' },
  pressed: { opacity: 0.7 },
});
