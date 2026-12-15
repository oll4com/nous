import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, View, type GestureResponderEvent, type TextInputInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { TeleportFrame, TeleportInput } from '@/lib/api';
import { messageOf } from '@/lib/busy';
import { ApiError } from '@/lib/http';
import { useT } from '@/lib/i18n';
import { useForeground } from '@/lib/foreground';
import { useSession } from '@/lib/session';
import { backspaceKeys, CAPTCHA_LANES, enterKeys, inputBatch, pollFrames, toPage, typedKeys } from '@/lib/teleport-logic';
import { colors, radius, space } from '@/lib/theme';
import { Button, IconButton } from '@/ui/kit';
import { useOpenLink } from '@/ui/open-link';

type Input = TeleportInput extends infer T ? T extends unknown ? Omit<T, 'leaseId'> : never : never;
type Size = { width: number; height: number };
const fit = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)));
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Teleport (operator 13/11 nous_msg:6d87d2a6, 3bbf77d1): the Space browser pane on the whole phone screen, live, with real touch on the page
 * (tap, scroll, swipe), the phone keyboard typing into the page's fields, back, reload, paste, and the phone's gallery or camera into the page's
 * file field. While it is open the pane is a phone (its viewport, mobile UA and touch); closing gives the desktop its view back. Only changed
 * frames come, each as soon as the last arrived, so a slow link shows fewer frames, never late ones.
 */
export default function TeleportScreen() {
  const t = useT();
  const router = useRouter();
  const { conn, client } = useSession();
  const link = useOpenLink();
  const active = useForeground();
  // full: Take control from the live preview (live box 4/12, nous_msg:26ca27e6): all fps, control taken at once, closing returns to the preview.
  const { id, card, teach, full } = useLocalSearchParams<{ id: string; card?: string; teach?: string; full?: string }>();
  const fromPreview = full === '1';
  const [teaching, setTeaching] = useState(false);
  const [target, setTarget] = useState<{ paneId: string; pageId?: string } | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [frame, setFrame] = useState<TeleportFrame | null>(null);
  const [fps, setFps] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const frames = useRef(0);
  const lease = useRef<string | null>(null);
  const queue = useRef<Array<{ input: Input; at: number }>>([]);
  // Captcha mode (operator 14/11 nous_msg:6345d547): more frame lanes, and every move played with the finger's own timing.
  const [captcha, setCaptcha] = useState(fromPreview);
  const captchaRef = useRef(fromPreview);
  // The finger's clock (uptime) as wall time, set at each touch's start: its gaps stay exact and a button after it falls in line.
  const skew = useRef(0);
  const flushing = useRef(false);
  const typed = useRef('');
  const keyboard = useRef<TextInputInstance>(null);
  const shown = useRef<Size | null>(null);

  // Go now's place: the pane and tab the card names; without a card (or a place) the pane itself and its open tab.
  useEffect(() => {
    if (!conn) return;
    let live = true;
    const fallback = { paneId: id };
    if (!card) { setTarget(fallback); return; }
    void client.needsYouPlace(conn, card).then((result) => {
      const tab = result.place?.target?.startsWith('tab:') ? result.place.target.slice(4) : undefined;
      if (live) setTarget(result.place?.paneId ? { paneId: result.place.paneId, ...(tab ? { pageId: tab } : {}) } : fallback);
    }, () => { if (live) setTarget(fallback); });
    return () => { live = false; };
  }, [conn, client, id, card]);

  const paneId = target?.paneId;
  const dimensions = size ? { width: fit(size.width, 240, 2560), height: fit(size.height, 180, 1600) } : null;
  const width = dimensions?.width;
  const height = dimensions?.height;
  const latest = useRef(dimensions);
  latest.current = dimensions;
  // Frames are asked for once the first open answered (a refused open retries from the frame loop).
  const [asked, setAsked] = useState(false);

  // The page takes the phone's size; the keyboard opening resizes it as a phone's browser does.
  const opened = useRef(false);
  useEffect(() => {
    if (!conn || !paneId || !width || !height) return;
    const first = !opened.current;
    const timer = setTimeout(() => {
      opened.current = true;
      void open({ dimensions: { width, height }, ...(first && target?.pageId ? { pageId: target.pageId } : {}) })
        .then(() => setError(null), (cause) => setError(refused(cause))).finally(() => setAsked(true));
    }, first ? 0 : 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the tab is chosen once, on open.
  }, [conn, client, paneId, width, height]);

  // Take control: the agent waits from the first frame, not from the first touch.
  useEffect(() => {
    if (!fromPreview || !asked || lease.current) return;
    acquire().catch((cause: unknown) => setError(refused(cause)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the first open answered.
  }, [fromPreview, asked]);

  // Teach a task (plan clipboard:lIJvTm_bz0ck Δ8): once the page is open the box records each tap; leaving without Done drops them.
  useEffect(() => {
    if (teach !== '1' || !asked || !conn || !paneId) return;
    let live = true;
    client.teach(conn, paneId, true).then(() => { if (live) setTeaching(true); }, (cause) => { if (live) setError(messageOf(cause, t('The teleport failed.'))); });
    return () => { live = false; void client.teach(conn, paneId, false).catch(() => undefined); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- teaching starts once, when the first open answered.
  }, [teach, asked, conn, paneId]);
  const finishTeach = async () => {
    if (!conn || !paneId) return;
    setBusy(true);
    try {
      const { steps = [] } = await client.teach(conn, paneId, false);
      if (!steps.length) {
        setError(t("No step was recorded yet: tap the page's buttons and fields, then Done."));
        await client.teach(conn, paneId, true);
        return;
      }
      // The steps go to the chat's box, not to Nous: the operator reads them and sends (Nous saves the skill and, if asked, a routine).
      const draft = [t('Learn this task from what I just did in the browser, as a skill. Ask me its name and whether it should run as a routine.'), ...steps.map((step, index) => `${index + 1}. ${step}`)].join('\n');
      setTeaching(false);
      router.navigate({ pathname: '/', params: { draft } });
    } catch (cause) {
      setError(messageOf(cause, t('The teleport failed.')));
    } finally {
      setBusy(false);
    }
  };

  // Go to pane needs no computer (operator 14/11 nous_msg:8596b29a): a browser the idle reaper closed starts again as it was, then teleports.
  const open = async (extra: Parameters<typeof client.teleport>[3]) => {
    if (!conn || !paneId) throw new Error(t('Not signed in.'));
    try {
      return await client.teleport(conn, paneId, true, extra);
    } catch (cause) {
      if (!(cause instanceof ApiError && cause.status === 404)) throw cause;
      // A SpaceApp from before the phone could start a browser refuses the start: the closed browser is what to tell him.
      await client.startBrowser(conn, paneId).catch((start: unknown) => { throw start instanceof ApiError && start.code === 'MOBILE_SCOPE_DENIED' ? cause : start; });
      return await client.teleport(conn, paneId, true, extra);
    }
  };

  // What a refused open or touch tells him; the screen stays here either way (a failed Go never moves him elsewhere).
  const refused = (cause: unknown) => !(cause instanceof ApiError) ? messageOf(cause, t('The teleport failed.'))
    : cause.code === 'BROWSER_CONTROL_HELD' ? t('An agent is using this browser now. Touch works again when it lets go.')
      : cause.status === 404 ? t('This browser is closed and could not start from the phone. Open its pane in Space once.')
        : messageOf(cause, t('The teleport failed.'));

  // Frames: two long polls out at once (pollFrames, CAPTCHA_LANES in Captcha mode), each asking only for what is newer than the last shown.
  useEffect(() => {
    if (!conn || !paneId || !asked || !active) return;
    let live = true;
    // The teleport ended while away (30 s without a look) or its open was refused: open it again, as it is now, once for both polls.
    let reopening: Promise<void> | null = null;
    const reopen = () => reopening ??= open(latest.current ? { dimensions: latest.current } : {})
      .then(() => setError(null), (again: unknown) => { setError(refused(again)); return sleep(5000); })
      .finally(() => { reopening = null; });
    void pollFrames(async (after) => {
      try {
        return (await client.teleportFrame(conn, paneId, after)).frame;
      } catch (cause) {
        if (!live) return null;
        if (cause instanceof ApiError && cause.status === 409) { await reopen(); return 'restart'; }
        await sleep(1000);
        return null;
      }
    }, (next) => { frames.current += 1; setFrame(next); }, () => live, { lanes: captcha ? CAPTCHA_LANES : 2 });
    const count = setInterval(() => { setFps(frames.current); frames.current = 0; }, 1000);
    return () => { live = false; clearInterval(count); };
  }, [conn, client, paneId, asked, active, captcha]);

  // His control of the browser, shared with the desktop dock's; the heartbeat keeps it while he is here, an idle minute lets it go.
  useEffect(() => {
    if (!conn || !paneId || !active) return;
    const beat = setInterval(() => {
      const leaseId = lease.current;
      if (leaseId) void client.browserControl(conn, paneId, 'heartbeat', { leaseId, ttlSeconds: 60, present: true })
        .then((result) => { if (result.lease.status !== 'ACTIVE') lease.current = null; }, () => { lease.current = null; });
    }, 15_000);
    return () => {
      clearInterval(beat);
      const leaseId = lease.current;
      lease.current = null;
      // Off first so the pane is a desktop again, then the control goes back; from the preview the teleport stays on for it.
      const release = () => { if (leaseId) void client.browserControl(conn, paneId, 'release', { leaseId }).catch(() => undefined); };
      if (fromPreview) release(); else void client.teleport(conn, paneId, false).catch(() => undefined).finally(release);
    };
  }, [conn, client, paneId, active]);

  const acquire = async () => {
    if (!conn || !paneId) throw new Error(t('Not signed in.'));
    const result = await client.browserControl(conn, paneId, 'acquire', { holderType: 'OPERATOR', holderId: 'nous-app', reason: 'Teleport from the Nous app', ttlSeconds: 60 });
    lease.current = result.lease.leaseId;
    return result.lease.leaseId;
  };

  // In order, one request at a time; what waits behind a slow request goes together, its stale moves dropped (kept and timed in Captcha mode).
  const flush = async () => {
    if (flushing.current || !conn || !paneId) return;
    flushing.current = true;
    try {
      while (queue.current.length) {
        const { inputs, at } = inputBatch(queue.current.splice(0), captchaRef.current);
        const post = async (leaseId: string) => client.teleportInput(conn, paneId, inputs.map((input) => ({ ...input, leaseId }) as TeleportInput), at);
        let answer: Awaited<ReturnType<typeof post>>;
        try {
          answer = await post(lease.current ?? await acquire());
        } catch {
          // An idle minute let the control go: take it again once.
          lease.current = null;
          answer = await post(await acquire());
        }
        // A tap's answer says whether it left a text field focused: the keyboard follows, like a phone browser (nous_msg:115184c7).
        if (answer.editable === true) openKeyboard();
        else if (answer.editable === false) keyboard.current?.blur();
      }
      setError(null);
    } catch (cause) {
      queue.current = [];
      setError(refused(cause));
    } finally {
      flushing.current = false;
    }
  };
  // Blur first: focus on an input that already has it would not bring a dismissed keyboard back; a keyboard already up stays as it is.
  const openKeyboard = () => {
    if (keyboard.current?.isFocused() && Keyboard.isVisible()) return;
    keyboard.current?.blur(); setTimeout(() => keyboard.current?.focus(), 50);
  };
  const send = (inputs: Input[], at = Date.now()) => { queue.current.push(...inputs.map((input) => ({ input, at }))); void flush(); };

  const touch = (eventType: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel') => (event: GestureResponderEvent) => {
    const area = shown.current;
    if (!area) return;
    const page = frame ? { width: frame.width, height: frame.height } : area;
    if (eventType === 'touchStart') { typed.current = ''; keyboard.current?.clear(); skew.current = Date.now() - event.nativeEvent.timestamp; }
    // shortcut: a second finger joins as a move of two points (no pinch start of its own); pinch zoom is rare on mobile sites, add onResponderStart if needed.
    send([{ type: 'TOUCH', eventType, touchPoints: event.nativeEvent.touches.map((point) => ({ ...toPage(point.locationX, point.locationY, area, page), id: Number(point.identifier) })) }],
      event.nativeEvent.timestamp + skew.current);
  };

  const onType = (next: string) => { send(typedKeys(typed.current, next)); typed.current = next; };

  const upload = async (from: 'gallery' | 'camera') => {
    if (!conn || !paneId) return;
    const allowed = from === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : { granted: true };
    if (!allowed.granted) { setError(t('Android did not allow the camera. Turn it on for Nous in Android settings.')); return; }
    const picked = from === 'camera'
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85, exif: false })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.85, exif: false });
    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return;
    setBusy(true);
    try {
      const name = asset.fileName ?? `Photo_${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.jpg`;
      const { attachments } = await client.upload(conn, { uri: asset.uri, name, mimeType: asset.mimeType ?? 'image/jpeg', ...(asset.file ? { file: asset.file } : {}) });
      const result = await client.teleportUpload(conn, paneId, attachments[0]!.id);
      setError(result.uploaded ? null : t('This page has no file field to take it. Tap its upload button first, then send the photo.'));
    } catch (cause) {
      setError(messageOf(cause, t('The teleport failed.')));
    } finally {
      setBusy(false);
    }
  };

  // A page's "continue on phone" step, or any page he would rather have here: the open tab's address in the phone's own browser.
  const openOnPhone = async () => {
    if (!conn || !paneId) return;
    try {
      const { pages } = await client.browserPages(conn, paneId);
      const url = pages.find((page) => page.isActive)?.url;
      if (url) void link.open(url); else setError(t('This tab has no address to open.'));
    } catch (cause) {
      setError(messageOf(cause, t('The teleport failed.')));
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.bar}>
        <IconButton label={t(fromPreview ? 'Give control back' : 'Close teleport')} icon="x" onPress={() => (router.canGoBack() ? router.back() : router.navigate('/inbox'))} />
        <IconButton label={t('Back')} icon="arrow-left" onPress={() => send([{ type: 'NAVIGATION', action: 'BACK' }])} />
        <IconButton label={t('Reload')} icon="rotate-cw" onPress={() => send([{ type: 'NAVIGATION', action: 'RELOAD' }])} />
        <IconButton label={t('Keyboard')} icon="type" onPress={openKeyboard} />
        <IconButton label={t('Photo from the gallery')} icon="image" onPress={() => void upload('gallery')} busy={busy} />
        <IconButton label={t('Take a photo')} icon="camera" onPress={() => void upload('camera')} busy={busy} />
        <IconButton label={t('Open on the phone')} icon="smartphone" onPress={() => void openOnPhone()} />
        <View style={styles.flex} />
        {/* The frame rate is the Captcha mode switch: the bar has no room for one more button on a 360 dp phone. */}
        <Pressable accessibilityRole="switch" accessibilityLabel={t('Captcha mode')} accessibilityState={{ checked: captcha }}
          accessibilityHint={t('{fps} frames per second', { fps: String(fps) })} hitSlop={4}
          onPress={() => { captchaRef.current = !captcha; setCaptcha(!captcha); }} style={[styles.captcha, captcha && styles.captchaOn]}>
          <Feather name="shield" size={14} color={captcha ? colors.bg : colors.muted} />
          <Text style={[styles.fps, captcha && { color: colors.bg }]}>{fps} fps</Text>
        </Pressable>
      </View>
      {teach === '1' ? (
        <View style={styles.teach}>
          <Text style={styles.teachText}>{t('Teaching: do the task once. Each tap is a step; what you type is never recorded.')}</Text>
          <Button label={t('Done')} icon="check" tone="primary" disabled={!teaching} busy={busy} onPress={() => void finishTeach()} />
        </View>
      ) : null}
      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
      <View style={styles.page} onLayout={(event) => { const { width: w, height: h } = event.nativeEvent.layout; shown.current = { width: w, height: h }; setSize({ width: w, height: h }); }}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false}
        onResponderGrant={touch('touchStart')} onResponderMove={touch('touchMove')} onResponderRelease={touch('touchEnd')} onResponderTerminate={touch('touchCancel')}
        accessibilityLabel={t('The browser page')}>
        {frame ? <Image source={{ uri: `data:${frame.mimeType};base64,${frame.data}` }} style={StyleSheet.absoluteFill} contentFit="fill" transition={0} cachePolicy="none" pointerEvents="none" />
          : <ActivityIndicator color={colors.accent} style={styles.wait} />}
      </View>
      {/* The phone keyboard's way into the page: what it types here goes to the focused field there (a paste from its clipboard goes whole). */}
      <TextInput ref={keyboard} style={styles.keys} autoCorrect={false} autoComplete="off" importantForAutofill="no" submitBehavior="submit"
        onChangeText={onType} onSubmitEditing={() => { send(enterKeys()); typed.current = ''; keyboard.current?.clear(); }}
        onKeyPress={(event) => { if (event.nativeEvent.key === 'Backspace' && !typed.current) send(backspaceKeys()); }} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, paddingVertical: space.xs },
  flex: { flex: 1 },
  captcha: { minWidth: 44, height: 44, paddingHorizontal: space.xs, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  captchaOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  fps: { color: colors.muted, fontSize: 11 },
  teach: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingBottom: space.xs },
  teachText: { flex: 1, color: colors.text, fontSize: 13 },
  error: { color: colors.danger, paddingHorizontal: space.md, paddingBottom: space.xs },
  page: { flex: 1, backgroundColor: '#fff', overflow: 'hidden' },
  wait: { flex: 1 },
  keys: { position: 'absolute', left: -1000, width: 10, height: 10, opacity: 0 },
});
