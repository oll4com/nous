// Self-check: node src/lib/read-mark-logic.check.ts. Operator nous_msg:443bb5d5: a yellow band down to where they last read, shared with the dock.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { jumpLanded, laterMark, nextReadMark, readRows } from './read-mark-logic.ts';

const ats = ['t0', 't1', 't2', 't3', 't4', 't5'];
const box = (index: number) => ({ top: index * 100, bottom: index * 100 + 100 });
assert.equal(nextReadMark(ats, box, null, { top: 0, bottom: 300 }, new Set()), 't2', 'first open: the last row shown whole');
assert.equal(nextReadMark(ats, box, 't2', { top: 250, bottom: 500 }, new Set()), 't4', 'reading down moves it');
assert.equal(nextReadMark(ats, box, 't1', { top: 300, bottom: 600 }, new Set()), 't1', 'a jump past the first unread row keeps it');
const seen = new Set<string>();
assert.equal(nextReadMark(ats, box, 't0', { top: 100, bottom: 300 }, seen), 't2', 'Up jumped to the first unread row: the band follows');
// The rows above took their real height: t1 and t2 moved up out of view before the mark was saved, then the operator reads on (27/11).
assert.equal(nextReadMark(ats, box, 't0', { top: 300, bottom: 500 }, seen), 't4', 'rows shifted out of view after they were seen still count');
// Operator 30/11 (phone): a fling's next scroll event is 800px further down, t03 to t08 ended inside no view.
const rows = Array.from({ length: 12 }, (_, n) => `t${String(n + 1).padStart(2, '0')}`), swept = { at: null as string | null }, passed = new Set<string>();
assert.equal(nextReadMark(rows, box, 't01', { top: 0, bottom: 250 }, passed, swept), 't02');
assert.equal(nextReadMark(rows, box, 't02', { top: 800, bottom: 1050 }, passed, swept), 't10', 'a fast scroll reads the rows it passed');
assert.equal(nextReadMark(rows, box, 't02', { top: 800, bottom: 1050 }, new Set()), 't02', 'a jump past unread rows leaves them unread');
assert.equal(nextReadMark(ats, box, 't4', { top: 0, bottom: 300 }, new Set()), 't4', 'never back');
// Operator 30/11 (SpaceApp 236989ab3e): Up's animated scroll reads nothing on its way; it reads once it lands, or at the list's end it cannot pass (a list shorter than its view lands at 0).
assert.deepEqual([jumpLanded(null, 0, 900), jumpLanded(300, 1200, 2000), jumpLanded(300, 302, 2000), jumpLanded(5000, 2000, 2000), jumpLanded(300, 0, -50)],
  [true, false, true, true, true]);
assert.equal(nextReadMark([], box, 't4', { top: 0, bottom: 300 }, new Set()), 't4');
assert.deepEqual([readRows(ats, 't2'), readRows(ats, null), readRows(ats, 'a')], [3, 0, 0]);
assert.equal(laterMark('t3', 't2'), 't3', 'a page older than this phone\'s write keeps it');
assert.equal(laterMark('t2', 't3'), 't3', 'another client read further');
assert.equal(laterMark(undefined, null), null, 'never read');
console.log('read-mark-logic: ok');
