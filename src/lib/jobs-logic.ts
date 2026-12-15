// Job applications (dock NousJobs.tsx, stable d2ea450350): the filters and the shares the dock shows. The report itself (stages, merged
// steps, their dates) is the server's (apps/api job-apply/report.ts); the app only reads it.
import type { NousJobApplicationRow, NousJobCompany, NousJobMail } from '@space/contracts/nous-reports';

export type JobFilter = 'sent' | 'rejected' | 'invited' | 'process' | 'noreply' | 'notsent' | 'all';
export const SENT = new Set(['SUBMITTED', 'VERIFIED']);
export const JOB_OUTCOMES: Record<NousJobCompany['outcome'], string> = { OFFER: 'Offer', IN_PROCESS: 'Test or interview open', INVITED: 'Invited', REJECTED: 'Rejected', NO_REPLY: 'No reply' };
export const JOB_STATUSES: Record<string, string> = { VERIFIED: 'Confirmed', SUBMITTED: 'Sent, not confirmed', FAILED: 'Not sent (failed)', QUEUED: 'Queued', FILLING: 'Filling in', NEEDS_USER: 'Needs you' };
export const MAIL_KINDS: Record<NousJobMail['kind'], string> = { REJECTION: 'Rejection', TEST: 'Test', INTERVIEW: 'Interview', OFFER: 'Offer', ACTION_NEEDED: 'Action needed (no test or interview)' };
export const JOB_FILTERS: Array<[JobFilter, string]> = [
  ['sent', 'Sent'], ['rejected', 'Rejected'], ['invited', 'Invited'], ['process', 'Open test or interview'], ['noreply', 'No reply'], ['notsent', 'Not sent'], ['all', 'All'],
];

/** "12.5%" of the whole, "–" when there is no whole (the dock's percent). */
export const share = (part: number, whole: number) => (whole ? `${(Math.round((part / whole) * 1000) / 10).toLocaleString()}%` : '–');

export function jobTests(companyOf: ReadonlyMap<string, NousJobCompany>): Record<JobFilter, (row: NousJobApplicationRow) => boolean> {
  // The chips follow the company's latest outcome (dock 2000ce064e): a company invited to a test and then rejected is Rejected, not Invited too.
  const outcomeOf = (row: NousJobApplicationRow) => companyOf.get(row.id)?.outcome;
  return {
    sent: (row) => SENT.has(row.status), all: () => true, notsent: (row) => !SENT.has(row.status),
    rejected: (row) => outcomeOf(row) === 'REJECTED', invited: (row) => ['INVITED', 'IN_PROCESS', 'OFFER'].includes(outcomeOf(row) ?? ''),
    process: (row) => outcomeOf(row) === 'IN_PROCESS', noreply: (row) => outcomeOf(row) === 'NO_REPLY',
  };
}

/** Every word of the search in the company, the role, the platform, the status or the company's outcome, in the words shown (dock 2000ce064e). */
export function matchesJob(row: NousJobApplicationRow, query: string, company?: NousJobCompany | null, t: (text: string) => string = (text) => text): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const fields = [row.company, row.role, row.platform, t(JOB_STATUSES[row.status] ?? row.status), company ? t(JOB_OUTCOMES[company.outcome]) : ''];
  return words.every((word) => fields.some((field) => field.toLowerCase().includes(word)));
}

/** A company's mails in time order (stages, rejections, offers, the rest), as the dock lists them under each of its applications. */
export const companyMails = (company: NousJobCompany | null) =>
  company ? [...company.stages, ...company.rejections, ...company.offers, ...company.otherMails].sort((a, b) => a.at.localeCompare(b.at)) : [];
