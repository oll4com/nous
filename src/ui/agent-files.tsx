import Feather from '@expo/vector-icons/Feather';
import { Image } from 'expo-image';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Dimensions, FlatList, Modal, PixelRatio, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { agentFileName, type AgentFileIndex } from '@/lib/agent-files';
import { attempt, messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { useMediaLoad } from '@/lib/media-source';
import type { Artifact } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { fetchToCache } from '@/lib/mobile-link';
import { previewKind } from '@/lib/preview-logic';
import { openFile, saveFile } from '@/lib/save-file';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { Player, Zoomable } from '@/ui/attachment-preview';
import { Button, IconButton, MediaFailed, text } from '@/ui/kit';
import { Markdown } from '@/ui/markdown';
import { formatBytes } from '@/ui/message-files';
import { Sensitive } from '@/ui/sensitive';
import { NousPdf, type RenderedPage } from '../../modules/nous-pdf';

const TEXT_LIMIT = 200_000;


/** What the preview needs of an Agent File: a link in an answer or a file Nous shared. */
export interface OpenFile { id: string; name: string; mime: string; size: number }

const Ctx = createContext<{ index: AgentFileIndex; open(artifact: Artifact): void; show(file: OpenFile): void }>({ index: new Map(), open: () => undefined, show: () => undefined });
export const useAgentFiles = () => useContext(Ctx);

/** Agent Files names in Nous's answers become links; a tap opens this preview over the app. */
export function AgentFilesProvider({ children }: { children: ReactNode }) {
  const { agentFiles } = useNous();
  const [shown, setShown] = useState<OpenFile | null>(null);
  const open = (artifact: Artifact) => setShown({ id: artifact.id, name: agentFileName(artifact) ?? artifact.id, mime: artifact.mimeType, size: artifact.byteSize });
  return (
    <Ctx.Provider value={{ index: agentFiles, open, show: setShown }}>
      {children}
      {shown ? <Preview file={shown} onClose={() => setShown(null)} /> : null}
    </Ctx.Provider>
  );
}

function Preview({ file, onClose }: { file: OpenFile; onClose(): void }) {
  const t = useT();
  const { conn, client } = useSession();
  const kind = previewKind(file.name, file.mime);
  const markdown = kind === 'text' && /\.(md|markdown)$/i.test(file.name);
  const [body, setBody] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { media, failed: unread, retry } = useMediaLoad(conn && (kind === 'image' || kind === 'video' || kind === 'audio') ? (kind === 'image' ? client.artifactSource(conn, file.id) : client.artifactFile(conn, file.id)) : null);
  useEffect(() => {
    if (!conn || kind !== 'text') return;
    client.artifactText(conn, file.id).then((value) => setBody(value.length > TEXT_LIMIT ? `${value.slice(0, TEXT_LIMIT)}\n…` : value),
      (err: unknown) => setFailed(messageOf(err, t('The file could not be read.'))));
  }, [conn, client, file.id, kind, t]);
  const elsewhere = async (download: boolean) => {
    if (!conn) return;
    setBusy(true);
    setFailed(null);
    const done = await attempt(() => (download ? saveFile : openFile)(client.artifactFile(conn, file.id), file.name, file.mime));
    setBusy(false);
    if (!done.ok) setFailed(messageOf(done.error, t('No app on this phone opens this file.')));
  };
  const dark = kind === 'image' || kind === 'video';
  let content: ReactNode;
  if (!conn) content = null;
  else if (kind === 'image') content = media ? <Zoomable><Image source={media} style={styles.flex} contentFit="contain" accessibilityLabel={file.name} /></Zoomable> : unread ? <MediaFailed failed={unread} onRetry={retry} /> : <Loading />;
  else if (kind === 'video' || kind === 'audio') content = media ? <Player source={media} label={file.name} /> : unread ? <MediaFailed failed={unread} onRetry={retry} /> : <Loading />;
  else if (kind === 'pdf' && NousPdf) content = <PdfReader id={file.id} name={file.name} />;
  else if (kind === 'text') {
    content = failed ? <Text style={[text.body, styles.danger]}>{failed}</Text>
      : body === null ? <Loading />
      : <ScrollView contentContainerStyle={styles.pad}>{markdown ? <Markdown content={body} /> : <Text style={styles.mono} selectable>{body}</Text>}</ScrollView>;
  } else {
    content = (
      <View style={styles.elsewhere}>
        <View style={styles.glyph}><Feather name="file" size={34} color={colors.accent} /></View>
        <Text style={[text.body, styles.center]}>{kind === 'pdf' ? t('A PDF opens in a PDF app of your phone.') : t('No preview for this file.')}</Text>
        {failed ? <Text style={[text.muted, styles.danger, styles.center]}>{failed}</Text> : null}
      </View>
    );
  }
  return (
    <Modal visible animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.flex}>
        <SafeAreaView style={[styles.screen, dark && styles.dark]} accessibilityLabel={file.name}>
          <View style={styles.head}>
            <IconButton label={t('Close')} icon="x" onPress={onClose} />
            <View style={styles.flex}>
              <Text style={styles.title} numberOfLines={1}>{file.name}</Text>
              <Text style={text.muted} numberOfLines={1}>{[file.mime, file.size ? formatBytes(file.size) : ''].filter(Boolean).join(' · ')}</Text>
            </View>
            <IconButton label={t('Open with…')} icon="external-link" disabled={busy} onPress={() => void elsewhere(false)} />
            <IconButton label={t('Download')} icon="download" disabled={busy} onPress={() => void elsewhere(true)} />
          </View>
          <Sensitive style={styles.flex}>{content}</Sensitive>
          {kind === 'other' || (kind === 'pdf' && !NousPdf) ? (
            <View style={styles.foot}><Button label={kind === 'pdf' ? t('Open the PDF') : t('Open with…')} icon="external-link" tone="primary" busy={busy} onPress={() => void elsewhere(false)} /></View>
          ) : null}
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const Loading = () => <View style={styles.middle}><ActivityIndicator color={colors.accent} /></View>;

/** Technical bound: pages Android's PdfRenderer draws per pass (each one a full-width PNG); scrolling to the end draws the next ones, so
 *  every page of any PDF shows. */
const PDF_PAGES_PER_PASS = 6;

/** A PDF read in the app: its pages as images, drawn a few at a time as they scroll in. */
function PdfReader({ id: artifactId, name }: { id: string; name: string }) {
  const t = useT();
  const { conn, client } = useSession();
  const [file, setFile] = useState<string | null>(null);
  const [pages, setPages] = useState<RenderedPage[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const drawing = useRef(false);
  const draw = async (local: string, from: number) => {
    if (!NousPdf || drawing.current) return;
    drawing.current = true;
    const wanted = Array.from({ length: PDF_PAGES_PER_PASS }, (_, index) => from + index);
    const out = await NousPdf.renderPages(local, wanted, Math.min(Math.round(Dimensions.get('window').width * PixelRatio.get()), 1600))
      .finally(() => { drawing.current = false; });
    setCount(out.pageCount);
    setPages((current) => [...current, ...out.pages.filter((page) => !current.some((known) => known.page === page.page))]);
  };
  useEffect(() => {
    if (!conn) return;
    let live = true;
    void (async () => {
      const local = await fetchToCache(client.artifactFile(conn, artifactId), `${artifactId.replace(/[^A-Za-z0-9_-]+/g, '_')}.pdf`, 'media');
      if (!live) return;
      setFile(local);
      await draw(local, 1);
    })().catch((err: unknown) => { if (live) setFailed(messageOf(err, t('The pages could not be shown.'))); });
    return () => { live = false; };
  }, [conn, client, artifactId]);
  const more = () => { if (file && count !== null && pages.length < count) void draw(file, pages.length + 1).catch(() => undefined); };
  if (failed) return <View style={styles.pad}><Text style={[text.body, styles.danger]}>{failed}</Text></View>;
  if (!pages.length) return <Loading />;
  return (
    <FlatList data={pages} keyExtractor={(page) => String(page.page)} contentContainerStyle={styles.pages} onEndReached={more} onEndReachedThreshold={1.5}
      ListFooterComponent={count !== null && pages.length < count ? <ActivityIndicator color={colors.accent} /> : undefined}
      renderItem={({ item }) => (
        <View style={[styles.page, { aspectRatio: item.width / item.height }]}>
          <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={t('{name}, page {page} of {count}', { name, page: item.page, count: count ?? item.page })} />
        </View>
      )} />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bg },
  dark: { backgroundColor: '#000' },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.xs, paddingVertical: space.xs, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pad: { padding: space.lg },
  pages: { padding: space.md, gap: space.md },
  page: { width: '100%', backgroundColor: '#fff', borderRadius: radius.sm, overflow: 'hidden' },
  mono: { fontFamily: Platform.select({ android: 'monospace', default: 'monospace' }), fontSize: 12, lineHeight: 17, color: colors.text },
  danger: { color: colors.danger },
  center: { textAlign: 'center' },
  glyph: { width: 72, height: 72, borderRadius: radius.lg, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  elsewhere: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  foot: { padding: space.lg },
});
