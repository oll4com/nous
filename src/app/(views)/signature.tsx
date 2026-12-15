import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Dimensions, PixelRatio, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NousPdf, type RenderedPage } from '../../../modules/nous-pdf';
import { attempt, messageOf } from '@/lib/busy';
import { caps, useT } from '@/lib/i18n';
import { useMediaSource } from '@/lib/media-source';
import { stepUp } from '@/lib/lock';
import { fetchToCache } from '@/lib/mobile-link';
import { useNous } from '@/lib/nous-store';
import { DEMO, useSession } from '@/lib/session';
import { fieldBox, fieldStart, markedPages, placementBox, type PageSize, type PendingSignature, type Point, type SavedSignature } from '@/lib/signatures';
import { colors, radius, space } from '@/lib/theme';
import { dateClock } from '@/lib/when';
import { useAgentFiles } from '@/ui/agent-files';
import { useConfirm } from '@/ui/confirm';
import { Button, Card, Notice, text } from '@/ui/kit';
import { Sensitive } from '@/ui/sensitive';
import { SignaturePad } from '@/ui/signature-pad';
import { SignedOut } from '@/ui/signed-out';

/** A drawn signature's height over its width before it is saved (the server takes the PNG's own). */
const DEFAULT_ASPECT = 0.4;
/** The signature drawn with this signing, in `spotSignatures` (contract SIGNATURE_DRAWN). */
const DRAWN = 'drawn';
// App Studio preview only: a drawn signature in the pad (?state=drawn).
const DEMO_INK: Point[][] = [
  Array.from({ length: 64 }, (_, i) => ({ x: 24 + i * 3.4, y: 118 - 36 * Math.sin(i / 3) * Math.exp(-i / 60) })),
  [{ x: 50, y: 150 }, { x: 140, y: 146 }, { x: 230, y: 150 }],
];

type Signed = { requestId: string; title: string; artifactId: string; name: string; folder: string | null; size: number; pages: number[] };

/**
 * Signature (operator 4/11 «δεν εχω εκτυπωτη», plan clipboard:2qSLIT_csvPm step 4): the PDFs waiting for his signature, each opened on his
 * tap with its marked pages and spots, the fields it writes, and «Sign all spots». His saved signatures (nous_msg:781819c5ba0440fbbee8682c):
 * many, one the default, each renamed, made the default or deleted here and kept in Agent Files › Signatures; a signing picks one for every
 * spot or one per spot. A Needs you card or its push opens one request (`?request=`).
 */
export default function SignatureScreen() {
  const t = useT();
  const { conn, client } = useSession();
  const { refreshBoard } = useNous();
  const { confirm, dialog } = useConfirm();
  const { request: asked, state: demoState } = useLocalSearchParams<{ request?: string; state?: string }>();
  const [requests, setRequests] = useState<PendingSignature[] | null>(null);
  const [saved, setSaved] = useState<SavedSignature[] | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(asked ?? null);
  const [busy, setBusy] = useState(false);
  const [signed, setSigned] = useState<Signed[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [pad, setPad] = useState(0);
  const load = useCallback(async () => {
    if (!conn) return;
    const [list, mine, details] = await Promise.all([attempt(() => client.signatureRequests(conn)), attempt(() => client.signatures(conn)), attempt(() => client.signerDetails(conn))]);
    if (list.ok) setRequests(list.value.requests);
    if (mine.ok) setSaved(mine.value.signatures);
    if (details.ok) setPhone(details.value.details.phone);
    setError(!list.ok ? messageOf(list.error, t('The documents to sign could not be loaded.')) : !mine.ok ? messageOf(mine.error, t('Your saved signatures could not be read.')) : null);
  }, [conn, client, t]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  // A link to a request (Needs you, its notification) while this tab is already in front: no focus change, so it reloads here.
  useEffect(() => { if (asked) { setOpen(asked); void load(); } }, [asked, load]);
  if (!conn) return <SignedOut />;

  /** A change to the saved signatures: step-up first when `prompt` is given, then the list is read again. */
  const write = async (prompt: string | null, work: () => Promise<unknown>, failed: string) => {
    if (prompt && !(await stepUp(t, prompt))) return false;
    setBusy(true);
    setError(null);
    const result = await attempt(work);
    setBusy(false);
    if (!result.ok) { setError(messageOf(result.error, failed)); return false; }
    await load();
    return true;
  };
  const saveNew = async (png: string) => {
    const label = newLabel.trim();
    if (await write(t('Save signature'), () => client.saveSignature(conn, { png, ...(label ? { label } : {}) }), t('Your signature could not be saved. Try again.'))) {
      setNewLabel('');
      setPad((key) => key + 1);
    }
  };
  const remove = async (item: SavedSignature) => {
    const yes = await confirm({ title: t('Delete «{label}»?', { label: item.label }), confirmLabel: t('Delete'),
      message: t('It leaves your signatures and Agent Files › Signatures. Documents signed with it stay as they are.') });
    if (yes) await write(t('Delete signature'), () => client.deleteSignature(conn, item.id), t('It could not be deleted. Try again.'));
  };
  const onSigned = (done: Signed) => {
    setSigned((old) => [done, ...old.filter((item) => item.requestId !== done.requestId)]);
    setOpen(null);
    void load();
    // The Sign tab's count: the signed request no longer waits.
    void refreshBoard().catch(() => undefined);
  };
  const shownOpen = open ?? (DEMO && demoState === 'open' ? requests?.[0]?.id ?? null : null);
  const results = DEMO && demoState === 'signed' && requests?.[0]
    ? [{ requestId: requests[0].id, title: requests[0].title, artifactId: 'artifact:demosigned1', name: (requests[0].document?.filename ?? 'document.pdf').replace(/\.pdf$/i, '-signed.pdf'),
        folder: requests[0].document?.folder ?? null, size: 48_000, pages: markedPages(requests[0]) }]
    : signed;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} scrollEnabled={!drawing} keyboardShouldPersistTaps="handled">
        {error ? <View style={styles.gap}><Notice text={error} onDismiss={() => setError(null)} /><Button label={t('Retry')} icon="refresh-cw" onPress={() => void load()} /></View> : null}
        {results.map((item) => <SignedCard key={item.requestId} item={item} />)}
        <Text style={styles.heading}>{t('Waiting for your signature')}{requests?.length ? ` · ${requests.length}` : ''}</Text>
        {requests === null && !error ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the documents to sign')} /> : null}
        {requests?.length === 0 ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="draw-pen" size={40} color={colors.muted} />
            <Text style={styles.emptyTitle}>{t('Nothing waits for your signature')}</Text>
            <Text style={[text.muted, styles.center]}>{t('When a document needs your signature, it shows here with the spots to sign.')}</Text>
          </View>
        ) : null}
        {requests?.map((request) => (
          <RequestCard key={request.id} request={request} saved={saved ?? []} phone={phone} opened={shownOpen === request.id}
            onToggle={() => setOpen(shownOpen === request.id ? null : request.id)} onSigned={onSigned} onDrawing={setDrawing}
            // A failed Sign may have reached SpaceApp: the list is read again, then the message shown.
            onError={(message) => { if (message) void load().then(() => setError(message)); else setError(null); }} />
        ))}
        <Card title={`${t('My signatures')}${saved?.length ? ` · ${saved.length}` : ''}`}>
          <View style={styles.gap}>
            <Text style={text.muted}>
              {saved?.length ? t('The default goes on a document unless you pick another. Each is also in Agent Files › Signatures.')
                : saved ? t('No saved signature yet. Draw one below; you can keep several.') : ''}
            </Text>
            {saved?.map((item) => (
              <LibraryRow key={item.id} item={item} busy={busy} onDelete={() => void remove(item)}
                onRename={(label) => write(null, () => client.updateSignature(conn, item.id, { label }), t('It could not be renamed. Try again.'))}
                onDefault={() => void write(t('Make it the default'), () => client.updateSignature(conn, item.id, { isDefault: true }), t('It could not be made the default. Try again.'))} />
            ))}
            <Text style={styles.label}>{caps(t('New signature'))}</Text>
            <TextInput value={newLabel} onChangeText={setNewLabel} maxLength={80} style={styles.input} placeholderTextColor={colors.muted}
              placeholder={t('Name (optional)')} accessibilityLabel={t('Name of the new signature')} />
            <SignaturePad key={pad} busy={busy} onSave={(png) => void saveNew(png)} onDrawing={setDrawing}
              initial={DEMO && demoState === 'drawn' ? DEMO_INK : []} />
          </View>
        </Card>
      </ScrollView>
      {dialog}
    </SafeAreaView>
  );
}

/** One saved signature: its image, name and Default mark; Rename, Make default and Delete. */
function LibraryRow({ item, busy, onRename, onDefault, onDelete }: {
  item: SavedSignature; busy: boolean; onRename(label: string): Promise<boolean>; onDefault(): void; onDelete(): void;
}) {
  const t = useT();
  const [name, setName] = useState<string | null>(null);
  return (
    <View style={styles.libraryRow}>
      <SignatureImage item={item} style={[styles.saved, { aspectRatio: item.width / item.height }]} />
      <View style={styles.rowHead}>
        <Text style={[styles.title, styles.flex]} numberOfLines={2}>{item.label}</Text>
        {item.isDefault ? <Text style={styles.chip}>{t('Default')}</Text> : null}
      </View>
      {name !== null ? (
        <View style={styles.gap}>
          <TextInput value={name} onChangeText={setName} maxLength={80} autoFocus style={styles.input} accessibilityLabel={t('New name for «{label}»', { label: item.label })} />
          <View style={styles.choice}>
            <Button label={t('Save name')} icon="check" tone="primary" disabled={busy || !name.trim()} onPress={() => void onRename(name.trim()).then((ok) => { if (ok) setName(null); })} />
            <Button label={t('Cancel')} icon="x" onPress={() => setName(null)} />
          </View>
        </View>
      ) : (
        <View style={styles.choice}>
          <Button label={t('Rename')} icon="edit-2" disabled={busy} onPress={() => setName(item.label)} />
          {item.isDefault ? null : <Button label={t('Make default')} icon="star" disabled={busy} onPress={onDefault} />}
          <Button label={t('Delete')} icon="trash-2" tone="danger" disabled={busy} onPress={onDelete} />
        </View>
      )}
    </View>
  );
}

/** Which signature goes in: each saved one by its image and name, or one drawn now. */
function SignaturePicker({ label, saved, value, onChange }: { label: string; saved: SavedSignature[]; value: string; onChange(choice: string): void }) {
  const t = useT();
  const option = (choice: string, name: string, body: ReactNode) => (
    <Pressable key={choice} accessibilityRole="radio" accessibilityState={{ checked: value === choice }} accessibilityLabel={name} onPress={() => onChange(choice)}
      style={({ pressed }) => [styles.option, value === choice && styles.optionOn, pressed && styles.pressed]}>
      {body}
      <Text style={[styles.optionText, value === choice && styles.optionTextOn]} numberOfLines={1}>{value === choice ? '✓ ' : ''}{name}</Text>
    </Pressable>
  );
  return (
    <View style={styles.gapSmall}>
      <Text style={styles.label}>{caps(label)}</Text>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {saved.map((item) => option(item.id, item.label, <SignatureImage item={item} style={styles.thumb} />))}
        {option(DRAWN, t('Draw a new one'), <View style={[styles.thumb, styles.thumbDraw]}><Feather name="edit-3" size={20} color={colors.muted} /></View>)}
      </View>
    </View>
  );
}

function RequestCard({ request, saved, phone, opened, onToggle, onSigned, onDrawing, onError }: {
  request: PendingSignature; saved: SavedSignature[]; phone: string | null; opened: boolean; onToggle(): void; onSigned(done: Signed): void;
  onDrawing(active: boolean): void; onError(message: string | null): void;
}) {
  const t = useT();
  const { conn, client } = useSession();
  const { confirm, dialog } = useConfirm();
  const [values, setValues] = useState<string[]>(() => request.fields.map((field) => fieldStart(field, phone)));
  const [pick, setPick] = useState<string | null>(null);
  const [perSpot, setPerSpot] = useState<string[] | null>(null);
  const [drawn, setDrawn] = useState<string | null>(null);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  // The saved phone may arrive after the card: fields still at their start follow it.
  useEffect(() => { setValues((old) => request.fields.map((field, index) => old[index] || fieldStart(field, phone))); }, [phone, request.fields]);
  const pages = markedPages(request);
  const name = request.document?.filename ?? request.title;
  // A choice whose signature was deleted meanwhile falls back to the default (else the first, else one drawn now).
  const known = (choice: string | null | undefined) => choice === DRAWN || saved.some((item) => item.id === choice);
  const fallback = saved.find((item) => item.isDefault)?.id ?? saved[0]?.id ?? DRAWN;
  const every = known(pick) ? pick! : fallback;
  const spots = request.placements.map((_spot, index) => (perSpot && known(perSpot[index]) ? perSpot[index]! : every));
  const needsDrawn = spots.includes(DRAWN);
  const ready = !needsDrawn || drawn !== null;
  const aspectOf = (choice: string) => { const item = saved.find((entry) => entry.id === choice); return item ? item.height / item.width : DEFAULT_ASPECT; };
  const sign = async () => {
    if (!conn || !ready) return;
    const yes = await confirm({
      title: t('Sign «{title}»?', { title: request.title }),
      message: t('Your signature goes on {count} spots in {name}. The signed copy is saved beside it in Agent Files; the original stays as it is.', { count: request.placements.length, name }),
      confirmLabel: t('Sign'),
    });
    if (!yes || !(await stepUp(t, t('Sign «{title}»?', { title: request.title })))) return;
    setBusy(true);
    onError(null);
    const choice = perSpot ? { spotSignatures: spots } : every === DRAWN ? {} : { signatureId: every };
    const result = await attempt(() => client.signRequest(conn, request.id, {
      ...choice, ...(needsDrawn ? { png: drawn!, remember } : {}), ...(request.fields.length ? { fieldValues: values.map((value) => value.trim()) } : {}),
    }));
    setBusy(false);
    if (!result.ok) { onError(messageOf(result.error, t('It could not be signed. Try again.'))); return; }
    const artifact = result.value.artifact;
    onSigned({ requestId: request.id, title: request.title, artifactId: artifact.id, name: name.replace(/\.pdf$/i, '') + '-signed.pdf', folder: request.document?.folder ?? null,
      size: artifact.byteSize ?? 0, pages });
  };
  return (
    <View style={styles.card} accessibilityLabel={request.title}>
      <Sensitive>
        <Text style={styles.title}>{request.title}</Text>
        <Text style={text.muted}>
          {[request.document ? [request.document.folder, request.document.filename].filter(Boolean).join(' › ') : null,
            t('Spots: {count} · Pages: {pages}', { count: request.placements.length, pages: pages.join(', ') }), dateClock(request.createdAt)].filter(Boolean).join(' · ')}
        </Text>
        {request.note ? <Text style={text.body}>{request.note}</Text> : null}
      </Sensitive>
      <Button label={opened ? t('Hide the pages') : t('Open to sign')} icon={opened ? 'chevron-up' : 'edit-3'} tone={opened ? 'default' : 'primary'} onPress={onToggle} />
      {opened ? (
        <View style={styles.gap}>
          <PdfPages artifactId={request.artifactId} pages={pages} overlay={(page, size, shownWidth) => (
            <>
              {request.placements.map((spot, index) => {
                if (spot.page !== page) return null;
                const box = placementBox(spot, size, shownWidth, aspectOf(spots[index]!));
                const mark = perSpot ? String(index + 1) : t('Sign here');
                return (
                  <View key={`s${index}`} style={[styles.spot, box]} accessibilityLabel={perSpot ? t('Spot {number}', { number: index + 1 }) : t('Sign here')}>
                    {box.width >= (perSpot ? 24 : 84) ? <Text style={styles.spotText} numberOfLines={1}>{mark}</Text> : null}
                  </View>
                );
              })}
              {request.fields.map((field, index) => (field.page === page
                ? <View key={`f${index}`} style={[styles.field, fieldBox(field, size, shownWidth)]} accessibilityLabel={field.label} /> : null))}
            </>
          )} />
          {request.fields.map((field, index) => (
            <View key={index} style={styles.gapSmall}>
              <Text style={styles.label}>{caps(field.label)} · {caps(t('Page {page}', { page: field.page }))}</Text>
              <Sensitive>
                <TextInput value={values[index] ?? ''} onChangeText={(value) => setValues((old) => old.map((item, at) => (at === index ? value : item)))} maxLength={300}
                  style={styles.input} placeholderTextColor={colors.muted} placeholder={field.label} accessibilityLabel={field.label}
                  keyboardType={field.kind === 'PHONE' ? 'phone-pad' : 'default'} />
              </Sensitive>
            </View>
          ))}
          {saved.length ? (perSpot ? request.placements.map((spot, index) => (
            <SignaturePicker key={index} label={t('Spot {number} · page {page}', { number: index + 1, page: spot.page })} saved={saved} value={spots[index]!}
              onChange={(choice) => setPerSpot(spots.map((old, at) => (at === index ? choice : old)))} />
          )) : <SignaturePicker label={request.placements.length > 1 ? t('Signature for every spot') : t('Signature')} saved={saved} value={every} onChange={setPick} />) : null}
          {saved.length && request.placements.length > 1 ? (
            <Button label={perSpot ? t('One signature for every spot') : t('Choose per spot')} icon={perSpot ? 'minimize-2' : 'list'}
              onPress={() => setPerSpot(perSpot ? null : spots)} />
          ) : null}
          {!needsDrawn ? null : drawn ? (
            <View style={styles.gap}>
              <Text style={text.body}>✓ {t('Your new signature is ready.')}</Text>
              <View style={styles.switchRow}>
                <Text style={[text.body, styles.flex]}>{t('Keep it in my signatures')}</Text>
                <Switch value={remember} onValueChange={setRemember} accessibilityLabel={t('Keep it in my signatures')} />
              </View>
              <Button label={t('Draw again')} icon="rotate-ccw" onPress={() => setDrawn(null)} />
            </View>
          ) : <SignaturePad saveLabel={t('Use this signature')} onSave={setDrawn} onDrawing={onDrawing} />}
          <Button label={t('Sign all spots')} icon="edit-3" tone="primary" busy={busy} disabled={!ready || busy} onPress={() => void sign()} />
        </View>
      ) : null}
      {dialog}
    </View>
  );
}

function SignedCard({ item }: { item: Signed }) {
  const t = useT();
  const { show } = useAgentFiles();
  const [pages, setPages] = useState(false);
  return (
    <View style={[styles.card, styles.done]} accessibilityLabel={t('«{title}» is signed.', { title: item.title })}>
      <Text style={styles.title}>✓ {t('«{title}» is signed.', { title: item.title })}</Text>
      <Text style={text.muted}>{item.folder ? t('Saved in Agent Files › {folder} as {name}.', { folder: item.folder, name: item.name }) : t('Saved in Agent Files as {name}.', { name: item.name })}</Text>
      <Button label={t('Open the signed file')} icon="file-text" tone="primary" onPress={() => show({ id: item.artifactId, name: item.name, mime: 'application/pdf', size: item.size })} />
      <Button label={pages ? t('Hide the signed pages') : t('Show the signed pages')} icon={pages ? 'chevron-up' : 'chevron-down'} onPress={() => setPages((value) => !value)} />
      {pages ? <PdfPages artifactId={item.artifactId} pages={item.pages} /> : null}
    </View>
  );
}

function SignatureImage({ item, style }: { item: SavedSignature; style: StyleProp<ViewStyle> }) {
  const { conn, client } = useSession();
  const media = useMediaSource(conn ? client.signatureImage(conn, item.id) : null);
  return (
    <View style={[styles.sigBox, style]}>
      {/* updatedAt in the key: a changed signature is never shown from the image cache. */}
      {media ? <Image key={item.updatedAt} source={media} cachePolicy="none" style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={item.label} /> : null}
    </View>
  );
}

/**
 * A PDF's pages as the phone draws them (Android's PdfRenderer through modules/nous-pdf), each as wide as the card, with `overlay` on top in
 * the page's own points. The web preview has no renderer: blank A4 sheets.
 */
function PdfPages({ artifactId, pages, overlay }: { artifactId: string; pages: number[]; overlay?(page: number, size: PageSize, shownWidth: number): ReactNode }) {
  const t = useT();
  const { conn, client } = useSession();
  const [rendered, setRendered] = useState<Array<Pick<RenderedPage, 'page' | 'width' | 'height'> & { uri: string | null }> | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const wanted = pages.join(',');
  useEffect(() => {
    if (!conn) return;
    let live = true;
    void (async () => {
      if (!NousPdf) { setRendered(pages.map((page) => ({ page, uri: null, width: 595, height: 842 }))); return; }
      const file = await fetchToCache(client.artifactFile(conn, artifactId), `${artifactId.replace(/[^A-Za-z0-9_-]+/g, '_')}.pdf`, 'signatures');
      const out = await NousPdf.renderPages(file, pages, Math.min(Math.round(Dimensions.get('window').width * PixelRatio.get()), 1600));
      if (live) setRendered(out.pages);
    })().catch((err: unknown) => { if (live) setFailed(messageOf(err, t('The pages could not be shown.'))); });
    return () => { live = false; };
  }, [conn, client, artifactId, wanted]);
  if (failed) return <Notice text={failed} tone="muted" />;
  if (!rendered) return <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the pages')} />;
  return (
    <View style={styles.gap}>
      {rendered.map((page) => (
        <View key={page.page} style={styles.gapSmall}>
          <Text style={styles.label}>{caps(t('Page {page}', { page: page.page }))}</Text>
          <Sensitive style={[styles.page, { aspectRatio: page.width / page.height }]}>
            <View style={StyleSheet.absoluteFill} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
              {page.uri ? <Image source={{ uri: page.uri }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={t('Page {page}', { page: page.page })} /> : null}
              {width && overlay ? overlay(page.page, page, width) : null}
            </View>
          </Sensitive>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  gap: { gap: space.sm },
  gapSmall: { gap: space.xs },
  flex: { flex: 1 },
  heading: { color: colors.text, fontSize: 16, fontWeight: '700' },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  center: { textAlign: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: space.sm },
  done: { borderLeftWidth: 3, borderLeftColor: colors.accent },
  title: { color: colors.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  page: { width: '100%', backgroundColor: '#ffffff', borderRadius: radius.sm, overflow: 'hidden' },
  spot: { position: 'absolute', borderWidth: 2, borderColor: colors.accent, borderStyle: 'dashed', backgroundColor: 'rgba(97, 210, 195, 0.18)', justifyContent: 'center', alignItems: 'center' },
  spotText: { color: '#0b5d53', fontSize: 11, fontWeight: '700' },
  field: { position: 'absolute', borderWidth: 1, borderColor: '#e0a526', backgroundColor: 'rgba(224, 165, 38, 0.18)' },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 16 },
  choice: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sigBox: { backgroundColor: '#ffffff', borderRadius: radius.sm, overflow: 'hidden' },
  saved: { width: '60%', maxHeight: 120, alignSelf: 'flex-start' },
  libraryRow: { gap: space.sm, paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  chip: { color: colors.bg, backgroundColor: colors.accent, fontSize: 12, fontWeight: '700', borderRadius: 10, paddingHorizontal: space.sm, paddingVertical: 2, overflow: 'hidden' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  option: { flexBasis: '45%', flexGrow: 1, minHeight: 44, padding: space.xs, gap: space.xs, borderRadius: radius.sm, borderWidth: 2, borderColor: colors.border },
  optionOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  optionText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  optionTextOn: { color: colors.text },
  thumb: { height: 48 },
  thumbDraw: { backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.75 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
});
