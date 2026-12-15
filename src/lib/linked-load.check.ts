// Self-check: node src/lib/linked-load.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { linkedCount, linkedRows, linkedStatus, superiorOf } from './linked-load.ts';

const fill = (text: string, vars?: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (slot, key: string) => String(vars?.[key] ?? slot));
const at = (iso: string | null) => (iso ? iso.slice(11, 16) : '--');
const row = (id: string, rest: object) => ({ id, label: id, host: `${id}.example`, answering: true, answeredAt: '2026-11-15T02:00:00.000Z',
  overall: null, level: null, parts: [], error: null, ...rest });

// One link answering its load.
const one = linkedRows({ instances: [{ row: row('hz', { overall: 62.4, parts: [{ key: 'cpu', label: 'CPU', percent: 40, detail: '8 cores' }] }) }] });
assert.equal(one.length, 1);
assert.equal(linkedCount(fill, one), '1 linked · 1 connected');
assert.equal(linkedStatus(fill, one[0]!, at), '62% · 02:00');

// Three links: one on its load, one built before /api/nous/load (CPU and Memory, no Load %), one not answering since 01:10.
const three = linkedRows({ instances: [{ row: row('a', { overall: 80 }) }, { row: row('b', {}) },
  { row: row('c', { answering: false, answeredAt: '2026-11-15T01:10:00.000Z', error: 'That SpaceApp did not answer.' }) }] });
assert.equal(linkedCount(fill, three), '3 linked · 2 connected');
assert.deepEqual(three.map((entry) => linkedStatus(fill, entry, at)), ['80% · 02:00', '02:00', 'not answering since 01:10']);
assert.equal(linkedStatus(fill, { ...three[2]!, answeredAt: null }, at), 'not answering', 'one that never answered');
assert.equal(linkedStatus(fill, { ...three[0]!, level: 'BUSY' }, at), '80% · BUSY · 02:00', 'its level, as the Nous dock shows it');
assert.equal(linkedStatus(fill, { ...three[0]!, answeredAt: null }, at), '80%', 'never a dangling separator');

// A SpaceApp without the route (404 body), a person's answer with link and load beside the row, and junk.
assert.deepEqual(linkedRows({ error: { code: 'NOT_FOUND' } }), []);
assert.deepEqual(linkedRows(null), []);
assert.equal(linkedRows({ instances: [{ link: {}, load: null, row: row('x', {}) }, { row: { id: 1 } }, null] }).length, 1);
// The "Under Nous" mark: the status route's superior, nothing from an older SpaceApp or a malformed one.
const boss = { deviceId: 'appdev:1', label: 'SpaceApp boss', host: 'boss', since: '2026-11-15T05:30:00.000Z', scopes: ['read', 'nous'] };
assert.deepEqual(superiorOf({ remote: [], managing: [], superior: boss }), boss);
assert.equal(superiorOf({ remote: [], managing: [], superior: null }), null);
assert.equal(superiorOf({ remote: [], managing: [] }), null, 'a SpaceApp from before the field');
assert.equal(superiorOf({ error: { code: 'NOT_FOUND' } }), null);
assert.equal(superiorOf(null), null);
assert.equal(superiorOf({ superior: { ...boss, scopes: 'nous' } }), null);
console.log('linked-load: ok');
