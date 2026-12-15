import Feather from '@expo/vector-icons/Feather';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/lib/i18n';
import { colors, radius, space } from '@/lib/theme';
import { LANG_NAME, langChip, onDeviceFor, otherLang, voiceErrorText, voiceLang, type VoiceLang } from '@/lib/voice-logic';
import { text } from '@/ui/kit';

/** The EL/EN pick Nous Live still reads; voice input no longer keeps one (it starts in the agents' language every time). */
export const LANG_KEY = 'nous.voiceLang';
// Google's on-device recognizer, the one that lists the offline packs.
const ON_DEVICE_SERVICE = 'com.google.android.as';

/**
 * Tap to talk (operator 29/11 18:36 BKK «να πατάω το μικρόφωνο να γίνετε στρογγυλό εικονίδιο κόκκινο και να εμφανίζεται ενα float που να δείχνει
 * τι λέω και μόλις πατάω ξανά … να στέλνει … ή να πατάω x στο float και να κλείνει»): the mic turns into a round red button and a panel floats
 * above the composer with the words as they are heard; the red mic again sends them as the message, X drops them; either way the mic is back.
 * It starts in the agents' language (`agentLanguage`), the EL/EN/TH chip switches this take. The phone recognizes the voice (on the phone itself
 * with that language's offline pack, else its own recognizer); free, no cloud key, no tokens. `button` goes in the composer's row, `panel`
 * in the composer itself (it floats above it).
 */
export function useVoiceInput({ agentLanguage, onSend, disabled }: { agentLanguage: string; onSend(words: string): void; disabled?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState<VoiceLang>(() => voiceLang(null, agentLanguage));
  const [heard, setHeard] = useState({ final: '', interim: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const started = useRef(false);
  // abort() sends its 'end' later, after the chip's next take has started (lab 30/11: TH's take marked stopped, its words dropped); skip those.
  const aborted = useRef(0);
  const shown = useRef(false);

  // The recognizer's events reach every listener: only the session this button started is its own (Nous Live runs another).
  useSpeechRecognitionEvent('result', (event) => {
    if (!started.current) return;
    const words = (event.results[0]?.transcript ?? '').trim();
    setHeard((was) => (event.isFinal ? { final: [was.final, words].filter(Boolean).join(' '), interim: '' } : { ...was, interim: words }));
  });
  useSpeechRecognitionEvent('end', () => { if (aborted.current) { aborted.current -= 1; return; } if (!started.current) return; started.current = false; setListening(false); });
  // Every error is followed by its 'end' (expo-speech-recognition), which closes the take; closing it here let that late 'end' stop the chip's next take.
  useSpeechRecognitionEvent('error', (event) => { if (started.current) setProblem(voiceErrorText(event.error, event.message, lang, t)); });

  const listen = async (language: VoiceLang) => {
    setProblem(null);
    if (Platform.OS === 'web') { setProblem(t('Voice input works in the Android app.')); return; }
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) { setProblem(voiceErrorText('service-not-allowed', undefined, language, t)); return; }
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) { setProblem(voiceErrorText('not-allowed', undefined, language, t)); return; }
    const supportsOnDevice = ExpoSpeechRecognitionModule.supportsOnDeviceRecognition();
    const installed = supportsOnDevice
      ? (await ExpoSpeechRecognitionModule.getSupportedLocales({ androidRecognitionServicePackage: ON_DEVICE_SERVICE }).catch(() => ({ installedLocales: [] as string[] }))).installedLocales
      : [];
    // X during the permission prompt or the locale list: no take starts behind a closed panel.
    if (!shown.current) return;
    // Continuous (no stop at a pause) exists from Android 13 and only on-device: it streams the mic as EXTRA_AUDIO_SOURCE, which the
    // phone's default recognizer (Samsung's, Google's online one) refuses with ERROR_CLIENT (operator 2/11: "Other client side errors").
    const onDevice = onDeviceFor(language, supportsOnDevice, installed);
    ExpoSpeechRecognitionModule.start({ lang: language, interimResults: true, requiresOnDeviceRecognition: onDevice,
      addsPunctuation: true, continuous: onDevice && Number(Platform.Version) >= 33 });
    started.current = true;
    setListening(true);
  };
  const quiet = () => { if (started.current) { started.current = false; aborted.current += 1; ExpoSpeechRecognitionModule.abort(); } setListening(false); };
  const begin = () => {
    const first = voiceLang(null, agentLanguage);
    setLang(first);
    setHeard({ final: '', interim: '' });
    setOpen(true);
    shown.current = true;
    void listen(first);
  };
  const words = [heard.final, heard.interim].filter(Boolean).join(' ').trim();
  const close = (send: boolean) => {
    quiet();
    setOpen(false);
    shown.current = false;
    if (send && words) onSend(words);
  };
  // The chip restarts the take in the other language, keeping the words heard so far.
  const switchLang = () => { const next = otherLang(lang); setLang(next); quiet(); void listen(next); };

  const button = (
    <Pressable accessibilityRole="button" accessibilityLabel={open ? t('Send what you said') : t('Voice input')}
      accessibilityHint={open ? undefined : t('Speak, then tap the microphone again to send')}
      accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={open ? () => close(true) : begin} hitSlop={4}
      style={({ pressed }) => [styles.mic, open && styles.recording, pressed && styles.pressed, disabled && styles.disabled]}>
      <Feather name="mic" size={20} color={open ? '#fff' : colors.text} />
    </Pressable>
  );
  const panel = open ? (
    <View style={styles.float} accessibilityLabel={t('Voice input')}>
      <View style={styles.head}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Voice language: {language}. Tap for {next}', { language: t(LANG_NAME[lang]), next: t(LANG_NAME[otherLang(lang)]) })}
          onPress={switchLang} hitSlop={4} style={({ pressed }) => [styles.lang, pressed && styles.pressed]}>
          <Text style={styles.langText}>{langChip(lang)}</Text>
        </Pressable>
        <Text style={styles.status} accessibilityLiveRegion="polite">{listening ? t('Listening…') : t('Tap the red microphone to send.')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Cancel')} onPress={() => close(false)} hitSlop={8} style={({ pressed }) => [styles.lang, pressed && styles.pressed]}>
          <Feather name="x" size={22} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView style={styles.scroll}>
        <Text style={words ? styles.words : text.muted} accessibilityLiveRegion="polite">{words || t('Speak now. Your words appear here.')}</Text>
      </ScrollView>
      {problem ? <Text style={styles.danger} accessibilityRole="alert">{problem}</Text> : null}
    </View>
  ) : null;
  return { button, panel };
}

const styles = StyleSheet.create({
  mic: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  recording: { backgroundColor: colors.danger },
  // Above the composer, over the last messages; the composer's row (and its red mic) stays free to tap.
  float: { position: 'absolute', left: space.md, right: space.md, bottom: '100%', marginBottom: space.xs, zIndex: 10, elevation: 8,
    backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  status: { flex: 1, color: colors.muted, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  scroll: { maxHeight: 200 },
  words: { color: colors.text, fontSize: 18, lineHeight: 26 },
  danger: { color: colors.danger, fontSize: 15, lineHeight: 21 },
  lang: { minWidth: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  langText: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.45 },
});
