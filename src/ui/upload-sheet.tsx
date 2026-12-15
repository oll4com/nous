import Feather from '@expo/vector-icons/Feather';
import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { useRemembered } from '@/lib/ui-state';
import { useUploads, type PickedFile } from '@/lib/uploads-store';
import { Button, IconButton, text } from '@/ui/kit';
import { formatBytes } from '@/ui/message-files';
import { Select } from '@/ui/select';

type RoomChoice = { id: string; name: string };
const validRooms = (value: RoomChoice[]) => Array.isArray(value) && value.every((room) => typeof room?.id === 'string' && typeof room.name === 'string');

/** SpaceApp's Agent Files upload sheet on the phone: files, a room and an optional folder; Upload takes them at once and closes. */
export function UploadSheet({ folders, onClose }: { folders: string[]; onClose(): void }) {
  const t = useT();
  const { conn, client } = useSession();
  const { queueUploads } = useUploads();
  const [picked, setPicked] = useState<PickedFile[]>([]);
  // The rooms last read, so the sheet also works offline; the upload waits on the phone until SpaceApp is back.
  const [rooms, setRooms] = useRemembered<RoomChoice[]>('upload.rooms', [], validRooms);
  const [roomId, setRoomId] = useRemembered<string>('upload.room', '');
  const [folder, setFolder] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (conn) client.rooms(conn).then((list) => setRooms(list.map((room) => ({ id: room.id, name: room.name }))), () => undefined);
  }, [conn, client]);
  const room = rooms.find((entry) => entry.id === roomId) ?? rooms[0] ?? null;

  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (result.canceled) return;
    const fresh = result.assets.map((asset) => ({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? 'application/octet-stream', size: asset.size ?? null, ...(asset.file ? { file: asset.file } : {}) }));
    setPicked((current) => [...current, ...fresh.filter((file) => !current.some((known) => known.uri === file.uri))]);
  };
  const chosenFolder = typing ? draft.trim() || null : folder;
  const upload = () => {
    if (!room || !picked.length) return;
    queueUploads(picked, room, chosenFolder);
    onClose();
  };
  const total = picked.reduce((sum, file) => sum + (file.size ?? 0), 0);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.head}>
          <IconButton label={t('Close')} icon="x" onPress={onClose} />
          <Text accessibilityRole="header" style={styles.title}>{t('Upload to Agent Files')}</Text>
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>{t('Files')}</Text>
          {picked.length ? (
            <View style={styles.card}>
              {picked.map((file, index) => (
                <View key={file.uri} style={[styles.file, index > 0 && styles.divider]}>
                  <View style={styles.glyph}><Feather name={/^video\//.test(file.mimeType) ? 'film' : /^image\//.test(file.mimeType) ? 'image' : 'file'} size={18} color={colors.accent} /></View>
                  <View style={styles.flex}>
                    <Text style={styles.name} numberOfLines={1}>{file.name}</Text>
                    <Text style={text.muted}>{file.size ? formatBytes(file.size) : file.mimeType}</Text>
                  </View>
                  <IconButton label={t('Remove {name}', { name: file.name })} icon="x" onPress={() => setPicked((current) => current.filter((entry) => entry.uri !== file.uri))} />
                </View>
              ))}
            </View>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => void pick()} style={({ pressed }) => [styles.drop, pressed && styles.pressed]}>
            <Feather name="plus" size={22} color={colors.accent} />
            <Text style={styles.dropText}>{picked.length ? t('Add more files') : t('Choose files')}</Text>
            <Text style={[text.muted, styles.center]}>{t('Videos, photos, documents: any file and any size.')}</Text>
          </Pressable>

          <Text style={styles.label}>{t('Room')}</Text>
          {room ? <Select label={t('Room')} value={room.id} options={rooms.map((entry) => ({ id: entry.id, label: entry.name }))} onChange={setRoomId} />
            : <Text style={text.muted}>{t('The rooms appear once SpaceApp answers.')}</Text>}

          <Text style={styles.label}>{t('Folder')}</Text>
          <View style={styles.chips}>
            <Chip label={t('No folder')} selected={!typing && folder === null} onPress={() => { setTyping(false); setFolder(null); }} />
            {folders.map((name) => <Chip key={name} label={name} icon="folder" selected={!typing && folder === name} onPress={() => { setTyping(false); setFolder(name); }} />)}
            <Chip label={t('New folder')} icon="folder-plus" selected={typing} onPress={() => setTyping(true)} />
          </View>
          {typing ? (
            <TextInput value={draft} onChangeText={setDraft} autoFocus placeholder={t('Folder name')} placeholderTextColor={colors.muted} accessibilityLabel={t('Folder name')}
              style={styles.input} maxLength={255} />
          ) : null}
        </ScrollView>
        <View style={styles.foot}>
          <Text style={[text.muted, styles.flex]} numberOfLines={2}>
            {picked.length === 1 ? t('1 file · {size}', { size: formatBytes(total) }) : picked.length ? t('{count} files · {size}', { count: picked.length, size: formatBytes(total) }) : t('No files chosen')}
          </Text>
          <Button label={t('Upload')} icon="upload" tone="primary" disabled={!room || !picked.length} onPress={upload} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

export function Chip({ label, icon, selected, onPress }: { label: string; icon?: React.ComponentProps<typeof Feather>['name']; selected: boolean; onPress(): void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && styles.pressed]}>
      {icon ? <Feather name={icon} size={14} color={selected ? colors.accent : colors.muted} /> : null}
      <Text style={[styles.chipText, selected && styles.chipTextOn]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.xs, padding: space.xs, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  content: { padding: space.lg, gap: space.sm },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', marginTop: space.md },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  file: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.md, paddingVertical: space.xs },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  glyph: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.text, fontSize: 15, fontWeight: '600' },
  drop: { alignItems: 'center', gap: space.xs, padding: space.xl, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.accent, backgroundColor: colors.accentSoft },
  dropText: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.7 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, maxWidth: '100%' },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { color: colors.text, fontSize: 14, flexShrink: 1 },
  chipTextOn: { color: colors.accent, fontWeight: '700' },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
});
