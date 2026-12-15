// Self-check: node src/lib/signatures.check.ts. Spots land where the server stamps them, fields start as it fills them, a tap alone is no signature.
import assert from 'node:assert/strict';

import { fieldStart, hasInk, inkBox, markedPages, placementBox, strokePath } from './signatures.ts';

const round = (box: Record<string, number>) => Object.fromEntries(Object.entries(box).map(([key, value]) => [key, Math.round(value)]));
const a4 = { width: 595, height: 842 };
// A 150 pt wide signature at (60, 120) on A4, its PNG 3:1, shown 297.5 pt wide (half): top = 842 - 120 - 50 = 672 pt, so 336 shown.
assert.deepEqual(round(placementBox({ page: 1, x: 60, y: 120, width: 150 }, a4, 297.5, 1 / 3)), { left: 30, top: 336, width: 75, height: 25 });
// Past the right edge it is cut at the page.
assert.equal(Math.round(placementBox({ page: 1, x: 500, y: 10, width: 200 }, a4, 595, 0.5).width), 95);
assert.deepEqual(markedPages({ placements: [{ page: 13, x: 1, y: 1, width: 9 }, { page: 1, x: 1, y: 1, width: 9 }, { page: 9, x: 1, y: 1, width: 9 }],
  fields: [{ page: 9, x: 1, y: 1, kind: 'PHONE', label: 'Phone', size: 10 }] }), [1, 9, 13]);
const field = (kind: 'PHONE' | 'DATE' | 'TEXT', value?: string) => ({ page: 1, x: 0, y: 0, kind, label: kind, size: 10, ...(value ? { value } : {}) });
assert.equal(fieldStart(field('PHONE'), '+66 82 000 0000'), '+66 82 000 0000');
assert.equal(fieldStart(field('PHONE', '+30 210 0000000'), '+66 82 000 0000'), '+30 210 0000000', 'the agent\'s value wins');
assert.equal(fieldStart(field('DATE'), null, new Date(2026, 10, 4)), '04.11.2026');
assert.equal(fieldStart(field('TEXT'), '+66'), '');
assert.equal(strokePath([{ x: 1, y: 2 }]), 'M1 2 l0.1 0');
assert.equal(strokePath([{ x: 1.234, y: 2 }, { x: 3, y: 4.56 }]), 'M1.2 2 L3 4.6');
assert.equal(hasInk([[{ x: 1, y: 1 }]]), false, 'a stray tap is not a signature');
assert.equal(hasInk([[{ x: 1, y: 1 }], [{ x: 1, y: 1 }, { x: 5, y: 5 }]]), true);
// The PNG is cut to the ink and a margin, never past the pad.
assert.deepEqual(inkBox([[{ x: 20, y: 50 }, { x: 120, y: 80 }]], { width: 300, height: 200 }), { x: 14, y: 44, width: 112, height: 42 });
assert.deepEqual(inkBox([[{ x: 2, y: 198 }, { x: 299, y: 199 }]], { width: 300, height: 200 }), { x: 0, y: 192, width: 300, height: 8 });
console.log('signatures: ok');
