import assert from 'node:assert/strict';
// @ts-expect-error Node requires the source extension.
import { accountChoices, AUTO, cliShortcuts, launchable, newPaneBody, PANE_KEYS } from './rooms-panes-logic.ts';

const ready = { capabilities: ['CLI'], adapterStatus: 'ENABLED', authState: 'READY', status: 'ENABLED' };
assert.deepEqual(launchable([{ id: 'cli:claude', displayName: 'Claude Code', ...ready }, { id: 'cli:root', displayName: 'Root', ...ready },
  { id: 'cli:gemini', displayName: 'Gemini', ...ready, authState: 'LOGIN_REQUIRED' }, { id: 'api:x', displayName: 'X', ...ready, capabilities: ['CHAT'] }]).map((r) => r.id),
['cli:claude'], 'only ready CLIs, never root');

assert.deepEqual(newPaneBody({ id: 'room:a', projectPath: null }, { id: 'cli:claude', displayName: 'Claude Code' }),
  { roomId: 'room:a', title: 'Claude Code', mode: 'TERMINAL', cwd: '/srv/space', terminalRuntimeId: 'cli:claude' });
assert.deepEqual(newPaneBody({ id: 'room:a', projectPath: '/srv/x' }, { id: 'cli:codex', displayName: 'Codex' }),
  { roomId: 'room:a', title: 'Terminal', mode: 'TERMINAL', cwd: '/srv/x' }, 'Codex goes without a runtime id, as the web');

const claude = cliShortcuts('cli:claude').map((s) => s.id);
assert.equal(claude[0], 'continue');
assert.equal(claude.at(-1), 'clear', '/clear stays last');
assert.ok(claude.includes('plan') && claude.includes('permissions'));
assert.ok(!cliShortcuts('cli:gemini').some((s) => s.id === 'plan'), 'Gemini plan is Shift+Tab on the key row');
assert.ok(PANE_KEYS.some((k) => k.key === 'SHIFT_TAB'));

const gateway = [{ profileId: 'space-gateway', displayName: 'Space Gateway' }, { profileId: 'max', displayName: 'Max' }];
assert.deepEqual(accountChoices('cli:claude', gateway), { options: [{ id: 'space-gateway', label: 'Space Gateway' }, { id: 'max', label: 'Max' }], initial: 'space-gateway' },
  'Claude: no Auto, first profile by default');
assert.deepEqual(accountChoices('cli:opencode', []), { options: [], initial: '' }, 'no profiles: no account sent');
for (const id of ['cli:copilot', 'cli:cursor', 'cli:kimi']) assert.equal(accountChoices(id, gateway).initial, AUTO, `${id} defaults to Auto`);
assert.deepEqual(accountChoices('cli:kimi', []).options, [{ id: AUTO, label: 'Auto' }]);

console.log('rooms-panes-logic: ok');
