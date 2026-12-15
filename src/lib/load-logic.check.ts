// Self-check: node src/lib/load-logic.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { loadPartDetail, rangeFits, scoreBounds, scoreRows, signedPoints, trendOf, wavePaths, yOf } from './load-logic.ts';
import { readFileSync } from 'node:fs';

assert.equal(yOf(0, 100, 6), 94);
assert.equal(yOf(100, 100, 6), 6);
assert.equal(yOf(150, 100, 6), 6, 'clamped at 100');
const { line, area, head } = wavePaths([0, 50, 100], 200, 100);
assert.ok(line.startsWith('M0 94 C'), line);
assert.equal(line.split(' C').length, 3, 'one Bézier per gap');
assert.ok(area.endsWith('L200 100 L0 100 Z'));
assert.deepEqual(head, [200, 6]);
assert.deepEqual(wavePaths([40], 100, 100).head, [100, yOf(40, 100, 6)], 'one point draws a flat line');
assert.deepEqual(trendOf(60, 50), { trend: 'up', change: 10 });
assert.deepEqual(trendOf(50, 50.3), { trend: 'flat', change: -0.3 });
assert.equal(trendOf(null, 3), null);
assert.ok(rangeFits('30d', 30) && rangeFits('7d', 7) && rangeFits('24h', 7) && rangeFits('1h', 7), 'ranges up to the period fit');
assert.ok(!rangeFits('30d', 14) && !rangeFits('30d', 7), 'a 30-day range does not fit a 7- or 14-day period');
assert.ok(rangeFits('all', 7), 'a range that is not a length fits (the server keeps it inside)');
// The Score (dock 96fe0c6f5c): negative points on the graph, one list costs first with their share of the negative.
assert.deepEqual(scoreBounds([-40, 10]), [-45, 15]);
assert.deepEqual(scoreBounds([]), [-5, 5]);
assert.equal(yOf(0, 100, 0, [-50, 50]), 50, 'zero in the middle');
assert.equal(yOf(-80, 100, 0, [-50, 50]), 100, 'clamped at the floor');
const rows = scoreRows([{ key: 'a', points: 5 }, { key: 'b', points: -30 }, { key: 'c', points: 0 }, { key: 'd', points: -10 }, { key: 'e', points: 20 }]);
assert.deepEqual(rows.map((row) => row.key), ['b', 'd', 'e', 'a', 'c']);
assert.deepEqual(rows.map((row) => row.share), [75, 25, null, null, null]);
assert.deepEqual([signedPoints(12.46), signedPoints(-3), signedPoints(0)], ['+12.5', '−3', '0']);
// Resources' Load and Pressure details (API English, 0.4.0 capture artifact:ntSm3P-213e5): Greek from the app's table, English as sent.
{
  const src = readFileSync(new URL('./el/data.ts', import.meta.url), 'utf8');
  const el: Record<string, string> = Function(`return (${src.slice(src.indexOf('= {') + 2, src.lastIndexOf('}') + 1)});`)();
  const fill = (text: string, vars?: Record<string, string>) => text.replace(/\{(\w+)\}/g, (slot, key: string) => vars?.[key] ?? slot);
  const en = (text: string, vars?: Record<string, string>) => fill(text, vars);
  const gr = (text: string, vars?: Record<string, string>) => fill(el[text] ?? text, vars);
  const load = '10.2 on 16 cores (5 min)', psi = 'this VM: stalls cpu 2.4%, memory 0.3%, io 1.1% · swap 3%';
  assert.equal(loadPartDetail(en, load), load);
  assert.equal(loadPartDetail(en, psi), psi);
  assert.equal(loadPartDetail(gr, load), '10.2 σε 16 πυρήνες (5 λεπτά)');
  assert.equal(loadPartDetail(gr, psi), 'αυτό το VM: αναμονές CPU 2.4%, μνήμη 0.3%, I/O 1.1% · swap 3%');
  assert.equal(loadPartDetail(gr, 'this VM: stalls cpu ?%, memory ?%, io ?% · swap ?%'), 'αυτό το VM: αναμονές CPU ?%, μνήμη ?%, I/O ?% · swap ?%');
  assert.equal(loadPartDetail(gr, 'unknown'), 'unknown', 'unrecognised text stays as sent');
}
console.log('load-logic: ok');
