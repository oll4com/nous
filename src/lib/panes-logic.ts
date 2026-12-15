import type { NousPaneBoardPane, NousPaneWaitsOn } from '@space/contracts/nous-pane-board';

// The Live tiles' states (operator nous_msg:ad2b3a6a) beside the waits; idle is every other open state, as the server's nousLiveCounts counts it.
export const STATE_FILTERS = ['working', 'idle', 'waiting'] as const;
export const WAITS_FILTERS = ['DATE', 'PROMOTE', 'THIRD_PARTY', 'NOUS', 'NONE'] as const;
export type StateFilter = (typeof STATE_FILTERS)[number];
export type PanesFilter = 'ALL' | StateFilter | Exclude<NousPaneWaitsOn, 'OPERATOR'>;
export type PanesGroup = 'ROOM' | 'PLAN';

export const isStateFilter = (value: string): value is StateFilter => (STATE_FILTERS as readonly string[]).includes(value);
export const isPanesFilter = (value: string): value is PanesFilter => value === 'ALL' || isStateFilter(value) || (WAITS_FILTERS as readonly string[]).includes(value);

export function paneMatches(pane: Pick<NousPaneBoardPane, 'state' | 'summary'>, filter: PanesFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'idle') return pane.state !== 'working' && pane.state !== 'waiting' && pane.state !== 'closed';
  return isStateFilter(filter) ? pane.state === filter : pane.summary.waitsOn === filter;
}

/** What a Live tile opens the Panes tab on, in every room: its own filter; Rooms and On a plan every pane in their grouping. */
export function tileChoice(tile: string | undefined): { filter: PanesFilter; group?: PanesGroup } | null {
  if (tile === 'rooms') return { filter: 'ALL', group: 'ROOM' };
  if (tile === 'plans') return { filter: 'ALL', group: 'PLAN' };
  return tile && isStateFilter(tile) ? { filter: tile } : null;
}

/** Rows by their plan in first-seen order; those on no plan last, under the key 'plan:'. */
export function groupByPlan<R extends { pane: Pick<NousPaneBoardPane, 'plan'> }>(rows: R[]): Array<{ key: string; title: string | null; rows: R[] }> {
  const groups = new Map<string, { key: string; title: string | null; rows: R[] }>();
  for (const row of rows) {
    const key = `plan:${row.pane.plan?.id ?? ''}`;
    const group = groups.get(key) ?? { key, title: row.pane.plan?.title ?? null, rows: [] };
    groups.set(key, group);
    group.rows.push(row);
  }
  return [...groups.values()].sort((a, b) => Number(a.key === 'plan:') - Number(b.key === 'plan:'));
}

/** An open Engineer lead pane: its row carries the lead's project counts (SpaceApp 44c3ae3b16). */
export const isEngineerLead = (pane: Pick<NousPaneBoardPane, 'mode' | 'state'>) => pane.mode === 'ENGINEER_COPILOT' && pane.state !== 'closed';

/** The lead's counts, the same statuses as SpaceApp's engineerCounts (the pane's run pill and the web dock's Engineer line). */
export function engineerCounts(projects: ReadonlyArray<{ status: string }>) {
  const count = (...statuses: string[]) => projects.filter((project) => statuses.includes(project.status)).length;
  return { running: count('LEASED', 'RUNNING', 'WAITING_QUEUE'), waiting: count('QUEUED', 'READY'), blocked: count('BLOCKED'), total: projects.length };
}
