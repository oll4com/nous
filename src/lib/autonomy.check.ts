// Self-check: node src/lib/autonomy.check.ts. Unset reads as "small" like SpaceApp; only a move up is a raise.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { AUTONOMY_LEVELS, autonomyOf, autonomyRaises } from './autonomy.ts';

assert.deepEqual([...AUTONOMY_LEVELS], ['observe', 'propose', 'small', 'category'], 'lowest first, as SpaceApp ranks them');
assert.equal(autonomyOf(undefined), 'small');
assert.equal(autonomyOf({ autonomy: 'wild' }), 'small', 'an unknown value is small');
assert.equal(autonomyOf({ autonomy: 'observe' }), 'observe');
assert.ok(autonomyRaises('small', 'category') && autonomyRaises('observe', 'propose'));
assert.ok(!autonomyRaises('category', 'observe') && !autonomyRaises('small', 'small'));
console.log('Autonomy levels: passed');
