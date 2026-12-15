// Self-check: node src/lib/plan-logic.check.ts. Running plans look different from the rest and come first (operator 31/10 10:29, 14:08, 15:57).
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { closedWithWorkLeft, livePlanLists, planSections, planTone, RECENT_REPORT_MS, searchPlans } from './plan-logic.ts';

const now = Date.parse('2026-10-31T09:00:00Z');
const ago = (ms: number) => new Date(now - ms).toISOString();
// Running: a pane on it now, or in progress with its pane's report under 15 minutes old (between two turns).
assert.equal(planTone({ status: 'IN_PROGRESS', active: true }, null, now).tone, 'running');
assert.equal(planTone({ status: 'IN_PROGRESS' }, ago(5 * 60_000), now).tone, 'running');
assert.equal(planTone({ status: 'IN_PROGRESS', active: true, hold: { kind: 'OPERATOR' } }, null, now).tone, 'running', 'a working pane wins over a hold');
assert.deepEqual(planTone({ status: 'IN_PROGRESS' }, ago(RECENT_REPORT_MS), now), { tone: 'idle', label: 'Not running' }, '15 minutes is no longer fresh');
assert.deepEqual(planTone({ status: 'IN_PROGRESS', hold: { kind: 'OPERATOR' } }, ago(60_000), now).tone, 'you', 'a fresh report of a plan waiting on you is not running');
assert.equal(planTone({ status: 'PLANNED' }, ago(60_000), now).tone, 'idle', 'only an in-progress plan runs on a report');
assert.equal(planTone({ status: 'IN_PROGRESS' }, 'not a date', now).tone, 'idle');
// Waiting on the operator is amber; other waits grey with their words; blocked and failed apart.
assert.deepEqual(planTone({ status: 'IN_PROGRESS', hold: { kind: 'OPERATOR' } }, null, now), { tone: 'you', label: 'Waits on you' });
assert.deepEqual(planTone({ status: 'IN_PROGRESS', hold: { kind: 'THIRD_PARTY' } }, null, now), { tone: 'idle', label: 'Waits on a third party' });
assert.deepEqual(planTone({ status: 'PLANNED', hold: { kind: 'DATE' } }, null, now), { tone: 'idle', label: 'Waits for a date' });
assert.deepEqual(planTone({ status: 'PAUSED' }, null, now), { tone: 'idle', label: 'Paused' });
assert.deepEqual(planTone({ status: 'PLANNED' }, null, now), { tone: 'idle', label: 'Planned' });
assert.deepEqual(planTone({ status: 'BLOCKED', active: true }, null, now), { tone: 'blocked', label: 'Blocked' });
assert.deepEqual(planTone({ status: 'FAILED' }, null, now), { tone: 'failed', label: 'Failed' });
// Sections: running first, then waiting on you, then the rest, in the given order inside each.
const plans = [
  { id: 'a', status: 'IN_PROGRESS', hold: { kind: 'THIRD_PARTY' } }, { id: 'b', status: 'IN_PROGRESS', active: true },
  { id: 'c', status: 'IN_PROGRESS', hold: { kind: 'OPERATOR' } }, { id: 'd', status: 'IN_PROGRESS' }, { id: 'e', status: 'BLOCKED' },
];
const sections = planSections(plans, (id) => (id === 'd' ? ago(60_000) : null), now);
assert.deepEqual([sections.running, sections.you, sections.rest].map((list) => list.map((plan) => plan.id)), [['b', 'd'], ['c'], ['a', 'e']]);
// Search: title, pane, room and next step, every word, case and Greek accents ignored (operator nous_msg:ceb66b03).
const found = [{ title: 'Σχέδιο φόρων', pane: 'Andy', room: 'Main', nextStep: '3. Υποβολή' }, { title: 'Dock search', pane: null, room: null, nextStep: 'Ship the filter' },
  { title: 'Nous load tile', pane: 'Hugo', room: 'Λογιστήριο', nextStep: null }];
const titles = (query: string) => searchPlans(found, query).map((plan) => plan.title);
assert.deepEqual(titles(' '), found.map((plan) => plan.title));
assert.deepEqual(titles('σχεδιο'), ['Σχέδιο φόρων']);
assert.deepEqual(titles('ΦΟΡΩΝ'), ['Σχέδιο φόρων'], 'final sigma and case');
assert.deepEqual(titles('φόρος'), []);
assert.deepEqual(titles('λογιστηριο'), ['Nous load tile'], 'the room');
assert.deepEqual(titles('andy υποβολη'), ['Σχέδιο φόρων'], 'pane and next step together');
assert.deepEqual(titles('SHIP'), ['Dock search']);
assert.deepEqual(titles('hugo ship'), []);
// Closed, not finished (operator nous_msg:8076f33e, SpaceApp 6e3339c633): an older server sends none; a plan closed at 100% is finished, parked or not.
assert.deepEqual(closedWithWorkLeft(undefined), []);
const closed = [{ id: 'a', progress: 69 }, { id: 'b', progress: 100 }, { id: 'c', progress: 100, parked: { reason: 'Waits on date' } }, { id: 'd', progress: 0 }];
assert.deepEqual(closedWithWorkLeft(closed).map((plan) => plan.id), ['a', 'd']);
// Live (SpaceApp 51b41fe908, 35308ee4e9): a closed plan with work left whose pane is open counts as on a pane; the rest are their own list.
const lists = livePlanLists([{ id: 'o1', pane: 'Bob', progress: 40 }, { id: 'o2', pane: null, progress: 10 }],
  [{ id: 'c1', pane: 'Andy', progress: 69 }, { id: 'c2', pane: null, progress: 30 }, { id: 'c3', pane: null, progress: 100 }]);
assert.deepEqual([lists.on, lists.off, lists.closed].map((list) => list.map((plan) => plan.id)), [['o1', 'c1'], ['o2'], ['c2']]);
// A closed row keeps SpaceApp's executionStatus (IN_PROGRESS after closing): Live and Plans read it Parked, as the plan card, not Not running.
const bob = closedWithWorkLeft([{ title: 'TEST', progress: 40, status: 'IN_PROGRESS', paneClosed: true }]);
assert.deepEqual(planTone(bob[0]!, null, now), { tone: 'idle', label: 'Parked' });
assert.deepEqual(livePlanLists([], bob).closed.map((plan) => planTone(plan, null, now).label), ['Parked']);
// Shown status (SpaceApp c541f14156, contracts planShownStatus): parked, or closed with work left, reads Parked, never Done.
const parked = { reason: 'Waits on the promote', conditions: [{ what: 'promote', state: 'OPEN' }] };
assert.deepEqual(planTone({ status: 'COMPLETED', progress: 69 }, null, now), { tone: 'idle', label: 'Parked' }, 'closed at 69% is not done');
assert.deepEqual(planTone({ status: 'COMPLETED', progress: 100, steps: [{ status: 'PENDING' }] }, null, now).label, 'Parked', 'a step left');
assert.deepEqual(planTone({ status: 'IN_PROGRESS', progress: 40, parked }, null, now).label, 'Parked', 'an open parked plan');
assert.deepEqual(planTone({ status: 'COMPLETED', progress: 100, steps: [{ status: 'COMPLETED' }] }, null, now).label, 'Done');
assert.deepEqual(planTone({ status: 'IN_PROGRESS', progress: 40, parked: { ...parked, resumedAt: '2026-11-01T00:00:00Z' } }, null, now).label, 'Not running', 'resumed');
assert.deepEqual(planTone({ status: 'COMPLETED' }, null, now).label, 'Done', 'without its progress the status stands');
assert.deepEqual(searchPlans(closedWithWorkLeft([{ title: 'Stock sale', progress: 69 }, { title: 'Stock done', progress: 100 }]), 'stock').map((plan) => plan.title), ['Stock sale']);
console.log('plan-logic: ok');
