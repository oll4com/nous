import { useEvent } from 'expo';
import { useVideoPlayer, type VideoPlayer } from 'expo-video';
import * as ScreenOrientation from 'expo-screen-orientation';
import { createContext, useContext, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Animated, AppState, BackHandler, Platform, StyleSheet, View, type HostInstance } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { fullTunnelUp } from '@/lib/tunnel';
import { CODE_RADIO, embedErrorText, embedHtml, embedNavigation, EMBED_ORIGIN, mediaCard, oembedUrl, parseYouTubeLink, playerFrame, skipOf, type PlayerStage, type QueueItem,
  type VideoInfo, type YouTubeTarget } from '@/lib/media-logic';
import { radius } from '@/lib/theme';
import { useOpenLink } from '@/ui/open-link';

import { KeepShown, NousMediaSession, type KeepShownHandle, type MediaCommand } from '../../modules/nous-media-session';

/**
 * The Media tab's players, owned once above every tab and page (operator nous_msg:8ecb6655, 15/11: switching tabs stopped the sound).
 * The tabs take an inactive screen out of the window, which stopped the YouTube view inside it; here it stays attached. The Media tab
 * reports its slot (`setStage`) and drives `scrollY`; anywhere else the player is parked out of sight and only its sound goes on.
 * Outside the app (operator nous_msg:b366ac76, 15/11) the sound goes on too: the native NousMediaSession shows the media notification,
 * lock screen and headset controls, whose next and previous walk the YouTube playlist and then the list the video was chosen from.
 * The player's full-screen button, or the phone turned on its side on the Media tab, shows the video full screen inside the app.
 */
type Media = {
  radio: VideoPlayer;
  radioOn: boolean;
  toggleRadio(): void;
  target: YouTubeTarget | null;
  /** Which entry plays: a preset's or library item's id, or 'link'. */
  choice: string;
  /** Plays `next`, chosen as `id` from `queue` (the list next and previous walk). */
  play(id: string, next: YouTubeTarget, queue?: QueueItem[]): void;
  /** Next (+1) or previous (-1): inside the YouTube playlist, then along the list the video was chosen from (the Music library). */
  skip(step: 1 | -1): void;
  canPrevious: boolean;
  canNext: boolean;
  videoError: string | null;
  root: RefObject<HostInstance | null>;
  scrollY: Animated.Value;
  setStage(stage: PlayerStage | null): void;
  /** Counts the app's returns to the front and the Media tab's returns; the Media tab re-attaches its scroll to `scrollY` on each. */
  seat: number;
};
const MediaContext = createContext<Media | null>(null);

export function useMediaPlayer(): Media {
  const media = useContext(MediaContext);
  if (!media) throw new Error('useMediaPlayer needs MediaPlayerProvider');
  return media;
}

export function MediaPlayerProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const { open, dialog } = useOpenLink();
  const radio = useVideoPlayer(CODE_RADIO.stream);
  const { isPlaying: radioOn } = useEvent(radio, 'playingChange', { isPlaying: radio.playing });
  const youtube = useRef<{ injectJavaScript(script: string): void }>(null);
  const keepShown = useRef<KeepShownHandle>(null);
  const root = useRef<HostInstance>(null);
  const lastVideo = useRef('');
  const scrollY = useRef(new Animated.Value(0)).current;
  // Back from Home the player stayed at its slot's unscrolled place and no longer followed the scroll (operator nous_msg:3c5f2e0d):
  // a new node per return re-links the native transform, and the Media tab re-attaches its scroll event (media.tsx).
  const [seat, setSeat] = useState(0);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') setSeat((n) => n + 1); });
    return () => subscription.remove();
  }, []);
  const lift = useMemo(() => Animated.multiply(scrollY, -1), [scrollY, seat]);
  const [playing, setPlaying] = useState<YouTubeTarget | null>(null);
  // What the page was made with: the next item loads in that page, so it stays the same while the player lives.
  const [target, setTarget] = useState<YouTubeTarget | null>(null);
  // The page's <html lang>, as SpaceApp G.3 (fc59a06c53): taken with the target, so a language switch never reloads a playing page.
  const { uiLanguage } = useNous();
  const [pageLang, setPageLang] = useState(uiLanguage);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [stage, setStage] = useState<PlayerStage | null>(null);
  // Back to the Media tab from another tab the link had stopped the same way (0.4.3 known issue 4δ): the tab's return is a seat too.
  const staged = stage !== null;
  useEffect(() => { if (staged) setSeat((n) => n + 1); }, [staged]);
  const [choice, setChoice] = useState('');
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [source, setSource] = useState<'radio' | 'youtube' | null>(null);
  const [youtubeState, setYoutubeState] = useState(-1);
  const [video, setVideo] = useState<VideoInfo | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  // Left full screen while the phone was on its side: the tab stays upright for this video, or it would go full screen again at once.
  const [uprightFor, setUprightFor] = useState<YouTubeTarget | null>(null);
  // Native run also works while the app is out of sight (the notification's controls); injectJavaScript waits until it is back.
  const page = (script: string) =>
    keepShown.current?.run ? void keepShown.current.run(script) : youtube.current?.injectJavaScript(`${script};true;`);

  // Starting one pauses the other.
  const play = (id: string, next: YouTubeTarget, list: QueueItem[] = []) => {
    // Outside the app a new page would wait until it is back (like injectJavaScript), so a player that reported once loads it itself.
    if (video && keepShown.current?.run) page(`window.loadTarget(${JSON.stringify(next)})`); else { setPageLang(uiLanguage); setTarget(next); }
    setChoice(id); setQueue(list); setPlaying(next); setVideo(null); setYoutubeState(-1); setVideoError(null); lastVideo.current = ''; setSource('youtube'); radio.pause();
  };
  const toggleRadio = () => {
    if (radioOn) return radio.pause();
    page('window.pausePlayer()');
    setSource('radio');
    radio.play();
  };
  const skip = (step: 1 | -1) => {
    const to = skipOf(step, video, queue, choice);
    if (to === 'playlist') page(`window.skipPlayer(${step})`);
    else if (to) play(to.id, to.target, queue);
  };
  const onMessage = (event: WebViewMessageEvent) => {
    let message: { state?: number; video?: VideoInfo; error?: number; fullscreen?: boolean; landscape?: boolean };
    try { message = JSON.parse(event.nativeEvent.data) as typeof message; } catch { return; }
    if (typeof message.state === 'number') {
      setYoutubeState(message.state);
      if (message.video) { setVideo(message.video); lastVideo.current = message.video.id; }
      if (message.state === 1) { radio.pause(); setSource('youtube'); }
      // Ended: the list goes on (a YouTube playlist goes on by itself, so only past its last video).
      const to = message.state === 0 ? skipOf(1, message.video ?? video, queue, choice) : null;
      if (to && to !== 'playlist') play(to.id, to.target, queue);
    }
    if (typeof message.error === 'number') {
      const code = message.error, id = message.video?.id || (playing?.kind === 'video' ? playing.videoId : '');
      lastVideo.current = id;
      // 101/150 are an owner's refusal or YouTube's bot wall; oEmbed tells them apart (an answer for a video no longer playing is dropped).
      if ((code === 101 || code === 150) && id) void Promise.all([fetch(oembedUrl(id), { credentials: 'omit' }).then((response) => response.status, () => 0), fullTunnelUp().catch(() => false)])
        .then(([status, full]) => { if (lastVideo.current === id) setVideoError(t(embedErrorText(code, status, full))); });
      else setVideoError(t(embedErrorText(code)));
    }
    if (typeof message.fullscreen === 'boolean') {
      setFullscreen(message.fullscreen);
      if (!message.fullscreen && message.landscape) setUprightFor(playing);
    }
  };

  // The system media controls: shown once something played, updated on every change, gone when the app's player goes.
  const card = mediaCard(source, radioOn, youtubeState, video, queue, choice);
  const cardKey = card && JSON.stringify({ ...card, title: t(card.title) });
  useEffect(() => {
    if (!NousMediaSession) return;
    if (cardKey) NousMediaSession.update(JSON.parse(cardKey) as NonNullable<typeof card>);
    else NousMediaSession.stop();
  }, [cardKey]);
  useEffect(() => () => NousMediaSession?.stop(), []);
  const onCommand = useEffectEvent((command: MediaCommand) => {
    if (command === 'next' || command === 'previous') { if (source === 'youtube') skip(command === 'next' ? 1 : -1); return; }
    if (source === 'radio') return command === 'play' ? radio.play() : radio.pause();
    page(command === 'play' ? 'window.playPlayer()' : 'window.pausePlayer()');
  });
  useEffect(() => {
    const subscription = NousMediaSession?.addListener('onCommand', ({ command }) => onCommand(command));
    return () => subscription?.remove();
  }, []);

  // Full screen: Back leaves it (not the app or the tab); on the Media tab the phone may turn, and turning it shows the video full screen.
  useEffect(() => {
    if (!fullscreen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { page('window.exitFull()'); return true; });
    return () => subscription.remove();
  }, [fullscreen]);
  const turnable = Platform.OS !== 'web' && stage !== null && playing !== null && uprightFor !== playing;
  useEffect(() => {
    if (!turnable) return;
    void ScreenOrientation.unlockAsync();
    return () => { void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP); };
  }, [turnable]);
  const navigate = (request: { url: string; isTopFrame: boolean }) => {
    const verdict = embedNavigation(request.url, request.isTopFrame);
    const video = verdict === 'play' ? parseYouTubeLink(request.url) : null;
    if (video) play('link', video);
    if (verdict === 'open') void open(request.url);
    return verdict === 'load';
  };

  const frame = playerFrame(stage);
  return (
    <MediaContext.Provider value={{ radio, radioOn, toggleRadio, target: playing, choice, play, skip,
      canPrevious: skipOf(-1, video, queue, choice) !== null, canNext: skipOf(1, video, queue, choice) !== null, videoError, root, scrollY, setStage, seat }}>
      <View ref={root} style={styles.root} collapsable={false}>
        {children}
        {/* The web export (App Studio previews) has no WebView; media.tsx shows its plain embed in place. */}
        {target && Platform.OS !== 'web' ? (
          // One tree in both states, so the WebView is never remounted: only the frame moves between the tab's slot and the parked corner.
          <View style={[styles.clip, frame.clip]} pointerEvents={frame.shown ? 'box-none' : 'none'}
            importantForAccessibility={frame.shown ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!frame.shown}>
            <Animated.View style={[styles.player, frame.player, frame.shown && { transform: [{ translateY: lift }] }]}>
              {/* WebView.d.ts types it without a ref, though it forwards one (WebView.android.d.ts). */}
              {/* originWhitelist '*' hands every navigation to `navigate`; the library itself would open the rest without the link confirm. */}
              {/* KeepShown: outside the app the page stays "visible", or Chromium pauses YouTube there (operator nous_msg:62ac06b9). */}
              <KeepShown ref={keepShown} style={styles.web}>
                <WebView ref={youtube as never} source={{ html: embedHtml(target, pageLang), baseUrl: EMBED_ORIGIN }} onMessage={onMessage} allowsInlineMediaPlayback
                  originWhitelist={['*']} onShouldStartLoadWithRequest={navigate} setSupportMultipleWindows={false} allowFileAccess={false}
                  mediaPlaybackRequiresUserAction={false} allowsFullscreenVideo style={styles.web} accessibilityLabel={t('YouTube player')} />
              </KeepShown>
            </Animated.View>
          </View>
        ) : null}
      </View>
      {dialog}
    </MediaContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  clip: { position: 'absolute', overflow: 'hidden' },
  player: { position: 'absolute', overflow: 'hidden', borderRadius: radius.md, backgroundColor: '#000' },
  web: { flex: 1, backgroundColor: '#000' },
});
