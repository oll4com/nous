import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { attempt, messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import type { NousSharedFile } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { changes } from '@/lib/outbox';
import { readFileText, saveToDownloads } from '@/lib/save-file';
import { secure } from '@/lib/secure';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { WG_CONF_KEY, saveTunnelConfig } from '@/lib/tunnel';
import { dateClock } from '@/lib/when';
import { agentFileName } from '@/lib/agent-files';
import type { Artifact } from '@/lib/nous-types';
import { previewKind } from '@/lib/preview-logic';
import { useRemembered } from '@/lib/ui-state';
import { progressOf, type UploadItem } from '@/lib/uploads';
import { useUploads } from '@/lib/uploads-store';
import { useAgentFiles } from '@/ui/agent-files';
import { useConfirm } from '@/ui/confirm';
import { Button, IconButton, Notice, text } from '@/ui/kit';
import { NotSaved } from '@/ui/not-saved';
import { formatBytes } from '@/ui/message-files';
import { SignedOut } from '@/ui/signed-out';
import { Chip, UploadSheet } from '@/ui/upload-sheet';

type FilesView = 'agent' | 'shared';
const folderOf = (artifact: Artifact) => (typeof artifact.metadata.folder === 'string' && artifact.metadata.folder.trim() ? artifact.metadata.folder.trim() : null);

/**
 * The Files tab (operator nous_msg:0093b06f, 13/11): every Agent File, a tap previews it full screen, Upload sends any file (a long video
 * too) in the background; and, as the dock's Shared tab (NousShared.tsx), the Agent Files Nous shared for a while, for example to approve them.
 */
export default function FilesScreen() {
  const t = useT();
  const { conn } = useSession();
  const { shared, agentFileList } = useNous();
  const [view, setView] = useRemembered<FilesView>('files.view', 'agent', (value) => value === 'agent' || value === 'shared');
  const [uploading, setUploading] = useState(false);
  const files = useMemo(() => (agentFileList ?? []).filter((artifact) => !artifact.deletedAt), [agentFileList]);
  const folders = useMemo(() => [...new Set(files.flatMap((artifact) => folderOf(artifact) ?? []))].sort((a, b) => a.localeCompare(b)), [files]);
  if (!conn) return <SignedOut />;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <View style={styles.bar}>
        <View style={styles.segments} accessibilityRole="tablist">
          <Segment label={t('Agent Files')} count={agentFileList ? files.length : null} selected={view === 'agent'} onPress={() => setView('agent')} />
          <Segment label={t('Shared')} count={shared?.length ?? null} selected={view === 'shared'} onPress={() => setView('shared')} />
        </View>
        <Button label={t('Upload')} icon="upload" tone="primary" onPress={() => setUploading(true)} />
      </View>
      {view === 'agent' ? <AgentFilesList files={files} folders={folders} loading={agentFileList === null} /> : <SharedList />}
      {uploading ? <UploadSheet folders={folders} onClose={() => setUploading(false)} /> : null}
    </SafeAreaView>
  );
}

function Segment({ label, count, selected, onPress }: { label: string; count: number | null; selected: boolean; onPress(): void }) {
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected }} onPress={onPress} style={({ pressed }) => [styles.segment, selected && styles.segmentOn, pressed && styles.pressed]}>
      <Text style={[styles.segmentText, selected && styles.segmentTextOn]} numberOfLines={1}>{label}</Text>
      {count ? <Text style={[styles.count, selected && styles.countOn]}>{count}</Text> : null}
    </Pressable>
  );
}

function AgentFilesList({ files, folders, loading }: { files: Artifact[]; folders: string[]; loading: boolean }) {
  const t = useT();
  const { reloadAgentFiles } = useNous();
  const { show } = useAgentFiles();
  const { uploads } = useUploads();
  // One file goes at a time (uploads.ts); the others wait their turn.
  const going = uploads.find((item) => item.state === 'waiting')?.id;
  const [folder, setFolder] = useState<string | null>(null);
  const shown = folder === null ? files : files.filter((artifact) => folderOf(artifact) === folder);
  return (
    <FlatList data={shown} keyExtractor={(artifact) => artifact.id} contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={false} onRefresh={reloadAgentFiles} tintColor={colors.accent} colors={[colors.accent]} />}
      ListHeaderComponent={(
        <View style={styles.headerGap}>
          {uploads.length ? <View style={styles.uploads}>{uploads.map((item) => <UploadRow key={item.id} item={item} going={item.id === going} />)}</View> : null}
          {folders.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label={t('All')} selected={folder === null} onPress={() => setFolder(null)} />
              {folders.map((name) => <Chip key={name} label={name} icon="folder" selected={folder === name} onPress={() => setFolder(name)} />)}
            </ScrollView>
          ) : null}
          {loading ? <ActivityIndicator color={colors.accent} /> : null}
        </View>
      )}
      ListEmptyComponent={loading ? undefined : (
        <View style={styles.empty}>
          <MaterialCommunityIcons name="folder-upload-outline" size={40} color={colors.muted} />
          <Text style={styles.emptyTitle}>{t('No Agent Files yet')}</Text>
          <Text style={[text.muted, styles.center]}>{t('Upload a video, a photo or any file; it goes to SpaceApp in the background, also when the app is closed.')}</Text>
        </View>
      )}
      renderItem={({ item }) => {
        const name = agentFileName(item) ?? item.id;
        const where = folderOf(item);
        return (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Open {name}', { name })} onPress={() => show({ id: item.id, name, mime: item.mimeType, size: item.byteSize })}
            style={({ pressed }) => [styles.fileRow, pressed && styles.pressed]}>
            <View style={styles.glyph}><MaterialCommunityIcons name={glyphOf(name, item.mimeType)} size={22} color={colors.accent} /></View>
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={2}>{name}</Text>
              <Text style={text.muted} numberOfLines={1}>{[where, formatBytes(item.byteSize), dateClock(item.createdAt)].filter(Boolean).join(' · ')}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </Pressable>
        );
      }} />
  );
}

function UploadRow({ item, going }: { item: UploadItem; going: boolean }) {
  const t = useT();
  const { offline } = useNous();
  const { retryUpload, discardUpload } = useUploads();
  const failed = item.state === 'failed';
  const status = failed ? item.error ?? t('SpaceApp refused this file.')
    : !going ? t('Next in line · {size}', { size: formatBytes(item.size) })
    : offline ? t('Waiting for SpaceApp · {done} of {size}', { done: formatBytes(item.received), size: formatBytes(item.size) })
    : t('Uploading · {done} of {size}', { done: formatBytes(item.received), size: formatBytes(item.size) });
  return (
    <View style={styles.upload} accessibilityLabel={`${item.name}: ${status}`}>
      <View style={styles.uploadTop}>
        <View style={styles.glyph}><MaterialCommunityIcons name={failed ? 'alert-circle-outline' : 'cloud-upload-outline'} size={22} color={failed ? colors.danger : colors.accent} /></View>
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
          <Text style={text.muted} numberOfLines={1}>{item.folder ? `${item.roomName} · ${item.folder}` : item.roomName}</Text>
        </View>
        {failed ? <IconButton label={t('Try {name} again', { name: item.name })} icon="rotate-cw" onPress={() => retryUpload(item.id)} /> : null}
        <IconButton label={t('Cancel the upload of {name}', { name: item.name })} icon="x" onPress={() => discardUpload(item.id)} />
      </View>
      <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progressOf(item) * 100) }}>
        <View style={[styles.fill, { width: `${item.received ? Math.max(2, progressOf(item) * 100) : 0}%` }, failed && styles.fillFailed]} />
      </View>
      <Text style={[text.muted, failed && styles.dangerText]} numberOfLines={2}>{status}</Text>
    </View>
  );
}

/** Agent Files Nous shared for a while (NousShared.tsx). */
function SharedList() {
  const t = useT();
  const { conn, client } = useSession();
  const { shared, queueWrite } = useNous();
  const { show } = useAgentFiles();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  // How much of a Save over the phone channel arrived (null: no reading yet, or a direct download that reports none).
  const [share, setShare] = useState<number | null>(null);
  const router = useRouter();

  const work = async (file: NousSharedFile, run: () => Promise<unknown>, fallback: string) => {
    setBusy(file.shareId);
    setProblem(null);
    setSaved(null);
    const done = await attempt(run);
    setBusy(null);
    if (!done.ok) setProblem(messageOf(done.error, fallback));
  };
  const open = (file: NousSharedFile) => show({ id: file.artifactId, name: file.name, mime: file.mime, size: file.size });
  const save = (file: NousSharedFile) => {
    if (conn) void work(file, async () => {
      setShare(null);
      const name = await saveToDownloads(client.artifactFile(conn, file.artifactId), file.name, file.mime, setShare).finally(() => setShare(null));
      if (name) setSaved(t('Saved to Downloads as {name}.', { name }));
    }, t('{name} could not be saved.', { name: file.name }));
  };
  // The same parser and keystore as Settings › WireGuard tunnel › Import file; the tunnel page then shows what was saved.
  const importTunnel = async (file: NousSharedFile) => {
    if (!conn) return;
    if (await secure.get(WG_CONF_KEY) && !(await confirm({ title: t('Replace the saved tunnel?'), message: t('{name} replaces the WireGuard tunnel saved on this phone. A tunnel that is on goes off; turn it on again on the next page.', { name: file.name }), confirmLabel: t('Replace') }))) return;
    await work(file, async () => {
      await saveTunnelConfig(await readFileText(client.artifactFile(conn, file.artifactId), file.name));
      router.push('/settings/tunnel');
    }, t('{name} could not be imported.', { name: file.name }));
  };
  const remove = async (file: NousSharedFile) => {
    if (!conn || !(await confirm({ title: t('Remove the share?'), message: t('{name} leaves the Nous app. The Agent File stays in SpaceApp.', { name: file.name }), confirmLabel: t('Remove') }))) return;
    // It leaves at once and the removal waits in the outbox (nous_msg:b6803eac); one that already expired is gone too.
    queueWrite(changes.unshare(file.shareId));
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.content}>
        {problem ? <Notice text={problem} onDismiss={() => setProblem(null)} /> : null}
        {saved ? <Notice text={saved} tone="muted" onDismiss={() => setSaved(null)} /> : null}
        <NotSaved match={(key) => key.startsWith('unshare:')} />
        {shared === null ? <ActivityIndicator color={colors.accent} /> : null}
        {shared?.length === 0 ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="file-link-outline" size={40} color={colors.muted} />
            <Text style={styles.emptyTitle}>{t('Nothing shared')}</Text>
            <Text style={[text.muted, styles.center]}>{t('Files Nous shares with you for a while, for example to approve them, appear here. Removing one ends only the share; the Agent File stays.')}</Text>
          </View>
        ) : null}
        {shared?.map((file) => (
          <View key={file.shareId} style={styles.card}>
            <View style={styles.row}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Open {name}', { name: file.name })} disabled={busy === file.shareId} onPress={() => open(file)}
                style={({ pressed }) => [styles.open, pressed && styles.pressed]}>
                <View style={styles.glyph}>
                  {busy === file.shareId ? <ActivityIndicator size="small" color={colors.accent} /> : <MaterialCommunityIcons name={glyphOf(file.name, file.mime)} size={22} color={colors.accent} />}
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={2}>{file.name}</Text>
                  {file.note ? <Text style={text.body}>{file.note}</Text> : null}
                  <Text style={text.muted}>{t('Shared until {at}', { at: dateClock(file.expiresAt) })}{file.folder ? ` · ${file.folder}` : ''}</Text>
                </View>
              </Pressable>
              <IconButton label={t('Remove the share of {name}', { name: file.name })} icon="x" disabled={busy === file.shareId} onPress={() => void remove(file)} />
            </View>
            <View style={styles.actions}>
              <Button label={busy === file.shareId && share !== null ? t('Downloading… {percent} %', { percent: Math.round(share * 100) }) : t('Save to Downloads')} icon="download" disabled={busy === file.shareId} onPress={() => save(file)} />
              {/\.conf$/i.test(file.name) ? <Button label={t('Import into WireGuard tunnel')} icon="shield" disabled={busy === file.shareId} onPress={() => void importTunnel(file)} /> : null}
            </View>
          </View>
        ))}
      </ScrollView>
      {dialog}
    </>
  );
}

const GLYPHS = { image: 'file-image-outline', video: 'file-video-outline', audio: 'file-music-outline', pdf: 'file-pdf-box', text: 'file-document-outline', other: 'file-outline' } as const;
const glyphOf = (name: string, mime: string) => GLYPHS[previewKind(name, mime)];

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1, gap: 2 },
  content: { padding: space.lg, gap: space.md },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl * 2 },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  center: { textAlign: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingRight: space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.md, paddingBottom: space.md },
  open: { flex: 1, flexDirection: 'row', gap: space.md, padding: space.md, minHeight: 44 },
  pressed: { opacity: 0.7 },
  glyph: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  segments: { flex: 1, flexDirection: 'row', padding: 3, gap: 3, borderRadius: radius.sm + 3, backgroundColor: colors.raised, borderWidth: 1, borderColor: colors.border },
  segment: { flex: 1, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radius.sm, paddingHorizontal: space.sm },
  segmentOn: { backgroundColor: colors.soft },
  segmentText: { color: colors.muted, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  segmentTextOn: { color: colors.text, fontWeight: '700' },
  count: { color: colors.muted, fontSize: 12, fontWeight: '700', minWidth: 20, textAlign: 'center', paddingHorizontal: 5, borderRadius: 9, backgroundColor: colors.bg, overflow: 'hidden' },
  countOn: { color: colors.accent, backgroundColor: colors.accentSoft },
  list: { padding: space.lg, gap: space.sm },
  headerGap: { gap: space.md, marginBottom: space.xs },
  chips: { gap: space.sm },
  uploads: { gap: space.sm },
  upload: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  uploadTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.raised, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3, backgroundColor: colors.accent },
  fillFailed: { backgroundColor: colors.danger },
  dangerText: { color: colors.danger },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, minHeight: 64, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
});
