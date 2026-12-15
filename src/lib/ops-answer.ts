import type { Translate } from './i18n';

// The API's Operations answers with a number or an id in them (server-ops-routes.ts) as table keys; the fixed ones are keys as they
// are, anything else stays as written (dock b085c589a9, NousServerOperations.tsx).
const ANSWERS: Array<[RegExp, string]> = [
  [/^Removed (?<cleaned>\d+) worktrees, kept (?<kept>\d+)\.$/, 'Removed {cleaned} worktrees, kept {kept}.'],
  [/^(?<service>\S+) restarted and ready\.$/, '{service} restarted and ready.'],
  [/^Not restarted: (?<count>\d+) sessions are running on it\.$/, 'Not restarted: {count} sessions are running on it.'],
  [/^(?<action>\S+) is already running\.$/, '{action} is already running.'],
  [/^(?<action>\S+) failed; the API log has the cause\.$/, '{action} failed; the API log has the cause.'],
];

export function opsAnswer(t: Translate, text: string): string {
  for (const [pattern, key] of ANSWERS) {
    const groups = pattern.exec(text)?.groups;
    if (groups) return t(key, groups);
  }
  return t(text);
}
