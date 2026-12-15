// A plan's state wherever it shows (Plans, Overview, Live stats, plan cards, Goals), apart from the screens so plan-logic.check.ts runs it
// in Node. Only the contracts' shared rules are imported.
import { planShownStatus } from '@space/contracts/plan-map';

export type PlanTone = 'running' | 'you' | 'idle' | 'blocked' | 'failed' | 'done';
type Shown = Parameters<typeof planShownStatus>[0];
// With its progress the plan reads through planShownStatus (SpaceApp c541f14156): parked, or closed with work left, is Parked, never Done.
interface PlanLike extends Partial<Pick<Shown, 'progress' | 'steps' | 'parked'>> { status: string; active?: boolean; hold?: { kind: string } | null }

/** A pane between two turns still works on its plan: a report this fresh keeps an in-progress plan running. */
export const RECENT_REPORT_MS = 15 * 60_000;

const WAITS: Record<string, string> = {
  OPERATOR: 'Waits on you', THIRD_PARTY: 'Waits on a third party', DATE: 'Waits for a date', PROMOTE: 'Waits for the promote',
  NOUS: 'Waits on Nous', SERVER: 'Waits on the server', PLAN: 'Waits on another plan',
};

/** Running: a pane works on it now (the overview's `active`), or it is in progress and its pane reported in the last 15 minutes. */
export function isRunning(plan: PlanLike, reportAt: string | null | undefined, now: number): boolean {
  if (plan.active) return true;
  const at = reportAt ? Date.parse(reportAt) : Number.NaN;
  // A held plan's fresh report is its pane saying what it waits on, not work.
  return plan.status === 'IN_PROGRESS' && !plan.hold && Number.isFinite(at) && now - at < RECENT_REPORT_MS;
}

/**
 * Operator 31/10 10:29, 14:08, 15:57: running and not running must look different at a glance, as in SpaceApp's Nous. Running is green,
 * waiting on the operator amber, the rest grey and naming what they wait on; blocked amber and failed red stand apart.
 */
export function planTone(plan: PlanLike, reportAt: string | null | undefined = null, now = Date.now()): { tone: PlanTone; label: string } {
  const status = plan.progress === undefined ? plan.status : planShownStatus({ ...plan, progress: plan.progress }).status;
  if (status === 'BLOCKED') return { tone: 'blocked', label: 'Blocked' };
  if (status === 'FAILED') return { tone: 'failed', label: 'Failed' };
  if (status === 'COMPLETED') return { tone: 'done', label: 'Done' };
  if (status === 'PARKED') return { tone: 'idle', label: 'Parked' };
  if (isRunning(plan, reportAt, now)) return { tone: 'running', label: 'Running' };
  if (plan.hold?.kind === 'OPERATOR') return { tone: 'you', label: WAITS.OPERATOR! };
  if (plan.hold) return { tone: 'idle', label: WAITS[plan.hold.kind] ?? 'Waiting' };
  if (plan.status === 'PAUSED') return { tone: 'idle', label: 'Paused' };
  if (plan.status === 'IN_PROGRESS') return { tone: 'idle', label: 'Not running' };
  return { tone: 'idle', label: 'Planned' };
}

/** Plans and Overview: running plans first, then those waiting on the operator, then the rest (grouped by the screen by what they wait on). */
export function planSections<T extends PlanLike & { id: string }>(plans: readonly T[], reportOf: (id: string) => string | null | undefined, now: number) {
  const running: T[] = [], you: T[] = [], rest: T[] = [];
  for (const plan of plans) {
    const { tone } = planTone(plan, reportOf(plan.id), now);
    (tone === 'running' ? running : tone === 'you' ? you : rest).push(plan);
  }
  return { running, you, rest };
}

// Folded for search: case and Greek accents (and final sigma) do not matter, as the dock's Plans search (nous-search.ts).
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ');

/** The Plans search (operator nous_msg:ceb66b03): the plans whose title, pane, room or next step hold every word of the query. */
export function searchPlans<T extends { title: string; pane?: string | null; room?: string | null; nextStep?: string | null }>(plans: readonly T[], query: string): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...plans];
  return plans.filter((plan) => { const text = fold([plan.title, plan.pane, plan.room, plan.nextStep].filter(Boolean).join(' ')); return words.every((word) => text.includes(word)); });
}

/**
 * Plans › Closed, not finished (operator nous_msg:8076f33e): the overview's closedPlans (missing on an older server); only those closed under
 * 100%, as the server lists them since SpaceApp 6e3339c633 (a plan closed at 100% is not work left, whatever its steps or park say).
 */
export function closedWithWorkLeft<T extends { progress: number }>(rows: readonly T[] | undefined): T[] {
  // SpaceApp's row carries executionStatus, which closing leaves IN_PROGRESS: as COMPLETED it reads Parked, as the plan card (isCompleted).
  return (rows ?? []).filter((plan) => plan.progress < 100).map((plan) => ({ ...plan, status: 'COMPLETED' }) as T);
}

/**
 * Live's plan lists (SpaceApp 51b41fe908, 35308ee4e9): on a pane holds the open plans and the closed-with-work-left ones whose pane is
 * still open (still worked on); not on a pane the open ones; closed with work left the rest.
 */
export function livePlanLists<T extends { pane?: string | null; progress: number }>(plans: readonly T[], closedPlans: readonly T[] | undefined) {
  const closed = closedWithWorkLeft(closedPlans);
  return { on: [...plans, ...closed].filter((plan) => plan.pane), off: plans.filter((plan) => !plan.pane), closed: closed.filter((plan) => !plan.pane) };
}
