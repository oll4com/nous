// Self-check: node src/lib/media-logic.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { addMediaPreset, calendarDate, channelFeedUrl, DEFAULT_MEDIA_PRESETS, embedErrorText, embedHtml, embedNavigation, mediaCard, mediaPresetsOf, feedPublishTimes, nowPlayingOf, parseYouTubeLink, PARKED_SIZE, playerFrame, publishTimeReader, removeMediaPreset, searchPresetUrl, searchQueryOf, skipOf, watchPublishTime, watchUrl, YOUTUBE_PRESETS, youTubeResultsOf, youTubeSearch } from './media-logic.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

assert.deepEqual(parseYouTubeLink('https://www.youtube.com/watch?v=4xDzrJKXOOY'), { kind: 'video', videoId: '4xDzrJKXOOY' });
assert.deepEqual(parseYouTubeLink(' https://youtu.be/4xDzrJKXOOY?t=3 '), { kind: 'video', videoId: '4xDzrJKXOOY' });
assert.deepEqual(parseYouTubeLink('https://m.youtube.com/shorts/4xDzrJKXOOY'), { kind: 'video', videoId: '4xDzrJKXOOY' });
assert.deepEqual(parseYouTubeLink('https://www.youtube.com/watch?v=4xDzrJKXOOY&list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG'), { kind: 'playlist', playlistId: 'PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG' }, 'the list wins');
assert.deepEqual(parseYouTubeLink('https://music.youtube.com/playlist?list=PLx0sYbCqOb8'), { kind: 'playlist', playlistId: 'PLx0sYbCqOb8' });
assert.equal(parseYouTubeLink('https://evil.example/watch?v=4xDzrJKXOOY'), null, 'other hosts');
assert.equal(parseYouTubeLink('javascript:alert(1)'), null);
assert.equal(parseYouTubeLink('https://www.youtube.com/watch?v=short'), null);
assert.equal(parseYouTubeLink('not a url'), null);
assert.equal(watchUrl({ kind: 'playlist', playlistId: 'PLx0sYbCqOb8' }), 'https://www.youtube.com/playlist?list=PLx0sYbCqOb8');
for (const preset of YOUTUBE_PRESETS) assert.deepEqual(parseYouTubeLink(watchUrl(preset.target)), preset.target, preset.label);
// Ids go into the page only through JSON.stringify, which the parser already limits to [A-Za-z0-9_-].
assert.ok(embedHtml({ kind: 'video', videoId: '4xDzrJKXOOY' }).includes('videoId:"4xDzrJKXOOY"'));
assert.ok(embedHtml({ kind: 'playlist', playlistId: 'PLx0sYbCqOb8' }).includes('"listType":"playlist","list":"PLx0sYbCqOb8"'));
// The page speaks the app's language (SpaceApp G.3 sets <html lang>): Greek in a Greek app, English otherwise.
assert.ok(embedHtml({ kind: 'video', videoId: '4xDzrJKXOOY' }, 'el').includes('<html lang="el">'));
assert.ok(embedHtml({ kind: 'video', videoId: '4xDzrJKXOOY' }).includes('<html lang="en">'));
// Next and previous: inside a playlist first, then along the list the item was chosen from; nothing past either end.
const solo = { id: 'DWcJFNfaw9c', title: 'Lofi', author: 'Lofi Girl', index: -1, count: 0 };
assert.equal(skipOf(1, solo, YOUTUBE_PRESETS, 'lofi'), YOUTUBE_PRESETS[1]);
assert.equal(skipOf(-1, solo, YOUTUBE_PRESETS, 'lofi'), null);
assert.equal(skipOf(1, solo, YOUTUBE_PRESETS, 'beats'), null);
assert.equal(skipOf(1, solo, [], 'link'), null, 'a pasted link has no list');
assert.equal(skipOf(1, { ...solo, index: 0, count: 3 }, YOUTUBE_PRESETS, 'link'), 'playlist');
assert.equal(skipOf(-1, { ...solo, index: 2, count: 3 }, [], 'link'), 'playlist');
assert.equal(skipOf(1, { ...solo, index: 2, count: 3 }, YOUTUBE_PRESETS, 'focus'), YOUTUBE_PRESETS[3], 'the playlist ended: the list goes on');
assert.equal(mediaCard(null, false, -1, null, [], ''), null, 'nothing started: no notification');
assert.deepEqual(mediaCard('radio', true, -1, null, [], ''), { title: 'Code Radio', artist: 'freeCodeCamp', artwork: null, playing: true, canPrevious: false, canNext: false });
assert.deepEqual(mediaCard('youtube', false, 1, solo, YOUTUBE_PRESETS, 'synthwave'),
  { title: 'Lofi', artist: 'Lofi Girl', artwork: 'https://i.ytimg.com/vi/DWcJFNfaw9c/hqdefault.jpg', playing: true, canPrevious: true, canNext: true });
assert.equal(mediaCard('youtube', false, 2, null, [], 'link')?.title, 'YouTube', 'before the page knows the title');
assert.equal(mediaCard('youtube', false, 2, null, [], 'link')?.playing, false);
assert.ok(embedHtml({ kind: 'video', videoId: '4xDzrJKXOOY' }).includes('fullscreenchange'), 'the page reports full screen');
assert.ok(embedHtml({ kind: 'video', videoId: '4xDzrJKXOOY' }).includes('window.loadTarget=function(t)'), 'the page loads the next item itself');
assert.deepEqual(nowPlayingOf({ now_playing: { song: { title: 'Azahar', artist: 'Juan RIOS' } }, listeners: { current: 64 } }), { title: 'Azahar', artist: 'Juan RIOS', listeners: 64 });
assert.equal(nowPlayingOf({ now_playing: {} }), null);
assert.equal(nowPlayingOf(null), null);
// The player's page stays the only top frame; the rest goes to the link confirm or nowhere.
assert.equal(embedNavigation('https://space.oll4.com/', true), 'load');
assert.equal(embedNavigation('about:blank', true), 'load');
// A YouTube video that takes the top frame plays in the app; no other YouTube page or app hand-off opens (nous_msg:3c5f2e0d).
assert.equal(embedNavigation('https://www.youtube.com/watch?v=4xDzrJKXOOY', true), 'play');
assert.equal(embedNavigation('https://m.youtube.com/watch?v=4xDzrJKXOOY&list=PL1234567890', true), 'play');
assert.equal(embedNavigation('https://youtu.be/4xDzrJKXOOY', true), 'play');
assert.equal(embedNavigation('https://www.youtube.com/channel/UCSJ4gkVC6NrvII8umztf0Ow', true), 'block');
assert.equal(embedNavigation('https://www.youtube.com/feed/playlists', true), 'block');
assert.equal(embedNavigation('vnd.youtube:4xDzrJKXOOY', true), 'block');
assert.equal(embedNavigation('https://space.oll4.com.evil.example/', true), 'open');
assert.equal(embedNavigation('intent://www.youtube.com/watch?v=4xDzrJKXOOY#Intent;package=com.google.android.youtube;end', true), 'block');
assert.equal(embedNavigation('https://www.youtube.com/embed/4xDzrJKXOOY', false), 'load');
assert.equal(embedNavigation('http://www.youtube.com/embed/4xDzrJKXOOY', false), 'block');
assert.equal(embedNavigation('file:///data/data/x', false), 'block');
assert.equal(embedNavigation('https://www.youtube-nocookie.com/embed/4xDzrJKXOOY', false), 'load');
assert.equal(embedNavigation('https://rr1---sn-abc.googlevideo.com/videoplayback', false), 'load');
assert.equal(embedNavigation('about:srcdoc', false), 'load');
assert.equal(embedNavigation('https://evil.example/embed', false), 'block');
assert.equal(embedNavigation('https://youtube.com.evil.example/embed', false), 'block');
assert.equal(embedNavigation('https://notyoutube.com/embed', false), 'block');
assert.equal(embedNavigation('https://googleads.g.doubleclick.net/pagead', false), 'block');
// The operator's chips (nous_msg:e90fdeaf): built-ins until saved, then the saved list, an empty one too.
assert.equal(mediaPresetsOf(undefined), DEFAULT_MEDIA_PRESETS);
assert.deepEqual(mediaPresetsOf([]), []);
assert.deepEqual(DEFAULT_MEDIA_PRESETS.map((preset) => preset.label), ['Lofi', 'Synthwave', 'Focus', 'Beats']);
const added = addMediaPreset(DEFAULT_MEDIA_PRESETS, '  Jazz ', 'https://youtu.be/4xDzrJKXOOY?t=3');
assert.ok(Array.isArray(added));
assert.deepEqual(added.at(-1), { label: 'Jazz', url: 'https://www.youtube.com/watch?v=4xDzrJKXOOY' }, 'trimmed, the link made canonical');
assert.equal(added.length, DEFAULT_MEDIA_PRESETS.length, 'the same video replaces the Synthwave chip');
assert.equal(addMediaPreset([], 'x', 'https://evil.example/watch?v=4xDzrJKXOOY'), 'This is not a YouTube video or playlist link.');
assert.equal(addMediaPreset([], 'x', 'javascript:alert(1)'), 'This is not a YouTube video or playlist link.');
assert.equal(addMediaPreset([], ' ', 'https://youtu.be/4xDzrJKXOOY'), 'Give the chip a name.');
assert.equal((addMediaPreset([], 'n'.repeat(90), 'https://youtu.be/4xDzrJKXOOY') as Array<{ label: string }>)[0]!.label.length, 80);
const lofi = DEFAULT_MEDIA_PRESETS[0]!.url;
assert.deepEqual(removeMediaPreset(DEFAULT_MEDIA_PRESETS, lofi).map((preset) => preset.label), ['Synthwave', 'Focus', 'Beats'], 'a built-in chip goes too');
// Search: the videos of a results page, in order, each once, with ids checked; any other page gives none.
const LOFI = 'UCSJ4gkVC6NrvII8umztf0Ow';
const renderer = (videoId: string, title: string) => ({ videoRenderer: { videoId, title: { runs: [{ text: title }] }, ownerText: { runs: [{ text: 'Lofi Girl', navigationEndpoint: { browseEndpoint: { browseId: LOFI } } }] }, lengthText: { simpleText: '1:02:03' }, publishedTimeText: { simpleText: '2 years ago' } } });
const page = (data: unknown) => `<script>var ytInitialData = ${JSON.stringify(data)};</script><script>var x = {};</script>`;
const fixture = page({ contents: { a: { contents: [renderer('rFZHOHl-L8A', 'lofi </script> radio'), { shelf: [renderer('n61ULEU7CO0', 'Best of'), renderer('rFZHOHl-L8A', 'again')] },
  renderer('bad', 'not an id'), { videoRenderer: { videoId: 'CLeZyIID9Bo', title: { simpleText: 'Chill' } } }] } } });
assert.deepEqual(youTubeResultsOf(fixture), [
  { videoId: 'rFZHOHl-L8A', title: 'lofi </script> radio', channel: 'Lofi Girl', channelId: LOFI, length: '1:02:03', published: '2 years ago' },
  { videoId: 'n61ULEU7CO0', title: 'Best of', channel: 'Lofi Girl', channelId: LOFI, length: '1:02:03', published: '2 years ago' },
  { videoId: 'CLeZyIID9Bo', title: 'Chill', channel: '', channelId: '', length: '', published: '' },
]);
assert.equal(youTubeResultsOf(fixture, 2).length, 2);
const lockup = (contentId: string, contentType = 'LOCKUP_CONTENT_TYPE_VIDEO') => ({ lockupViewModel: { contentId, contentType,
  contentImage: { thumbnailViewModel: { overlays: [{ thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: '1:28:30' } }] } }] } },
  metadata: { lockupMetadataViewModel: { title: { content: 'Peaceful Day' }, metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [
    { avatarStack: { avatarStackViewModel: { text: { content: 'Lofi Girl', commandRuns: [{ onTap: { innertubeCommand: { browseEndpoint: { browseId: LOFI } } } }] } } } },
    { text: { content: '2,1 εκ.' }, leadingIcon: { name: 'PLAY_ARROW_OUTLINED' } }, { text: { content: 'πριν από 2 έτη' } }] }] } } } } } });
assert.deepEqual(youTubeResultsOf(page({ a: [lockup('cYPJaHT5f3E'), lockup('PLx0sYbCqOb8', 'LOCKUP_CONTENT_TYPE_PLAYLIST'), lockup('cYPJaHT5f3E'), lockup('bad')] })).concat(youTubeResultsOf(page({ b: [{ lockupViewModel: { contentId: 'jfKfPfyJRdk', contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
  metadata: { lockupMetadataViewModel: { title: { content: 'live' }, metadata: { contentMetadataViewModel: { metadataRows: [{ metadataParts: [{ text: { content: 'Lofi Girl' } }, { text: { content: '110 watching' } }] }] } } } } } }] }))), [
  { videoId: 'cYPJaHT5f3E', title: 'Peaceful Day', channel: 'Lofi Girl', channelId: LOFI, length: '1:28:30', published: 'πριν από 2 έτη' },
  { videoId: 'jfKfPfyJRdk', title: 'live', channel: 'Lofi Girl', channelId: '', length: '', published: '' },
], 'YouTube\'s lockupViewModel page: videos only, each once, ids checked');
assert.deepEqual(youTubeResultsOf('<html>consent</html>'), []);
assert.deepEqual(youTubeResultsOf('ytInitialData = {broken};</script>'), []);
assert.equal(youTubeSearch(' lofi & jazz ').url, 'https://www.youtube.com/results?search_query=lofi%20%26%20jazz&hl=en');
assert.equal(youTubeSearch('lofi', 'any').url, 'https://www.youtube.com/results?search_query=lofi&hl=en');
assert.equal(youTubeSearch('lofi', 'today').url, 'https://www.youtube.com/results?search_query=lofi&hl=en&sp=EgIIAg%3D%3D');
assert.equal(youTubeSearch('lofi', 'week').url, 'https://www.youtube.com/results?search_query=lofi&hl=en&sp=EgIIAw%3D%3D');
assert.equal(youTubeSearch('lofi', 'month').url, 'https://www.youtube.com/results?search_query=lofi&hl=en&sp=EgIIBA%3D%3D');
// Greek asks YouTube for Greek dates; every other language stays English.
assert.equal(youTubeSearch('lofi', 'week', 'el').url, 'https://www.youtube.com/results?search_query=lofi&hl=el&sp=EgIIAw%3D%3D');
assert.equal(youTubeSearch('lofi', 'any', 'el').headers['Accept-Language'], 'el-GR,el;q=0.9,en;q=0.8');
assert.equal(youTubeSearch('lofi', 'any', 'en').headers['Accept-Language'], 'en-US,en;q=0.9');
assert.equal(youTubeSearch('lofi', 'any', 'th').url, 'https://www.youtube.com/results?search_query=lofi&hl=th');
assert.equal(youTubeSearch('lofi', 'any', 'xx').url, 'https://www.youtube.com/results?search_query=lofi&hl=en');
// Publish dates (operator nous_msg:b3744e80): only an exact time becomes a date, the phone's own calendar day.
assert.equal(youTubeResultsOf(page({ videoRenderer: { videoId: 'rFZHOHl-L8A', ownerText: { runs: [{ text: 'x', navigationEndpoint: { browseEndpoint: { browseId: 'UC/../x' } } }] } } }))[0]!.channelId, '', 'an id that is not a channel id never reaches a URL');
const feed = `<feed><published>2006-11-23T14:12:43+00:00</published><entry><id>yt:video:85G_OIj83ug</id><yt:videoId>85G_OIj83ug</yt:videoId><title>a</title><published>2026-11-16T07:47:07+00:00</published></entry>
<entry><yt:videoId>hujnGKad6uo</yt:videoId><published>2026-11-15T23:05:00+00:00</published></entry></feed>`;
assert.deepEqual(feedPublishTimes(feed), { '85G_OIj83ug': '2026-11-16T07:47:07+00:00', hujnGKad6uo: '2026-11-15T23:05:00+00:00' }, "the channel's own date stays out");
assert.equal(watchPublishTime('"microformat":{"playerMicroformatRenderer":{"publishDate":"2026-11-15T23:47:07-08:00","uploadDate":"2026-11-15T20:00:00-08:00"}}'), '2026-11-15T23:47:07-08:00');
assert.equal(watchPublishTime('<meta itemprop="datePublished" content="2021-12-31T07:59:51-08:00">'), '2021-12-31T07:59:51-08:00');
assert.equal(watchPublishTime('"publishDate":{"simpleText":"Nov 15, 2026"}'), null, 'the Pacific display date (a sign-in page has only that) is not a time');
assert.equal(watchPublishTime('"publishDate":"2021-12-31"'), null, 'a day without its time zone is not exact');
const zone = process.env.TZ;
process.env.TZ = 'Asia/Bangkok';
assert.equal(calendarDate('2026-11-15T23:47:07-08:00'), '16/11/2026', "YouTube's Nov 15 (Pacific) is the 16th in Bangkok");
assert.equal(calendarDate('2026-11-03T09:00:00+00:00'), '03/11/2026');
process.env.TZ = 'Europe/Athens';
assert.equal(calendarDate('2026-11-15T23:47:07-08:00'), '16/11/2026');
assert.equal(calendarDate('2026-11-15T20:00:00-08:00'), '16/11/2026');
if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
for (const notExact of [null, '', '2026-11-15', 'Nov 15, 2026', '2026-13-45T99:99:00Z']) assert.equal(calendarDate(notExact), null, String(notExact));
// The reader: one feed for a channel's rows, the watch page only for a video the feed lacks, a failed read tried again.
const asked: string[] = [];
let down = true;
const read = publishTimeReader(async (url) => {
  asked.push(url);
  if (url.includes('feeds')) return feed;
  if (down) { down = false; throw new Error('503'); }
  return '"publishDate":"2021-12-31T07:59:51-08:00"';
});
assert.equal(await read('85G_OIj83ug', LOFI), '2026-11-16T07:47:07+00:00');
assert.equal(await read('hujnGKad6uo', LOFI), '2026-11-15T23:05:00+00:00');
assert.equal(await read('n61ULEU7CO0', LOFI), null, 'a failed watch page gives no date');
assert.equal(await read('n61ULEU7CO0', LOFI), '2021-12-31T07:59:51-08:00', 'and is read again next time');
assert.equal(await read('n61ULEU7CO0', LOFI), '2021-12-31T07:59:51-08:00');
assert.deepEqual(asked, [channelFeedUrl(LOFI), watchUrl({ kind: 'video', videoId: 'n61ULEU7CO0' }), watchUrl({ kind: 'video', videoId: 'n61ULEU7CO0' })], 'each feed and each found time read once');
assert.equal(await read('CLeZyIID9Bo', ''), '2021-12-31T07:59:51-08:00', 'no channel id: the watch page');
console.log('media-logic: ok');
// Switching tabs (operator nous_msg:8ecb6655, 15/11): the player's owner sits outside the tabs, so leaving Media parks it (still
// playing, hidden, at YouTube's minimum size) instead of detaching it, and coming back shows the same player over the tab's slot.
const stage = { viewport: { x: 0, y: 56, width: 400, height: 700 }, slot: { x: 16, y: 300, width: 368, height: 207 } };
assert.deepEqual(playerFrame(stage), { shown: true, clip: { left: 0, top: 56, width: 400, height: 700, opacity: 1 }, player: { left: 16, top: 300, width: 368, height: 207 } });
const parked = playerFrame(null);
assert.equal(parked.shown, false);
assert.equal(parked.clip.opacity, 0);
assert.ok(parked.player.width >= PARKED_SIZE && parked.player.height >= PARKED_SIZE && PARKED_SIZE === 200, 'YouTube refuses a viewport under 200x200');
const app = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8');
assert.match(app('app/_layout.tsx'), /<MediaPlayerProvider>[\s\S]*<Stack\b[\s\S]*<\/MediaPlayerProvider>/, 'one player for the whole app, above every tab and page');
assert.ok(!/useVideoPlayer|<WebView\b/.test(app('app/(views)/media.tsx')), 'the Media tab only shows the player; it owns neither the radio nor the YouTube view');
assert.ok(!/open\([^)]*(watchUrl|youtube)/i.test(app('app/(views)/media.tsx')), 'no button of the Media tab hands a video to the YouTube app (nous_msg:3c5f2e0d)');

// 101/150 blame the owner only when oEmbed says embedding is off (401); a bot wall (oEmbed 200, blocked, or not asked) says so instead.
assert.match(embedErrorText(150, 401), /owner does not allow/);
for (const [code, oembed] of [[150, 200], [101, 200], [150, 429], [150, 0], [150, undefined]] as const) assert.match(embedErrorText(code, oembed), /not a bot/, `${code} with oEmbed ${oembed}`);
assert.match(embedErrorText(150, 200), /VPN.*does not sign the player in/, 'the Google sign-in is not a YouTube session (nous_msg:79e72adb)');
assert.match(embedErrorText(101, 200, true), /WireGuard tunnel sends all/, 'a full tunnel up is named');
assert.match(embedErrorText(150, 401, true), /owner does not allow/, 'an owner refusal stays the owner\'s');
assert.equal(embedErrorText(153), 'YouTube could not play it.', 'a missing Referer is not the owner');
assert.match(embedHtml({ kind: 'video', videoId: 'abc' }), /onError:function\(e\)\{post\(\{error:e\.data,video:video\(\)\}\)\}/, 'the error names its video for the oEmbed check');
// Presets by search words (plan clipboard:-BGLgilwL9Eh): stored as YouTube's results link, read back as the words; a link-looking non-YouTube text is refused.
const bySearch = addMediaPreset([], 'Jazz', '  smooth jazz & café ') as Array<{ label: string; url: string }>;
assert.deepEqual(bySearch, [{ label: 'Jazz', url: searchPresetUrl('smooth jazz & café') }]);
assert.ok(new URL(bySearch[0]!.url).protocol === 'https:', 'SpaceApp takes only http(s) preset urls');
assert.equal(searchQueryOf(bySearch[0]!.url), 'smooth jazz & café');
assert.equal(searchQueryOf('https://www.youtube.com/watch?v=4xDzrJKXOOY'), null);
assert.equal(searchQueryOf('https://evil.example/results?search_query=x'), null);
assert.equal(addMediaPreset([], 'x', 'evil.example/watch?v=4xDzrJKXOOY'), 'This is not a YouTube video or playlist link.');
assert.equal(addMediaPreset([], 'x', '   '), 'Type search words or paste a YouTube link.');
console.log('media-logic presets by search: ok');
