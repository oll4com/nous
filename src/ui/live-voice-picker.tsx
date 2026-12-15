import { NOUS_LIVE_DEVICE, type NousLiveVoiceChoice, type NousLiveVoiceProvider } from '@space/contracts/nous-live';
import { StyleSheet, Text, View } from 'react-native';

import { useT } from '@/lib/i18n';
import { colors, space } from '@/lib/theme';
import { text } from '@/ui/kit';
import { Select } from '@/ui/select';

const LANGUAGES = [{ id: 'auto', label: 'Agent language' }, { id: 'el', label: 'Greek' }, { id: 'en', label: 'English' }] as const;

/**
 * Nous Live's audio picker (nous_msg:7f739948): provider, model, voice and spoken language, in the Live sheet and Settings › Live voice.
 * Every provider is selectable (nous_msg:85541f3e): one with no room shows its reason here, and Live falls back to a voice with room and says so.
 */
export function LiveVoicePicker({ providers, choice, onChange, disabled }: {
  providers: NousLiveVoiceProvider[]; choice: NousLiveVoiceChoice; onChange(next: NousLiveVoiceChoice): void; disabled?: boolean;
}) {
  const t = useT();
  const provider = providers.find((entry) => entry.id === choice.provider) ?? providers[0];
  if (!provider) return null;
  const model = choice.model ?? provider.defaultModel;
  const voice = choice.voice ?? provider.defaultVoice;
  const row = (label: string, select: React.ReactNode) => <View style={styles.row}><Text style={styles.label}>{label}</Text>{select}</View>;
  return (
    <View style={styles.picker} pointerEvents={disabled ? 'none' : 'auto'}>
      {row(t('Voice provider'), <Select<string> label={t('Voice provider')} value={provider.id} onChange={(id) => onChange({ provider: id })}
        options={providers.map((entry) => ({ id: entry.id, label: entry.id === NOUS_LIVE_DEVICE ? t('Device voice (free)') : entry.label,
          detail: t(entry.state) }))} />)}
      {provider.models.length && model ? row(t('Model'), <Select<string> label={t('Live model')} value={model} options={provider.models}
        onChange={(next) => onChange({ ...choice, model: next })} />) : null}
      {provider.voices.length && voice ? row(t('Voice'), <Select<string> label={t('Live voice')} value={voice} options={provider.voices}
        onChange={(next) => onChange({ ...choice, voice: next })} />) : null}
      {provider.id !== NOUS_LIVE_DEVICE ? row(t('Spoken language'), <Select<string> label={t('Spoken language')} value={choice.language ?? 'auto'}
        options={LANGUAGES.map((entry) => ({ id: entry.id, label: t(entry.label) }))} onChange={(next) => onChange({ ...choice, language: next as NousLiveVoiceChoice['language'] })} />) : null}
      <Text accessibilityLiveRegion="polite" style={[text.muted, !provider.ready && styles.out]}>{t(provider.state)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  label: { color: colors.muted, fontSize: 14, flexShrink: 0 },
  out: { color: colors.danger },
});
