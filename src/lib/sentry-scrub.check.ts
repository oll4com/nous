// node src/lib/sentry-scrub.check.ts: an event full of fake secrets keeps its code location and loses every secret (brief step 6).
import assert from 'node:assert/strict';
import { scrubSentryBreadcrumb, scrubSentryEvent } from './sentry-scrub.ts';

const secrets = ['Bearer sk-lab-0123456789abcdef', 'Write my resignation letter to Maria', 'Dear Nikos, the contract is attached',
  '203.0.113.7', 'vault-value-Zq81xLmP', 'https://space.example/api/files?token=q-secret-77', 'lab-mail@example.invalid', 'Pixel 8 of Eleni'];
const [bearer, prompt, mail, ip, vault, url, email, deviceName] = secrets;
const event = {
  event_id: '0123456789abcdef0123456789abcdef', timestamp: 1_762_329_600.5, level: 'fatal', platform: 'javascript',
  release: 'com.oll4.spaceapp.nous@0.2.26+226', environment: 'dev', dist: '226',
  message: { formatted: prompt }, logger: mail, transaction: url, server_name: deviceName, fingerprint: [vault],
  user: { id: 'u1', email, ip_address: ip }, request: { url, headers: { Authorization: bearer, Cookie: `space_session=${vault}` } },
  extra: { prompt, mail }, tags: { vault, service: 'other' }, modules: { [vault]: '1' },
  sdk: { name: 'sentry.javascript.react-native', version: '8.28.0', settings: { infer_ip: 'auto' }, packages: [{ name: url, version: '1' }] },
  contexts: {
    os: { name: 'Android', version: '14', kernel_version: vault }, app: { app_version: '0.2.26', app_build: '226', app_name: prompt },
    device: { model: 'sdk_gphone64_x86_64', family: 'sdk_gphone64', archs: ['x86_64'], name: deviceName, timezone: 'Europe/Athens' },
    culture: { locale: 'el-GR' }, trace: { trace_id: '0123456789abcdef0123456789abcdef' }, response: { body: mail },
  },
  exception: { values: [{
    type: 'TypeError', value: `${prompt} ${bearer}`, module: 'app',
    mechanism: { type: 'onerror', handled: false, data: { url } },
    stacktrace: { frames: [
      { filename: 'app:///index.android.bundle', function: 'sendMessage', lineno: 12, colno: 3456, in_app: true, vars: { token: bearer }, context_line: prompt, abs_path: url },
      { filename: url, function: `${mail} x`, lineno: 1 },
      { filename: 'RNSentryModuleImpl.java', module: 'io.sentry.react.RNSentryModuleImpl', function: 'crash', lineno: 512, in_app: false },
    ] },
  }, { type: vault.replace(/-/g, ' '), value: vault }] },
  breadcrumbs: [{ category: 'navigation', data: { from: '/files', to: url }, message: prompt, timestamp: 1 }, { category: 'fetch', data: { url } }, { category: 'console', message: mail }],
  debug_meta: { images: [{ type: 'sourcemap', code_file: 'app:///index.android.bundle', debug_id: '01234567-89ab-cdef-0123-456789abcdef' }, { type: 'sourcemap', code_file: url, debug_id: vault }] },
  attachments: [{ filename: 'screenshot.png', data: prompt }],
};

const out = scrubSentryEvent(event) as Record<string, any>;
const json = JSON.stringify(out);
for (const secret of [...secrets, 'Maria', 'Nikos', 'space_session', 'Europe/Athens', 'el-GR', 'kernel']) assert(!json.includes(secret), `leaked: ${secret}`);
// What stays: the code location (readable with the source map / R8 mapping), the release, the phone model and the app version.
assert.equal(out.exception.values[0].type, 'TypeError');
assert.equal(out.exception.values[0].value, '[Filtered]');
assert.deepEqual(out.exception.values[0].stacktrace.frames[0], { filename: 'app:///index.android.bundle', function: 'sendMessage', lineno: 12, colno: 3456, in_app: true });
assert.deepEqual(out.exception.values[0].stacktrace.frames[1], { lineno: 1 });
assert.equal(out.exception.values[0].stacktrace.frames[2].module, 'io.sentry.react.RNSentryModuleImpl');
assert.deepEqual(out.exception.values[0].mechanism, { type: 'onerror', handled: false });
assert.equal(out.exception.values[1].type, 'Error', 'a type that is not a class name is not kept');
assert.deepEqual([out.release, out.environment, out.dist, out.level, out.event_id], [event.release, 'dev', '226', 'fatal', event.event_id]);
assert.deepEqual(out.tags, { service: 'nous-android' });
assert.deepEqual(out.sdk, { name: 'sentry.javascript.react-native', version: '8.28.0', settings: { infer_ip: 'never' } });
assert.deepEqual(out.contexts, { os: { name: 'Android', version: '14' }, device: { model: 'sdk_gphone64_x86_64', family: 'sdk_gphone64', archs: ['x86_64'] }, app: { app_version: '0.2.26', app_build: '226' } });
assert.deepEqual(out.breadcrumbs, [{ category: 'navigation', timestamp: 1 }]);
assert.deepEqual(out.debug_meta.images, [event.debug_meta.images[0]]);
for (const gone of ['user', 'request', 'extra', 'message', 'modules', 'attachments', 'server_name', 'fingerprint', 'transaction', 'logger']) assert(!(gone in out), gone);

assert.equal(scrubSentryBreadcrumb({ category: 'fetch', data: { url } }), null);
assert.equal(scrubSentryBreadcrumb({ category: 'ui.click', message: prompt }), null);
assert.deepEqual(scrubSentryBreadcrumb({ category: 'navigation', data: { to: url }, timestamp: 2 }), { category: 'navigation', timestamp: 2 });
assert.deepEqual(scrubSentryEvent({}), { sdk: { settings: { infer_ip: 'never' } }, tags: { service: 'nous-android' } });
console.log('sentry-scrub: ok');
