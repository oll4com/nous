// Self-check: node src/lib/jobs-logic.check.ts. The dock's filters and shares for Job applications (NousJobs.tsx, stable d2ea450350).
import assert from 'node:assert/strict';

// @ts-ignore: Node needs the extension.
import { companyMails, jobTests, matchesJob, share } from './jobs-logic.ts';

const mail = (id: string, at: string) => ({ id, kind: 'TEST' as const, at, subject: id, from: null, threadId: null, account: null });
const row = (id: string, status: string) => ({ id, company: 'Snyk', role: 'Senior Engineer', platform: 'Greenhouse', url: '', status, appliedAt: null, createdAt: '2026-11-01T00:00:00Z', week: null });
const snyk = { name: 'Snyk', applicationIds: ['a', 'b'], stages: [mail('s2', '2026-11-05T09:00:00Z')], rejections: [], offers: [], otherMails: [mail('o1', '2026-11-02T09:00:00Z')], outcome: 'IN_PROCESS' as const };
const tests = jobTests(new Map([['a', snyk]]));

assert.equal(share(1, 3), `${(33.3).toLocaleString()}%`);
assert.equal(share(5, 0), '–');
assert.equal(tests.sent(row('a', 'VERIFIED')), true);
assert.equal(tests.sent(row('a', 'FAILED')), false);
assert.equal(tests.notsent(row('a', 'QUEUED')), true);
assert.equal(tests.invited(row('a', 'SUBMITTED')), true);
assert.equal(tests.process(row('a', 'SUBMITTED')), true);
// A row whose company sent nothing: no reply is not known either (the dock's rule: only a company's outcome counts).
assert.equal(tests.noreply(row('z', 'SUBMITTED')), false);
assert.equal(tests.rejected(row('a', 'SUBMITTED')), false);
assert.equal(matchesJob(row('a', 'SUBMITTED'), 'snyk  senior'), true);
assert.equal(matchesJob(row('a', 'SUBMITTED'), 'snyk lever'), false);
// Dock 2000ce064e: the search finds the status and the outcome too; the chips follow the latest outcome.
assert.equal(matchesJob(row('a', 'VERIFIED'), 'confirmed interview', snyk), true);
assert.equal(matchesJob(row('a', 'VERIFIED'), 'rejected', snyk), false);
const rejectedAfterTest = { ...snyk, outcome: 'REJECTED' as const };
const later = jobTests(new Map([['a', rejectedAfterTest]]));
assert.deepEqual([later.rejected(row('a', 'SUBMITTED')), later.invited(row('a', 'SUBMITTED'))], [true, false]);
assert.equal(jobTests(new Map([['a', { ...snyk, stages: [], outcome: 'OFFER' as const }]])).invited(row('a', 'SUBMITTED')), true);
assert.deepEqual(companyMails(snyk).map((entry) => entry.id), ['o1', 's2']);
assert.deepEqual(companyMails(null), []);
console.log('jobs-logic: ok');
