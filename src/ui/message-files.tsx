import Feather from '@expo/vector-icons/Feather';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Connection } from '@/lib/api';
import { attempt, messageOf } from '@/lib/busy';
import { answerImageMaxWidth, inlineImageFrame, isInlineAnswerImage, nextImageSourceMode } from '@/lib/chat-attachments';
import { useT, type Translate } from '@/lib/i18n';
import { useMediaLoad } from '@/lib/media-source';
import type { NousAttachment } from '@/lib/nous-types';
import { saveFile, saveToGallery } from '@/lib/save-file';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { AttachmentPreview } from '@/ui/attachment-preview';
import { IconButton, text } from '@/ui/kit';

const MB = 1024 * 1024;
export const formatBytes = (bytes: number) => (bytes >= MB ? `${(bytes / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// The server's limits (NOUS_ATTACHMENT_LIMITS), checked first so a large file fails before it uploads (NousFiles.tsx).
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm']);
const isVideo = (name: string, mimeType: string) => VIDEO_TYPES.has(mimeType) || /\.(mp4|m4v|mov|webm)$/i.test(name);
export function fileTooLarge(file: { name: string; mimeType: string; size?: number | null }, t: Translate): string | null {
  const limit = IMAGE_TYPES.has(file.mimeType) ? { bytes: 20 * MB, text: '{name} is {size}; images can be at most {limit}.' }
    : isVideo(file.name, file.mimeType) ? { bytes: 100 * MB, text: '{name} is {size}; videos can be at most {limit}.' }
    : { bytes: 25 * MB, text: '{name} is {size}; files can be at most {limit}.' };
  if (file.size === 0) return file.name ? t('{name} is empty.', { name: file.name }) : t('The file is empty.');
  return file.size && file.size > limit.bytes ? t(limit.text, { name: file.name || t('The file'), size: formatBytes(file.size), limit: formatBytes(limit.bytes) }) : null;
}

function Glyph({ kind, name }: { kind: NousAttachment['kind'] | null; name: string }) {
  const glyph = kind === 'VIDEO' || /\.(mp4|m4v|mov|webm)$/i.test(name) ? 'film' : kind === 'DOCUMENT' ? 'file-text' : 'file';
  return <Feather name={glyph} size={18} color={colors.muted} />;
}
export { Glyph as FileGlyph };

/** A message's files: OPERATOR bubbles keep compact thumbnails; ANSWER bubbles render returned photos as aspect-preserving rounded cards with Save & Share. */
export function MessageFiles({ files, conn, onError, role = 'operator', onHold }: {
  files: NousAttachment[]; conn: Connection; onError(message: string): void; role?: 'operator' | 'answer';
  /** The bubble's long press (reactions, Reply, Copy): a held photo opens it too, as in Messenger; a tap still opens the viewer. */
  onHold?(): void;
}) {
  const t = useT();
  const { client } = useSession();
  const [previewing, setPreviewing] = useState<NousAttachment | null>(null);
  const download = async (file: NousAttachment) => {
    const saved = await attempt(() => saveFile(client.attachmentSource(conn, file.id, 'download'), file.filename, file.mimeType));
    if (!saved.ok) onError(messageOf(saved.error, t('{name} could not be downloaded.', { name: file.filename })));
  };
  if (!files.length) return null;
  const answerImageCount = role === 'answer' ? files.filter(isInlineAnswerImage).length : 0;
  return (
    <View style={styles.list} accessibilityLabel={role === 'answer' ? t('Nous files') : t('Sent files')}>
      {files.map((file) => (
        role === 'answer' && isInlineAnswerImage(file) ? (
          <AnswerImageCard key={file.id} file={file} conn={conn} maxWidth={answerImageMaxWidth(answerImageCount)} onOpen={() => setPreviewing(file)} onHold={onHold} onError={onError} />
        ) : (
          <View key={file.id} style={styles.file}>
            {file.kind === 'IMAGE' || file.kind === 'VIDEO' ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t(file.kind === 'VIDEO' ? 'Play {name}' : 'View {name}', { name: file.filename })}
                onPress={() => setPreviewing(file)} onLongPress={onHold} style={styles.thumbWrap}>
                <AuthenticatedImage fileId={file.id} conn={conn} contentFit="cover" allowFullFallback={file.kind === 'IMAGE'} accessibilityLabel={file.filename} />
                {file.kind === 'VIDEO' ? <View style={styles.play}><Feather name="play" size={22} color={colors.text} /></View> : null}
              </Pressable>
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={t('Preview {name}', { name: file.filename })} onPress={() => setPreviewing(file)} onLongPress={onHold}
                style={({ pressed }) => [styles.doc, pressed && styles.pressed]}>
                <Glyph kind={file.kind} name={file.filename} /><Text style={styles.name} numberOfLines={2}>{file.filename}</Text>
              </Pressable>
            )}
            <View style={styles.meta}>
              <Text style={text.muted} numberOfLines={1}>{formatBytes(file.byteSize)}{file.durationSeconds !== null ? ` · ${Math.round(file.durationSeconds)} s` : ''}</Text>
              <IconButton label={t('Download {name}', { name: file.filename })} icon="download" onPress={() => void download(file)} />
            </View>
          </View>
        )
      ))}
      {previewing ? <AttachmentPreview file={{ name: previewing.filename, mime: previewing.mimeType, size: previewing.byteSize, remoteId: previewing.id, readable: previewing.readable }}
        onClose={() => setPreviewing(null)} /> : null}
    </View>
  );
}

/** An image returned by Nous inside an ANSWER bubble: preserves aspect ratio in a rounded card with tap-to-zoom, Save to Photos, and Share. */
function AnswerImageCard({ file, conn, maxWidth, onOpen, onHold, onError }: {
  file: NousAttachment; conn: Connection; maxWidth: number; onOpen(): void; onHold?(): void; onError(message: string): void;
}) {
  const t = useT();
  const { client } = useSession();
  const [dims, setDims] = useState<{ width: number | null; height: number | null }>({ width: file.width, height: file.height });
  const [busy, setBusy] = useState<'save' | 'share' | null>(null);
  const [saved, setSaved] = useState(false);
  const frame = inlineImageFrame(dims.width, dims.height, { maxWidth });

  const save = async () => {
    setBusy('save');
    const done = await attempt(() => saveToGallery(client.attachmentSource(conn, file.id, 'download'), file.filename, file.mimeType));
    setBusy(null);
    if (!done.ok) { onError(messageOf(done.error, t('{name} could not be saved.', { name: file.filename }))); return; }
    setSaved(true);
  };

  const share = async () => {
    setBusy('share');
    const done = await attempt(() => saveFile(client.attachmentSource(conn, file.id, 'download'), file.filename, file.mimeType));
    setBusy(null);
    if (!done.ok) onError(messageOf(done.error, t('{name} could not be downloaded.', { name: file.filename })));
  };

  return (
    <View style={[styles.answerCard, { width: frame.width }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('View {name}', { name: file.filename })} onPress={onOpen} onLongPress={onHold}
        style={({ pressed }) => [{ width: frame.width, height: frame.height, backgroundColor: colors.raised }, pressed && styles.pressed]}>
        <AuthenticatedImage
          fileId={file.id}
          conn={conn}
          contentFit={frame.fit}
          allowFullFallback
          accessibilityLabel={file.filename}
          onDimensions={(width, height) => { if (!dims.width || !dims.height) setDims({ width, height }); }}
        />
      </Pressable>
      <View style={styles.cardActions}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Save {name}', { name: file.filename })} disabled={busy !== null} onPress={() => void save()}
          style={({ pressed }) => [styles.cardAction, pressed && styles.pressed, busy !== null && styles.disabled]}>
          {busy === 'save' ? <ActivityIndicator size="small" color={colors.accent} />
            : <Feather name={saved ? 'check' : 'download'} size={15} color={saved ? colors.success : colors.accent} />}
          <Text style={[styles.cardActionText, saved && { color: colors.success }]}>{saved ? t('Saved') : t('Save')}</Text>
        </Pressable>
        <View style={styles.cardDivider} />
        <Pressable accessibilityRole="button" accessibilityLabel={t('Share {name}', { name: file.filename })} disabled={busy !== null} onPress={() => void share()}
          style={({ pressed }) => [styles.cardAction, pressed && styles.pressed, busy !== null && styles.disabled]}>
          {busy === 'share' ? <ActivityIndicator size="small" color={colors.text} /> : <Feather name="share-2" size={15} color={colors.text} />}
          <Text style={styles.cardActionText}>{t('Share')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Authenticated attachment image: shows a spinner while loading, falls back once from `?preview=1` to full file, and offers retry instead of a silent grey box. */
function AuthenticatedImage({ fileId, conn, contentFit, allowFullFallback, accessibilityLabel, onDimensions }: {
  fileId: string; conn: Connection; contentFit: 'cover' | 'contain'; allowFullFallback: boolean; accessibilityLabel: string;
  onDimensions?(width: number, height: number): void;
}) {
  const t = useT();
  const { client } = useSession();
  const [mode, setMode] = useState<'preview' | 'full'>('preview');
  const [loaded, setLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const source = client.attachmentSource(conn, fileId, mode === 'preview' ? 'preview' : undefined);
  const { media, failed: unread, retry } = useMediaLoad(source);

  useEffect(() => {
    setMode('preview');
    setLoaded(false);
    setImgFailed(false);
  }, [fileId]);

  useEffect(() => {
    if (!unread || !allowFullFallback) return;
    const next = nextImageSourceMode(mode);
    if (next) { setMode(next); setLoaded(false); setImgFailed(false); }
  }, [unread, allowFullFallback, mode]);

  const handleImageError = () => {
    if (allowFullFallback) {
      const next = nextImageSourceMode(mode);
      if (next) { setMode(next); setLoaded(false); setImgFailed(false); return; }
    }
    setImgFailed(true);
  };

  const handleRetry = () => {
    setLoaded(false);
    setImgFailed(false);
    setReloadKey((value) => value + 1);
    retry();
  };

  const hasError = Boolean(unread) || imgFailed;
  if (hasError) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={t('Try again')} onPress={handleRetry} style={styles.placeholder}>
        <Feather name="refresh-cw" size={18} color={colors.muted} />
        <Text style={styles.retryText}>{t('Try again')}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.thumb}>
      {media ? (
        <Image
          key={`${media.uri}:${reloadKey}`}
          source={media}
          style={styles.thumb}
          contentFit={contentFit}
          accessibilityLabel={accessibilityLabel}
          accessibilityIgnoresInvertColors
          onLoad={(event) => {
            setLoaded(true);
            if (event.source?.width && event.source?.height) onDimensions?.(event.source.width, event.source.height);
          }}
          onError={handleImageError}
        />
      ) : null}
      {!media || !loaded ? (
        <View pointerEvents="none" style={styles.loadingOverlay}>
          <ActivityIndicator size="small" color={colors.accent} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  file: { width: 132, gap: 2 },
  thumbWrap: { width: 132, height: 96, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.raised },
  thumb: { width: '100%', height: '100%' },
  loadingOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xs, backgroundColor: colors.raised, padding: space.sm },
  retryText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  play: { position: 'absolute', top: 30, left: 48, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0, 0, 0, 0.55)', alignItems: 'center', justifyContent: 'center' },
  doc: { height: 96, borderRadius: radius.sm, backgroundColor: colors.raised, padding: space.sm, gap: space.xs, justifyContent: 'center' },
  name: { color: colors.text, fontSize: 13 },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.xs },
  answerCard: { borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised },
  cardActions: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.surface },
  cardAction: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, paddingHorizontal: space.sm },
  cardActionText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  cardDivider: { width: StyleSheet.hairlineWidth, height: 20, backgroundColor: colors.border },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.5 },
});
