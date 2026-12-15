// Self-check: node src/lib/channel-logic.check.ts. The channel's reopen backoff.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { reconnectDelay } from './channel-logic.ts';

assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 20].map(reconnectDelay), [5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000]);
assert.equal(reconnectDelay(-1), 5_000);
console.log('channel-logic ok');
