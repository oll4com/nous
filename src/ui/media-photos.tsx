import Feather from '@expo/vector-icons/Feather';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { attempt, messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { byDay, MEDIA_URI, withPage, type MediaFilter, type MediaPhoto } from '@/lib/photo-edit-logic';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { localDate } from '@/lib/when';
import { AttachmentPreview } from '@/ui/attachment-preview';
import { Chips } from '@/ui/chips';
import { Button, Notice, text } from '@/ui/kit';
import { PhotoEditor } from '@/ui/photo-editor';

// Tiles about 120-180 pt wide: 3 on a phone, more on a tablet (operator rule 4c8cd86b: one app, two views).
const columnsFor = (width: number) => Math.max(3, Math.floor(width / 180));
const GAP = 4;
const dayOf = (iso: string) => localDate(new Date(iso), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Media › Photos (plan clipboard:JES79C3K6kk7, operator nous_msg:b2b98095): every photo sent to an agent and every photo an agent made,
 * kept by SpaceApp (/api/nous/media). A tap previews it full screen (Save, Share) with Edit, Send to agent and Delete, and its versions.
 */
export function MediaPhotos() {
  const t = useT();
  const { conn, client } = useSession();
  const router = useRouter();
  const [filter, setFilter] = useState<MediaFilter>('ALL');
  const [photos, setPhotos] = useState<MediaPhoto[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [open, setOpen] = useState<MediaPhoto | null>(null);
  const [editing, setEditing] = useState<MediaPhoto | null>(null);
  const [gridWidth, setGridWidth] = useState(0);
  const filterRef = useRef(filter);
  filterRef.current = filter;

  const load = useCallback(async (which: MediaFilter, before: string | null) => {
    if (!conn) return;
    setFailed(null);
    const done = await attempt(() => client.media(conn, { ...(which === 'ALL' ? {} : { origin: which }), ...(before ? { before } : {}) }));
    if (filterRef.current !== which) return;
    setLoading(false);
    setRefreshing(false);
    if (!done.ok) { setFailed(messageOf(done.error, t('The photos could not be loaded.'))); return; }
    setPhotos((current) => (before ? withPage(current, done.value.items) : done.value.items));
    setNext(done.value.next);
  }, [conn, client, t]);
  // Back on the tab, what agents made meanwhile is there.
  useFocusEffect(useCallback(() => { void load(filterRef.current, null); }, [load]));
  const choose = (which: MediaFilter) => { setFilter(which); filterRef.current = which; setLoading(true); setPhotos([]); setNext(null); void load(which, null); };

  const saved = (item: MediaPhoto) => {
    setEditing(null);
    if (filter === 'ALL' || filter === 'EDITED') setPhotos((current) => [item, ...current.filter((photo) => photo.id !== item.id)]);
    setOpen(item);
  };
  const removed = (id: string) => { setPhotos((current) => current.filter((photo) => photo.id !== id)); setOpen(null); };

  if (!conn) return null;
  const sections = byDay(photos, dayOf);
  // Exact tile sizes from the measured width: percentages left a ragged right edge.
  const columns = columnsFor(gridWidth);
  const tile = gridWidth ? Math.floor((gridWidth - GAP * (columns - 1)) / columns) : 0;
  return (
    <>
      <ScrollView contentContainerStyle={styles.content} onLayout={(event) => setGridWidth(event.nativeEvent.layout.width - space.lg * 2)} refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.accent}
        onRefresh={() => { setRefreshing(true); void load(filter, null); }} />}>
        <Chips wrap label={t('Show photos')} value={filter} onChange={choose}
          options={[{ id: 'ALL', label: t('All') }, { id: 'SENT', label: t('Sent') }, { id: 'AGENT', label: t('By agents') }, { id: 'EDITED', label: t('Edited') }]} />
        {failed ? <Notice text={failed} onDismiss={() => setFailed(null)} /> : null}
        {loading ? <ActivityIndicator color={colors.accent} style={styles.loading} />
          : !photos.length && !failed ? (
            <View style={styles.empty}>
              <Feather name="image" size={36} color={colors.muted} />
              <Text style={[text.muted, styles.center]}>{t('Photos you send to an agent, and photos an agent makes or edits, are kept here.')}</Text>
            </View>
          ) : sections.map((section) => (
            <View key={section.day} style={styles.section}>
              <Text style={text.muted}>{section.day}</Text>
              <View style={styles.grid}>
                {tile ? section.photos.map((photo) => <Thumb key={photo.id} photo={photo} size={tile} onPress={() => setOpen(photo)} />) : null}
              </View>
            </View>
          ))}
        {next && !loading ? <Button label={t('Show older photos')} icon="chevrons-down" onPress={() => void load(filter, next)} /> : null}
      </ScrollView>
      {open && !editing ? (
        <AttachmentPreview file={{ name: open.filename, mime: open.mimeType, size: open.byteSize, remoteId: open.id }} onClose={() => setOpen(null)}
          extra={<PhotoActions photo={open} onOpen={setOpen} onEdit={() => setEditing(open)} onRemoved={() => removed(open.id)} onSent={() => { setOpen(null); router.navigate('/'); }} />} />
      ) : null}
      {editing ? <PhotoEditor photo={editing} onClose={() => setEditing(null)} onSaved={saved} /> : null}
    </>
  );
}

function Thumb({ photo, size, onPress }: { photo: MediaPhoto; size: number; onPress(): void }) {
  const t = useT();
  const { conn, client } = useSession();
  const origin = photo.origin === 'AGENT' ? t('Made by an agent') : photo.origin === 'EDITED' ? t('Edited') : t('Sent');
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={`${photo.filename}, ${origin}`} onPress={onPress} style={[styles.cell, { width: size }]}>
      {/* A page screenshot shows its top (its title), not a crop from the middle of the text. */}
      {conn ? <Image source={client.attachmentSource(conn, photo.id, 'preview')} style={styles.thumb} contentFit="cover" contentPosition="top" recyclingKey={photo.id} transition={120} /> : null}
      {photo.origin !== 'SENT' ? (
        <View style={styles.badge}><Feather name={photo.origin === 'AGENT' ? 'cpu' : 'edit-2'} size={12} color="#fff" /></View>
      ) : null}
    </Pressable>
  );
}

/** Under the full-screen photo: where it came from, its versions, and what to do with it. */
function PhotoActions({ photo, onOpen, onEdit, onRemoved, onSent }: { photo: MediaPhoto; onOpen(photo: MediaPhoto): void; onEdit(): void; onRemoved(): void; onSent(): void }) {
  const t = useT();
  const { conn, client } = useSession();
  const { queue } = useNous();
  const [family, setFamily] = useState<{ parent: MediaPhoto | null; versions: MediaPhoto[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const [ask, setAsk] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!conn) return;
    let stopped = false;
    setFamily(null);
    setAsking(false);
    void Promise.all([client.mediaItem(conn, photo.id), client.media(conn, { parentId: photo.id })])
      .then(([one, versions]) => { if (!stopped) setFamily({ parent: one.parent, versions: versions.items }); }, () => undefined);
    return () => { stopped = true; };
  }, [conn, client, photo.id]);

  const send = () => {
    const words = ask.trim();
    if (!words) return;
    // The outbox sends it like any message; SpaceApp copies the photo for it (MEDIA_URI), and the answer's photo comes back here as a version.
    queue(words, [{ uri: `${MEDIA_URI}${photo.id}`, name: photo.filename, mimeType: photo.mimeType, size: photo.byteSize }]);
    onSent();
  };
  const remove = () => Alert.alert(t('Delete this photo?'), photo.messageId ? t('It also leaves the conversation message it was sent with.') : t('It is deleted from Media.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Delete'), style: 'destructive', onPress: () => void (async () => {
      if (!conn) return;
      setBusy(true);
      const done = await attempt(() => client.mediaDelete(conn, photo.id));
      setBusy(false);
      if (!done.ok) setFailed(messageOf(done.error, t('The photo could not be deleted.'))); else onRemoved();
    })() },
  ]);

  const related = [...(family?.parent ? [{ photo: family.parent, label: t('Original') }] : []), ...(family?.versions ?? []).map((version) => ({ photo: version, label: version.origin === 'AGENT' ? t('By an agent') : t('Edited') }))];
  return (
    <View style={styles.actions}>
      <Text style={styles.caption}>{photo.origin === 'AGENT' ? t('Made by an agent') : photo.origin === 'EDITED' ? t('Edited in Media') : t('Sent to an agent')} · {dayOf(photo.createdAt)}</Text>
      {related.length ? <Text style={styles.caption}>{t('Versions')}</Text> : null}
      {related.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.versions} accessibilityLabel={t('Versions')}>
          {related.map(({ photo: other, label }) => (
            <Pressable key={other.id} accessibilityRole="imagebutton" accessibilityLabel={`${label}: ${other.filename}`} onPress={() => onOpen(other)} style={styles.version}>
              {conn ? <Image source={client.attachmentSource(conn, other.id, 'preview')} style={styles.versionThumb} contentFit="cover" /> : null}
              <Text style={styles.caption} numberOfLines={2}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {failed ? <Text style={styles.failed} accessibilityRole="alert">{failed}</Text> : null}
      {asking ? (
        <View style={styles.ask}>
          <TextInput value={ask} onChangeText={setAsk} autoFocus multiline placeholder={t('What should the agent do? e.g. make the sky blue')} placeholderTextColor={colors.muted}
            style={styles.input} accessibilityLabel={t('What should the agent do?')} />
          <View style={styles.row}>
            <View style={styles.flex}><Button label={t('Cancel')} icon="x" stacked onPress={() => { setAsking(false); setAsk(''); }} /></View>
            <View style={styles.flex}><Button label={t('Send')} icon="send" stacked tone="primary" disabled={!ask.trim()} onPress={send} /></View>
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          {/* Icon above a one-line label: three side by side broke «Επεξεργ/ασία» and «Διαγραφ/ή» (operator nous_msg:c9a15e7f). */}
          <View style={styles.flex}><Button label={t('Edit')} icon="sliders" stacked onPress={onEdit} /></View>
          <View style={styles.flex}><Button label={t('To agent')} icon="cpu" stacked onPress={() => setAsking(true)} /></View>
          <View style={styles.flex}><Button label={t('Delete')} icon="trash-2" stacked tone="danger" busy={busy} onPress={remove} /></View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: space.lg, gap: space.lg },
  loading: { marginTop: space.xl },
  empty: { alignItems: 'center', gap: space.md, paddingVertical: space.xl * 2, paddingHorizontal: space.xl },
  center: { textAlign: 'center' },
  section: { gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  cell: { aspectRatio: 1, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.raised },
  thumb: { width: '100%', height: '100%' },
  badge: { position: 'absolute', right: 6, bottom: 6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' },
  actions: { gap: space.sm },
  caption: { color: '#c9ccd0', fontSize: 13 },
  versions: { gap: space.sm },
  version: { width: 80, gap: 2 },
  versionThumb: { width: 80, height: 80, borderRadius: radius.sm, backgroundColor: colors.raised },
  failed: { color: colors.danger },
  ask: { gap: space.sm },
  input: { minHeight: 64, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, padding: space.md, fontSize: 15, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: space.sm },
});
