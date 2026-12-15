// Self-check: node src/lib/nous-models-logic.check.ts. Provider and model rules of Settings › Provider and models (dock 30d93520f2).
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { effortChoices, pickCatalogModel, providerLine, providerPatch, resetWhen, routeTone, spaceRouteLine } from './nous-models-logic.ts';

const settings = { lowSpend: { mode: 'AUTO', cheaperModel: true } } as never;
const claude = [{ id: 'claude-opus-5-5', label: 'Claude Opus 5.5', efforts: ['low', 'medium', 'high', 'xhigh'] }, { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', efforts: ['none', 'low'] }];
assert.equal(providerPatch(settings, undefined), null);
assert.equal(providerPatch(settings, { id: 'claude', name: 'Claude', available: false, reason: 'out of tokens', models: claude }), null, 'a provider without room cannot be chosen');
const patch = providerPatch(settings, { id: 'claude', name: 'Claude', available: true, reason: null, models: claude })!;
assert.deepEqual(patch.models!.operator, { model: 'claude-opus-5-5', effort: 'high' });
// SpaceApp 1ee88504e7: an available provider with no catalog yet is still chosen, on its preferred model; Gemini prefers 4 Neon (High).
assert.deepEqual(providerPatch(settings, { id: 'gemini', name: 'Gemini', available: true, reason: null, models: [] })!.models!.operator, { model: 'gemini-4-neon-high', effort: 'high' });

// Space: Auto for every kind, the cheaper Auto tiers for low-spend and CRITICAL.
const space = ['auto', 'auto-balanced', 'auto-light', 'claude:claude-opus-5-5'].map((id) => ({ id, label: id, efforts: ['medium', 'high'] }));
const spaced = providerPatch(settings, { id: 'space', name: 'Space (all providers)', available: true, reason: null, models: space })!;
assert.equal(spaced.provider, 'space');
assert.deepEqual(spaced.models!.goal, { model: 'auto', effort: 'high' });
assert.deepEqual(Object.values(spaced.lowSpend!.models)[0], { model: 'auto-balanced', effort: 'medium' });
assert.deepEqual(Object.values(spaced.lowSpend!.criticalModels)[0], { model: 'auto-light', effort: 'medium' });

assert.deepEqual(pickCatalogModel(claude, { model: 'gone', effort: 'xhigh' }), { model: 'claude-opus-5-5', effort: 'xhigh' }, 'a missing model falls to the first');
assert.deepEqual(effortChoices(claude, { model: 'claude-opus-5-5', effort: 'high' }, true), ['low', 'medium'], 'CRITICAL keeps the cheap efforts');

const when = (at: string) => `at ${at.slice(11, 16)}`;
assert.equal(providerLine({ id: 'claude', name: 'Claude', available: false, reason: 'out of quota', models: [] }, when), 'Claude (unavailable: out of quota)');
assert.equal(providerLine({ id: 'codex', name: 'Codex', available: true, reason: null, models: [], atReset: { percent: 54, resetAt: '2026-11-04T10:00:00.000Z' } }, when), 'Codex · 54% free at 10:00');

const route = { route: 'CLAUDE' as const, name: 'Claude', runtime: 'Claude Code', enabled: true, available: true, reason: null };
assert.equal(routeTone(route), 'ready');
assert.equal(routeTone({ ...route, enabled: false, available: false }), 'off', 'off in the order wins over its state');
assert.equal(routeTone({ ...route, available: false }), 'out');
assert.equal(spaceRouteLine(route, when), 'Claude Code · ready');
assert.equal(spaceRouteLine({ ...route, available: false, reason: 'out of quota', resetAt: '2026-11-03T12:00:00.000Z' }, when), 'Claude Code · out of quota · back at 12:00');
assert.equal(spaceRouteLine({ ...route, available: false }, when), 'Claude Code · unavailable');
assert.equal(resetWhen('in 3h', 'σε 3 ώρες'), 'σε 3 ώρες');
assert.equal(resetWhen(null, null), 'at reset');
console.log('nous-models-logic: ok');
