// The Media view's pure parts (no React Native imports, so media-logic.check.ts runs under plain Node).

/** SpaceApp's Code Radio (apps/web/src/features/vibe-music/VibeMusicPlayer.tsx). */
export const CODE_RADIO = {
  stream: 'https://coderadio-admin-v2.freecodecamp.org/listen/coderadio/radio.mp3',
  nowPlaying: 'https://coderadio-admin-v2.freecodecamp.org/api/nowplaying_static/coderadio.json',
  site: 'https://coderadio.freecodecamp.org/',
} as const;

export type YouTubeTarget = { kind: 'playlist'; playlistId: string } | { kind: 'video'; videoId: string };

/** Presets checked through YouTube oEmbed on 14/11/2026. */
export const YOUTUBE_PRESETS: Array<{ id: string; label: string; target: YouTubeTarget }> = [
  { id: 'lofi', label: 'Lofi', target: { kind: 'video', videoId: 'DWcJFNfaw9c' } },
  { id: 'synthwave', label: 'Synthwave', target: { kind: 'video', videoId: '4xDzrJKXOOY' } },
  { id: 'focus', label: 'Focus', target: { kind: 'video', videoId: 'lTRiuFIWV54' } },
  { id: 'beats', label: 'Beats', target: { kind: 'video', videoId: '5yx6BWlEVcY' } },
];

/** SpaceApp's parseYouTubeLink (youtubePlaylistPlayer.ts): a playlist's `list=` wins over its video. */
export function parseYouTubeLink(url: string): YouTubeTarget | null {
  let parsed: URL;
  try { parsed = new URL(url.trim()); } catch { return null; }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'youtube.com' && host !== 'm.youtube.com' && host !== 'music.youtube.com' && host !== 'youtu.be') return null;
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const list = parsed.searchParams.get('list');
  if (list && /^[A-Za-z0-9_-]{8,}$/.test(list)) return { kind: 'playlist', playlistId: list };
  const segments = parsed.pathname.split('/').filter(Boolean);
  const videoId = host === 'youtu.be' ? segments[0]
    : ['live', 'shorts', 'embed', 'v'].includes(segments[0] ?? '') ? segments[1]
    : parsed.searchParams.get('v');
  return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? { kind: 'video', videoId } : null;
}

const YOUTUBE_HOSTS = ['youtube.com', 'youtu.be', 'youtube-nocookie.com'];
const isYouTubeHost = (url: string) => {
  try { const host = new URL(url).hostname.toLowerCase(); return YOUTUBE_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`)); } catch { return false; }
};

export const watchUrl = (target: YouTubeTarget) => target.kind === 'playlist'
  ? `https://www.youtube.com/playlist?list=${target.playlistId}` : `https://www.youtube.com/watch?v=${target.videoId}`;

/**
 * The YouTube chips the operator keeps (nous_msg:e90fdeaf): SpaceApp's Nous settings `mediaPresets`, the same on every device. Unset
 * shows the built-in presets; once saved, the list replaces them, so a built-in chip can be removed too.
 */
export type MediaPreset = { label: string; url: string };
export const DEFAULT_MEDIA_PRESETS: MediaPreset[] = YOUTUBE_PRESETS.map((preset) => ({ label: preset.label, url: watchUrl(preset.target) }));
export const mediaPresetsOf = (saved: MediaPreset[] | undefined): MediaPreset[] => saved ?? DEFAULT_MEDIA_PRESETS;
/** A search preset is stored as YouTube's results link, so SpaceApp's `mediaPresets` (label + https url) keeps it unchanged (plan clipboard:-BGLgilwL9Eh). */
export const searchPresetUrl = (words: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(words.trim())}`;
/** The search words of a search preset, or null for a video or playlist link. */
export function searchQueryOf(url: string): string | null {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return null; }
  if (!isYouTubeHost(url) || parsed.pathname !== '/results') return null;
  return parsed.searchParams.get('search_query')?.trim() || null;
}
/** The list with the link or search words added last under its name (the same target again replaces it), or the reason it is refused. */
export function addMediaPreset(list: MediaPreset[], name: string, linkOrWords: string): MediaPreset[] | string {
  const typed = linkOrWords.trim();
  const target = parseYouTubeLink(typed);
  // Anything that looks like a link but is no YouTube video or playlist is refused; plain words become a search.
  if (!target && (/^[a-z][a-z0-9+.-]*:/i.test(typed) || /^[^\s]+\.[a-z]{2,}\//i.test(typed))) return 'This is not a YouTube video or playlist link.';
  if (!typed) return 'Type search words or paste a YouTube link.';
  const label = name.trim().slice(0, 80); // SpaceApp's schema takes 1-80 characters.
  if (!label) return 'Give the chip a name.';
  const url = target ? watchUrl(target) : searchPresetUrl(typed.slice(0, 500));
  return [...list.filter((preset) => preset.url !== url), { label, url }];
}
export const removeMediaPreset = (list: MediaPreset[], url: string) => list.filter((preset) => preset.url !== url);

/** The page's origin: YouTube refuses an embed without a Referer (error 153), so the WebView loads the HTML with this base URL. */
export const EMBED_ORIGIN = 'https://space.oll4.com';

/** The only hosts (and their subdomains) a frame inside the player may load: YouTube's embed and its video and image hosts. */
export const EMBED_FRAME_HOSTS = ['youtube.com', 'youtube-nocookie.com', 'googlevideo.com', 'ytimg.com'];

function frameHostAllowed(url: string): boolean {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return false; }
  const host = parsed.hostname.toLowerCase();
  return parsed.protocol === 'https:' && EMBED_FRAME_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

/**
 * Where the player may navigate (MASVS PLATFORM-2 deviation, see masvs.check.ts): the page stays the only top frame. A YouTube video
 * or playlist that tries to take it (a tap on the title, an end-screen video) plays in the app's player; any other YouTube page and
 * every other scheme (intent://, vnd.youtube:) goes nowhere, so the YouTube app never opens (operator nous_msg:3c5f2e0d); the rest
 * goes through the app's link confirm. Frames inside it load only from EMBED_FRAME_HOSTS over https; Android asks only for top
 * frames, iOS for every frame.
 */
export function embedNavigation(url: string, topFrame: boolean): 'load' | 'play' | 'open' | 'block' {
  if (topFrame) {
    if (url === 'about:blank' || url.replace(/\/$/, '') === EMBED_ORIGIN) return 'load';
    if (isYouTubeHost(url)) return parseYouTubeLink(url) ? 'play' : 'block';
    return /^https:\/\//.test(url) ? 'open' : 'block';
  }
  return /^about:(blank|srcdoc)$/.test(url) || frameHostAllowed(url) ? 'load' : 'block';
}

/**
 * The IFrame API page for one target. It posts {state, video} on every change (1 playing, 2 paused, 0 ended, -1 unstarted, 3 buffering),
 * {error} on a failed embed and {fullscreen} when it enters or leaves full screen; the app drives it with `window.pausePlayer()`,
 * `playPlayer()`, `skipPlayer(±1)` (inside a playlist), `loadTarget(target)` (another item in the same page) and `exitFull()`. Turning the phone on its side puts the player full screen.
 */
export function embedHtml(target: YouTubeTarget, lang: 'en' | 'el' | 'th' = 'en'): string {
  const source = target.kind === 'playlist' ? { listType: 'playlist', list: target.playlistId } : {};
  const videoId = target.kind === 'video' ? target.videoId : '';
  return `<!doctype html><html lang="${lang}"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000}#p{width:100%;height:100%}</style></head><body><div id="p"></div>
<script>
var post=function(m){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(m))};
var player;
window.pausePlayer=function(){player&&player.pauseVideo&&player.pauseVideo()};
window.playPlayer=function(){player&&player.playVideo&&player.playVideo()};
window.skipPlayer=function(step){player&&player.nextVideo&&(step>0?player.nextVideo():player.previousVideo())};
window.exitFull=function(){document.fullscreenElement&&document.exitFullscreen()};
window.loadTarget=function(t){player&&player.loadVideoById&&(t.kind==='playlist'?player.loadPlaylist({list:t.playlistId,listType:'playlist'}):player.loadVideoById(t.videoId))};
var video=function(){var d=player.getVideoData?player.getVideoData():{},l=player.getPlaylist&&player.getPlaylist();
return{id:d.video_id||'',title:d.title||'',author:d.author||'',index:player.getPlaylistIndex?player.getPlaylistIndex():-1,count:l?l.length:0}};
var landscape=function(){return screen.orientation?screen.orientation.type.indexOf('landscape')===0:Math.abs(window.orientation)===90};
document.addEventListener('fullscreenchange',function(){post({fullscreen:!!document.fullscreenElement,landscape:landscape()})});
window.addEventListener('orientationchange',function(){var f=document.querySelector('iframe');
if(landscape()&&!document.fullscreenElement&&f&&f.requestFullscreen)f.requestFullscreen().catch(function(){});
else if(!landscape()&&document.fullscreenElement)document.exitFullscreen()});
window.onYouTubeIframeAPIReady=function(){player=new YT.Player('p',{width:'100%',height:'100%',videoId:${JSON.stringify(videoId)},
playerVars:Object.assign({playsinline:1,autoplay:1,rel:0,origin:${JSON.stringify(EMBED_ORIGIN)}},${JSON.stringify(source)}),
events:{onStateChange:function(e){post({state:e.data,video:video()})},onError:function(e){post({error:e.data,video:video()})}}})};
</script><script src="https://www.youtube.com/iframe_api"></script></body></html>`;
}

/** What the player page reports about the video it plays: its id, title and channel, and its place in a playlist (index -1, count 0 outside one). */
export type VideoInfo = { id: string; title: string; author: string; index: number; count: number };
/** One entry of the list a video was chosen from (the presets, the Music library). */
export type QueueItem = { id: string; target: YouTubeTarget };

/** Where next (+1) or previous (-1) goes: inside the playing YouTube playlist first, then along the list the item was chosen from. */
export function skipOf(step: 1 | -1, video: VideoInfo | null, queue: QueueItem[], choice: string): 'playlist' | QueueItem | null {
  if (video && video.count > 0 && video.index + step >= 0 && video.index + step < video.count) return 'playlist';
  const at = queue.findIndex((item) => item.id === choice);
  return at < 0 ? null : queue[at + step] ?? null;
}

/** The system media controls' card (notification, lock screen, headset buttons) for what plays, or null when nothing was started. */
export function mediaCard(source: 'radio' | 'youtube' | null, radioOn: boolean, youtubeState: number, video: VideoInfo | null, queue: QueueItem[], choice: string) {
  if (source === 'radio') return { title: 'Code Radio', artist: 'freeCodeCamp', artwork: null, playing: radioOn, canPrevious: false, canNext: false };
  if (source !== 'youtube') return null;
  return {
    title: video?.title || 'YouTube', artist: video?.author ?? '', artwork: video?.id ? `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg` : null,
    playing: youtubeState === 1 || youtubeState === 3, canPrevious: skipOf(-1, video, queue, choice) !== null, canNext: skipOf(1, video, queue, choice) !== null,
  };
}

/**
 * The IFrame API's error codes in words (https://developers.google.com/youtube/iframe_api_reference#onError). 101/150 also come from
 * YouTube's bot wall ("Sign in to confirm you're not a bot", VM222 lab 4/12), so only oEmbed's 401 (`oembed`, embedding off) blames the owner.
 */
export function embedErrorText(code: number, oembed?: number, fullTunnelUp = false): string {
  if (code === 2) return 'This YouTube link is not valid.';
  if (code === 5) return 'This video cannot play in the app.';
  if (code === 100) return 'This video was removed or is private.';
  if (code === 101 || code === 150) {
    if (oembed === 401) return 'Its owner does not allow it to play outside YouTube; choose another video.';
    // The wall follows the address YouTube sees (nous_msg:79e72adb): the Google sign-in is SpaceApp's, never YouTube's in the player.
    return fullTunnelUp ? "Nous's WireGuard tunnel sends all of the phone's traffic through the server, and YouTube asks that address to sign in to confirm it is not a bot. Turn the tunnel off, or use a config whose AllowedIPs hold only SpaceApp's addresses."
      : "YouTube asks this connection to sign in to confirm it is not a bot. A VPN or a server's address causes this; your Google sign-in in Nous does not sign the player in to YouTube. Turn the VPN off or try another network.";
  }
  return 'YouTube could not play it.';
}

/** YouTube's oEmbed for one video: 200 when it may be embedded, 401 when its owner turned embedding off. */
export const oembedUrl = (videoId: string) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}`;

/**
 * YouTube search inside the Media tab (operator nous_msg:3c5f2e0d): the results page of youtube.com, read like SpaceApp's
 * /api/youtube/search does (its ytInitialData), so nothing leaves the app. A phone's user agent is sent to m.youtube.com without
 * that data, hence the desktop one; SOCS=CAI skips the EU consent page.
 */
// YouTube's own upload-date filter (its `sp` on the results page; checked live 15/11, operator nous_msg:b50584c3).
export const SEARCH_RANGES = { any: '', today: 'EgIIAg==', week: 'EgIIAw==', month: 'EgIIBA==' } as const;
export type SearchRange = keyof typeof SEARCH_RANGES;
// Greek and Thai ask YouTube for dates in that language («πριν από 7 ώρες», operator: the publish date per video); anything else stays English.
const ACCEPT: Record<string, string> = { el: 'el-GR,el;q=0.9,en;q=0.8', th: 'th-TH,th;q=0.9,en;q=0.8', en: 'en-US,en;q=0.9' };
/** youtube.com as a desktop browser asks for it (a phone's agent gets m.youtube.com without the data), consent skipped. */
export const YOUTUBE_HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36', Cookie: 'SOCS=CAI' };
export const youTubeSearch = (query: string, range: SearchRange = 'any', lang = 'en') => ({
  url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}&hl=${ACCEPT[lang] ? lang : 'en'}${SEARCH_RANGES[range] ? `&sp=${encodeURIComponent(SEARCH_RANGES[range])}` : ''}`,
  headers: { ...YOUTUBE_HEADERS, 'Accept-Language': ACCEPT[lang] ?? ACCEPT.en },
});
export type SearchResult = { videoId: string; title: string; channel: string; channelId: string; length: string; published: string };
type Runs = { runs?: Array<{ text?: unknown; navigationEndpoint?: { browseEndpoint?: { browseId?: unknown } } }>; simpleText?: unknown } | undefined;
type LockupText = { content?: unknown; commandRuns?: Array<{ onTap?: { innertubeCommand?: { browseEndpoint?: { browseId?: unknown } } } }> };
type LockupPart = { text?: LockupText; avatarStack?: { avatarStackViewModel?: { text?: LockupText } } };
type Lockup = { contentId?: unknown; contentType?: unknown;
  contentImage?: { thumbnailViewModel?: { overlays?: Array<{ thumbnailBottomOverlayViewModel?: { badges?: Array<{ thumbnailBadgeViewModel?: { text?: unknown } }> } }> } };
  metadata?: { lockupMetadataViewModel?: { title?: { content?: unknown }; metadata?: { contentMetadataViewModel?: { metadataRows?: Array<{ metadataParts?: LockupPart[] }> } } } } };
const textOf = (value: Runs) => typeof value?.simpleText === 'string' ? value.simpleText
  : (value?.runs ?? []).map((run) => (typeof run.text === 'string' ? run.text : '')).join('');
/** The videos of a results page (every videoRenderer or video lockupViewModel, in page order, each once), or [] for any other page (a consent page, a change of YouTube's shape). */
export function youTubeResultsOf(html: string, max = 20): SearchResult[] {
  const match = /ytInitialData = (\{.*?\});<\/script>/s.exec(html);
  let data: unknown;
  try { data = match ? JSON.parse(match[1]!) : null; } catch { return []; }
  const results: SearchResult[] = [];
  const walk = (node: unknown): void => {
    if (results.length >= max || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    const video = (node as { videoRenderer?: { videoId?: unknown; title?: Runs; ownerText?: Runs; lengthText?: Runs; publishedTimeText?: Runs } }).videoRenderer;
    if (video && typeof video.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(video.videoId) && !results.some((result) => result.videoId === video.videoId)) {
      const channelId = video.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId;
      results.push({ videoId: video.videoId, title: textOf(video.title), channel: textOf(video.ownerText), channelId: typeof channelId === 'string' && /^UC[A-Za-z0-9_-]{22}$/.test(channelId) ? channelId : '',
        length: textOf(video.lengthText), published: textOf(video.publishedTimeText) });
      return;
    }
    // YouTube serves some results pages (about 1 in 8, checked 6/12) as lockupViewModel only, without videoRenderer.
    const lockup = (node as { lockupViewModel?: Lockup }).lockupViewModel;
    if (lockup) {
      const videoId = lockup.contentId;
      if (lockup.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' && typeof videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(videoId) && !results.some((result) => result.videoId === videoId)) {
        const meta = lockup.metadata?.lockupMetadataViewModel;
        const byline = meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts ?? [];
        // The byline is channel (beside its avatar when it has one), views, upload time; a live stream has no third part.
        const owner = byline[0]?.text ?? byline[0]?.avatarStack?.avatarStackViewModel?.text;
        const channelId = owner?.commandRuns?.[0]?.onTap?.innertubeCommand?.browseEndpoint?.browseId;
        const badges = (lockup.contentImage?.thumbnailViewModel?.overlays ?? []).flatMap((overlay) => overlay.thumbnailBottomOverlayViewModel?.badges ?? []);
        const length = badges.map((badge) => badge.thumbnailBadgeViewModel?.text).find((text) => typeof text === 'string' && /^\d+(:\d\d)+$/.test(text));
        const published = byline[2]?.text?.content;
        results.push({ videoId, title: typeof meta?.title?.content === 'string' ? meta.title.content : '', channel: typeof owner?.content === 'string' ? owner.content : '',
          channelId: typeof channelId === 'string' && /^UC[A-Za-z0-9_-]{22}$/.test(channelId) ? channelId : '', length: typeof length === 'string' ? length : '', published: typeof published === 'string' ? published : '' });
      }
      return;
    }
    Object.values(node).forEach(walk);
  };
  walk(data);
  return results;
}
/** A result's picture, from the video id only (never a URL the page gave). */
export const thumbnailOf = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

/**
 * A result's publish date (operator nous_msg:b3744e80: the date, not «πριν από 3 ημ.»). Only an exact time counts: the channel's feed
 * (its 15 newest uploads, ~5 KB, read even where YouTube asks a server to sign in) or else the watch page's microformat (~150 KB).
 * The search page's «10h ago» is rounded and the watch page's «Nov 15, 2026» is a Pacific date (a day off in Athens or Bangkok for
 * much of the day, checked 16/11), so neither becomes a date; without an exact time the row keeps YouTube's relative text.
 */
export const channelFeedUrl = (channelId: string) => `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
/** Each entry's video id and its `<published>` time from a channel's feed. */
export function feedPublishTimes(xml: string): Record<string, string> {
  const times: Record<string, string> = {};
  for (const [, videoId, at] of xml.matchAll(/<entry>[\s\S]*?<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>[\s\S]*?<published>([^<]+)<\/published>/g)) times[videoId!] = at!;
  return times;
}
/** The watch page's exact publish time (microformat, or its datePublished meta), never its display text. */
export const watchPublishTime = (html: string) =>
  /"publishDate":"(\d{4}-\d\d-\d\dT[^"]+)"/.exec(html)?.[1] ?? /itemprop="datePublished" content="(\d{4}-\d\d-\d\dT[^"]+)"/.exec(html)?.[1] ?? null;
/** An exact time as the phone's own calendar date, 13/11/2026; null for anything that is not one. */
export function calendarDate(time: string | null): string | null {
  const at = time && /T\d\d:\d\d/.test(time) ? new Date(time) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(at.getDate())}/${two(at.getMonth() + 1)}/${at.getFullYear()}`;
}
/** Reads publish times through `get` (a URL to its text), each feed and each video once; a failed read is not kept, so it is tried again. */
export function publishTimeReader(get: (url: string) => Promise<string>) {
  const feeds = new Map<string, Promise<Record<string, string>>>();
  const times = new Map<string, Promise<string | null>>();
  const feedOf = (channelId: string) => {
    const known: Promise<Record<string, string>> = feeds.get(channelId) ?? get(channelFeedUrl(channelId)).then(feedPublishTimes, () => { feeds.delete(channelId); return {}; });
    feeds.set(channelId, known);
    return known;
  };
  return (videoId: string, channelId: string): Promise<string | null> => {
    const time = times.get(videoId) ?? (channelId ? feedOf(channelId) : Promise.resolve({} as Record<string, string>))
      .then((known) => known[videoId] ?? get(watchUrl({ kind: 'video', videoId })).then(watchPublishTime))
      .catch(() => { times.delete(videoId); return null; });
    times.set(videoId, time);
    return time;
  };
}

/** Code Radio's now-playing song (AzuraCast nowplaying_static), or null on any other shape. */
export function nowPlayingOf(payload: unknown): { title: string; artist: string; listeners: number | null } | null {
  const data = payload as { now_playing?: { song?: { title?: unknown; artist?: unknown } }; listeners?: { current?: unknown } } | null;
  const song = data?.now_playing?.song;
  if (!song || typeof song.title !== 'string') return null;
  return { title: song.title, artist: typeof song.artist === 'string' ? song.artist : '', listeners: typeof data?.listeners?.current === 'number' ? data.listeners.current : null };
}

export type Rect = { x: number; y: number; width: number; height: number };
/** Where the Media tab shows the player: its scroll view's frame in the app's root view, and the player's slot inside the scrolled content. */
export type PlayerStage = { viewport: Rect; slot: Rect };

/** YouTube's smallest embed viewport (IFrame API: "at least 200px by 200px"); a player this small streams YouTube's lowest quality. */
export const PARKED_SIZE = 200;

/**
 * The app-level player's frame: on the Media tab it covers the tab's slot, clipped to the tab's scroll view (the scroll then moves it);
 * on any other tab or page it stays mounted and attached, so the sound goes on, but parked out of sight at YouTube's minimum size.
 */
export function playerFrame(stage: PlayerStage | null) {
  if (!stage) return { shown: false, clip: { left: 0, top: 0, width: PARKED_SIZE, height: PARKED_SIZE, opacity: 0 }, player: { left: 0, top: 0, width: PARKED_SIZE, height: PARKED_SIZE } };
  const { viewport, slot } = stage;
  return { shown: true, clip: { left: viewport.x, top: viewport.y, width: viewport.width, height: viewport.height, opacity: 1 }, player: { left: slot.x, top: slot.y, width: slot.width, height: slot.height } };
}
