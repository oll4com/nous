// Self-check: node src/lib/resources-text.check.ts. The API's English lines (apps/api/src/nous/utilization.ts, system-health-wiring.ts)
// come back unchanged in English and reworded in Greek; a line in another wording stays as sent.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-ignore: Node needs the extension.
import { partDetail, processState, serviceDetail } from './resources-text.ts';

const src = readFileSync(new URL('./el/data.ts', import.meta.url), 'utf8');
const EL: Record<string, string> = Function(`return (${src.slice(src.indexOf('= {') + 2, src.lastIndexOf('}') + 1)});`)();
const fill = (text: string, vars?: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (slot, key: string) => String(vars?.[key] ?? slot));
const en = (text: string, vars?: Record<string, string | number>) => fill(text, vars);
const el = (text: string, vars?: Record<string, string | number>) => fill(EL[text] ?? text, vars);

const load = '10.2 on 16 cores (5 min)', pressure = 'this VM: stalls cpu 2.4%, memory ?%, io 1.1% · swap 3%', panes = '12 of 15 working';
assert.equal(partDetail(en, 'load', load), load);
assert.equal(partDetail(en, 'pressure', pressure), pressure);
assert.equal(partDetail(en, 'panes', panes), panes);
assert.equal(partDetail(el, 'load', load), '10.2 σε 16 πυρήνες (5 λεπτά)');
assert.equal(partDetail(el, 'pressure', pressure), 'αυτό το VM: αναμονές CPU 2.4%, μνήμη ?%, I/O 1.1% · swap 3%');
assert.equal(partDetail(el, 'panes', panes), '12 από 15 δουλεύουν');
assert.equal(partDetail(el, 'load', '10 on 16 cores (1 min)'), '10 on 16 cores (1 min)');
assert.equal(partDetail(el, 'cpu', '8 cores'), '8 πυρήνες');
assert.equal(partDetail(el, 'memory', '8.1 of 16 GiB in use'), '8.1 από 16 GiB σε χρήση');
assert.equal(partDetail(el, 'memory', 'in use'), 'σε χρήση', 'a linked SpaceApp read through its health');
assert.equal(partDetail(en, 'memory', '8.1 of 16 GiB in use'), '8.1 of 16 GiB in use');

assert.equal(serviceDetail(el, 'Claude Max · Latest provider verification'), 'Claude Max · Τελευταίος έλεγχος του παρόχου');
assert.equal(serviceDetail(el, '2 CLI task(s) are being limited to keep Space responsive. Tasks remain running.'), '2 εργασίες CLI περιορίζονται για να μένει το Space γρήγορο. Συνεχίζουν να τρέχουν.');
assert.equal(serviceDetail(el, 'Needs review: codex BLOCKED'), 'Θέλει έλεγχο: codex BLOCKED');
assert.equal(serviceDetail(en, 'API is responding'), 'API is responding');

assert.equal(processState(el, 'Ssl'), 'Σε αναμονή');
assert.equal(processState(en, 'R+'), 'Running');
assert.equal(processState(el, '?'), '?');
console.log('resources-text: ok');
