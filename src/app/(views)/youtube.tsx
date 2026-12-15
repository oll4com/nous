import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, Platform, Pressable, StyleSheet, Text, TextInput, View, type HostInstance, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import {
  addMediaPreset, calendarDate, mediaPresetsOf, parseYouTubeLink, publishTimeReader, removeMediaPreset, searchQueryOf, thumbnailOf, YOUTUBE_HEADERS,
  youTubeResultsOf, youTubeSearch, type MediaPreset, type SearchRange, type SearchResult, type YouTubeTarget,
} from '@/lib/media-logic';
import { useNous } from '@/lib/nous-store';
import { changes } from '@/lib/outbox';
import { DEMO, useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { Chips } from '@/ui/chips';
import { Button, Card, IconButton, Notice, text } from '@/ui/kit';
import { useMediaPlayer } from '@/ui/media-player';
import { NotSaved } from '@/ui/not-saved';
import { SignedOut } from '@/ui/signed-out';

/**
 * YouTube, its own tab (operator nous_msg:c9a15e7f, plan clipboard:-BGLgilwL9Eh; it was a card in Media › Music, plan clipboard:SBll2Q0UViFo):
 * one field searches or plays a pasted link, the presets (a link or search words) are added and removed in place, and the Music library's
 * YouTube links play here. The player belongs to MediaPlayerProvider (ui/media-player.tsx), so it plays on in every other tab.
 */
type LibraryItem = { id: string; title: string; target: YouTubeTarget };
// App Studio's demo build only: /youtube?state=search shows a search's results for the screenshot (public videos, the presets' among them).
const DEMO_RESULTS: SearchResult[] = [
  { videoId: 'DWcJFNfaw9c', title: 'lofi hip hop radio - beats to relax/study to', channel: 'Lofi Girl', channelId: '', length: '', published: '' },
  { videoId: 'n61ULEU7CO0', title: 'Best of lofi hip hop 2021 [beats to relax/study to]', channel: 'Lofi Girl', channelId: '', length: '6:10:58', published: '4 years ago' },
  { videoId: 'CLeZyIID9Bo', title: 'Chill Lofi Mix [chill lo-fi hip hop beats]', channel: 'Settle', channelId: '', length: '1:44:52', published: '2 years ago' },
  { videoId: '4xDzrJKXOOY', title: 'synthwave radio - beats to chill/game to', channel: 'Lofi Girl', channelId: '', length: '', published: '' },
];

// Exact publish times for the app's life: each channel feed and each video is read once (operator nous_msg:b3744e80).
// credentials 'omit': otherwise Android's shared cookie jar (Google sign-in) replaces Cookie SOCS=CAI and YouTube answers its consent page.
const publishTime = publishTimeReader((url) => fetch(url, { headers: YOUTUBE_HEADERS, credentials: 'omit' })
  .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.text(); }));

export default function YouTubeScreen() {
  const { conn } = useSession();
  if (!conn) return <SignedOut />;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <YouTubeView />
    </SafeAreaView>
  );
}

function YouTubeView() {
  const { conn, client } = useSession();
  const { state, queueWrite, uiLanguage } = useNous();
  const t = useT();
  const { target, choice, play, skip, canPrevious, canNext, videoError, root, scrollY, setStage, seat } = useMediaPlayer();
  const { state: demoState } = useLocalSearchParams<{ state?: string }>();
  const demoSearch = DEMO && demoState === 'search';
  const [query, setQuery] = useState(demoSearch ? 'lofi hip hop' : '');
  const [results, setResults] = useState<SearchResult[] | null>(demoSearch ? DEMO_RESULTS : null);
  const [searched, setSearched] = useState(demoSearch ? 'lofi hip hop' : '');
  const [searching, setSearching] = useState(false);
  const [range, setRange] = useState<SearchRange>('any');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [dates, setDates] = useState<Record<string, string>>({});
  const [library, setLibrary] = useState<LibraryItem[] | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  // The chips show the change at once; the outbox takes it to SpaceApp in the background (nous_msg:e90fdeaf).
  const presets = mediaPresetsOf(state?.settings.mediaPresets);
  const presetQueue = presets.flatMap((preset) => { const found = parseYouTubeLink(preset.url); return found ? [{ id: preset.url, target: found }] : []; });
  const savePresets = (next: MediaPreset[]) => queueWrite(changes.nousSettings({ mediaPresets: next }));
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [what, setWhat] = useState('');
  const [presetError, setPresetError] = useState<string | null>(null);
  const typedLink = parseYouTubeLink(query);

  // The Music library (SpaceApp's VibeMusicPlayer): every page, only the links that are YouTube videos or playlists.
  useFocusEffect(useCallback(() => {
    if (!conn) return;
    let stopped = false;
    void (async () => {
      const items: LibraryItem[] = [];
      for (let page = 1, pages = 1; page <= pages; page += 1) {
        const answer = await client.musicLinks(conn, page);
        pages = answer.pagination.totalPages;
        for (const entry of answer.data) {
          const parsed = parseYouTubeLink(entry.url);
          if (parsed) items.push({ id: entry.id, title: entry.title, target: parsed });
        }
      }
      return items;
    })().then((items) => { if (!stopped) { setLibrary(items); setLibraryError(null); } },
      (failure: unknown) => { if (!stopped) setLibraryError(messageOf(failure, t('The Music library could not be read.'))); });
    return () => { stopped = true; };
  }, [conn, client, t]));

  // The player's slot while this tab is in front: the scroll view's frame in the app's root and the slot's place in the scrolled
  // content; the provider lays the app's one player over it. Leaving the tab parks the player (it plays on, out of sight).
  const focused = useRef(false);
  const viewport = useRef<HostInstance>(null);
  const content = useRef<HostInstance>(null);
  const slot = useRef<HostInstance>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const slotTop = useRef<number | null>(null);
  const offset = useRef(0);
  const viewportHeight = useRef(0);
  const rows = useRef(new Map<string, { row: HostInstance; channelId: string }>());
  const measure = useCallback(() => {
    const [host, frame, inner, place] = [root.current, viewport.current, content.current, slot.current];
    if (!focused.current || !host || !frame || !inner || !place) return;
    frame.measureLayout(host, (vx, vy, vw, vh) => place.measureLayout(inner, (x, y, width, height) => {
      slotTop.current = y;
      if (focused.current) setStage({ viewport: { x: vx, y: vy, width: vw, height: vh }, slot: { x, y, width, height } });
    }));
  }, [root, setStage]);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    measure();
    return () => { focused.current = false; setStage(null); };
  }, [measure, setStage]));
  // A new scroll event per return to the front (`seat`), with the place re-measured and the scroll value set again: back from Home
  // the old link had stopped moving the player (operator nous_msg:3c5f2e0d). The listener keeps the offset for that.
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }],
    { useNativeDriver: true, listener: (event: { nativeEvent: { contentOffset: { y: number } } }) => { offset.current = event.nativeEvent.contentOffset.y; } }), [scrollY, seat]);
  useEffect(() => {
    if (!seat) return;
    const frame = requestAnimationFrame(() => { scrollY.setValue(offset.current); measure(); });
    return () => cancelAnimationFrame(frame);
  }, [seat, scrollY, measure]);
  // The page grows or shrinks above the slot (results, the presets panel): the player follows its slot.
  useEffect(() => { const frame = requestAnimationFrame(measure); return () => cancelAnimationFrame(frame); }, [results, editing, presets.length, library, measure]);

  // Only the result rows on screen read their exact date (a watch page is ~150 KB): when they are laid out and when a scroll stops.
  const seen = useCallback(() => {
    const inner = content.current;
    if (!inner) return;
    rows.current.forEach(({ row, channelId }, videoId) => row.measureLayout(inner, (_x, y, _width, height) => {
      if (y + height <= offset.current || y >= offset.current + viewportHeight.current) return;
      void publishTime(videoId, channelId).then((time) => {
        const date = calendarDate(time);
        if (date) setDates((known) => (known[videoId] === date ? known : { ...known, [videoId]: date }));
      });
    }));
  }, []);

  const toPlayer = () => { if (slotTop.current !== null) scroller.current?.scrollTo({ y: Math.max(0, slotTop.current - space.lg), animated: true }); };
  const queueOf = (list: SearchResult[]) => list.map((result) => ({ id: `search:${result.videoId}`, target: { kind: 'video' as const, videoId: result.videoId } }));
  const resultQueue = queueOf(results ?? []);
  // YouTube search in the tab (operator nous_msg:3c5f2e0d): a tap plays the result here, and next and previous walk the results.
  // `autoplay`: a search preset plays its first result at once.
  const search = (words: string, within: SearchRange, autoplay = false) => {
    if (!words.trim()) return;
    const { url, headers } = youTubeSearch(words, within, uiLanguage);
    setSearching(true); setSearchError(null); setSearched(words.trim());
    fetch(url, { headers, credentials: 'omit' }).then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.text(); })
      .then((html) => {
        const found = youTubeResultsOf(html);
        setResults(found);
        const first = queueOf(found)[0];
        if (autoplay && first) { play(first.id, first.target, queueOf(found)); toPlayer(); }
      }, () => setSearchError(t('YouTube search did not answer; try again.')))
      .finally(() => setSearching(false));
  };
  // The one field: a pasted YouTube link plays, anything else searches.
  const go = () => {
    if (typedLink) { play('link', typedLink); setResults(null); toPlayer(); return; }
    search(query, range);
  };
  const playResult = (item: (typeof resultQueue)[number]) => { play(item.id, item.target, resultQueue); toPlayer(); };
  const playPreset = (url: string) => {
    const words = searchQueryOf(url);
    if (words) { setQuery(words); search(words, range, true); return; }
    const item = presetQueue.find((preset) => preset.id === url);
    if (item) { play(item.id, item.target, presetQueue); toPlayer(); }
  };
  const addPreset = () => {
    const next = addMediaPreset(presets, name, what);
    setPresetError(typeof next === 'string' ? t(next) : null);
    if (typeof next !== 'string') { savePresets(next); setName(''); setWhat(''); }
  };

  return (
    <View style={styles.screen}>
      <View ref={viewport} style={styles.screen} collapsable={false} onLayout={(event) => { viewportHeight.current = event.nativeEvent.layout.height; measure(); }}>
      <Animated.ScrollView ref={scroller} onScroll={onScroll} scrollEventThrottle={16} keyboardShouldPersistTaps="handled" onScrollEndDrag={seen} onMomentumScrollEnd={seen}>
      <View ref={content} style={styles.content} collapsable={false} onLayout={measure}>
        <Card>
          {target ? (
            <View ref={slot} style={styles.player} collapsable={false} onLayout={measure}>
              {Platform.OS === 'web'
                // shortcut: the web export (App Studio previews) has no native player, so it shows the plain embed in place, without the mutual pause or playing on in other tabs.
                ? createElement('iframe', { src: target.kind === 'playlist' ? `https://www.youtube.com/embed/videoseries?list=${target.playlistId}` : `https://www.youtube.com/embed/${target.videoId}`, style: { border: 0, width: '100%', height: '100%' }, allow: 'autoplay; encrypted-media', title: t('YouTube player') })
                : null}
            </View>
          ) : <Text style={text.muted}>{t('Search YouTube, paste a link, or choose a preset or a link from your Music library.')}</Text>}
          {videoError ? <Notice text={videoError} /> : null}
          {target ? (
            <View style={styles.row}>
              <View style={styles.flex}><Button label={t('Previous')} icon="skip-back" onPress={() => skip(-1)} disabled={!canPrevious} /></View>
              <View style={styles.flex}><Button label={t('Next')} icon="skip-forward" onPress={() => skip(1)} disabled={!canNext} /></View>
            </View>
          ) : null}
          <View style={styles.field}>
            <TextInput value={query} onChangeText={setQuery} onSubmitEditing={go} style={styles.fieldInput} placeholder={t('Search YouTube or paste a link')}
              placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} returnKeyType={typedLink ? 'go' : 'search'} accessibilityLabel={t('Search YouTube or paste a link')} />
            <IconButton label={typedLink ? t('Play the link') : t('Search')} icon={typedLink ? 'play' : 'search'} tone="primary" onPress={go} disabled={!query.trim()} busy={searching} />
          </View>
          {/* A new range re-runs the search already on screen (operator nous_msg:b50584c3). */}
          <Chips wrap label={t('Upload date')} value={range} onChange={(next) => { setRange(next); if (results && searched) search(searched, next); }}
            options={[{ id: 'any', label: t('Any time') }, { id: 'today', label: t('Today') }, { id: 'week', label: t('This week') }, { id: 'month', label: t('This month') }]} />
          {searchError ? <Notice text={searchError} />
            : results && !results.length ? <Text style={text.muted}>{t('No videos found.')}</Text>
            : results?.map((result, index) => {
              const item = resultQueue[index]!;
              const selected = choice === item.id;
              const published = dates[result.videoId] ?? result.published;
              return (
                <Pressable key={item.id} onPress={() => playResult(item)} accessibilityRole="button" accessibilityState={{ selected }} onLayout={seen}
                  ref={(row) => { if (row) rows.current.set(result.videoId, { row, channelId: result.channelId }); else rows.current.delete(result.videoId); }}
                  accessibilityLabel={[result.title, result.channel, published, result.length].filter(Boolean).join(', ')} style={[styles.item, styles.result, selected && styles.itemSelected]}>
                  <Image source={{ uri: thumbnailOf(result.videoId) }} style={styles.thumb} accessibilityIgnoresInvertColors />
                  <View style={styles.resultText}>
                    <Text style={styles.itemTitle} numberOfLines={2}>{result.title}</Text>
                    {/* two lines: «Κανάλι · πριν από 4 χρόνια · 6:10:58» does not fit one line at 360 pt, and the date or length would be cut */}
                    <Text style={text.muted} numberOfLines={2}>{[result.channel, published, result.length].filter(Boolean).join(' · ')}</Text>
                  </View>
                </Pressable>
              );
            })}
        </Card>

        <Card>
          <View style={styles.head}>
            <Text accessibilityRole="header" style={[styles.cardTitle, styles.flex]}>{t('YouTube presets')}</Text>
            <Button label={editing ? t('Done') : t('Add or remove chips')} icon={editing ? 'check' : 'edit-2'} tone={editing ? 'primary' : 'default'}
              onPress={() => { setEditing(!editing); setPresetError(null); }} disabled={!state} />
          </View>
          {!editing ? (
            <>
              <Chips wrap label={t('YouTube presets')} value={choice} options={presets.map((preset) => ({ id: preset.url, label: t(preset.label) }))} onChange={playPreset} />
              {!presets.length ? <Text style={text.muted}>{t('No chips; add a YouTube link as one.')}</Text> : null}
            </>
          ) : (
            // Editing in place, right under the button (0.6.10 only put a ✕ on chips scrolled out of sight: «does not work»).
            <View style={styles.editor}>
              {presets.map((preset) => {
                const words = searchQueryOf(preset.url);
                return (
                  <View key={preset.url} style={[styles.item, styles.presetRow]}>
                    <View style={styles.flex}>
                      <Text style={styles.itemTitle} numberOfLines={1}>{t(preset.label)}</Text>
                      <Text style={text.muted} numberOfLines={1}>{words ? t('Search: {words}', { words }) : parseYouTubeLink(preset.url)?.kind === 'playlist' ? t('Playlist') : t('Video')}</Text>
                    </View>
                    <IconButton label={t('Remove {name}', { name: t(preset.label) })} icon="trash-2" onPress={() => savePresets(removeMediaPreset(presets, preset.url))} />
                  </View>
                );
              })}
              {!presets.length ? <Text style={text.muted}>{t('No chips; add a YouTube link as one.')}</Text> : null}
              <TextInput value={name} onChangeText={setName} onSubmitEditing={addPreset} style={styles.input} placeholder={t('Name for the chip')} maxLength={80}
                placeholderTextColor={colors.muted} returnKeyType="next" accessibilityLabel={t('Name for the chip')} />
              <TextInput value={what} onChangeText={setWhat} onSubmitEditing={addPreset} style={styles.input} placeholder={t('Search words or a YouTube link')}
                placeholderTextColor={colors.muted} autoCapitalize="none" autoCorrect={false} returnKeyType="done" accessibilityLabel={t('Search words or a YouTube link')} />
              {presetError ? <Notice text={presetError} /> : null}
              <Button label={t('Add the chip')} icon="plus" onPress={addPreset} disabled={!what.trim() || !name.trim()} />
            </View>
          )}
          <NotSaved match={(key) => key === 'nous-settings:mediaPresets'} />
        </Card>

        <Card title={t('Music library')}>
          {libraryError ? <Notice text={libraryError} />
            : !library ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Reading the Music library')} />
            : !library.length ? <Text style={text.muted}>{t('No YouTube links in your Music library yet; add them in SpaceApp.')}</Text>
            : library.map((item) => {
              const selected = choice === item.id;
              return (
                <Pressable key={item.id} onPress={() => { play(item.id, item.target, library); toPlayer(); }} accessibilityRole="button" accessibilityState={{ selected }}
                  style={[styles.item, selected && styles.itemSelected]}>
                  <Text style={styles.itemTitle} numberOfLines={2}>{item.title}</Text>
                  <Text style={text.muted}>{item.target.kind === 'playlist' ? t('Playlist') : t('Video')}</Text>
                </Pressable>
              );
            })}
        </Card>
      </View>
      </Animated.ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { padding: space.lg, gap: space.lg },
  row: { flexDirection: 'row', gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '700', minWidth: 120 },
  player: { aspectRatio: 16 / 9, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#000' },
  field: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  fieldInput: { flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  editor: { gap: space.sm },
  presetRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 0 },
  item: { paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, gap: 2 },
  itemSelected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  itemTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  result: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm },
  thumb: { width: 112, aspectRatio: 16 / 9, borderRadius: radius.sm, backgroundColor: '#000' },
  resultText: { flex: 1, gap: 2 },
});
