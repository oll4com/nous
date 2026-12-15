/** Rooms & panes as in SpaceApp (operator 5/12 nous_msg:2a248577): choose a room, open a CLI pane, its shortcuts, close it, delete the room. */

interface Runtime { id: string; displayName: string; capabilities: readonly string[]; adapterStatus: string; authState: string; status: string }

/** The CLIs SpaceApp's launcher offers: ready ones (isAgentRuntimeReady), never the root shell. */
export const launchable = <T extends Runtime>(runtimes: T[]) => runtimes.filter((runtime) => runtime.id !== 'cli:root' && runtime.capabilities.includes('CLI')
  && runtime.adapterStatus === 'ENABLED' && runtime.authState === 'READY' && runtime.status === 'ENABLED');

/** POST /api/panes as the web's addCliRuntimePane: the room's project path or /srv/space; Codex goes without a runtime id. */
export function newPaneBody(room: { id: string; projectPath?: string | null }, runtime: { id: string; displayName: string }) {
  const cwd = room.projectPath?.trim() || '/srv/space';
  return runtime.id === 'cli:codex' ? { roomId: room.id, title: 'Terminal', mode: 'TERMINAL' as const, cwd }
    : { roomId: room.id, title: runtime.displayName, mode: 'TERMINAL' as const, cwd, terminalRuntimeId: runtime.id };
}

/** Mirror of SpaceApp's cliBalancedRuntimeIds: only these CLIs balance accounts, so only they offer and default to Auto. */
const AUTO_RUNTIMES: readonly string[] = ['cli:copilot', 'cli:cursor', 'cli:kimi'];
export const AUTO = 'AUTO';

/** Account choices for a new pane: Auto first on a balanced CLI, else its profiles with the first as default ('' sends no account). */
export function accountChoices(runtimeId: string, profiles: Array<{ profileId: string; displayName: string }>) {
  const auto = AUTO_RUNTIMES.includes(runtimeId);
  const options = [...(auto ? [{ id: AUTO, label: 'Auto' }] : []), ...profiles.map((profile) => ({ id: profile.profileId, label: profile.displayName }))];
  return { options, initial: options[0]?.id ?? '' };
}

/** The named keys SpaceApp's /cli/keys takes (cli-local-composer-routes.ts PANE_KEYS); Enter, y and digits it refuses on risky work. */
export const PANE_KEYS: Array<{ key: string; label: string }> = [
  { key: 'ESCAPE', label: 'Esc' }, { key: 'UP', label: '↑' }, { key: 'DOWN', label: '↓' }, { key: 'ENTER', label: 'Enter' }, { key: 'TAB', label: 'Tab' },
  { key: 'SHIFT_TAB', label: 'Shift+Tab' }, { key: 'CTRL_C', label: 'Ctrl+C' }, { key: 'BACKSPACE', label: '⌫' }, { key: '1', label: '1' }, { key: '2', label: '2' },
  { key: '3', label: '3' }, { key: 'y', label: 'y' }, { key: 'n', label: 'n' },
];

// Mirror of the web's cli-shortcuts.ts (OSK_CLI_COMMANDS, resolveCliModeShortcut text commands); key-only modes are on the key row (Shift+Tab).
const MODES: Record<string, readonly [string, string]> = {
  'cli:codex': ['/plan', '/permissions'], 'cli:claude': ['/plan', '/permissions'], 'cli:gemini': ['', '/permissions'], 'cli:qwen': ['/plan', '/approval-mode'],
  'cli:autohand': ['/plan', '/permissions'], 'cli:kimi': ['/plan', '/permission'], 'cli:grok': ['/plan', '/always-approve'], 'cli:cursor': ['/plan', '/settings'],
  'cli:copilot': ['', '/permissions'], 'cli:hermes': ['', '/yolo'], 'cli:omp': ['/plan', ''], 'cli:qoder': ['/plan', ''], 'cli:muse': ['', '/permissions'],
};
const PROMOTE = 'Promote the verified dev version to stable (space-queue promote --urgent --wait).';
const CLEAN = 'Inspect the worktree and workspace: check what changes have already landed in live/production versus unmerged work, safely archive or clean up leftover junk, temporary artifacts, and completed task directories, and keep only folders with active unfinished projects.';

/** The web's CLI shortcuts in its order, each a prompt typed with Enter; continue first, /clear last (destructive). */
export function cliShortcuts(runtimeId: string | null | undefined): Array<{ id: string; label: string; text: string }> {
  const [plan, permissions] = MODES[runtimeId ?? ''] ?? ['', ''];
  return [
    { id: 'continue', label: 'continue', text: 'continue' },
    { id: 'plan_progress', label: 'Plan completion percentage', text: 'Plan completion percentage' },
    ...(plan ? [{ id: 'plan', label: 'Plan mode', text: plan }] : []),
    ...(permissions ? [{ id: 'permissions', label: 'Permissions', text: permissions }] : []),
    { id: 'model', label: '/model', text: '/model' },
    { id: 'memory', label: 'Save to memory', text: 'save to memory' },
    { id: 'test', label: 'test', text: 'test' },
    { id: 'deploy', label: 'Deploy', text: 'Deploy the project to Gitea and GitHub.' },
    { id: 'promote', label: 'Promote', text: PROMOTE },
    { id: 'clean_worktree', label: 'Clean worktree', text: CLEAN },
    { id: 'status', label: '/status', text: '/status' },
    { id: 'usage', label: '/usage', text: '/usage' },
    { id: 'resume', label: '/resume', text: '/resume' },
    { id: 'help', label: '/help', text: '/help' },
    { id: 'clear', label: '/clear', text: '/clear' },
  ];
}

/** SpaceApp's two refusals a close asks about ("Close anyway?" then ?force=true, close-or-confirm.ts); anything else is an error. */
export const ASKS_BEFORE_CLOSE = new Set(['PANE_WAITS_FOR_OPERATOR', 'PANE_HAS_SCHEDULED_POSTS']);

