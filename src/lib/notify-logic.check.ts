// Self-check: node src/lib/notify-logic.check.ts
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { ACTION_APPROVE, ACTION_JOIN, actDecisions, ACTION_DECLINE, ACTION_OPTION, ACTION_PROBLEM, ACTION_REPLY, DEFAULT_ACTION, cardActions, closedPosts, handleAction, newPosts, notificationData, postId, readSeen } from './notify-logic.ts';

const at = '2026-10-23T15:00:00.000Z';
const answer = (id: string, content: string) => ({ id, turnId: null, kind: 'ANSWER' as const, status: 'DONE' as const, content, meta: {}, createdAt: at });
const decision = (id: string, status = 'OPEN') => ({ id, category: 'RELEASE' as const, title: `T ${id}`, body: 'Body **bold**', options: [], recommendation: null, refs: {}, action: null, status: status as 'OPEN', answer: null, outcome: null, createdAt: at, answeredAt: null });
const card = (id: string, readAt: string | null = null) => ({ id, roomId: null, paneId: 'pane:p1', source: 'NOUS', kind: 'NEEDS_HANDS', severity: 'ATTENTION', title: 'Sign in', body: 'Needs you', status: 'OPEN', createdAt: at, readAt });

// First look: nothing posted, everything recorded.
const first = newPosts(null, { messages: [answer('a1', 'old')], decisions: [decision('d1')], cards: [card('c1')] });
assert.deepEqual(first.posts, []);
assert.deepEqual(first.seen, { version: 1, answers: ['a1'], decisions: ['d1'], cards: ['c1'] });
// Then: only what is new, decisions first; answered decisions and read cards never.
const next = newPosts(first.seen, {
  messages: [answer('a1', 'old'), answer('a2', '**Done:** the `queue` is clear')],
  decisions: [decision('d1'), decision('d2'), decision('d3', 'APPROVED')],
  cards: [card('c1'), card('c2'), card('c3', at)],
});
assert.deepEqual(next.posts.map((post) => post.data), [{ kind: 'decision', decisionId: 'd2' }, { kind: 'card', cardId: 'c2', paneId: 'pane:p1' }, { kind: 'answer' }]);
assert.equal(next.posts[2]!.body, 'Done: the queue is clear', 'Markdown is flattened');
// A RELEASE, DESTRUCTIVE or EXTERNAL decision is posted risky (Approve and Decline, no Reply from the shade); a DIRECTION one keeps Reply.
assert.equal(next.posts[0]!.risky, true);
assert.equal(newPosts(next.seen, { messages: [], decisions: [{ ...decision('d4'), category: 'DIRECTION' as never }], cards: [] }).posts[0]!.risky, undefined);
assert.equal(newPosts(next.seen, { messages: [answer('a2', 'x')], decisions: [decision('d2')], cards: [card('c2')] }).posts.length, 0, 'nothing twice');
assert.equal(readSeen(JSON.stringify(next.seen))?.answers.length, 2);
assert.equal(readSeen('broken'), null);

// Action handler with fake deps.
const calls: string[] = [];
const deps = { answerDecision: async (id: string, input: { answer: string; text?: string }) => { calls.push(`${id}:${input.answer}:${input.text ?? ''}`); }, markRead: async (id: string) => { calls.push(`read:${id}`); },
  answerNotification: async (id: string, input: { option?: string; text?: string }) => { calls.push(`${id}=${JSON.stringify(input)}`); } };
const d = { kind: 'decision' as const, decisionId: 'd2' };
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_DECLINE, data: d }, deps), { kind: 'done', message: 'Declined.' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_REPLY, userText: '  later please ', data: d }, deps), { kind: 'done', message: 'Your answer was sent.' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_REPLY, userText: '   ', data: d }, deps), { kind: 'open', route: '/inbox' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_APPROVE, data: d }, deps), { kind: 'open', route: '/inbox', approveDecisionId: 'd2' });
assert.deepEqual(calls, ['d2:DECLINE:', 'd2:ANSWER:later please'], 'Approve never answers from the shade');
assert.deepEqual(await handleAction({ actionIdentifier: DEFAULT_ACTION, data: { kind: 'card', cardId: 'c2', paneId: 'pane:p1' } }, deps), { kind: 'open', route: '/inbox' });
assert.equal(calls.at(-1), 'read:c2');
// An update (R73, link target "updates"): posted with that mark, its tap reads it and opens Updates, never Needs you.
const update = { ...card('u1'), kind: 'OPERATOR_UPDATE', link: { surface: 'nous', target: 'updates' }, payload: { report: 'Full report', links: [] } };
assert.deepEqual(newPosts(next.seen, { messages: [], decisions: [], cards: [update as never] }).posts[0]!.data, { kind: 'card', cardId: 'u1', paneId: 'pane:p1', updates: true });
assert.deepEqual(await handleAction({ actionIdentifier: DEFAULT_ACTION, data: { kind: 'card', cardId: 'u1', paneId: null, updates: true } }, deps), { kind: 'open', route: '/inbox' });
assert.equal(calls.at(-1), 'read:u1');
// A signature request (link target "sign:<id>"): its tap opens that request on Signature, never Needs you.
const sign = { ...card('s1'), link: { surface: 'agent-files', target: 'sign:sigreq:t1' } };
assert.equal((newPosts(next.seen, { messages: [], decisions: [], cards: [sign as never] }).posts[0]!.data as { sign?: string }).sign, 'sigreq:t1');
assert.deepEqual(await handleAction({ actionIdentifier: DEFAULT_ACTION, data: { kind: 'card', cardId: 's1', paneId: null, sign: 'sigreq:t1' } }, deps), { kind: 'open', route: '/signature?request=sigreq%3At1' });
assert.deepEqual(await handleAction({ actionIdentifier: DEFAULT_ACTION, data: { kind: 'answer' } }, deps), { kind: 'open', route: '/' });
// A newer release's notification opens Settings, where Update to X.Y.Z installs it.
assert.deepEqual(await handleAction({ actionIdentifier: DEFAULT_ACTION, data: { kind: 'update', version: '0.2.8' } }, deps), { kind: 'open', route: '/settings' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_DECLINE, data: { kind: 'answer' } }, deps), { kind: 'ignored' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_DECLINE, data: undefined }, deps), { kind: 'ignored' });
await assert.rejects(handleAction({ actionIdentifier: ACTION_DECLINE, data: d }, { ...deps, answerDecision: async () => { throw new Error('offline'); } }), /offline/, 'a failed answer is not reported as done');
// SpaceApp's own push, shown by Expo: a tap marks it read and opens Needs you; its buttons do nothing.
assert.deepEqual(await handleAction({ actionIdentifier: DEFAULT_ACTION, data: { notificationId: 'notification:push01' } }, deps), { kind: 'open', route: '/inbox' });
assert.equal(calls.at(-1), 'read:notification:push01');
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_DECLINE, data: { notificationId: 'notification:push01' } }, deps), { kind: 'ignored' });

// A needs-you card's buttons by place (design §3.6) and their answers from the shade.
const needs = (id: string, extra: object = {}, payload: object = {}) => ({ ...card(id), roomId: 'room:r1', source: 'AGENT', kind: 'NEEDS_YOU', payload: { paneMode: 'TERMINAL', ...payload }, ...extra }) as never;
const ask = (options: string[], recommended: string | undefined, kind = 'PANE') => ({ ask: { question: 'Ship 0.3?', options, ...(recommended ? { recommended } : {}), answer: { kind } } });
assert.deepEqual(cardActions(needs('n1')), { option: 'Done, all good', problem: true, reply: false }, 'off Space: Done / There is a problem');
assert.deepEqual(cardActions(needs('n2', {}, ask(['Ship it', 'Wait'], 'Ship it'))), { option: 'Ship it', problem: false, reply: true }, 'here: the recommended + Answer');
assert.equal(cardActions(needs('n3', {}, ask(['Send', 'Wait'], 'Send', 'MAIL_FIX'))), null, 'a risky ask only opens: no answer, no words from the shade (MASVS AUTH-3)');
assert.equal(cardActions(needs('n6', {}, { ask: { question: 'Pay it?', options: [], answer: { kind: 'NOUS' }, risk: 'EXTERNAL' } })), null, 'an off-Space card with a risk only opens too');
assert.equal(cardActions(needs('n4', {}, { paneMode: 'BROWSER' })), null, 'in a pane: no buttons');
assert.equal(cardActions(needs('n5', {}, ask(['Approve', 'Decline'], 'Approve', 'COPILOT_DECISION'))), null, 'an approval opens');
assert.equal(cardActions(card('c9') as never), null, 'not a needs-you card');
const pushed = newPosts(next.seen, { messages: [], decisions: [], cards: [needs('n1'), needs('n2', {}, ask(['Ship it', 'Wait'], 'Ship it'))] }).posts;
assert.deepEqual(pushed.map((post) => post.data), [{ kind: 'card', cardId: 'n1', paneId: 'pane:p1', options: [], option: 'Done, all good' }, { kind: 'card', cardId: 'n2', paneId: 'pane:p1', options: ['Ship it', 'Wait'], option: 'Ship it' }]);
const [off, here] = pushed.map((post) => post.data);
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_OPTION, data: off }, deps), { kind: 'done', message: 'Your answer was sent.' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_PROBLEM, userText: ' no code came ', data: off }, deps), { kind: 'done', message: 'Your answer was sent.' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_PROBLEM, userText: ' ', data: off }, deps), { kind: 'open', route: '/inbox' }, 'no words: the card opens');
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_OPTION, data: here }, deps), { kind: 'done', message: 'Your answer was sent.' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_REPLY, userText: 'after lunch', data: here }, deps), { kind: 'done', message: 'Your answer was sent.' });
assert.deepEqual(calls.slice(-4), ['n1={"text":"Done, all good"}', 'n1={"text":"There is a problem: no code came"}', 'n2={"option":"Ship it"}', 'n2={"text":"after lunch"}'],
  'a listed answer goes as its option, else as his words');
// The background task's raw response carries a local notification's data as a JSON string.
assert.deepEqual(notificationData({ data: null, dataString: JSON.stringify(here) } as never), here);
assert.deepEqual(notificationData({ data: here }), here);
assert.equal(notificationData({}), undefined);
// One push per card (step 5), and answered anywhere closes it everywhere: only this space's posts, a card read elsewhere stays, unknown stays.
assert.equal(postId('', { kind: 'card', cardId: 'c1', paneId: null }), '|card:c1');
assert.equal(postId('s1', { kind: 'answer' }), undefined);
const shown = [
  { identifier: '|decision:d1', data: { kind: 'decision' as const, decisionId: 'd1' } },
  { identifier: '|decision:d2', data: { kind: 'decision' as const, decisionId: 'd2' } },
  { identifier: '|card:c1', data: { kind: 'card' as const, cardId: 'c1', paneId: null } },
  { identifier: '|card:c2', data: { kind: 'card' as const, cardId: 'c2', paneId: null } },
  { identifier: '|card:c3', data: { kind: 'card' as const, cardId: 'c3', paneId: null } },
  { identifier: '|card:c4', data: { kind: 'card' as const, cardId: 'c4', paneId: null } },
  { identifier: 's1|card:c5', data: { kind: 'card' as const, cardId: 'c5', paneId: null } },
  { identifier: 'fcm-1', data: { notificationId: 'c6' } },
];
const now: Record<string, string> = { c2: 'ACKED', c3: 'READ', c5: 'ACKED' };
assert.deepEqual(await closedPosts(shown, '', { decisions: [decision('d1', 'APPROVED'), decision('d2')], cards: [card('c1')] },
  async (id) => (now[id] ? { ...card(id), status: now[id] } as never : null)), ['|decision:d1', '|card:c2']);

// «Εισερχόμενα» v2 §7: one post per Θέμα while it rings (waits on him, or new at ATTENTION+), again on a new event; INFO and closed never.
const day = new Date('2026-11-15T12:00:00'); const night = new Date('2026-11-15T23:30:00');
const th = (id: string, extra: object = {}) => ({ id, title: `Θέμα ${id}`, now: 'Συγχώνευση **στο** dev', waitingFor: 'OPERATOR', unseen: false, closedAt: null, priority: 'ATTENTION', lastEventAt: at, openAsks: [], ...extra }) as never;
const lists = (threads: never[], extra: object = {}) => ({ messages: [], decisions: [], cards: [], threads, ...extra });
const t0 = newPosts(next.seen, lists([th('t1')]), day);
assert.deepEqual(t0.posts, [], 'the first look with Θέματα only records them');
const t1 = newPosts(t0.seen, lists([th('t1'), th('t2'), th('t3', { priority: 'INFO' }), th('t4', { closedAt: at }), th('t5', { waitingFor: 'NOUS', unseen: true }), th('t6', { waitingFor: 'NOUS' })]), day);
assert.deepEqual(t1.posts.map((post) => post.data), [{ kind: 'thread', threadId: 't2' }, { kind: 'thread', threadId: 't5' }]);
assert.equal(t1.posts[0]!.body, 'Συγχώνευση στο dev');
assert.equal(newPosts(t1.seen, lists([th('t2')]), day).posts.length, 0, 'nothing twice');
assert.equal(newPosts(t1.seen, lists([th('t2', { lastEventAt: '2026-11-15T16:00:00.000Z' })]), day).posts.length, 1, 'a new event replaces the post');
const quiet = newPosts(t1.seen, lists([th('t7'), th('t8', { priority: 'URGENT' })]), night);
assert.deepEqual(quiet.posts.map((post) => (post.data as { threadId: string }).threadId), ['t8'], '23:00-09:00 only URGENT rings');
assert.equal(newPosts(quiet.seen, lists([th('t7')]), day).posts.length, 0, 'a quiet one stays silent in the flow');
assert.deepEqual(newPosts(t1.seen, lists([]), day).seen.threads, t1.seen.threads);
assert.equal(newPosts(t1.seen, { messages: [], decisions: [decision('d9')], cards: [] }).posts.length, 1, 'a SpaceApp without the inbox keeps a post per decision');
// The shade answers a Θέμα's open decision (risky: no words) or an allowed needs-you card, through the act.
const askOf = (ref: string) => ({ id: `e-${ref}`, type: 'ASK', ref, ask: { forOperator: true, open: true, kind: 'APPROVAL', options: [] } });
const [risky, direction, offSpace] = newPosts(t1.seen, lists([th('t9', { openAsks: [askOf('d9')] }), th('t10', { openAsks: [askOf('d10')] }), th('t11', { openAsks: [askOf('n1')] })],
  { decisions: [decision('d9'), { ...decision('d10'), category: 'DIRECTION' }], cards: [needs('n1')] }), day).posts;
assert.deepEqual([risky!.decision, risky!.risky, direction!.decision, direction!.risky], [true, true, true, undefined]);
assert.deepEqual(offSpace!.data, { kind: 'thread', threadId: 't11', askId: 'n1', options: [], option: 'Done, all good' });
const thread = { kind: 'thread' as const, threadId: 't9', askId: 'd9' };
const acts: string[] = [];
const actDeps = { ...deps, act: async (id: string, input: object) => { acts.push(`${id}=${JSON.stringify(input)}`); } };
assert.deepEqual(await handleAction({ actionIdentifier: DEFAULT_ACTION, data: thread }, actDeps), { kind: 'open', route: '/inbox?thread=t9' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_APPROVE, data: thread }, actDeps), { kind: 'open', route: '/inbox?thread=t9' }, 'Approve opens, behind the lock');
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_DECLINE, data: thread }, actDeps), { kind: 'done', message: 'Declined.' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_REPLY, userText: ' αύριο ', data: thread }, actDeps), { kind: 'done', message: 'Your answer was sent.' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_PROBLEM, userText: 'no code', data: offSpace!.data }, actDeps), { kind: 'done', message: 'Your answer was sent.' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_DECLINE, data: { kind: 'thread', threadId: 't2' } }, actDeps), { kind: 'open', route: '/inbox?thread=t2' }, 'no ask: it opens');
assert.deepEqual(acts, ['t9={"verb":"DECLINE","askId":"d9"}', 't9={"verb":"ANSWER","askId":"d9","text":"αύριο"}', 't11={"verb":"ANSWER","askId":"n1","text":"There is a problem: no code"}']);
// Closed everywhere: a Θέμα that stopped ringing goes; one off the page is read; one still ringing or unreadable stays.
assert.equal(postId('s1', thread), 's1|thread:t9');
const shownThreads = ['t1', 't2', 't3', 't4'].map((id) => ({ identifier: `|thread:${id}`, data: { kind: 'thread' as const, threadId: id } }));
assert.deepEqual(await closedPosts(shownThreads, '', lists([th('t1'), th('t2', { waitingFor: 'NOBODY' })]), async () => null,
  async (id) => (id === 't3' ? th('t3', { closedAt: at }) : null)), ['|thread:t2', '|thread:t3']);
// An appointment reminder: a tap or Join opens its http(s) link and marks the card read; no link or another scheme opens the «Εισερχόμενα».
const meet = { kind: 'APPOINTMENT_REMINDER' as const, notificationId: 'n9', joinUrl: 'https://meet.example/abc' };
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_JOIN, data: meet }, deps), { kind: 'url', url: 'https://meet.example/abc' });
assert.deepEqual(await handleAction({ actionIdentifier: DEFAULT_ACTION, data: meet }, deps), { kind: 'url', url: 'https://meet.example/abc' });
assert.deepEqual(await handleAction({ actionIdentifier: ACTION_JOIN, data: { ...meet, joinUrl: 'javascript:alert(1)' } }, deps), { kind: 'open', route: '/inbox' });
assert.deepEqual(await handleAction({ actionIdentifier: DEFAULT_ACTION, data: { kind: 'APPOINTMENT_REMINDER' } }, deps), { kind: 'open', route: '/inbox' });
// «Δεν με αφορά» over two signed decisions signs none (SpaceApp answers 409 INBOX_SIGN_ONE); a DIRECTION one and other Threads' never count.
const open = [{ id: 'nous_decision:a', category: 'RELEASE' }, { id: 'nous_decision:b', category: 'DESTRUCTIVE' }, { id: 'nous_decision:c', category: 'DIRECTION' }, { id: 'nous_decision:x', category: 'RELEASE' }];
assert.deepEqual(actDecisions(['nous_decision:a', 'nous_decision:b', 'nous_decision:c', 'notification:n'], open).map((d) => d.id), ['nous_decision:a', 'nous_decision:b']);
assert.deepEqual(actDecisions(['nous_decision:c'], open), []);
console.log('notify-logic: ok');
