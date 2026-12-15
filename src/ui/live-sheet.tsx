import Feather from '@expo/vector-icons/Feather';
import { useKeepAwake } from 'expo-keep-awake';
import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { NOUS_LIVE_DEVICE, type NousLiveVoiceChoice, type NousLiveVoiceOptions } from '@space/contracts/nous-live';
import { createContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { bestVoice, handoffAnswer, liveStep, micOpen, sentences, type LiveEvent, type LiveState } from '@/lib/live-logic';
import { startRealtime } from '@/lib/live-realtime';
import { changes } from '@/lib/outbox';
import { useNous } from '@/lib/nous-store';
import { secure } from '@/lib/secure';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { onDeviceFor, voiceErrorText, voiceLang, type VoiceLang } from '@/lib/voice-logic';
import { useWide } from '@/lib/wide';
import { DecisionCard } from '@/ui/decision-card';
import { LiveVoicePicker } from '@/ui/live-voice-picker';
import { LANG_KEY } from '@/ui/mic-button';
import { NousLiveAudio } from '../../modules/nous-live-audio';

const ON_DEVICE_SERVICE = 'com.google.android.as';
const STATUS: Record<LiveState, string> = {
  idle: 'Live is off', permission: 'Allow the microphone', connecting: 'Connecting…', listening: 'Listening', thinking: 'Thinking…', speaking: 'Speaking: tap to talk',
  working: 'Nous is working on it', paused: 'Paused', error: 'Live stopped',
};
// The demo's picker (the emulator proof has no server): a free realtime voice, the device voice and a provider with no room, selectable with its reason.
const DEMO_VOICES: NousLiveVoiceOptions = { choice: { provider: 'google', model: 'gemini-live-2.5-flash-preview', voice: 'Puck', language: 'auto' }, providers: [
  { id: NOUS_LIVE_DEVICE, label: 'Device voice (free)', ready: true, state: "The phone's own speech recognition and voice.", free: true, models: [], voices: [], defaultModel: null, defaultVoice: null },
  { id: 'google', label: 'Google Gemini Live', ready: true, state: 'Gemini free tier through Space Gateway (daily caps).', free: true,
    models: [{ id: 'gemini-live-2.5-flash-preview', label: 'Gemini Live 2.5 Flash' }], voices: [{ id: 'Puck', label: 'Puck' }, { id: 'Kore', label: 'Kore' }], defaultModel: 'gemini-live-2.5-flash-preview', defaultVoice: 'Puck' },
  { id: 'openai', label: 'OpenAI Realtime', ready: false, state: 'No balance on the OpenAI account. Picked, Live starts the next voice with room.', free: false,
    models: [{ id: 'gpt-realtime', label: 'GPT Realtime' }], voices: [{ id: 'marin', label: 'Marin' }], defaultModel: 'gpt-realtime', defaultVoice: 'marin' },
] };
type Exchange = { heard: string; said: string };

/**
 * Nous Live (plan clipboard:f5TgJ4IIJF1m): talk with Nous hands-free. With a realtime voice chosen (Settings › Live voice or the sheet's
 * picker, nous_msg:7f739948) the provider hears and speaks, the operator can talk over it, and its tools run through SpaceApp; with the
 * device voice the phone hears and speaks and each turn is one short call to SpaceApp's free pools. Either way real work goes to Nous
 * and both lines land in the conversation. Full screen on a phone, a side panel on a tablet. Nothing retries by itself: an error or the
 * app going to the background waits for the operator's tap.
 * shortcut: the device voice has no barge-in by voice (expo-speech has none), no foreground service (approval 5 not given).
 */
/** Opens the Live sheet, which the views layout draws over the header and tabs. */
export const LiveOpen = createContext<() => void>(() => undefined);

export function LiveSheet({ onClose, demo }: { onClose(): void; demo?: LiveState }) {
  useKeepAwake();
  const t = useT();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const { conn, client } = useSession();
  const { messages, decisions, queue, refresh, queueWrite } = useNous();
  const [state, setState] = useState<LiveState>(demo ?? 'idle');
  const stateRef = useRef(state);
  // The demo's mock transcript (the emulator's microphone is not reliable).
  const [heard, setHeard] = useState(demo ? 'What is happening in the rooms?' : '');
  const [said, setSaid] = useState(demo && demo !== 'listening' ? 'Two panes are working and one waits for you.' : '');
  const [failure, setFailure] = useState<string | null>(null);
  // The last turn no pool could answer, for "Send to Nous".
  const [unanswered, setUnanswered] = useState<string | null>(null);
  const [signIds, setSignIds] = useState<string[]>([]);
  const [lang, setLang] = useState<VoiceLang>(() => voiceLang(null, Intl.DateTimeFormat().resolvedOptions().locale || 'en-US'));
  const session = useRef<{ id: string; silenceCloseMs: number; lastHeard: number } | null>(null);
  const own = useRef(false);
  const words = useRef('');
  const handoff = useRef<string | null>(null);
  // The device voice's exchange on screen; it joins the list above when the next one starts.
  const shown = useRef<Exchange | null>(null);
  const keep = (next: Exchange | null) => { const last = shown.current; if (last) setTurns((list) => [...list, last]); shown.current = next; };
  const [voices, setVoices] = useState<NousLiveVoiceOptions | null>(demo ? DEMO_VOICES : null);
  const [picking, setPicking] = useState(!!demo);
  // Set when the realtime voice could not start: the sheet says why and talks with the device voice this time.
  const [notice, setNotice] = useState<string | null>(null);
  const [turns, setTurns] = useState<Exchange[]>(demo && demo !== 'listening' ? [{ heard: 'Is the deploy done?', said: 'Yes, dev took it at 11:42 and its checks passed.' }] : []);
  const realtime = useRef<ReturnType<typeof startRealtime> | null>(null);
  const deviceVoice = useRef<string | undefined>(undefined);
  const ring = useRef(new Animated.Value(1)).current;
  const calm = useRef(false);
  const pulse = (level: number) => { if (!calm.current) Animated.timing(ring, { toValue: 1 + Math.min(0.5, level), duration: 120, useNativeDriver: true }).start(); };

  const step = (event: LiveEvent) => {
    const next = liveStep(stateRef.current, event);
    stateRef.current = next;
    setState(next);
    return next;
  };
  useEffect(() => { if (!demo) AccessibilityInfo.announceForAccessibility(t(STATUS[state])); }, [state]);
  useEffect(() => { void secure.get(LANG_KEY).then((saved) => setLang((current) => voiceLang(saved, current)), () => {}); }, []);
  useEffect(() => { void AccessibilityInfo.isReduceMotionEnabled().then((on) => { calm.current = on; }, () => undefined); }, []);
  useEffect(() => { void Speech.getAvailableVoicesAsync().then((list) => { deviceVoice.current = bestVoice(list, lang); }, () => undefined); }, [lang]);
  useEffect(() => { if (!micOpen(state)) pulse(0); }, [state]);

  const quiet = () => {
    realtime.current?.stop();
    realtime.current = null;
    Speech.stop();
    if (own.current) ExpoSpeechRecognitionModule.abort();
    own.current = false;
  };
  const fail = (message: string) => { quiet(); setFailure(message); step('fail'); };
  const close = () => { quiet(); step('close'); onClose(); };

  const expired = () => !!session.current && Date.now() - session.current.lastHeard > session.current.silenceCloseMs;
  const listen = async () => {
    if (stateRef.current !== 'listening' || own.current) return;
    // The server ends a session after this much silence; the sheet closes with it instead of keeping the mic open.
    if (expired()) { close(); return; }
    const installed = ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()
      ? (await ExpoSpeechRecognitionModule.getSupportedLocales({ androidRecognitionServicePackage: ON_DEVICE_SERVICE }).catch(() => ({ installedLocales: [] as string[] }))).installedLocales
      : [];
    if (stateRef.current !== 'listening') return;
    words.current = '';
    setHeard('');
    own.current = true;
    ExpoSpeechRecognitionModule.start({ lang, interimResults: true, addsPunctuation: true, volumeChangeEventOptions: { enabled: true, intervalMillis: 150 },
      requiresOnDeviceRecognition: onDeviceFor(lang, ExpoSpeechRecognitionModule.supportsOnDeviceRecognition(), installed) });
  };

  const speak = (text: string, then: LiveEvent | null) => {
    setSaid(text);
    const parts = sentences(text);
    if (!parts.length) { if (then) { step(then); void listen(); } return; }
    parts.forEach((part, index) => Speech.speak(part, {
      language: lang, voice: deviceVoice.current,
      onDone: index === parts.length - 1 && then ? () => { if (step(then) === 'listening') void listen(); } : undefined,
    }));
  };

  const open = async () => {
    if (Platform.OS === 'web' || !conn) { fail(t('Voice input works in the Android app.')); return; }
    setFailure(null);
    step('open');
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) { fail(voiceErrorText('service-not-allowed', undefined, lang, t)!); return; }
    if (!(await ExpoSpeechRecognitionModule.requestPermissionsAsync()).granted) { fail(voiceErrorText('not-allowed', undefined, lang, t)!); return; }
    // The prompt's answer can come before the app is back in front; the mic opens only once it is.
    if (AppState.currentState !== 'active') await new Promise<void>((done) => { const back = AppState.addEventListener('change', (app) => { if (app === 'active') { back.remove(); done(); } }); });
    if (step('granted') !== 'connecting') return;
    const options = await client.liveVoice(conn).catch(() => null);
    if (options) setVoices(options);
    if (options && options.choice.provider !== NOUS_LIVE_DEVICE) {
      if (!NousLiveAudio) setNotice(t('This app version speaks only with the device voice; the realtime voice comes with the next update.'));
      else if (await openRealtime(options.providers)) return;
    }
    try {
      const started = await client.liveStart(conn);
      session.current = { id: started.sessionId, silenceCloseMs: started.silenceCloseMs, lastHeard: Date.now() };
      if (step('opened') === 'listening') void listen();
    } catch (err) { fail(messageOf(err, t('Live could not start.'))); }
  };
  useEffect(() => { if (!demo) void open(); return quiet; }, []);
  useEffect(() => { const back = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; }); return () => back.remove(); });

  /** The realtime voice; false when it could not start (the notice says why) and the device voice takes over. */
  const openRealtime = async (providers: NousLiveVoiceOptions['providers']) => {
    try {
      const started = await client.liveRealtime(conn!);
      if (stateRef.current !== 'connecting') return true;
      session.current = { id: started.sessionId, silenceCloseMs: started.silenceCloseMs, lastHeard: Date.now() };
      let ready = false;
      return await new Promise<boolean>((settled) => {
        realtime.current = startRealtime(started, conn!, client, {
          ready: () => { ready = true; setNotice(started.fallback ? t('{from} could not start ({reason}); talking with {voice}.', { ...started.fallback, voice: providers.find((entry) => entry.id === started.provider)?.label ?? started.provider }) : null); settled(true); step('opened'); },
          level: (level) => pulse(Math.min(1, level * 8)),
          heard: (text) => { setHeard(text); if (stateRef.current === 'listening') step('heard'); },
          speaking: () => { if (stateRef.current === 'listening') step('heard'); if (stateRef.current === 'thinking') step('answered'); },
          said: setSaid,
          listening: () => { if (stateRef.current === 'thinking') step('answered'); if (stateRef.current === 'speaking') step('spoken'); },
          exchange: (h, s) => { setTurns((list) => [...list, { heard: h, said: s }]); setHeard(''); setSaid(''); },
          handoff: (id) => { handoff.current = id; if (stateRef.current === 'thinking' || stateRef.current === 'speaking') step('handedOff'); },
          sign: setSignIds,
          fail: (reason) => {
            realtime.current = null;
            if (!ready) { setNotice(t('The realtime voice could not start ({reason}); talking with the device voice.', { reason })); settled(false); }
            else { setFailure(reason); step('fail'); }
          },
          silent: () => close(),
        });
      });
    } catch (err) {
      setNotice(t('The realtime voice could not start ({reason}); talking with the device voice.', { reason: messageOf(err, t('Live could not start.')) }));
      return false;
    }
  };

  /** A new choice in the sheet's picker: saved at once (the next session reads it) and the session starts again with it. */
  const choose = async (liveVoice: NousLiveVoiceChoice) => {
    setVoices((current) => current && { ...current, choice: liveVoice });
    if (demo || !conn) return;
    await client.updateSettings(conn, { liveVoice }).catch(() => queueWrite(changes.nousSettings({ liveVoice })));
    quiet();
    step('close');
    void open();
  };

  const turn = async (text: string) => {
    const live = session.current;
    if (!live || !conn) return;
    live.lastHeard = Date.now();
    keep(null);
    step('heard');
    try {
      const result = await client.liveTurn(conn, live.id, text, `live:${live.id}:${live.lastHeard}`);
      // Closed or sent to the background meanwhile: the lines are in the conversation, nothing is spoken.
      if (stateRef.current !== 'thinking') return;
      setUnanswered(result.pool ? null : text);
      setSignIds(result.needsSignature);
      void refresh().catch(() => undefined);
      shown.current = { heard: text, said: result.text };
      if (result.handoff) { handoff.current = result.handoff.messageId; step('handedOff'); speak(result.text, null); }
      else { step('answered'); speak(result.text, 'spoken'); }
    } catch (err) { fail(messageOf(err, t('Live could not reach SpaceApp.'))); }
  };

  // Nous's answer to the handed-off work is read aloud when it comes.
  useEffect(() => {
    if (!handoff.current || stateRef.current !== 'working') return;
    const answer = handoffAnswer(messages ?? [], handoff.current);
    if (!answer) return;
    handoff.current = null;
    step('answered');
    if (realtime.current) realtime.current.relay(answer.content);
    else { keep({ heard: '', said: answer.content }); setHeard(''); speak(answer.content, 'spoken'); }
  }, [messages]);

  useSpeechRecognitionEvent('result', (event) => {
    if (!own.current) return;
    const transcript = event.results[0]?.transcript ?? '';
    if (event.isFinal) words.current = [words.current, transcript.trim()].filter(Boolean).join(' ');
    setHeard(event.isFinal ? words.current : [words.current, transcript.trim()].filter(Boolean).join(' '));
  });
  useSpeechRecognitionEvent('end', () => {
    if (!own.current) return;
    own.current = false;
    const text = words.current.trim();
    if (text) void turn(text);
    // Silence: listen again within the session's silence bound (listen() closes past it).
    else void listen();
  });
  useSpeechRecognitionEvent('volumechange', (event) => { if (own.current) pulse(Math.max(0, event.value) / 20); });
  useSpeechRecognitionEvent('error', (event) => {
    if (!own.current) return;
    const message = voiceErrorText(event.error, event.message, lang, t);
    if (message) fail(message);
  });

  // In the background the mic and the voice stop; the operator's tap resumes.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (app) => {
      if (app !== 'background') return;
      if (realtime.current) realtime.current.mute(true); else quiet();
      step('background');
    });
    return () => subscription.remove();
  }, []);

  const tap = () => {
    const call = realtime.current;
    if (call) {
      if (state === 'speaking' || state === 'working') { call.hush(); step('tap'); }
      else if (state === 'paused') { call.mute(false); step('resume'); }
      else if (state === 'listening') { call.mute(true); step('mute'); }
      return;
    }
    if (state === 'speaking' || state === 'working') { Speech.stop(); if (step('tap') === 'listening') void listen(); }
    // A resume past the silence bound starts a new session (the server closed the old one).
    else if (state === 'paused') { if (expired()) { step('close'); void open(); } else if (step('resume') === 'listening') void listen(); }
    else if (state === 'listening') { quiet(); step('mute'); }
    else if (state === 'error' || state === 'idle') void open();
  };
  const sendToNous = () => {
    if (!unanswered) return;
    queue(unanswered, []);
    setUnanswered(null);
  };
  const toSign = decisions.filter((decision) => signIds.includes(decision.id));
  const actions: Partial<Record<LiveState, string>> = { listening: t('Pause'), paused: t('Resume'), speaking: t('Tap to talk'), working: t('Tap to talk'), error: t('Again'), idle: t('Again') };
  const main = actions[state] ?? t(STATUS[state]);
  const busy: LiveState[] = ['permission', 'connecting', 'thinking'];
  const provider = voices?.providers.find((entry) => entry.id === voices.choice.provider);
  const voiceName = !provider ? t('Voice') : provider.id === NOUS_LIVE_DEVICE ? t('Device voice (free)')
    : [provider.label, voices?.choice.voice ?? provider.defaultVoice].filter(Boolean).join(' · ');
  const icon = state === 'listening' || state === 'permission' ? 'mic' : state === 'paused' ? 'mic-off' : state === 'error' || state === 'idle' ? 'refresh-cw' : 'message-circle';

  const body = (
    // The root insets, as the header uses: the native SafeAreaView sometimes padded nothing on mount (VM222 5/12, under the status bar).
    <View style={[styles.sheet, wide && styles.panel, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>{t('Nous Live')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Voice: {name}', { name: voiceName })} accessibilityState={{ expanded: picking }}
          onPress={() => setPicking((open) => !open)} style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
          <Feather name="sliders" size={14} color={colors.accent} /><Text style={styles.chipText} numberOfLines={1}>{voiceName}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('End Live')} onPress={close} hitSlop={4} style={({ pressed }) => [styles.small, pressed && styles.pressed]}>
          <Feather name="x" size={22} color={colors.text} />
        </Pressable>
      </View>
      {picking ? (
        <View style={styles.picker}>
          {voices ? <LiveVoicePicker providers={voices.providers} choice={voices.choice} onChange={(next) => void choose(next)} />
            : <Text style={styles.hint}>{t('Reading the voices…')}</Text>}
        </View>
      ) : null}
      <ScrollView contentContainerStyle={styles.content}>
        {notice ? <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text> : null}
        {turns.map((turn, index) => (
          <View key={index} style={styles.turn}>
            {turn.heard ? <Text style={styles.pastHeard} selectable>{turn.heard}</Text> : null}
            {turn.said ? <Text style={styles.pastSaid} selectable>{turn.said}</Text> : null}
          </View>
        ))}
        <Text accessibilityLiveRegion="polite" style={[styles.status, state === 'error' && { color: colors.danger }]}>{failure && state === 'error' ? failure : t(STATUS[state])}</Text>
        {heard ? <Text style={styles.heard} selectable>{heard}</Text> : null}
        {said ? <Text style={styles.said} selectable>{said}</Text> : null}
        {unanswered ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Send to Nous')} onPress={sendToNous} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <Feather name="send" size={18} color={colors.bg} /><Text style={styles.actionText}>{t('Send to Nous')}</Text>
          </Pressable>
        ) : null}
        {toSign.map((decision) => <DecisionCard key={decision.id} decision={decision} inline />)}
      </ScrollView>
      <View style={styles.foot}>
        <Animated.View pointerEvents="none" style={[styles.ring, state === 'listening' && styles.ringOn, { transform: [{ scale: ring }] }]} />
        <Pressable accessibilityRole="button" accessibilityLabel={main} accessibilityState={{ busy: busy.includes(state) }}
          disabled={busy.includes(state)} onPress={tap}
          style={({ pressed }) => [styles.big, state === 'listening' && styles.bigOn, pressed && styles.pressed]}>
          <Feather name={icon} size={30} color={state === 'listening' ? colors.bg : colors.text} />
        </Pressable>
        <Text style={styles.hint}>{main}</Text>
      </View>
    </View>
  );
  return (
    // An overlay in the app's own window, not an RN Modal: the Modal's window sometimes opened under the status bar (VM222 5/12, decision 72838 A).
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      {wide ? <View style={styles.backdrop}>{body}</View> : body}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.bg },
  backdrop: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  panel: { flex: 0, width: 420, borderLeftWidth: 1, borderLeftColor: colors.border },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: space.sm },
  title: { color: colors.text, fontSize: 20, fontWeight: '700' },
  chip: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 36, marginHorizontal: space.sm, paddingHorizontal: space.md,
    borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised },
  chipText: { flexShrink: 1, color: colors.text, fontSize: 13, fontWeight: '600' },
  picker: { marginHorizontal: space.lg, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  notice: { color: colors.muted, fontSize: 14 },
  turn: { gap: space.xs, opacity: 0.7 },
  pastHeard: { color: colors.muted, fontSize: 15, alignSelf: 'flex-end', textAlign: 'right' },
  pastSaid: { color: colors.text, fontSize: 16, lineHeight: 22 },
  ring: { position: 'absolute', top: space.xl, width: 80, height: 80, borderRadius: 40, borderWidth: 2, borderColor: colors.border },
  ringOn: { borderColor: colors.accent },
  content: { padding: space.lg, gap: space.lg },
  status: { color: colors.accent, fontSize: 16, fontWeight: '600' },
  heard: { color: colors.muted, fontSize: 18, alignSelf: 'flex-end', textAlign: 'right' },
  said: { color: colors.text, fontSize: 22, lineHeight: 30 },
  action: { flexDirection: 'row', alignItems: 'center', gap: space.sm, alignSelf: 'flex-start', minHeight: 48, paddingHorizontal: space.lg, borderRadius: radius.lg, backgroundColor: colors.accent },
  actionText: { color: colors.bg, fontSize: 16, fontWeight: '600' },
  foot: { alignItems: 'center', gap: space.sm, padding: space.xl },
  big: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.border },
  bigOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  small: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  hint: { color: colors.muted, fontSize: 14 },
  pressed: { opacity: 0.75 },
});
