// Self-check: node src/lib/client-header.check.ts. The X-Space-Client header as patch-notes.md specifies it.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { formatClientHeader } from './client-header.ts';
// @ts-ignore: as above.
import { call, onClientHeader } from './http.ts';

assert.equal(formatClientHeader({ app: 'SPACEAPP_ANDROID', version: '0.2.3', width: 412, height: 915 }), 'app=SPACEAPP_ANDROID; v=0.2.3; os=ANDROID; form=PHONE; vp=412x915');
assert.match(formatClientHeader({ app: 'SPACEAPP_ANDROID', version: '0.2.3', width: 900, height: 1280 }), /form=TABLET; vp=900x1280$/);
assert.match(formatClientHeader({ app: 'NOUS_ANDROID', version: '0.6.8', width: 412, height: 915, timeZone: 'America/Argentina/Buenos_Aires' }), /; vp=412x915; tz=America\/Argentina\/Buenos_Aires$/);
assert.equal(formatClientHeader({ app: 'SPACEAPP_ANDROID', version: '0.2.3', width: 411.6, height: 914.3, view: '/room/room:ab c?x=1' }),
  'app=SPACEAPP_ANDROID; v=0.2.3; os=ANDROID; form=PHONE; view=/room/room:abcx1; vp=412x914', 'the route keeps [A-Za-z0-9._:/-] only; dp rounded');
assert.equal(formatClientHeader({ app: 'SPACEAPP_ANDROID', version: '', width: 360, height: 800, view: '' }), 'app=SPACEAPP_ANDROID; os=ANDROID; form=PHONE; vp=360x800', 'empty values are left out');
const long = formatClientHeader({ app: 'SPACEAPP_ANDROID', version: '1'.repeat(80), width: 360, height: 800, view: `/${'x'.repeat(80)}` });
assert.ok(long.length <= 300 && long.split('; ').every((pair) => pair.split('=')[1]!.length <= 40), 'values at most 40, the header at most 300');
for (const pair of long.split('; ')) assert.match(pair, /^[a-z]+=[A-Za-z0-9._:/-]{1,40}$/);
// call() sends the registered value on every request, and a caller's own header still wins.
const sent: Array<Record<string, string>> = [];
globalThis.fetch = (async (_url: string, init: RequestInit) => { sent.push(init.headers as Record<string, string>); return new Response('{}', { status: 200 }); }) as typeof fetch;
const conn = { server: 'https://space.test', token: 't' };
await call(conn, '/api/auth/me');
assert.equal(sent[0]!['X-Space-Client'], undefined, 'nothing registered, no header');
onClientHeader(() => 'app=SPACEAPP_ANDROID; os=ANDROID');
await call(conn, '/api/auth/me');
await call(conn, '/api/x', { headers: { 'X-Space-Client': 'mine' } });
assert.equal(sent[1]!['X-Space-Client'], 'app=SPACEAPP_ANDROID; os=ANDROID');
assert.equal(sent[2]!['X-Space-Client'], 'mine');
// The phone channel (mobile:) gets it too, and the raw attachment reads outside call().
// @ts-ignore: as above.
const { clientHeaders, onChannel } = await import('./http.ts');
const viaChannel: Array<Record<string, string>> = [];
onChannel(async (_conn, _method, _path, init) => { viaChannel.push(init.headers as Record<string, string>); return { status: 200, body: new Uint8Array() }; });
await call({ server: 'https://space.test', token: 'mobile:appdev:1' }, '/api/nous/overview');
assert.equal(viaChannel[0]!['X-Space-Client'], 'app=SPACEAPP_ANDROID; os=ANDROID', 'the channel request carries the header');
assert.deepEqual(clientHeaders(), { 'X-Space-Client': 'app=SPACEAPP_ANDROID; os=ANDROID' });
// The req frame carries it as x-space-client when the synced contracts take it, else the frame goes without it (never refused).
// @ts-ignore: as above.
const { frameHeaders, reqFrames } = await import('./mobile-channel.ts');
// @ts-ignore: as above.
const { decodeMobileFrame, encodeMobileFrame } = await import('@space/contracts/mobile-channel');
assert.deepEqual(frameHeaders({ contentType: 'application/json', client: 'app=NOUS_ANDROID' }), { 'content-type': 'application/json', 'x-space-client': 'app=NOUS_ANDROID' });
assert.equal(frameHeaders({}), undefined);
const [frame] = reqFrames({ id: 1, m: 'POST', p: '/api/nous/messages', h: frameHeaders({ contentType: 'application/json', client: 'app=NOUS_ANDROID; v=0.2.22' })! }, new Uint8Array(2));
const sentHeader = decodeMobileFrame(encodeMobileFrame(frame!)).header as { h: Record<string, string> };
assert.equal(sentHeader.h['content-type'], 'application/json');
let takes = true;
try { encodeMobileFrame({ type: 'req', header: { id: 1, m: 'GET', p: '/api/x', h: { 'x-space-client': 'a' } }, body: new Uint8Array() }); } catch { takes = false; }
assert.equal(sentHeader.h['x-space-client'], takes ? 'app=NOUS_ANDROID; v=0.2.22' : undefined);
console.log(`client-header: ok (synced contracts ${takes ? 'take' : 'do not take yet'} x-space-client in the channel)`);
