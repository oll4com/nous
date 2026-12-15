// Self-check: node src/lib/update-required.check.ts. CODE-2 (MASVS L2, SpaceApp be031ca0ab): a 426 APP_UPDATE_REQUIRED over https or the
// phone channel, and the channel's close reason for 4426, set the blocking update screen with the minimum version; nothing else does.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { ApiError, call, minVersionOf, onChannel, onUpdateRequired, requireUpdate, updateRequired } from './http.ts';

const refusal = { error: { code: 'APP_UPDATE_REQUIRED', message: 'Update the Nous app to 0.2.18 or newer.', details: { minVersion: '0.2.18', minVersionCode: 218 } } };
assert.equal(minVersionOf(refusal), '0.2.18');
assert.equal(minVersionOf({ code: 'APP_UPDATE_REQUIRED', minVersion: '0.2.18', minVersionCode: 218 }), '0.2.18', 'the 4426 close reason');
assert.equal(minVersionOf({ error: { code: 'APP_UPDATE_REQUIRED' } }), '', 'no version named: the screen names none');
assert.equal(minVersionOf({ code: 'APP_UPDATE_REQUIRED', minVersion: '0.2.18<script>' }), '');
assert.equal(minVersionOf({ error: { code: 'FORBIDDEN' } }), null);
assert.equal(minVersionOf(null), null);

let told = 0;
const stop = onUpdateRequired(() => { told += 1; });
const reply = (status: number, body: unknown) => { globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as typeof fetch; };
const conn = { server: 'https://space.example', token: 'tok' };

// A 426 that is not SpaceApp's update floor (a proxy's Upgrade Required) does not block.
reply(426, { error: { code: 'UPGRADE' } });
await assert.rejects(call(conn, '/api/nous/messages'), (error: unknown) => error instanceof ApiError && error.status === 426);
assert.equal(updateRequired(), null);

reply(426, refusal);
await assert.rejects(call(conn, '/api/nous/messages'), (error: unknown) => error instanceof ApiError && error.status === 426 && error.code === 'APP_UPDATE_REQUIRED');
assert.equal(updateRequired(), '0.2.18');
assert.equal(told, 1);
await assert.rejects(call(conn, '/api/nous/goals'));
assert.equal(told, 1, 'the same floor again does not re-render');

requireUpdate(null);
assert.equal(updateRequired(), null, 'Try again clears it');
reply(200, { ok: true });
assert.deepEqual(await call(conn, '/api/auth/me'), { ok: true });
assert.equal(updateRequired(), null);

// Over the phone channel the same answer sets it too.
onChannel(async () => ({ status: 426, body: new TextEncoder().encode(JSON.stringify(refusal)) }));
await assert.rejects(call({ server: '', token: 'mobile:appdev:x' }, '/api/nous/messages'), (error: unknown) => error instanceof ApiError && error.status === 426);
assert.equal(updateRequired(), '0.2.18');
stop();
console.log('update-required: ok');
