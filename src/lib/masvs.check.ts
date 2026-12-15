// Self-check: node src/lib/masvs.check.ts. The MASVS L2 controls that live in config and code shape (masvs-l2.md, plan step 7) stay put.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.check.ts') ? [join(dir, entry.name)] : []);
const source = [...files('src'), ...files('modules')].map((path) => ({ path, text: read(path) }));

// PRIVACY: no Sentry DSN in the app (brief step 6); the server gives it, and no screenshot or view hierarchy goes with a report.
assert.ok(!source.some(({ text }) => /ingest\.[a-z.]*sentry\.io/.test(text)) && !/"dsn"|ingest\./.test(read('app.json')));
assert.match(read('src/lib/sentry.ts'), /'\/api\/mobile\/sentry\/nous'/);
assert.match(read('src/lib/sentry.ts'), /sendDefaultPii: false, attachScreenshot: false, attachViewHierarchy: false/);
// STORAGE-2: nothing to cloud backup or device transfer.
const android = JSON.parse(read('app.json')).expo.android;
assert.equal(android.allowBackup, false);
const rules = read('plugins/data-extraction-rules.js');
for (const domain of ['root', 'file', 'database', 'sharedpref', 'external', 'device_root', 'device_file', 'device_database', 'device_sharedpref']) assert.ok(rules.includes(`'${domain}'`), domain);
// STORAGE-2: no token, cookie, key or purchase in a log line.
const leaks = source.flatMap(({ path, text }) => text.split('\n').filter((line) => /console\.(log|info|warn|error|debug)/.test(line)
  && /\$\{[^}]*(token|cookie|password|secret|deviceKey|privateKey|seed|purchase|license\b|dl\b)[^}]*\}/i.test(line)).map((line) => `${path}: ${line.trim()}`));
assert.deepEqual(leaks, []);
// NETWORK-1: cleartext off in the manifest itself, for Android 7-8.1 too (lab builds turn it on outside git).
assert.ok(!('usesCleartextTraffic' in android) && !read('app.json').includes('usesCleartextTraffic'));
assert.ok(rules.includes("application.$['android:usesCleartextTraffic'] = 'false';"));
// CODE-1: Android 10 is the floor (operator, asevt:Eh35DCKNihMo). PRIVACY-1: no FCM token before notifications are turned on.
assert.ok(rules.includes("key: 'android.minSdkVersion', value: '29'"));
assert.ok(rules.includes("addMetaDataItemToMainApplication(application, 'firebase_messaging_auto_init_enabled', 'false')"));
// PRIVACY-1: drawing over other apps, legacy storage writes, launcher badges and the install referrer stay out.
for (const permission of ['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.WRITE_EXTERNAL_STORAGE', 'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
  'com.sec.android.provider.badge.permission.WRITE', 'com.huawei.android.launcher.permission.CHANGE_BADGE', 'me.everything.badger.permission.BADGE_COUNT_WRITE', 'com.oppo.launcher.permission.WRITE_SETTINGS']) assert.ok(android.blockedPermissions.includes(permission), permission);
// PLATFORM-2: no WebView, no HTML from data (+html.tsx is the web export's page shell). Accepted deviation for the YouTube player the
// operator asked for in the Media tab (14/11, nous_msg:4a3c135d1cc9476e99714cc9, plan clipboard:SBll2Q0UViFo): one WebView, in media-player.tsx only
// (the app-level owner since 15/11, so the sound goes on in other tabs, nous_msg:8ecb6655),
// its page built from constants and validated ids (embedHtml in media-logic.ts), every navigation through embedNavigation, no file access, no extra windows.
// Nous's decision 37138 (option A): frames inside it only from YouTube's and Google's video hosts, pinned here.
assert.match(read('src/lib/media-logic.ts'), /export const EMBED_FRAME_HOSTS = \['youtube\.com', 'youtube-nocookie\.com', 'googlevideo\.com', 'ytimg\.com'\];/);
assert.equal(JSON.parse(read('package.json')).dependencies['react-native-webview'], '14.0.1');
assert.deepEqual(source.filter(({ path, text }) => !path.endsWith('+html.tsx') && /WebView|dangerouslySetInnerHTML|innerHTML\s*=/.test(text)).map(({ path }) => path),
  [join('src', 'lib', 'media-logic.ts'), join('src', 'ui', 'media-player.tsx')]);
const media = read('src/ui/media-player.tsx');
assert.equal(media.match(/<WebView\b/g)?.length, 1);
for (const prop of ["source={{ html: embedHtml(target, pageLang), baseUrl: EMBED_ORIGIN }}", "originWhitelist={['*']} onShouldStartLoadWithRequest={navigate}", 'setSupportMultipleWindows={false}', 'allowFileAccess={false}']) assert.ok(media.includes(prop), prop);
assert.ok(!/dangerouslySetInnerHTML|innerHTML\s*=|injectedJavaScript\b|uri:/.test(media));
// PLATFORM-3: every link opens through the confirm that shows its whole address (save-file.web.ts is the web preview only).
assert.deepEqual(source.filter(({ path, text }) => /Linking\.openURL/.test(text) && !/open-link\.tsx$|\.web\.ts$/.test(path)).map(({ path }) => path), []);
// PLATFORM-3, accepted deviation by the operator's order (5/11, brief asevt:bmguzEKw12SW): screenshots and recording are allowed by
// default; FLAG_SECURE only while signed in with Settings' «Hide the screen from screenshots» on, which starts off.
assert.match(read('src/app/_layout.tsx'), /const secureScreen = Boolean\(conn\) && hideScreen;/);
assert.match(read('src/lib/nous-store.tsx'), /useRemembered\('hideScreen', false,/);
// STORAGE-2 (0.2.25): the PDFs to sign are drawn beside their PDF, in a folder sign-out and unpair clear (CACHE_FOLDERS, mobile-link.ts).
assert.ok(!read('modules/nous-pdf/android/src/main/java/expo/modules/nouspdf/NousPdfModule.kt').includes('cacheDir'));
// AUTH-3 (0.2.25): Sign and Save signature ask for the fingerprint, face or PIN every time.
assert.equal(read('src/app/(views)/signature.tsx').match(/await stepUp\(t, /g)?.length, 2);
// AUTH-2: the lock cannot be turned off while a SpaceApp is paired.
assert.match(read('src/lib/lock.tsx'), /const required = available && Boolean\(pairing\);/);
console.log(`masvs: ok (${source.length} files)`);
