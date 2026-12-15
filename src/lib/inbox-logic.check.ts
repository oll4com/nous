// Self-check: node src/lib/inbox-logic.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { askOffersCompleted, firstTab, groupOf, INBOX_TABS, nowLine, nowPrefix, operatorAsks, seenLabel, splitHeld, tabCount, tabThreads, timeline, waited, withMore } from './inbox-logic.ts';
// @ts-ignore: as above.
import { EL_INBOX } from './el/inbox.ts';

const thread = (extra: Record<string, unknown> = {}) => ({ id: 't1', closedAt: null, waitingFor: 'NOBODY', unseen: false, openAsks: [], ...extra }) as never;
const ask = (kind: string, forOperator = true) => ({ id: `e-${kind}`, type: 'ASK', ask: { kind, forOperator, open: true, options: [] } });
const event = (id: string, type: string) => ({ id, type }) as never;

assert.equal(groupOf(thread({ closedAt: '2026-11-15T10:00:00Z', waitingFor: 'OPERATOR' })), 'closed');
assert.equal(groupOf(thread({ waitingFor: 'OPERATOR', unseen: true })), 'you');
assert.equal(groupOf(thread({ unseen: true })), 'new');
assert.equal(groupOf(thread({ waitingFor: 'NOUS' })), 'working');

assert.equal(nowPrefix(thread({ waitingFor: 'OPERATOR', openAsks: [ask('APPROVAL')] })), 'Asks for approval:');
assert.equal(nowPrefix(thread({ waitingFor: 'OPERATOR', openAsks: [ask('HANDS', false), ask('QUESTION')] })), 'Question:');
assert.equal(nowPrefix(thread({ waitingFor: 'NOUS', openAsks: [ask('APPROVAL', false)] })), 'Nous handles it:');
assert.equal(nowPrefix(thread({ unseen: true })), 'New:');
// 16/11 (nous_msg:ebfdb6b0): the ask being answered leaves at once; an ask with no ref is never taken for it.
const approval = { ...ask('APPROVAL'), ref: 'nous_decision:d1' };
const question = ask('QUESTION');
assert.deepEqual(operatorAsks(thread({ openAsks: [approval, question] }), 'nous_decision:d1'), [question]);
assert.deepEqual(operatorAsks(thread({ openAsks: [approval, question] })), [approval, question]);
assert.deepEqual(operatorAsks(thread({ openAsks: [ask('HANDS', false), question] }), null), [question]);
assert.equal(nowPrefix(thread({ closedAt: 'x', unseen: true })), null);

const rows = timeline([event('a', 'REQUEST'), event('n1', 'NOTE'), event('b', 'ASK'), event('n2', 'NOTE'), event('n3', 'NOTE'), event('n4', 'NOTE'), event('c', 'ANSWER')]);
assert.deepEqual(rows.map((row: { event?: { id: string }; notes?: { id: string }[] }) => row.event?.id ?? row.notes!.map((note) => note.id).join('+')), ['a', 'n1', 'b', 'n2+n3+n4', 'c']);

const now = Date.parse('2026-11-15T12:00:00Z');
assert.deepEqual(waited('2026-11-15T11:48:00Z', now), { n: 12, unit: 'm' });
assert.deepEqual(waited('2026-11-15T09:00:00Z', now), { n: 3, unit: 'h' });
assert.deepEqual(waited('2026-11-12T12:00:00Z', now), { n: 3, unit: 'd' });

assert.deepEqual(withMore([thread({ id: 'a' }), thread({ id: 'b' })], [thread({ id: 'b' }), thread({ id: 'c' })]).map((t: { id: string }) => t.id), ['a', 'b', 'c']);
// Space f7fbf7d023: the «τώρα» line is /api/inbox's `now` as sent, never the title again, and no empty line when it is blank.
assert.deepEqual(nowLine(thread({ title: 'TEST Θέμα', now: 'Η πρώτη γραμμή του σώματος' })), { prefix: null, text: 'Η πρώτη γραμμή του σώματος' });
assert.deepEqual(nowLine(thread({ title: 'TEST Θέμα', now: '', unseen: true })), { prefix: 'New:', text: '' });
assert.equal(nowLine(thread({ title: 'TEST Θέμα', now: '' })), null);
// SpaceApp bfdef4de91/f426883907: the tab he did not choose is the first with a count; the Archive has no counter.
const tabs = { needs: 0, done: 0, updates: 3, requests: 1 };
assert.equal(firstTab({ operator: 0, unseen: 0, working: 0, tabs } as never), 'UPDATES');
assert.equal(firstTab({ operator: 0, unseen: 0, working: 0 } as never), 'NEEDS');
assert.deepEqual(INBOX_TABS.map((tab) => tabCount({ tabs } as never, tab)), [0, 0, 3, 1, 0]);
// Each open Θέμα in its one tab (the server's `tab` first); a request's news is in Updates too; only uncounted INFO folds (c343f52afb).
const all = [
  thread({ id: 'n', waitingFor: 'OPERATOR' }), thread({ id: 'd', unseen: true, news: 'REPORT' }), thread({ id: 'u', unseen: true, news: 'ALERT', priority: 'ATTENTION' }),
  thread({ id: 'i', unseen: true, news: 'ALERT', priority: 'INFO' }), thread({ id: 'r', unseen: true, news: 'UPDATE', openRequest: true, requestNews: true, refs: { planId: 'p' } }),
  thread({ id: 's', tab: 'DONE' }), thread({ id: 'h', waitingFor: 'NOUS', held: true }), thread({ id: 'c', closedAt: '2026-11-27T09:00:00Z', unseen: true }),
];
const ids = (list: { id: string }[]) => list.map((t) => t.id);
const tabbed = (tab: string) => { const { cards, folded } = tabThreads(all, tab as never); return [ids(cards), ids(folded)]; };
assert.deepEqual(tabbed('NEEDS'), [['n'], []]);
assert.deepEqual(tabbed('DONE'), [['d', 's'], []]);
assert.deepEqual(tabbed('UPDATES'), [['r', 'u'], ['i']]);
assert.deepEqual(tabbed('REQUESTS'), [['r'], ['h']]);
assert.deepEqual(tabbed('ARCHIVE'), [['c'], []]);
// b333ba6a92: a report or a request's news is «Seen it», other news «OK»; every new label has its Greek.
assert.equal(seenLabel({ news: 'REPORT' }), 'Seen it');
assert.equal(seenLabel({ news: 'UPDATE', requestNews: true }), 'Seen it');
assert.equal(seenLabel({ news: 'ALERT' }), 'OK');
for (const key of ['Seen it', 'Seen all', 'Inbox tabs', 'No request in progress', 'Nothing archived yet', 'Alerts from copilots and the system ({n})']) assert.ok(EL_INBOX[key], key);
// Plan LkwKdOOh2mXK step 10: held Θέματα stay in In progress but fold apart; the group's count is the cards only, as summary.working.
const split = splitHeld([thread({ id: 'w', waitingFor: 'NOUS' }), thread({ id: 'h1', waitingFor: 'NOUS', held: true }), thread({ id: 'h2', waitingFor: 'NOUS', held: true })]);
assert.deepEqual([split.cards.map((t: { id: string }) => t.id), split.held.map((t: { id: string }) => t.id)], [['w'], ['h1', 'h2']]);
assert.equal(groupOf(split.held[0]!), 'working');
assert.ok(EL_INBOX['Nous handles these ({n})']);
assert.ok(EL_INBOX["Waiting for Nous's next round ({n})"]);
// Operator 20/11: Completed in one tap on a pane or off-Space card, never on an approval, a question or a card that offers Done already.
assert.ok(askOffersCompleted({ kind: 'HANDS', options: [] }));
assert.ok(askOffersCompleted({ kind: 'OFF_SPACE', options: ['Go now'] }));
assert.ok(!askOffersCompleted({ kind: 'OFF_SPACE', options: ['Done, all good', 'Problem'] }));
assert.ok(!askOffersCompleted({ kind: 'APPROVAL', options: [] }));
assert.ok(!askOffersCompleted({ kind: 'QUESTION', options: ['Yes'] }));
console.log('inbox-logic ok');
