// Voice input's language and recognizer choice, apart from the screen so voice-logic.check.ts runs it in Node (operator 31/10
// 13:17 BKK: Greek and English, the phone's free recognizer, never a paid key or tokens). No imports.

// The chip's order (operator 30/11 nous_msg:e8057525: Thai too); the take starts in the agents' language and the chip walks the rest.
const LANGS = ['el-GR', 'en-US', 'th-TH'] as const;
export type VoiceLang = (typeof LANGS)[number];

/** The language the operator picked last, else the locale's (or agents' language code) Greek or Thai, else English. */
export function voiceLang(saved: string | null, locale: string): VoiceLang {
  if (LANGS.includes(saved as VoiceLang)) return saved as VoiceLang;
  const code = locale.toLowerCase().slice(0, 2);
  return LANGS.find((lang) => lang.slice(0, 2) === code) ?? 'en-US';
}

export const otherLang = (lang: VoiceLang): VoiceLang => LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length]!;

/** The chip's two letters: EL, EN, TH. */
export const langChip = (lang: VoiceLang) => lang.slice(0, 2).toUpperCase();

/**
 * On the phone itself when it has that language's offline pack; otherwise the phone's own recognizer (Google's on most phones),
 * which is free too and needs no Space key. Before, voice input failed outright without the pack.
 */
export function onDeviceFor(lang: VoiceLang, supportsOnDevice: boolean, installedLocales: readonly string[]): boolean {
  if (!supportsOnDevice) return false;
  const want = lang.toLowerCase();
  return installedLocales.some((locale) => {
    const tag = locale.replace('_', '-').toLowerCase();
    return tag === want || tag === want.slice(0, 2);
  });
}

export const LANG_NAME: Record<VoiceLang, string> = { 'el-GR': 'Greek', 'en-US': 'English', 'th-TH': 'Thai' };

type Translate = (text: string, vars?: Record<string, string | number>) => string;
const fill: Translate = (text, vars) => text.replace(/\{(\w+)\}/g, (slot, key: string) => String(vars?.[key] ?? slot));

/** The recognizer's error codes as one line for the composer, in the app's language with `t` (i18n.ts); null for the ones that only end a take. */
export function voiceErrorText(error: string, message: string | undefined, lang: VoiceLang, t: Translate = fill): string | null {
  if (error === 'no-speech' || error === 'aborted') return null;
  const language = t(LANG_NAME[lang]);
  if (error === 'language-not-supported') return t("This phone's speech recognition has no {language}. Tap {chip} to switch language.", { language, chip: langChip(lang) });
  if (error === 'network') return t('Voice input needs the internet for {language}, or its offline pack (Android settings › speech recognition › offline languages).', { language });
  if (error === 'not-allowed') return t('Nous needs the microphone permission for voice input.');
  if (error === 'service-not-allowed') return t("This phone has no speech recognition service enabled. Turn on Speech Recognition by Google in Android's settings.");
  return t('Voice input failed: {message}.', { message: message || error });
}
