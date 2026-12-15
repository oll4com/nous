import { Image, type ImageSource } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, PixelRatio, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type HostInstance, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { attempt, messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { useMediaLoad } from '@/lib/media-source';
import {
  clamp, commit, filterOf, frameRatio, historyOf, layoutOf, LOOKS, NO_EDIT, redo, saveSize, turn, undo, versionName,
  type Aspect, type History, type Look, type MediaPhoto, type PhotoEdit, type PhotoText, type TextFont,
} from '@/lib/photo-edit-logic';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { Chips } from '@/ui/chips';
import { Button, IconButton, MediaFailed, text } from '@/ui/kit';

type Tool = 'crop' | 'adjust' | 'looks' | 'text';
const TEXT_COLORS = ['#ffffff', '#111111', '#ffd60a', '#ff453a', '#61d2c3', '#0a84ff', '#ff6ad5'];
const FONT_FAMILY: Record<TextFont, string | undefined> = Platform.OS === 'android'
  ? { sans: 'sans-serif', serif: 'serif', mono: 'monospace', condensed: 'sans-serif-condensed', hand: 'cursive' }
  : { sans: undefined, serif: 'serif', mono: 'monospace', condensed: 'Arial Narrow', hand: 'cursive' };

/**
 * Media's photo editor (plan clipboard:JES79C3K6kk7): crop with aspect, pinch and drag, turn, mirror, light/contrast/colour, looks, and
 * texts (font, size, colour, box, drag), with undo/redo. Save draws the same recipe at the crop's own pixels off screen, captures it and
 * keeps it in Media as a new version of this photo.
 */
export function PhotoEditor({ photo, onClose, onSaved }: { photo: MediaPhoto; onClose(): void; onSaved(item: MediaPhoto): void }) {
  const t = useT();
  const { conn, client } = useSession();
  const { media: source, failed: unread, retry } = useMediaLoad(conn ? client.attachmentSource(conn, photo.id) : null);
  const [loaded, setLoaded] = useState<{ width: number; height: number } | null>(photo.width && photo.height ? { width: photo.width, height: photo.height } : null);
  // Without its size in the library, the photo's own size comes from loading it (a 1×1 probe view reported its own 2 px in the lab).
  useEffect(() => {
    if (loaded || !source) return;
    let stopped = false;
    void Image.loadAsync(source).then((image) => { if (!stopped) setLoaded({ width: image.width, height: image.height }); image.release(); }, () => undefined);
    return () => { stopped = true; };
  }, [loaded, source]);
  const [history, setHistory] = useState<History>(historyOf(NO_EDIT));
  const [tool, setTool] = useState<Tool>('crop');
  // A phone has no room for the title beside Undo, Redo and Save («Επεξεργα…», operator nous_msg:c9a15e7f): the screen reader still hears it.
  const titled = useWindowDimensions().width >= 600;
  const [selected, setSelected] = useState<string | null>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [saving, setSaving] = useState<{ width: number; height: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const exportRef = useRef<HostInstance>(null);
  const exportReady = useRef<(() => void) | null>(null);
  const edit = history.present;
  const editRef = useRef(edit);
  editRef.current = edit;
  const live = (next: PhotoEdit) => setHistory((current) => ({ ...current, present: next }));
  // Typing shows each letter and adds one undo step when the field ends or before any other change: Android's Back hides the keyboard
  // without ending the field, and a drag that began from before the typing undid the text in the lab.
  const typing = useRef<PhotoEdit | null>(null);
  const flushTyping = () => { const from = typing.current; typing.current = null; if (from) setHistory((current) => commit({ ...current, present: from }, current.present)); };
  const apply = (next: PhotoEdit) => { flushTyping(); setHistory((current) => commit(current, next)); };
  // A drag or a slider shows each move, and adds one undo step from where it started when it is let go.
  const start = useRef<PhotoEdit | null>(null);
  const begin = () => { if (!start.current) { flushTyping(); start.current = editRef.current; } };
  const settle = () => { const from = start.current; start.current = null; if (from) setHistory((current) => commit({ ...current, present: from }, current.present)); };

  const ratio = loaded ? frameRatio(loaded.width, loaded.height, edit) : 1;
  const frameWidth = Math.max(1, Math.min(stage.width, stage.height * ratio));
  const layout = loaded ? layoutOf(loaded.width, loaded.height, edit, frameWidth) : null;
  const chosen = edit.texts.find((item) => item.id === selected) ?? null;
  const setText = (id: string, change: Partial<PhotoText>, how: 'apply' | 'drag' | 'type' = 'apply') => {
    const current = editRef.current;
    const next = { ...current, texts: current.texts.map((item) => (item.id === id ? { ...item, ...change } : item)) };
    if (how === 'apply') apply(next);
    else if (how === 'drag') { begin(); live(next); }
    else { typing.current ??= current; live(next); }
  };

  // Crop: drag moves the photo in its frame, pinch zooms; Text: drag moves the chosen text.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const pan = usePanGesture({
    runOnJS: true,
    onActivate: () => begin(),
    onUpdate: (event) => {
      const from = start.current; const place = layoutRef.current;
      if (!from || !place) return;
      if (toolRef.current === 'crop') {
        const { roomX, roomY } = place;
        live({ ...editRef.current, panX: roomX > 0 ? clamp(from.panX + event.translationX / roomX, -1, 1) : 0, panY: roomY > 0 ? clamp(from.panY + event.translationY / roomY, -1, 1) : 0 });
      } else if (toolRef.current === 'text' && selectedRef.current) {
        const item = from.texts.find((entry) => entry.id === selectedRef.current);
        if (!item) return;
        const moved = { ...item, x: clamp(item.x + event.translationX / place.frameWidth, 0, 1), y: clamp(item.y + event.translationY / place.frameHeight, 0, 1) };
        live({ ...editRef.current, texts: editRef.current.texts.map((entry) => (entry.id === item.id ? moved : entry)) });
      }
    },
    onDeactivate: () => settle(),
  });
  const pinch = usePinchGesture({
    runOnJS: true,
    onActivate: () => begin(),
    onUpdate: (event) => { const from = start.current; if (from && toolRef.current === 'crop') live({ ...editRef.current, zoom: clamp(from.zoom * event.scale, 1, 4) }); },
    onDeactivate: () => settle(),
  });
  const gestures = useSimultaneousGestures(pan, pinch);

  const close = () => {
    if (!history.past.length || saving) { if (!saving) onClose(); return; }
    Alert.alert(t('Leave without saving?'), t('Your changes to this photo will be lost.'), [
      { text: t('Keep editing'), style: 'cancel' },
      { text: t('Leave'), style: 'destructive', onPress: onClose },
    ]);
  };

  const save = async () => {
    if (!conn || !layout || saving) return;
    setFailed(null);
    const size = saveSize(layout.sourceWidth, layout.sourceHeight);
    const loadedOnce = new Promise<void>((resolve) => { exportReady.current = resolve; });
    setSaving(size);
    const done = await attempt(async () => {
      // The export copy draws at the saved size in pixels; it waits for its photo before the capture.
      await Promise.race([loadedOnce, new Promise((resolve) => setTimeout(resolve, 15_000))]);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const uri = await captureRef(exportRef, { format: 'jpg', quality: 0.92, result: 'tmpfile' });
      return client.upload<{ item: MediaPhoto }>(conn, { uri: uri.startsWith('file://') ? uri : `file://${uri}`, name: versionName(photo.filename), mimeType: 'image/jpeg' },
        `/api/nous/media?parentId=${encodeURIComponent(photo.id)}`);
    });
    setSaving(null);
    exportReady.current = null;
    if (!done.ok) { setFailed(messageOf(done.error, t('The photo could not be saved.'))); return; }
    onSaved(done.value.item);
  };

  const lookLabel: Record<Look, string> = { none: t('Original'), vivid: t('Vivid'), warm: t('Warm'), cool: t('Cool'), mono: t('Mono'), sepia: t('Sepia'), fade: t('Fade') };
  const fontLabel: Record<TextFont, string> = { sans: t('Sans'), serif: t('Serif'), mono: t('Mono'), condensed: t('Narrow'), hand: t('Hand') };
  const addText = () => {
    const id = `text-${Date.now().toString(36)}`;
    apply({ ...edit, texts: [...edit.texts, { id, text: t('Your text'), x: 0.5, y: 0.5, size: 0.08, color: '#ffffff', font: 'sans', box: false }] });
    setSelected(id);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <GestureHandlerRootView style={styles.flex}>
        {/* A modal has its own window: the app's keyboard avoidance does not reach it, so the text field would sit under the keyboard. */}
        <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <SafeAreaView style={styles.screen} accessibilityLabel={t('Edit photo')}>
          <View style={styles.head}>
            <IconButton label={t('Close')} icon="x" onPress={close} />
            {titled ? <Text style={[text.body, styles.flex]} numberOfLines={1}>{t('Edit photo')}</Text> : <View style={styles.flex} />}
            <IconButton label={t('Undo')} icon="corner-up-left" disabled={!history.past.length || Boolean(saving)} onPress={() => { flushTyping(); setHistory(undo); }} />
            <IconButton label={t('Redo')} icon="corner-up-right" disabled={!history.future.length || Boolean(saving)} onPress={() => { flushTyping(); setHistory(redo); }} />
            <Button label={t('Save')} icon="check" tone="primary" busy={Boolean(saving)} disabled={!layout || !history.past.length} onPress={() => void save()} />
          </View>
          <View style={styles.stage} onLayout={(event: LayoutChangeEvent) => setStage({ width: event.nativeEvent.layout.width - space.lg * 2, height: event.nativeEvent.layout.height - space.lg * 2 })}>
            {unread ? <MediaFailed failed={unread} onRetry={retry} />
              : !source || !layout ? <ActivityIndicator color={colors.accent} /> : (
                <GestureDetector gesture={gestures}>
                  <View>
                    <PhotoCanvas source={source} edit={edit} layout={layout} selected={tool === 'text' ? selected : null}
                      onText={(id) => { setTool('text'); setSelected(id); }} />
                  </View>
                </GestureDetector>
              )}
          </View>
          {failed ? <Text style={styles.failed} accessibilityRole="alert">{failed}</Text> : null}
          {/* The tool's controls scroll in at most half the editor, so the photo keeps its room (also with the keyboard up). */}
          <View style={styles.dock}>
          <ScrollView style={styles.panelScroll} contentContainerStyle={styles.panel} keyboardShouldPersistTaps="handled">
            {tool === 'crop' ? (
              <>
                <Chips wrap label={t('Crop')} value={edit.aspect} onChange={(aspect: Aspect) => apply({ ...edit, aspect, panX: 0, panY: 0 })}
                  options={[{ id: 'original', label: t('Original') }, { id: '1:1', label: t('Square') }, { id: '4:5', label: '4:5' }, { id: '16:9', label: '16:9' }, { id: '9:16', label: '9:16' }]} />
                {/* Two even pairs of labelled buttons: «Αναποδογύρισμα» had fallen alone onto its own row. */}
                <View style={styles.pair}>
                  <View style={styles.flex}><Button label={t('Turn left')} icon="rotate-ccw" stacked onPress={() => apply(turn(edit, false))} /></View>
                  <View style={styles.flex}><Button label={t('Turn right')} icon="rotate-cw" stacked onPress={() => apply(turn(edit, true))} /></View>
                </View>
                <View style={styles.pair}>
                  <View style={styles.flex}><Button label={t('Mirror')} icon="columns" stacked onPress={() => apply({ ...edit, flipX: !edit.flipX })} /></View>
                  <View style={styles.flex}><Button label={t('Flip')} icon="minus" stacked onPress={() => apply({ ...edit, flipY: !edit.flipY })} /></View>
                </View>
                <Text style={text.muted}>{t('Drag to move the photo in its frame; pinch to zoom.')}</Text>
              </>
            ) : tool === 'adjust' ? (
              <>
                <Slider label={t('Brightness')} value={edit.brightness} onChange={(value) => { begin(); live({ ...editRef.current, brightness: value }); }} onDone={settle} />
                <Slider label={t('Contrast')} value={edit.contrast} onChange={(value) => { begin(); live({ ...editRef.current, contrast: value }); }} onDone={settle} />
                <Slider label={t('Colour')} value={edit.saturation} onChange={(value) => { begin(); live({ ...editRef.current, saturation: value }); }} onDone={settle} />
              </>
            ) : tool === 'looks' ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.looks}>
                {LOOKS.map((look) => (
                  <Pressable key={look} accessibilityRole="button" accessibilityState={{ selected: edit.look === look }} accessibilityLabel={lookLabel[look]}
                    onPress={() => apply({ ...edit, look })} style={styles.look}>
                    <View style={[styles.lookThumb, edit.look === look && styles.lookChosen, { filter: filterOf({ ...NO_EDIT, look }) || undefined }]}>
                      {source ? <Image source={source} contentFit="cover" style={styles.flex} /> : null}
                    </View>
                    <Text style={[text.muted, edit.look === look && { color: colors.accent }]}>{lookLabel[look]}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : (
              <>
                <View style={styles.row}>
                  <Button label={t('Add text')} icon="type" tone={chosen ? 'default' : 'primary'} onPress={addText} />
                  {chosen ? <Button label={t('Remove text')} icon="trash-2" tone="danger" onPress={() => { apply({ ...edit, texts: edit.texts.filter((item) => item.id !== chosen.id) }); setSelected(null); }} /> : null}
                </View>
                {chosen ? (
                  <>
                    <TextInput value={chosen.text} onChangeText={(value) => setText(chosen.id, { text: value }, 'type')} onEndEditing={flushTyping} onBlur={flushTyping}
                      style={styles.input} placeholder={t('Your text')} placeholderTextColor={colors.muted} accessibilityLabel={t('Text on the photo')} />
                    <Slider label={t('Size')} value={chosen.size} min={0.03} max={0.25} onChange={(value) => setText(chosen.id, { size: value }, 'drag')} onDone={settle} />
                    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={t('Text colour')}>
                      {TEXT_COLORS.map((color) => (
                        <Pressable key={color} accessibilityRole="radio" accessibilityState={{ checked: chosen.color === color }} accessibilityLabel={color}
                          onPress={() => setText(chosen.id, { color })} style={[styles.swatch, { backgroundColor: color }, chosen.color === color && styles.swatchChosen]} />
                      ))}
                    </View>
                    <Chips label={t('Font')} value={chosen.font} onChange={(font: TextFont) => setText(chosen.id, { font })}
                      options={(Object.keys(fontLabel) as TextFont[]).map((font) => ({ id: font, label: fontLabel[font] }))} />
                    <Chips label={t('Background')} value={chosen.box ? 'box' : 'plain'} onChange={(value) => setText(chosen.id, { box: value === 'box' })}
                      options={[{ id: 'plain', label: t('Plain') }, { id: 'box', label: t('On a box') }]} />
                  </>
                ) : <Text style={text.muted}>{edit.texts.length ? t('Tap a text on the photo to change it; drag to move it.') : t('Add a text, then drag it where you want it.')}</Text>}
              </>
            )}
          </ScrollView>
            <View style={styles.tools}>
              <Chips label={t('Tools')} value={tool} onChange={setTool}
                options={[{ id: 'crop', label: t('Crop') }, { id: 'adjust', label: t('Adjust') }, { id: 'looks', label: t('Looks') }, { id: 'text', label: t('Text') }]} />
            </View>
          </View>
          {saving && source && loaded ? (
            // The export copy: behind the editor, at the saved size in pixels.
            <View pointerEvents="none" style={styles.export}>
              <View ref={exportRef} collapsable={false}>
                <PhotoCanvas source={source} edit={edit} layout={layoutOf(loaded.width, loaded.height, edit, saving.width / PixelRatio.get())}
                  selected={null} onLoad={() => exportReady.current?.()} />
              </View>
            </View>
          ) : null}
        </SafeAreaView>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** The recipe drawn in its frame: the turned, mirrored, zoomed photo with its colours, and the texts over it. */
function PhotoCanvas({ source, edit, layout, selected, onText, onLoad }: {
  source: ImageSource; edit: PhotoEdit; layout: ReturnType<typeof layoutOf>; selected: string | null; onText?(id: string): void; onLoad?(): void;
}) {
  const filter = filterOf(edit);
  return (
    <View style={{ width: layout.frameWidth, height: layout.frameHeight, overflow: 'hidden', backgroundColor: '#000' }}>
      <View style={{ position: 'absolute', width: layout.frameWidth, height: layout.frameHeight, alignItems: 'center', justifyContent: 'center', filter: filter || undefined }}>
        <Image source={source} contentFit="fill" onLoad={onLoad} style={{
          width: layout.drawWidth, height: layout.drawHeight,
          transform: [{ translateX: layout.offsetX }, { translateY: layout.offsetY }, { rotate: `${edit.rotate}deg` }, { scaleX: edit.flipX ? -1 : 1 }, { scaleY: edit.flipY ? -1 : 1 }],
        }} />
      </View>
      {edit.texts.map((item) => (
        // A box twice the frame centred on the text's point centres it without measuring the text.
        <View key={item.id} pointerEvents="box-none" style={{ position: 'absolute', left: item.x * layout.frameWidth - layout.frameWidth, top: item.y * layout.frameHeight - layout.frameHeight,
          width: layout.frameWidth * 2, height: layout.frameHeight * 2, alignItems: 'center', justifyContent: 'center' }}>
          <Pressable disabled={!onText} onPress={() => onText?.(item.id)} accessibilityRole="button" accessibilityLabel={item.text}
            style={[{ paddingHorizontal: item.size * layout.frameWidth * 0.3, borderRadius: item.size * layout.frameWidth * 0.25, maxWidth: layout.frameWidth },
              item.box && { backgroundColor: item.color === '#111111' ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.6)' },
              selected === item.id && styles.textChosen]}>
            <Text style={{ color: item.color, fontSize: item.size * layout.frameWidth, fontFamily: FONT_FAMILY[item.font], fontWeight: item.font === 'sans' ? '700' : '400',
              textAlign: 'center', textShadowColor: item.box ? 'transparent' : 'rgba(0,0,0,0.45)', textShadowRadius: item.box ? 0 : item.size * layout.frameWidth * 0.08 }}>
              {item.text}
            </Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

/** 0.5..1.5 by default; a drag or a tap on the track sets it, double-tap the label to reset. */
function Slider({ label, value, onChange, onDone, min = 0.5, max = 1.5 }: { label: string; value: number; onChange(value: number): void; onDone(): void; min?: number; max?: number }) {
  const [width, setWidth] = useState(1);
  const pick = (x: number) => onChange(Math.round((min + clamp(x / width, 0, 1) * (max - min)) * 100) / 100);
  const pan = usePanGesture({ runOnJS: true, minDistance: 0, onActivate: (event) => pick(event.x), onUpdate: (event) => pick(event.x), onDeactivate: () => onDone() });
  const share = (value - min) / (max - min);
  return (
    <View style={styles.slider} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event) => { onChange(clamp(value + (event.nativeEvent.actionName === 'increment' ? 1 : -1) * (max - min) / 20, min, max)); onDone(); }}>
      <Text style={[text.muted, styles.sliderLabel]}>{label}</Text>
      <GestureDetector gesture={pan}>
        <View style={styles.track} onLayout={(event) => setWidth(Math.max(1, event.nativeEvent.layout.width))}>
          <View style={styles.line}><View style={[styles.rail, { width: `${share * 100}%` }]} /></View>
          <View style={[styles.knob, { left: share * width - 11 }]} />
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, backgroundColor: colors.bg },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg, backgroundColor: '#000' },
  dock: { maxHeight: '55%', borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
  panelScroll: { flexGrow: 0 },
  panel: { gap: space.md, padding: space.lg, paddingBottom: space.sm },
  tools: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  pair: { flexDirection: 'row', gap: space.sm },
  failed: { color: colors.danger, paddingHorizontal: space.lg, paddingTop: space.sm, backgroundColor: colors.bg },
  looks: { gap: space.md },
  look: { alignItems: 'center', gap: space.xs },
  lookThumb: { width: 64, height: 64, borderRadius: radius.sm, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden' },
  lookChosen: { borderColor: colors.accent },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: colors.border },
  swatchChosen: { borderColor: colors.accent, transform: [{ scale: 1.15 }] },
  textChosen: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent },
  slider: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  sliderLabel: { width: 92 },
  track: { flex: 1, height: 32, justifyContent: 'center' },
  line: { height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' },
  rail: { height: 4, backgroundColor: colors.accent },
  knob: { position: 'absolute', width: 22, height: 22, borderRadius: 11, backgroundColor: colors.text, borderWidth: 2, borderColor: colors.accent },
  export: { position: 'absolute', top: 0, left: 0, zIndex: -1 },
});
