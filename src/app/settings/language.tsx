import Feather from '@expo/vector-icons/Feather';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { colors, radius, space } from '@/lib/theme';
import { LANGUAGE_NAMES, type UiLanguage } from '@/lib/ui-language';
import { Card, text } from '@/ui/kit';
import { SettingsPage } from '@/ui/settings-cards';

const LANGUAGES: UiLanguage[] = ['en', 'th', 'el'];

/** Nous Cloud's Settings > Language (operator 27/11): the app's own language and the language Nous writes in, each on its own. */
export default function LanguageScreen() {
  const { uiLanguage, agentLanguage, chooseLanguage } = useNous();
  const t = useT();
  const group = (kind: 'ui' | 'agent', title: string, detail: string, value: UiLanguage) => (
    <Card title={t(title)}>
      <Text style={text.muted}>{t(detail)}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={t(title)}>
        {LANGUAGES.map((language) => {
          const selected = language === value;
          return (
            <Pressable key={language} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={LANGUAGE_NAMES[language]}
              onPress={() => { if (!selected) chooseLanguage(kind, language); }} style={({ pressed }) => [styles.option, selected && styles.selected, pressed && styles.pressed]}>
              <Text style={[text.body, styles.flex, selected && styles.selectedText]}>{LANGUAGE_NAMES[language]}</Text>
              {selected ? <Feather name="check" size={20} color={colors.accent} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
  return (
    <SettingsPage title="Language">
      {group('ui', 'App language', 'The words on the screens of this app.', uiLanguage)}
      {group('agent', "Nous's language", 'The language Nous and your assistants write to you in.', agentLanguage)}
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
