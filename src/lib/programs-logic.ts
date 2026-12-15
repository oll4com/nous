// Startup programs and oll4.com funding (dock NousPrograms.tsx, stable 74ad07733b, plan clipboard:17yLAnH5ZpyF): the filters, the approved
// total per currency and each program's next date, as the dock computes them.
import type { NousProgram, NousProgramBenefit, NousProgramStatus, NousProgramTier } from '@space/contracts/nous-programs';

export type ProgramFilter = 'all' | 'approved' | 'progress' | 'waiting' | 'rejected' | 'reapply' | 'other';
export const PROGRAM_STATUS_LABELS: Record<NousProgramStatus, string> = {
  APPROVED: 'Approved', REJECTED: 'Rejected', IN_PROGRESS: 'In progress', APPLIED: 'Waiting for a reply',
  DRAFT: 'Draft', NOT_APPLIED: 'Not applied', EXPIRED: 'Expired', CANCELLED: 'Cancelled',
};
export const PROGRAM_FILTERS: Array<[ProgramFilter, string, (program: NousProgram) => boolean]> = [
  ['all', 'All', () => true], ['approved', 'Approved', (p) => p.status === 'APPROVED'], ['progress', 'In progress', (p) => p.status === 'IN_PROGRESS'],
  ['waiting', 'Waiting', (p) => p.status === 'APPLIED'], ['rejected', 'Rejected', (p) => p.status === 'REJECTED'],
  ['reapply', 'To re-apply', (p) => Boolean(p.reapply?.needed)],
  ['other', 'Other', (p) => ['DRAFT', 'NOT_APPLIED', 'EXPIRED', 'CANCELLED'].includes(p.status)],
];
export const isProgramFilter = (value: unknown): value is ProgramFilter => PROGRAM_FILTERS.some(([id]) => id === value);

const money = (value: number, currency: string) => {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(value); } catch { return `${value.toLocaleString()} ${currency}`; }
};

// Benefit lines and tiers (dock c91b7c41c2, stable 541946e42d; usage shape of plan clipboard:MUFqsrKfQtAt).
export const BENEFIT_LABELS: Record<NousProgramBenefit['status'], string> = { ACTIVE: 'Active', PENDING: 'Pending', USED_UP: 'Used up', EXPIRED: 'Expired', NOT_VERIFIED: 'Not verified' };
export const TIER_LABELS: Record<NousProgramTier['status'], string> = { REACHED: 'Reached', PENDING: 'Under review', NEXT: 'Next if approved', LATER: 'After that' };
const sumByCurrency = (amounts: NousProgramBenefit['total'][]): string | null => {
  const sums = new Map<string, number>();
  for (const amount of amounts) if (typeof amount?.value === 'number') {
    const currency = (amount.currency ?? 'USD').toUpperCase();
    sums.set(currency, (sums.get(currency) ?? 0) + amount.value);
  }
  return sums.size ? [...sums].map(([currency, value]) => money(value, currency)).join(' · ') : null;
};
/** The active benefits' monthly value summed per currency ("$1,200 · €40"); lines without a number are left out. */
export const monthlyTotal = (benefits: NousProgramBenefit[]) => sumByCurrency(benefits.filter((line) => line.status === 'ACTIVE').map((line) => line.perMonth));
/** How much of a benefit is used, when both numbers are in the same currency. */
export function usedPercent(line: NousProgramBenefit): number | null {
  const total = line.total?.value, used = line.used?.value ?? (typeof total === 'number' && typeof line.remaining?.value === 'number' ? total - line.remaining.value : null);
  if (typeof total !== 'number' || total <= 0 || typeof used !== 'number') return null;
  return Math.round(Math.min(100, Math.max(0, (used / total) * 100)));
}
/** How much of the approved amounts is used, per currency ("3.9% ($499.60)"): the used values of approved programs' lines in the line's own currency. */
export function approvedUsed(programs: NousProgram[]): string | null {
  const approved = new Map<string, number>(), used = new Map<string, number>();
  for (const program of programs.filter((entry) => entry.status === 'APPROVED')) {
    if (typeof program.amount?.value === 'number') {
      const currency = (program.amount.currency ?? 'USD').toUpperCase();
      approved.set(currency, (approved.get(currency) ?? 0) + program.amount.value);
    }
    for (const line of program.benefits) {
      const currency = line.used?.currency?.toUpperCase();
      if (typeof line.used?.value === 'number' && currency && line.total?.currency?.toUpperCase() === currency) used.set(currency, (used.get(currency) ?? 0) + line.used.value);
    }
  }
  const parts = [...used].filter(([currency]) => approved.get(currency)).map(([currency, value]) => {
    const exact = new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
    return `${(Math.round((value / approved.get(currency)!) * 1000) / 10).toLocaleString()}% (${exact})`;
  });
  return parts.length ? parts.join(' · ') : null;
}

/** The approved amounts summed per currency ("$25,000 · €5,000"); amounts without a number are left out. */
export function approvedTotal(programs: NousProgram[]): string | null {
  const sums = new Map<string, number>();
  for (const program of programs) {
    if (program.status === 'APPROVED' && typeof program.amount?.value === 'number') {
      const currency = (program.amount.currency ?? 'USD').toUpperCase();
      sums.set(currency, (sums.get(currency) ?? 0) + program.amount.value);
    }
  }
  return sums.size ? [...sums].map(([currency, value]) => money(value, currency)).join(' · ') : null;
}

/** The soonest date still ahead (a reply due, a re-apply date, an expiry), or a reply already overdue. */
export function nextDate(program: NousProgram, now = Date.now()): { label: string; at: string; overdue?: boolean } | null {
  const today = new Date(now).setHours(0, 0, 0, 0);
  const ahead = ([['Reply by', program.status === 'APPLIED' || program.status === 'IN_PROGRESS' ? program.expectedReplyBy : null],
    ['Re-apply', program.reapply?.needed ? program.reapply.when : null], ['Valid until', program.validUntil]] as Array<[string, string | null | undefined]>)
    .filter((entry): entry is [string, string] => Boolean(entry[1]) && Date.parse(entry[1]!) >= today).sort((a, b) => a[1].localeCompare(b[1]))[0];
  if (ahead) return { label: ahead[0], at: ahead[1] };
  return program.status === 'APPLIED' && program.expectedReplyBy ? { label: 'Reply overdue since', at: program.expectedReplyBy, overdue: true } : null;
}

/** Every word of the search somewhere in the program's own words, as the dock's search. */
export const matchesProgram = (program: NousProgram, query: string) => query.trim().toLowerCase().split(/\s+/).filter(Boolean).every((word) =>
  [program.parent, program.program, program.project, program.account, program.statusReason, program.notes, program.nextAction, program.whatItIs, program.howWeUse, program.affiliate?.network, program.affiliate?.publisherId, ...program.contacts]
    .some((field) => field?.toLowerCase().includes(word)));

/** The shown programs under their parent (or project), groups by name. */
export function groupPrograms(programs: NousProgram[], by: 'parent' | 'project', none: string): Array<[string, NousProgram[]]> {
  const groups = new Map<string, NousProgram[]>();
  for (const program of programs) {
    const key = (by === 'parent' ? program.parent : program.project) ?? none;
    groups.set(key, [...groups.get(key) ?? [], program]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

// Usage and amount filters (SpaceApp aacb805844, 66a673fdfd; the dock's NousPrograms.tsx).
const MONTH_MS = 30.44 * 86_400_000;
/** What a program is worth: its amount, else its benefit lines (a total, or a monthly value × the months it runs; a year when no end is known). */
function worth(program: NousProgram): NousProgramBenefit['total'][] {
  if (typeof program.amount?.value === 'number') return [program.amount];
  return program.benefits.map((line) => {
    if (typeof line.total?.value === 'number' || typeof line.perMonth?.value !== 'number') return line.total;
    const end = line.validUntil ?? program.validUntil, start = program.decidedAt;
    const months = end && start ? Math.max(1, Math.round((Date.parse(end) - Date.parse(start)) / MONTH_MS)) : 12;
    return { ...line.perMonth, value: line.perMonth.value * months };
  });
}

export type ProgramUsage = 'used' | 'unused' | 'unknown';
export const USAGE_LABELS: Record<ProgramUsage, string> = { used: 'In use', unused: 'Not in use', unknown: 'Usage unknown' };
/** Whether we use a program: a verified usage wins; else "used" when an active or used-up line has spend or an allocation, "unused" only from
 * evidence (every active line measured exactly 0, or every line expired); unmeasured or awaiting completion is "unknown". Not approved is "unused". */
export function programUsage(program: NousProgram): ProgramUsage {
  if (program.status !== 'APPROVED') return 'unused';
  if (program.usage) return program.usage.state === 'USED' ? 'used' : 'unused';
  const spent = (line: NousProgramBenefit) => line.used?.value ?? (typeof line.total?.value === 'number' && typeof line.remaining?.value === 'number' ? line.total.value - line.remaining.value : null);
  if (program.benefits.some((line) => (line.status === 'ACTIVE' || line.status === 'USED_UP') && ((spent(line) ?? 0) > 0 || line.allocations.length > 0))) return 'used';
  const active = program.benefits.filter((line) => line.status === 'ACTIVE');
  if ((active.length > 0 && active.every((line) => spent(line) === 0)) || (program.benefits.length > 0 && program.benefits.every((line) => line.status === 'EXPIRED'))) return 'unused';
  return 'unknown';
}

export type AmountRange = 'over10k' | '5k-10k' | '1k-5k' | 'under1k';
export const AMOUNT_RANGES: Array<[AmountRange, string]> = [['over10k', '> 10,000'], ['5k-10k', '5,000–10,000'], ['1k-5k', '1,000–5,000'], ['under1k', '< 1,000']];
/** The range of what a program is worth, summed over currencies (no conversion here); null when it names no number. */
export function amountRange(program: NousProgram): AmountRange | null {
  const values = worth(program).flatMap((amount) => typeof amount?.value === 'number' && amount.currency ? [amount.value] : []);
  if (!values.length) return null;
  const value = values.reduce((sum, next) => sum + next, 0);
  return value > 10_000 ? 'over10k' : value >= 5_000 ? '5k-10k' : value >= 1_000 ? '1k-5k' : 'under1k';
}
