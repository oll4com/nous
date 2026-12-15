import Feather from '@expo/vector-icons/Feather';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { attempt, messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { useMediaLoad, useMediaSource } from '@/lib/media-source';
import type { NeedsYouChoice } from '@/lib/needs-logic';
import { previewKind } from '@/lib/preview-logic';
import { saveFile } from '@/lib/save-file';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { useAgentFiles } from '@/ui/agent-files';
import { Player, Zoomable } from '@/ui/attachment-preview';
import { Button, IconButton, MediaFailed, text } from '@/ui/kit';
import { Sensitive } from '@/ui/sensitive';

type Meta = { name: string; mime: string; size: number } | 'missing';
type Source = { uri: string; headers?: Record<string, string> };
const kindOf = (meta: Meta | undefined) => {
  if (!meta || meta === 'missing') return null;
  const kind = previewKind(meta.name, meta.mime);
  return kind === 'image' || kind === 'video' ? kind : null;
};

/**
 * S4 (plan clipboard:T2uboz26Oh3q, web NeedsYouChoices): the files a Needs you card names as tiles, two a row. An image or video tile opens
 * full screen (zoom, ← / →, Choose this, Download); the answer its option names sits under it, the recommended one primary with its badge.
 */
export function NeedsYouChoices({ choices, recommended, busy, onChoose }: {
  choices: NeedsYouChoice[]; recommended: string | null; busy: boolean; onChoose(option: string): void;
}) {
  const t = useT();
  const { conn, client } = useSession();
  const { show } = useAgentFiles();
  const [metas, setMetas] = useState<Record<string, Meta>>({});
  const [viewing, setViewing] = useState<number | null>(null);
  const ids = choices.map((choice) => choice.id).join(' ');
  useEffect(() => {
    if (!conn) return;
    let live = true;
    for (const id of ids.split(' ').filter(Boolean)) {
      client.artifactMeta(conn, id).then(({ artifact }) => { if (live) setMetas((known) => ({ ...known, [id]: { name: artifact.filename, mime: artifact.mimeType.toLowerCase(), size: artifact.byteSize } })); },
        () => { if (live) setMetas((known) => ({ ...known, [id]: 'missing' })); });
    }
    return () => { live = false; };
  }, [conn, client, ids]);
  if (!conn) return null;

  const media = choices.filter((choice) => kindOf(metas[choice.id]));
  const nameOf = (choice: NeedsYouChoice) => {
    const meta = metas[choice.id];
    return choice.caption || (meta && meta !== 'missing' ? meta.name : '');
  };
  const shown = viewing === null ? null : media[viewing] ?? null;
  return (
    <View style={styles.grid}>
      {choices.map((choice) => {
        const meta = metas[choice.id];
        const kind = kindOf(meta);
        const name = nameOf(choice);
        const starred = choice.option !== null && choice.option === recommended;
        return (
          // Hide sensitive data covers the file as well as its words: it is the card's own content.
          <Sensitive key={choice.id} style={styles.tile}>
            {meta === undefined ? <View style={styles.media} />
              : meta === 'missing' ? <View style={styles.media}><Text style={text.muted}>{t('No longer available')}</Text></View>
              : kind ? (
                <Pressable accessibilityRole="imagebutton" accessibilityLabel={t('Preview {name}', { name })} onPress={() => setViewing(media.indexOf(choice))}
                  style={({ pressed }) => [styles.media, pressed && styles.pressed]}>
                  {kind === 'image' ? <Thumb source={client.artifactSource(conn, choice.id)} />
                    : <><View pointerEvents="none" style={styles.fill}><Still source={client.artifactFile(conn, choice.id)} /></View><Feather name="play-circle" size={40} color="#fff" style={styles.play} /></>}
                </Pressable>
              )
              : <Button label={meta.name} icon="file" onPress={() => show({ id: choice.id, name: meta.name, mime: meta.mime, size: meta.size })} />}
            {choice.option !== null ? <Button label={starred ? `${name || choice.option} · ${t('Recommended')}` : name || choice.option} icon={starred ? 'star' : undefined}
              tone={starred ? 'primary' : 'default'} disabled={busy} onPress={() => onChoose(choice.option!)} />
              // A gone file the option does not name keeps only "No longer available": its id says nothing.
              : name ? <Text style={styles.caption}>{name}</Text> : null}
          </Sensitive>
        );
      })}
      {shown && viewing !== null ? (
        <Preview key={shown.id} title={nameOf(shown)} meta={metas[shown.id] as Exclude<Meta, 'missing'>} position={`${viewing + 1} / ${media.length}`}
          source={kindOf(metas[shown.id]) === 'image' ? client.artifactSource(conn, shown.id) : client.artifactFile(conn, shown.id)}
          download={client.artifactFile(conn, shown.id)} chosen={shown.option} recommended={shown.option !== null && shown.option === recommended} busy={busy}
          onStep={media.length > 1 ? (by) => setViewing((viewing + by + media.length) % media.length) : null}
          onChoose={(option) => { setViewing(null); onChoose(option); }} onClose={() => setViewing(null)} />
      ) : null}
    </View>
  );
}

function Thumb({ source }: { source: Source }) {
  const resolved = useMediaSource(source);
  return resolved ? <Image source={resolved} style={styles.fill} contentFit="contain" /> : null;
}

// A paused, muted first frame; the preview plays it.
function Still({ source }: { source: Source }) {
  const resolved = useMediaSource(source);
  return resolved ? <StillPlayer source={resolved} /> : null;
}
function StillPlayer({ source }: { source: Source }) {
  const player = useVideoPlayer(source, (instance) => { instance.muted = true; });
  return <VideoView player={player} style={styles.fill} nativeControls={false} contentFit="contain" />;
}

/** The full-size look of an attachment (AttachmentPreview: dark, pinch to zoom, video plays) with the card's own actions. */
function Preview({ title, meta, position, source, download, chosen, recommended, busy, onStep, onChoose, onClose }: {
  title: string; meta: { name: string; mime: string }; position: string; source: Source; download: { uri: string; headers: Record<string, string> };
  chosen: string | null; recommended: boolean; busy: boolean; onStep: ((by: number) => void) | null; onChoose(option: string): void; onClose(): void;
}) {
  const t = useT();
  const { media: resolved, failed: unread, retry } = useMediaLoad(source);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const save = async () => {
    setSaving(true);
    setFailed(null);
    const done = await attempt(() => saveFile(download, meta.name, meta.mime));
    setSaving(false);
    if (!done.ok) setFailed(messageOf(done.error, t('The file could not be read.')));
  };
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.flex}>
        <SafeAreaView style={styles.screen} accessibilityLabel={title || meta.name}>
          <View style={styles.head}>
            <View style={styles.flex}>
              <Sensitive><Text style={styles.title} numberOfLines={1}>{title || meta.name}</Text></Sensitive>
              <Text style={styles.position} accessibilityLiveRegion="polite">{position} · {meta.name}</Text>
            </View>
            <IconButton label={t('Close preview')} icon="x" onPress={onClose} />
          </View>
          <Sensitive style={styles.flex}>
            {!resolved ? (unread ? <MediaFailed failed={unread} onRetry={retry} /> : null) : previewKind(meta.name, meta.mime) === 'image'
              ? <Zoomable><Image source={resolved} style={styles.flex} contentFit="contain" accessibilityLabel={title || meta.name} /></Zoomable>
              : <Player source={resolved} label={title || meta.name} />}
          </Sensitive>
          {failed ? <Text style={styles.failed} accessibilityRole="alert">{failed}</Text> : null}
          <View style={styles.actions}>
            {onStep ? <><IconButton label={t('Previous')} icon="chevron-left" onPress={() => onStep(-1)} /><IconButton label={t('Next')} icon="chevron-right" onPress={() => onStep(1)} /></> : null}
            {chosen !== null ? <View style={styles.flex}><Button label={t('Choose this')} tone={recommended ? 'primary' : 'default'} disabled={busy} onPress={() => onChoose(chosen)} /></View>
              : <View style={styles.flex} />}
            <IconButton label={t('Download {name}', { name: meta.name })} icon="download" busy={saving} onPress={() => void save()} />
          </View>
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  tile: { flexBasis: '45%', flexGrow: 1, gap: space.xs },
  media: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.sm, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  play: { opacity: 0.9 },
  pressed: { opacity: 0.6 },
  caption: { color: colors.muted, fontSize: 13 },
  screen: { flex: 1, backgroundColor: '#000' },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.lg, gap: space.sm },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  position: { color: colors.muted, fontSize: 13 },
  failed: { color: colors.danger, fontSize: 13, paddingHorizontal: space.lg },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
});
