// Self-check: node src/lib/reactions.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { nextReaction, quoteOf, reactable, reactionOf, swipeOffset, SWIPE_MAX_PX } from './reactions.ts';

const row = (kind: string, meta: Record<string, unknown> = {}, status = 'DONE') =>
  ({ id: 'nous_msg:a1b2c3d4', ownerUserId: 'u', turnId: null, kind, status, content: 'x', meta, createdAt: '', updatedAt: '' }) as never;
assert.equal(nextReaction(null, '👍'), '👍');
assert.equal(nextReaction('👍', '👍'), null);
assert.equal(nextReaction('👍', '❤️'), '❤️');
assert.equal(reactionOf(row('ANSWER', { reaction: { emoji: '😆', at: 't' } })), '😆');
assert.equal(reactionOf(row('ANSWER', { reaction: 'bad' })), null);
assert.equal(reactable(row('ANSWER')), true);
assert.equal(reactable(row('ANSWER', {}, 'RUNNING')), false);
assert.equal(reactable(row('OPERATOR')), false);
assert.deepEqual(quoteOf(row('OPERATOR', { quote: { id: 'nous_msg:q', kind: 'ANSWER', text: 'Hi' } })), { id: 'nous_msg:q', kind: 'ANSWER', text: 'Hi' });
assert.equal(quoteOf(row('OPERATOR', { quote: { id: 1 } })), null);
assert.equal(swipeOffset(-30), 0);
assert.equal(swipeOffset(500), SWIPE_MAX_PX);
console.log('reactions: ok');
