// Self-check: node src/lib/photo-edit-logic.check.ts. Media › Photos: day sections, paging, the outbox's library copies, the editor's
// filters, crop geometry, save size, undo/redo and turning (plan clipboard:JES79C3K6kk7).
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { byDay, commit, filterOf, frameRatio, historyOf, layoutOf, MAX_SAVE_SIDE, mediaIdOf, NO_EDIT, redo, saveSize, turn, undo, versionName, withPage, type MediaPhoto } from './photo-edit-logic.ts';

const photo = (id: string, createdAt: string): MediaPhoto => ({ id, messageId: null, filename: `${id}.png`, mimeType: 'image/png', byteSize: 1, width: 4, height: 3, createdAt, origin: 'SENT', parentId: null });
const day = (iso: string) => iso.slice(0, 10);
assert.deepEqual(byDay([photo('a', '2026-11-30T10:00:00Z'), photo('b', '2026-11-30T09:00:00Z'), photo('c', '2026-11-29T23:00:00Z')], day)
  .map((section) => [section.day, section.photos.map((item) => item.id)]), [['2026-11-30', ['a', 'b']], ['2026-11-29', ['c']]]);
assert.deepEqual(withPage([photo('a', ''), photo('b', '')], [photo('b', ''), photo('c', '')]).map((item) => item.id), ['a', 'b', 'c']);
assert.equal(mediaIdOf('nous-media:nous_file:abc'), 'nous_file:abc');
assert.equal(mediaIdOf('file:///cache/a.jpg'), null);

assert.equal(filterOf(NO_EDIT), '');
assert.equal(filterOf({ ...NO_EDIT, brightness: 1.2, look: 'mono' }), 'brightness(1.2) grayscale(1)');

// A 4000×3000 photo in a 400-wide original frame: 400×300, nothing to pan; turned it is portrait.
const flat = layoutOf(4000, 3000, NO_EDIT, 400);
assert.deepEqual([flat.frameHeight, flat.drawWidth, flat.drawHeight, flat.offsetX, flat.sourceWidth, flat.sourceHeight], [300, 400, 300, 0, 4000, 3000]);
assert.equal(frameRatio(4000, 3000, { aspect: 'original', rotate: 90 }), 0.75);
// Square crop, zoom 2, pan right edge: the crop is 1500 px of the photo; the image moves by all the room it has.
const square = layoutOf(4000, 3000, { ...NO_EDIT, aspect: '1:1', zoom: 2, panX: 1 }, 300);
assert.equal(square.frameHeight, 300);
assert.equal(square.sourceWidth, 1500);
assert.equal(square.offsetX, (square.drawWidth - 300) / 2);
assert.deepEqual(saveSize(1500, 1500), { width: 1500, height: 1500 });
assert.deepEqual(saveSize(8000, 4000), { width: MAX_SAVE_SIDE, height: MAX_SAVE_SIDE / 2 });

let history = historyOf(NO_EDIT);
history = commit(history, { ...NO_EDIT, look: 'vivid' });
history = commit(history, { ...history.present, brightness: 1.3 });
assert.equal(commit(history, { ...history.present }), history, 'an unchanged recipe adds no step');
history = undo(history);
assert.deepEqual([history.present.look, history.present.brightness, history.future.length], ['vivid', 1, 1]);
history = redo(history);
assert.equal(history.present.brightness, 1.3);
assert.equal(undo(undo(undo(history))).present, NO_EDIT);

assert.deepEqual([turn(NO_EDIT, true).rotate, turn(NO_EDIT, false).rotate, turn({ ...NO_EDIT, aspect: '16:9' }, true).aspect], [90, 270, '9:16']);
assert.equal(versionName('me.png'), 'me-edited.jpg');
assert.equal(versionName('me-edited.jpg'), 'me-edited.jpg');
console.log('photo-edit-logic ok');
