// Self-check: node src/lib/ui-state-logic.check.ts. Operator 31/10: what he opened or closed stays so after the app restarts.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { parseUiState, pruneIds, rememberedOr, rememberIn } from './ui-state-logic.ts';

const state = parseUiState(null);
rememberIn(state, 'tab', 'goals');
rememberIn(state, 'goal:g1', true);
rememberIn(state, 'panes.collapsed', ['room:a']);
// The file round trip keeps every value as it was.
const again = parseUiState(JSON.stringify([...state]));
assert.equal(again.get('tab'), 'goals');
assert.equal(again.get('goal:g1'), true);
assert.deepEqual(again.get('panes.collapsed'), ['room:a']);
// Setting a key again makes it the newest; beyond the limit the oldest goes.
rememberIn(again, 'tab', 'quotas', 3);
rememberIn(again, 'goal:g2', false, 3);
assert.deepEqual([...again.keys()], ['panes.collapsed', 'tab', 'goal:g2'], 'goal:g1 was the oldest');
assert.equal(again.get('tab'), 'quotas');
// A tab's filter never ages out behind per-id folds (nous_msg:40a252b1): only `prefix:id` keys go.
const kept = parseUiState(null);
rememberIn(kept, 'requests.filter', 'DONE', 2);
for (const id of ['n1', 'n2', 'n3']) rememberIn(kept, `needs-checked:${id}`, true, 2);
assert.deepEqual([...kept.keys()], ['requests.filter', 'needs-checked:n3']);
// A damaged file never breaks the app.
assert.equal(parseUiState('{not json').size, 0);
assert.equal(parseUiState('{"tab":"x"}').size, 0);
assert.equal(parseUiState('[["ok",1],[2,"bad"],"x"]').size, 1);
// A corrupt value falls back to today's default: another kind, a list of non-strings, or a choice that does not exist.
assert.equal(rememberedOr('yes', false), false);
assert.equal(rememberedOr(true, false), true);
assert.deepEqual(rememberedOr([1, 2], [] as string[]), []);
assert.deepEqual(rememberedOr(['room:a'], [] as string[]), ['room:a']);
const choice = (value: string) => value === 'open' || value === 'all';
assert.equal(rememberedOr('xyz', 'open', choice), 'open');
assert.equal(rememberedOr('all', 'open', choice), 'all');
assert.equal(rememberedOr(undefined, 'open', choice), 'open');
assert.equal(rememberedOr<string | null>('DONE', null, (v) => v === null || v === 'DONE'), 'DONE');
assert.equal(rememberedOr<string | null>('xyz', null, (v) => v === null || v === 'DONE'), null);
// Stale ids go: a goal that was deleted loses its open card and log; other kinds of keys stay.
const ids = parseUiState(JSON.stringify([['goal:g1', true], ['goal:g2', true], ['goal-log:g2', true], ['tab', 'goals'], ['needs-details:n1', true]]));
assert.equal(pruneIds(ids, 'goal:', ['g1']), true);
assert.equal(pruneIds(ids, 'goal-log:', ['g1']), true);
assert.equal(pruneIds(ids, 'goal:', ['g1']), false, 'nothing more to drop');
assert.deepEqual([...ids.keys()], ['goal:g1', 'tab', 'needs-details:n1']);
console.log('ui-state-logic: ok');
