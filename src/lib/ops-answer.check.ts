import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { opsAnswer } from './ops-answer.ts';
// @ts-ignore: Node needs the extension.
import { EL_BOARDS } from './el/boards.ts';
// @ts-ignore: Node needs the extension.
import { SPACE_EL } from './ui-text-space-el.ts';

// uiText's lookup for 'el' and 'en' (i18n.ts needs React Native, so not imported here).
const tr = (el: boolean) => (text: string, vars?: Record<string, string | number>) =>
  (el ? EL_BOARDS[text] ?? SPACE_EL[text] ?? text : text).replace(/\{(\w+)\}/g, (slot: string, key: string) => (vars && key in vars ? String(vars[key]) : slot));
const el = tr(true), en = tr(false);

assert.equal(opsAnswer(el, 'Removed 3 worktrees, kept 2.'), 'Αφαιρέθηκαν 3 worktrees, έμειναν 2.');
assert.equal(opsAnswer(el, 'browser-host restarted and ready.'), 'Το browser-host επανεκκινήθηκε και είναι έτοιμο.');
assert.equal(opsAnswer(el, 'Not restarted: 4 sessions are running on it.'), 'Δεν επανεκκινήθηκε: τρέχουν 4 συνεδρίες σε αυτό.');
assert.equal(opsAnswer(el, 'Server operations require ADMIN.'), 'Οι λειτουργίες server απαιτούν ADMIN.');
assert.equal(opsAnswer(el, 'Stable already runs the latest dev commit.'), 'Το σταθερό τρέχει ήδη το τελευταίο commit του dev.');
assert.equal(opsAnswer(el, 'Something new from a later SpaceApp.'), 'Something new from a later SpaceApp.');
assert.equal(opsAnswer(en, 'Removed 3 worktrees, kept 2.'), 'Removed 3 worktrees, kept 2.');
assert.equal(el('not running'), 'δεν εκτελείται');
console.log('ops-answer: ok');
