import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { attempt, messageOf } from '@/lib/busy';
import { attachmentSaveTarget } from '@/lib/chat-attachments';
import { useT } from '@/lib/i18n';
import { useMediaLoad } from '@/lib/media-source';
import { previewKind } from '@/lib/preview-logic';
import { openFile, openLocal, readLocalText, saveFile, saveLocalToGallery, saveToDownloads, saveToGallery, shareLocal } from '@/lib/save-file';
import { useSession } from '@/lib/session';
import { colors, space } from '@/lib/theme';
import { Button, IconButton, MediaFailed, text } from '@/ui/kit';

/** A file to preview: sent (`remoteId`, the /api/nous/attachments routes the dock uses) or still on the phone (`localUri`). */
export interface PreviewFile { name: string; mime: string; size: number | null; remoteId?: string; localUri?: string; readable?: string | null }

const TEXT_LIMIT = 200_000;
/** Operator 31/10 13:27: a tap on any attachment previews it: images full screen with zoom, video and audio play, text reads, the rest opens elsewhere. */
// `extra`: Media's own actions under Save and Share (plan clipboard:JES79C3K6kk7).
export function AttachmentPreview({ file, onClose, extra }: { file: PreviewFile; onClose(): void; extra?: ReactNode }) {
  const t = useT();
  const { conn, client } = useSession();
  const kind = previewKind(file.name, file.mime);
  // A sent document the server can read (a .docx, a PDF, code: `readable`) shows its text, as the dock's preview does.
  const serverText = Boolean(file.remoteId && file.readable && !file.readable.startsWith('UNAVAILABLE') && (kind === 'pdf' || kind === 'other'));
  const { media: remote, failed: unread, retry } = useMediaLoad(conn && file.remoteId ? client.attachmentSource(conn, file.remoteId) : null);
  const uri = file.localUri ?? remote?.uri ?? null;
  const [body, setBody] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'share' | 'open' | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setImgLoaded(false);
    setImgFailed(null);
    setSavedNotice(null);
    setFailed(null);
  }, [file.remoteId, file.localUri]);

  useEffect(() => {
    if (kind !== 'text' && !serverText) return;
    const read = file.localUri ? readLocalText(file.localUri) : conn && file.remoteId ? client.attachmentText(conn, file.remoteId) : null;
    read?.then((value) => setBody(value.length > TEXT_LIMIT ? `${value.slice(0, TEXT_LIMIT)}\n…` : value), (err: unknown) => setFailed(messageOf(err, t('The file could not be read.'))));
  }, [kind, serverText, file.localUri, file.remoteId, conn, client, t]);

  const retryImage = () => {
    setImgLoaded(false);
    setImgFailed(null);
    setReloadKey((value) => value + 1);
    retry();
  };

  const save = async () => {
    setBusy('save');
    setFailed(null);
    setSavedNotice(null);
    const target = attachmentSaveTarget(file);
    const done = await attempt(async () => {
      if (target === 'gallery') {
        if (file.localUri) return saveLocalToGallery(file.localUri, file.name, file.mime);
        if (conn && file.remoteId) return saveToGallery(client.attachmentSource(conn, file.remoteId, 'download'), file.name, file.mime);
        return null;
      }
      if (file.localUri) { await shareLocal(file.localUri, file.name, file.mime); return null; }
      if (conn && file.remoteId) return saveToDownloads(client.attachmentSource(conn, file.remoteId, 'download'), file.name, file.mime);
      return null;
    });
    setBusy(null);
    if (!done.ok) {
      setFailed(messageOf(done.error, t('{name} could not be saved.', { name: file.name })));
      return;
    }
    if (target === 'gallery') setSavedNotice(done.value ? t('Saved to Photos as {name}.', { name: done.value }) : t('Saved to Photos.'));
    else if (done.value) setSavedNotice(t('Saved to Downloads as {name}.', { name: done.value }));
  };

  const share = async () => {
    setBusy('share');
    setFailed(null);
    const done = await attempt(async () => {
      if (file.localUri) await shareLocal(file.localUri, file.name, file.mime);
      else if (conn && file.remoteId) await saveFile(client.attachmentSource(conn, file.remoteId, 'download'), file.name, file.mime);
    });
    setBusy(null);
    if (!done.ok) setFailed(messageOf(done.error, t('{name} could not be downloaded.', { name: file.name })));
  };

  const elsewhere = async (download: boolean) => {
    setBusy(download ? 'save' : 'open');
    setFailed(null);
    const done = await attempt(async () => {
      if (file.localUri) await openLocal(file.localUri, file.mime);
      else if (conn && file.remoteId) await (download ? saveFile : openFile)(client.attachmentSource(conn, file.remoteId, 'download'), file.name, file.mime);
    });
    setBusy(null);
    if (!done.ok) setFailed(messageOf(done.error, t('No app on this phone opens this file.')));
  };

  const dark = kind === 'image' || kind === 'video';
  const showMediaActions = (kind === 'image' || kind === 'video') && Boolean(file.localUri || (conn && file.remoteId));

  let content: ReactNode;
  if (!uri) content = file.remoteId ? (unread ? <MediaFailed failed={unread} onRetry={retryImage} /> : <View style={styles.center}><ActivityIndicator color={colors.accent} /></View>) : <Text style={text.muted}>{t('This file is still uploading.')}</Text>;
  else if (kind === 'image') {
    content = imgFailed ? (
      <View style={styles.center}><MediaFailed failed={imgFailed} onRetry={retryImage} /></View>
    ) : (
      <View style={styles.flex}>
        <Zoomable>
          <Image
            key={`${uri}:${reloadKey}`}
            source={file.localUri ? { uri } : remote!}
            style={styles.flex}
            contentFit="contain"
            accessibilityLabel={file.name}
            onLoad={() => setImgLoaded(true)}
            onError={(event) => setImgFailed(event.error || t('The file could not be read.'))}
          />
        </Zoomable>
        {!imgLoaded ? <View pointerEvents="none" style={styles.loadingOverlay}><ActivityIndicator color={colors.accent} /></View> : null}
      </View>
    );
  }
  else if (kind === 'video' || kind === 'audio') content = <Player source={file.localUri ? { uri } : remote!} label={file.name} />;
  else if (kind === 'text') {
    content = failed ? <Text style={[text.body, { color: colors.danger }]}>{failed}</Text>
      : body === null ? <ActivityIndicator color={colors.accent} />
      : <ScrollView><Text style={styles.mono} selectable>{body}</Text></ScrollView>;
  } else {
    content = (
      <View style={[styles.elsewhere, serverText && styles.flex]}>
        {serverText ? null : <Text style={text.body}>{kind === 'pdf' ? t('A PDF opens in a PDF app of your phone.') : t('No preview for this file.')}</Text>}
        {failed ? <Text style={[text.muted, { color: colors.danger }]}>{failed}</Text> : null}
        <Button label={kind === 'pdf' ? t('Open the PDF') : t('Open with…')} icon="external-link" tone="primary" busy={busy === 'open'} disabled={busy !== null} onPress={() => void elsewhere(false)} />
        {file.remoteId ? <Button label={t('Download')} icon="download" busy={busy === 'save'} disabled={busy !== null} onPress={() => void elsewhere(true)} /> : null}
        {serverText ? (body === null ? (failed ? null : <ActivityIndicator color={colors.accent} />)
          : <ScrollView style={styles.flex}><Text style={styles.mono} selectable>{body}</Text></ScrollView>) : null}
      </View>
    );
  }
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.flex}>
        {/* Media's To agent field (`extra`) types in this modal's own window, out of the app's keyboard avoidance. */}
        <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <SafeAreaView style={[styles.screen, dark ? styles.dark : null]} accessibilityLabel={file.name}>
          <View style={styles.head}>
            <Text style={[text.body, styles.flex]} numberOfLines={1}>{file.name}</Text>
            <IconButton label={t('Close')} icon="x" onPress={onClose} />
          </View>
          {/* A zoomed photo stays inside its own area, under the name and Close and above the actions. */}
          <View style={[styles.stage, dark ? null : styles.pad]}>{content}</View>
          {showMediaActions ? (
            <View style={styles.footer}>
              {savedNotice ? <Text style={styles.saved} accessibilityLiveRegion="polite">{savedNotice}</Text> : null}
              {failed ? <Text style={styles.failed} accessibilityRole="alert">{failed}</Text> : null}
              <View style={styles.actions}>
                <View style={styles.flex}>
                  <Button label={savedNotice ? t('Saved') : t('Save')} icon={savedNotice ? 'check' : 'download'} stacked={Boolean(extra)} tone="primary" busy={busy === 'save'} disabled={busy !== null} onPress={() => void save()} />
                </View>
                <View style={styles.flex}>
                  <Button label={t('Share')} icon="share-2" stacked={Boolean(extra)} busy={busy === 'share'} disabled={busy !== null} onPress={() => void share()} />
                </View>
              </View>
              {extra}
            </View>
          ) : null}
        </SafeAreaView>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Pinch to zoom up to 6x, drag while zoomed, double tap to zoom in or back. */
export function Zoomable({ children }: { children: ReactNode }) {
  const scale = useSharedValue(1);
  const saved = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const reset = () => { 'worklet'; x.value = withTiming(0); y.value = withTiming(0); startX.value = 0; startY.value = 0; };
  const pinch = usePinchGesture({
    onUpdate: (event) => { 'worklet'; scale.value = Math.min(6, Math.max(1, saved.value * event.scale)); },
    onDeactivate: () => { 'worklet'; saved.value = scale.value; if (scale.value <= 1) reset(); },
  });
  const pan = usePanGesture({
    onUpdate: (event) => { 'worklet'; if (scale.value > 1) { x.value = startX.value + event.translationX; y.value = startY.value + event.translationY; } },
    onDeactivate: () => { 'worklet'; startX.value = x.value; startY.value = y.value; },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => { 'worklet'; const next = scale.value > 1 ? 1 : 2.5; scale.value = withTiming(next); saved.value = next; reset(); },
  });
  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }] }));
  return <GestureDetector gesture={gesture}><Animated.View style={[styles.flex, style]}>{children}</Animated.View></GestureDetector>;
}

export function Player({ source, label }: { source: { uri: string; headers?: Record<string, string> }; label: string }) {
  const player = useVideoPlayer(source, (instance) => { instance.play(); });
  return <VideoView player={player} style={styles.flex} nativeControls contentFit="contain" accessibilityLabel={label} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stage: { flex: 1, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  screen: { flex: 1, backgroundColor: colors.bg },
  dark: { backgroundColor: '#000' },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.lg, gap: space.sm },
  pad: { padding: space.lg },
  footer: { gap: space.xs, paddingHorizontal: space.lg, paddingVertical: space.md },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  saved: { color: colors.success, fontSize: 13, textAlign: 'center' },
  failed: { color: colors.danger, fontSize: 13, textAlign: 'center' },
  mono: { fontFamily: Platform.select({ android: 'monospace', default: 'monospace' }), fontSize: 12, lineHeight: 17, color: colors.text },
  elsewhere: { gap: space.md },
});
