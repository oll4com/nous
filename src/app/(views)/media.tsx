import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { CODE_RADIO, nowPlayingOf } from '@/lib/media-logic';
import { useSession } from '@/lib/session';
import { colors, space } from '@/lib/theme';
import { Chips } from '@/ui/chips';
import { Button, Card, text } from '@/ui/kit';
import { useMediaPlayer } from '@/ui/media-player';
import { MediaPhotos } from '@/ui/media-photos';
import { useOpenLink } from '@/ui/open-link';
import { SignedOut } from '@/ui/signed-out';

/** The Media tab (plan clipboard:SBll2Q0UViFo): Photos and Music, the Code Radio; the players belong to MediaPlayerProvider (ui/media-player.tsx). */
const NOW_PLAYING_MS = 15_000;

/** Media: Photos first, then Music (operator nous_msg:b2b98095, decision A 30/11: photos are part of the Media tab). */
export default function MediaScreen() {
  const t = useT();
  const { conn } = useSession();
  const { section: asked, at } = useLocalSearchParams<{ section?: string; at?: string }>();
  const [section, setSection] = useState<'photos' | 'music'>(asked === 'music' ? 'music' : 'photos');
  useEffect(() => { if (asked === 'music') setSection('music'); }, [asked, at]);
  if (!conn) return <SignedOut />;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <View style={styles.switch}>
        <Chips label={t('Media')} value={section} onChange={setSection} options={[{ id: 'photos', label: t('Photos') }, { id: 'music', label: t('Music') }]} />
      </View>
      {section === 'photos' ? <MediaPhotos /> : <RadioView />}
    </SafeAreaView>
  );
}

/** Music is the radio (operator nous_msg:c9a15e7f: «η μουσική στην ουσία είναι το ραδιόφωνο»); YouTube has its own tab (app/(views)/youtube.tsx). */
function RadioView() {
  const t = useT();
  const { open, dialog } = useOpenLink();
  const { radioOn, toggleRadio } = useMediaPlayer();
  const [song, setSong] = useState<ReturnType<typeof nowPlayingOf>>(null);

  // The radio's song, read while it plays and the app is in front.
  useFocusEffect(useCallback(() => {
    if (!radioOn) return;
    let stopped = false;
    const read = () => void fetch(CODE_RADIO.nowPlaying).then((response) => response.json()).then((payload: unknown) => { if (!stopped) setSong(nowPlayingOf(payload)); }, () => undefined);
    read();
    const timer = setInterval(() => { if (AppState.currentState === 'active') read(); }, NOW_PLAYING_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [radioOn]));

  return (
    <>
    <ScrollView contentContainerStyle={styles.content}>
      <Card title={t('Code Radio')}>
        <Text style={text.muted} accessibilityLiveRegion="polite">
          {radioOn && song ? `${song.title}${song.artist ? ` · ${song.artist}` : ''}` : t('Music for programmers, around the clock (freeCodeCamp).')}
        </Text>
        {radioOn && song?.listeners != null ? <Text style={text.muted}>{t('{count} listening', { count: song.listeners })}</Text> : null}
        <View style={styles.row}>
          <View style={styles.flex}><Button label={radioOn ? t('Pause') : t('Play')} icon={radioOn ? 'pause' : 'play'} tone="primary" onPress={toggleRadio} /></View>
          <View style={styles.flex}><Button label={t('Open the site')} icon="external-link" onPress={() => void open(CODE_RADIO.site)} /></View>
        </View>
      </Card>
    </ScrollView>
    {dialog}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  switch: { paddingHorizontal: space.lg, paddingTop: space.md },
  flex: { flex: 1 },
  content: { padding: space.lg, gap: space.lg },
  row: { flexDirection: 'row', gap: space.sm },
});
