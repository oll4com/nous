// Self-check: node src/lib/programs-logic.check.ts. The dock's rules for Startup programs and oll4.com funding (NousPrograms.tsx, stable 74ad07733b).
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { PROGRAM_FILTERS, approvedTotal, groupPrograms, matchesProgram, nextDate } from './programs-logic.ts';

const base = { id: 'a', page: 'startup', parent: 'NVIDIA', program: 'Inception', project: null, url: null, status: 'APPROVED', statusReason: null,
  appliedAt: null, decidedAt: null, expectedReplyBy: null, validUntil: null, amount: null, commitments: null, account: 'work@example.invalid', contacts: ['Ana'],
  mails: [], nextAction: null, reapply: null, sources: [], notes: null, benefits: [], tiers: [], createdAt: '', updatedAt: '' } as const;
const p = (fields: Record<string, unknown>) => ({ ...base, ...fields }) as never;

assert.equal(approvedTotal([p({ amount: { text: '$25k', value: 25_000, currency: 'usd' } }), p({ amount: { text: '$5k', value: 5_000, currency: 'USD' } }),
  p({ status: 'REJECTED', amount: { text: '$9k', value: 9_000, currency: 'USD' } }), p({ amount: { text: 'credits', value: null, currency: null } })])?.replace(/\s/g, ''), '$30,000');
assert.equal(approvedTotal([p({ status: 'APPLIED' })]), null, 'nothing approved: no total');

const now = Date.parse('2026-11-03T12:00:00Z');
assert.deepEqual(nextDate(p({ status: 'APPLIED', expectedReplyBy: '2026-11-10T00:00:00.000Z', validUntil: '2026-12-01T00:00:00.000Z' }), now), { label: 'Reply by', at: '2026-11-10T00:00:00.000Z' });
assert.deepEqual(nextDate(p({ status: 'APPLIED', expectedReplyBy: '2026-10-01T00:00:00.000Z' }), now), { label: 'Reply overdue since', at: '2026-10-01T00:00:00.000Z', overdue: true });
assert.equal(nextDate(p({ status: 'APPROVED', expectedReplyBy: '2026-11-10T00:00:00.000Z' }), now), null, 'a reply date counts only while waiting');

const filter = (id: string) => PROGRAM_FILTERS.find(([key]) => key === id)![2];
assert.equal(filter('reapply')(p({ status: 'REJECTED', reapply: { needed: true, why: null, when: null } })), true);
assert.equal(filter('other')(p({ status: 'NOT_APPLIED' })), true);
assert.equal(matchesProgram(p({}), 'nvidia ana'), true, 'every word, any field');
assert.equal(matchesProgram(p({}), 'nvidia google'), false);
assert.equal(matchesProgram(p({ whatItIs: 'GPU cloud credits', howWeUse: 'Model tests' }), 'gpu model'), true, 'what it is and how we use it are searched (R73)');
assert.deepEqual(groupPrograms([p({ id: 'b', parent: 'Google' }), p({}), p({ id: 'c', project: 'oll4' })], 'project', 'No project').map(([name, rows]) => [name, rows.length]),
  [['No project', 2], ['oll4', 1]]);

// Benefit lines (dock c91b7c41c2): the monthly total counts only active lines; used percent from used or total minus left; used of approved in its currency.
import { approvedUsed, monthlyTotal, usedPercent } from './programs-logic.ts';
const usd = (value: number) => ({ text: `$${value}`, value, currency: 'USD' });
const line = (fields: Record<string, unknown>) => ({ what: 'API credits', account: null, perMonth: null, total: null, used: null, remaining: null, usageAt: null, validUntil: null,
  status: 'ACTIVE', source: null, notes: null, allocations: [], ...fields }) as never;
assert.equal(monthlyTotal([line({ perMonth: usd(1000) }), line({ perMonth: usd(200) }), line({ status: 'EXPIRED', perMonth: usd(500) })])?.replace(/\s/g, ''), '$1,200');
assert.equal(usedPercent(line({ total: usd(2500), remaining: usd(2000) })), 20);
assert.equal(usedPercent(line({ total: usd(2500), used: usd(5000) })), 100, 'capped');
assert.equal(usedPercent(line({ total: { text: 'credits', value: null, currency: null }, used: usd(1) })), null);
assert.equal(approvedUsed([p({ amount: usd(10_000), benefits: [line({ total: usd(10_000), used: usd(390) })] }), p({ status: 'APPLIED', amount: usd(5_000), benefits: [line({ total: usd(5_000), used: usd(5_000) })] })])?.replace(/\s/g, ''), '3.9%($390.00)');
console.log('programs-logic: ok');
assert.equal(matchesProgram(p({ affiliate: { network: 'Admitad', publisherId: '123', commission: null, cookieDays: null, trackingLink: null, couponFeed: null, payout: null, signIn: null } }), 'admitad'), true, 'the affiliate network is searched (dock)');

// Usage and amount ranges (SpaceApp aacb805844, 66a673fdfd): In use / Not in use only from evidence; a verified usage wins.
import { amountRange, programUsage } from './programs-logic.ts';
const benefit = (fields: Record<string, unknown>) => ({ what: 'x', status: 'ACTIVE', account: null, perMonth: null, total: null, used: null, remaining: null, usageAt: null,
  validUntil: null, allocations: [], notes: null, source: null, ...fields });
assert.equal(programUsage(p({ status: 'APPLIED' })), 'unused');
assert.equal(programUsage(p({ benefits: [benefit({ used: usd(5) })] })), 'used');
assert.equal(programUsage(p({ benefits: [benefit({ total: usd(100), remaining: usd(90) })] })), 'used', 'spent from total minus left');
assert.equal(programUsage(p({ benefits: [benefit({ status: 'USED_UP', used: usd(100) })] })), 'used', 'used up with spend');
assert.equal(programUsage(p({ benefits: [benefit({ allocations: [{ project: 'oll4', percent: null, purpose: null }] })] })), 'used');
assert.equal(programUsage(p({ benefits: [benefit({ used: usd(0) })] })), 'unused', 'measured at exactly 0');
assert.equal(programUsage(p({ benefits: [benefit({ status: 'EXPIRED' })] })), 'unused');
assert.equal(programUsage(p({ benefits: [benefit({})] })), 'unknown', 'unmeasured');
assert.equal(programUsage(p({ benefits: [benefit({ status: 'PENDING' })] })), 'unknown');
assert.equal(programUsage(p({ awaitingCompletion: true })), 'unknown');
assert.equal(programUsage(p({ benefits: [benefit({ used: usd(5) })], usage: { state: 'UNUSED', evidence: 'no key calls', checkedAt: '' } })), 'unused', 'verified wins');
assert.equal(amountRange(p({ amount: usd(25_000) })), 'over10k');
assert.equal(amountRange(p({ amount: usd(10_000) })), '5k-10k');
assert.equal(amountRange(p({ amount: usd(1_000) })), '1k-5k');
assert.equal(amountRange(p({ amount: usd(999) })), 'under1k');
assert.equal(amountRange(p({ benefits: [benefit({ perMonth: usd(500) })] })), '5k-10k', 'a monthly value over a year');
assert.equal(amountRange(p({ amount: { text: 'credits', value: null, currency: null } })), null);
