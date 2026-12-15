// Self-check: node src/lib/ui-text.check.ts. Every literal t('...') in the app has Greek (the app's tables or SpaceApp's), and every
// Greek line keeps its English key's {slots}, so a Greek screen never shows a raw English line or a lost value.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
// @ts-ignore: Node needs the extension.
import { SPACE_EL } from './ui-text-space-el.ts';

const dir = import.meta.dirname;
// The area tables have no imports, so they load as plain object literals.
const tableOf = (file: string): Record<string, string> => { const src = readFileSync(file, 'utf8'); return Function(`return (${src.slice(src.indexOf('= {') + 2, src.lastIndexOf('}') + 1)});`)(); };
const app: Record<string, string> = Object.assign({}, ...readdirSync(join(dir, 'el')).map((file) => tableOf(join(dir, 'el', file))));
const slots = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
for (const [key, greek] of Object.entries(app)) assert.equal(slots(greek), slots(key), `Greek for "${key}" keeps its slots`);

const files = (root: string): string[] => readdirSync(root, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? files(join(root, entry.name)) : /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.check.ts') ? [join(root, entry.name)] : []);
const keys = files(join(dir, '..')).flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\bt\(\s*(['"])((?:(?!\1)[^\\]|\\.)*)\1/g)]
  .map((m) => [file, m[2]!.replace(/\\(['"])/g, '$1')] as const));
const missing = keys.filter(([, key]) => !(key in app) && !(key in SPACE_EL)).map(([file, key]) => `${file.slice(dir.length - 7)}: ${key}`);
assert.deepEqual(missing, [], `t() keys without Greek:\n${missing.join('\n')}`);
// The key is the English screen: a Greek word in it shows in English too (0.6.9 inbox: 'Search all Θέματα…', 'Back to the Εισερχόμενα').
const greekKeys = [...Object.keys(app), ...keys.map(([, key]) => key)].filter((key) => /[\u0370-\u03ff\u1f00-\u1fff]/.test(key));
assert.deepEqual(greekKeys, [], `English keys with Greek words:\n${greekKeys.join('\n')}`);
// Thai (Nous Cloud, operator 27/11): every t() key has it too, slots kept.
const th = tableOf(join(dir, 'ui-text-app-th.ts'));
for (const [key, thai] of Object.entries(th)) assert.equal(slots(thai), slots(key), `Thai for "${key}" keeps its slots`);
const noThai = keys.filter(([, key]) => !(key in th)).map(([file, key]) => `${file.slice(dir.length - 7)}: ${key}`);
assert.deepEqual(noThai, [], `t() keys without Thai:\n${noThai.join('\n')}`);
console.log(`ui-text: ok (${Object.keys(app).length} app lines, ${Object.keys(SPACE_EL).length} SpaceApp lines)`);
