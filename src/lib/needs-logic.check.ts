// Self-check: node src/lib/needs-logic.check.ts. Needs you lists every card and open decision, no filters (dock f8b8617cab).
import assert from 'node:assert/strict';

import { answeredMail, cardReply, mailQuoteSplit, noticePlans } from './needs-logic.ts';

const notice = (id: string, extra: Record<string, unknown> = {}) => ({ id, paneId: null, payload: {}, ...extra });
// Plans a card unblocks: named in the payload, on the plan's pane, or named by what the plan waits on.
const plans = [{ id: 'clipboard:p1', paneId: 'pane:1' }, { id: 'clipboard:p2', hold: { what: 'answer to notification:n3' } }, { id: 'clipboard:p3', paneId: null }];
assert.deepEqual(noticePlans(notice('notification:n1', { paneId: 'pane:1' }), plans), [], "a pane's other plan is not its card's (nous_msg:832a500e)");
assert.deepEqual(noticePlans(notice('notification:n2', { payload: { planId: 'clipboard:p3' } }), plans), ['clipboard:p3']);
assert.deepEqual(noticePlans(notice('notification:n3'), plans), ['clipboard:p2']);
assert.deepEqual(noticePlans(notice('notification:n4'), plans), []);
// nous_msg:832a500e: a pane's card is one record refreshed per ask: its time is this ask's alertAt, and Since then skips a report about another plan
import { askedAt, sinceReport } from './needs-logic.ts';
const asked = { createdAt: '2026-11-14T01:00:00.000Z', payload: { alertAt: '2026-11-14T02:00:00.000Z', planId: 'clipboard:p2' } };
assert.equal(askedAt(asked), '2026-11-14T02:00:00.000Z');
assert.equal(askedAt({ createdAt: '2026-11-14T01:00:00.000Z', payload: {} }), '2026-11-14T01:00:00.000Z');
assert.equal(sinceReport(asked, { at: '2026-11-14T01:30:00.000Z', planId: 'clipboard:p2' }), null, 'before this ask, after the first');
assert.equal(sinceReport(asked, { at: '2026-11-14T02:30:00.000Z', planId: 'clipboard:p1' }), null, "the pane's other plan");
assert.equal(sinceReport(asked, { at: '2026-11-14T02:30:00.000Z', planId: 'clipboard:p2' })?.planId, 'clipboard:p2');
assert.ok(sinceReport(asked, { at: '2026-11-14T02:30:00.000Z', planId: null }), 'a report about no plan still counts');
assert.ok(sinceReport({ ...asked, payload: { alertAt: asked.payload.alertAt } }, { at: '2026-11-14T02:30:00.000Z', planId: 'clipboard:p1' }), 'a card about no plan takes any report');
console.log('needs-logic: ok');

// A card said once (dock 33b60a668d, 5717a10290): why, one run of steps, the checked block folded apart.
import { cardParts, QUESTION_MORE, splitSteps } from './needs-logic.ts';
assert.deepEqual(splitSteps('Sign in first.\n• Step 1: open it\n• Step 2: enter the code\nThen tell me.'), { why: 'Sign in first.\nThen tell me.', steps: '• Step 1: open it\n• Step 2: enter the code' });
assert.deepEqual(splitSteps('1. a\nmiddle\n2. b'), { why: '1. a\nmiddle\n2. b', steps: '' });
assert.deepEqual(splitSteps('Βήμα 1: άνοιξε'), { why: '', steps: 'Βήμα 1: άνοιξε' });
const plain = { question: 'Approve the deploy?', body: 'Approve the deploy?' };
assert.deepEqual(cardParts(plain, plain), { leads: true, heading: 'Approve the deploy?', checked: '', links: [], why: '', steps: '' });
const other = { question: 'Which plan?', body: 'Two plans wait: https://a.test/x.\n\nChecked first:\nthe board' };
assert.deepEqual(cardParts(other, other), { leads: false, heading: 'Which plan?', checked: 'the board', links: ['https://a.test/x'], why: 'Two plans wait: https://a.test/x.', steps: '' });
// A clipped question: the heading takes the whole first line, the rest is the why; decided on the original even when a translation shows.
const clipped = { question: 'Security Copilot found 3 hosts with an outdated kernel and asks wheth…', body: 'Security Copilot found 3 hosts with an outdated kernel and asks whether to patch them tonight?\nHosts: pve, vm207, vm222.' };
assert.deepEqual(cardParts(clipped, clipped), { leads: true, heading: clipped.body.split('\n')[0], checked: '', links: [], why: 'Hosts: pve, vm207, vm222.', steps: '' });
const greek = cardParts({ question: 'Ο Security Copilot βρήκε…', body: 'Ο Security Copilot βρήκε 3 hosts με παλιό kernel· να τα ενημερώσει απόψε;\nHosts: pve, vm207, vm222.' }, clipped);
assert.equal(greek.heading, 'Ο Security Copilot βρήκε 3 hosts με παλιό kernel· να τα ενημερώσει απόψε;');
assert.equal(greek.why, 'Hosts: pve, vm207, vm222.');
console.log('needs-logic card parts: ok');

// Old-layout agent cards (dock d045fa4df1, stable 1/11 9e39e296 and 232928ba): the ask and the why once, labels and repeats gone, Greek too.
const report = 'Contra stopped at its phone check: the site wants a mobile number before it shows the profile form, and the Vault holds none.\nI tried the stored Google sign-in first; it reached the same page.';
const dana = { question: 'Which mobile number may I give Contra?', body: [`${report.slice(0, 70)}…`, 'Needs: Which mobile number may I give Contra?', 'Report:', report].join('\n') };
const greekReport = 'Το Contra σταμάτησε στον έλεγχο τηλεφώνου: ο ιστότοπος θέλει κινητό πριν δείξει τη φόρμα του προφίλ, και το Vault δεν έχει κανένα.\nΔοκίμασα πρώτα την αποθηκευμένη σύνδεση Google· έφτασε στην ίδια σελίδα.';
const danaEl = cardParts({ question: 'Ποιο κινητό να δώσω στο Contra;', body: [`${greekReport.slice(0, 70)}…`, 'Χρειάζονται: Ποιο κινητό να δώσω στο Contra;', 'Αναφορά:', greekReport].join('\n') }, dana);
assert.deepEqual([danaEl.heading, danaEl.why, danaEl.steps], ['Ποιο κινητό να δώσω στο Contra;', greekReport, '']);
assert.deepEqual([cardParts(dana, dana).heading, cardParts(dana, dana).why], [dana.question, report]);
const items = ['1. Your legal name as on your ID.', '2. A payout method for the first invoice.', '3. Your hourly rate floor in EUR, shown to clients on every proposal.'];
const finn = { question: `${items[0]}\n${items[1]}${QUESTION_MORE}`, options: ['Give them now', 'Later today', 'Skip Braintrust'],
  body: ['The Braintrust profile is ready except three things only you can give.', `Needs: ${items[0]}`, items[1], items[2], 'Options: Give them now | Later today | Skip Braintrust (recommended: Give them now)'].join('\n') };
const finnEl = cardParts({ question: '1. Το νόμιμο όνομά σου όπως στην ταυτότητα.\n2. Τρόπος πληρωμής για το πρώτο τιμολόγιο. … (όλο το αίτημα είναι στις Λεπτομέρειες)',
  body: ['Το προφίλ στο Braintrust είναι έτοιμο εκτός από τρία πράγματα που δίνεις μόνο εσύ.', 'Απαιτούνται: 1. Το νόμιμο όνομά σου όπως στην ταυτότητα.', '2. Τρόπος πληρωμής για το πρώτο τιμολόγιο.',
    '3. Η ελάχιστη ωριαία χρέωσή σου σε EUR, που βλέπουν οι πελάτες σε κάθε πρόταση.', 'Επιλογές: Δώσ\' τα τώρα | Αργότερα σήμερα | Παράλειψη Braintrust (προτεινόμενο: Δώσ\' τα τώρα)'].join('\n') }, finn);
assert.deepEqual([finnEl.heading, finnEl.why, finnEl.steps], ['1. Το νόμιμο όνομά σου όπως στην ταυτότητα. 2. Τρόπος πληρωμής για το πρώτο τιμολόγιο. 3. Η ελάχιστη ωριαία χρέωσή σου σε EUR, που βλέπουν οι πελάτες σε κάθε πρόταση.',
  'Το προφίλ στο Braintrust είναι έτοιμο εκτός από τρία πράγματα που δίνεις μόνο εσύ.', '']);
assert.deepEqual([cardParts(finn, finn).heading, cardParts(finn, finn).why, cardParts(finn, finn).steps], [items.join(' '), 'The Braintrust profile is ready except three things only you can give.', '']);
console.log('needs-logic old layout: ok');

// R23-3: what a card names by artifact id, under the option that names it, else under its id; each once.
import { cardChoices, choiceCaption, needsYouLayout } from './needs-logic.ts';
assert.deepEqual(cardChoices(['Icon A artifact:iconA0001', 'Video B (artifact:videoB0001)', 'Neither'], ['Icon A artifact:iconA0001', 'Neither'], (option) => `«${option}»`,
  'Which icon? artifact:iconA0001 or artifact:videoB0001; the brief is artifact:brief00001. artifact:short'),
  [{ id: 'artifact:iconA0001', option: 'Icon A artifact:iconA0001', caption: '«Icon A»' }, { id: 'artifact:videoB0001', option: null, caption: '«Video B»' },
    { id: 'artifact:brief00001', option: null, caption: '' }]);
assert.deepEqual(cardChoices([], [], String, 'nothing here'), []);
// A code card answers in its field: its tiles answer nothing.
assert.equal(cardChoices(['A artifact:aaaaaa1'], [], String, '')[0]!.option, null);
assert.equal(choiceCaption('Variant B (artifact:x1abcd)'), 'Variant B');
assert.equal(choiceCaption('B: artifact:x1abcd'), 'B');
assert.equal(choiceCaption('artifact:x1abcd'), '');
assert.equal(choiceCaption('Keep both'), 'Keep both');
assert.equal(needsYouLayout('PANE', 'AGENT', []), 'HANDS');
assert.equal(needsYouLayout('OFF_SPACE', 'DESIGN', []), 'HANDS');
assert.equal(needsYouLayout('QUESTIONS', 'MONITORING_COPILOT', []), 'SECURITY');
assert.equal(needsYouLayout('QUESTIONS', 'DESIGN', []), 'VISUAL');
assert.equal(needsYouLayout('APPROVALS', 'AGENT', ['A artifact:aaaaaa1']), 'VISUAL');
assert.equal(needsYouLayout('APPROVALS', 'MAIL_COPILOT', ['Approve']), 'REVIEW');
assert.equal(needsYouLayout('QUESTIONS', 'AGENT', ['Yes', 'No']), 'QUESTION');
console.log('needs-logic artifacts: ok');

// Review A6: the biometric prompt says the answer it signs.
import { signedAnswer } from './needs-logic.ts';
const el = (text: string) => ({ Approve: 'Έγκριση', 'Always approve': 'Πάντα έγκριση', Decline: 'Απόρριψη', 'Your answer': 'Η απάντησή σου' } as Record<string, string>)[text] ?? text;
assert.equal(signedAnswer({ answer: 'APPROVE' }, el), 'Έγκριση');
assert.equal(signedAnswer({ answer: 'APPROVE', always: true }, el), 'Πάντα έγκριση');
assert.equal(signedAnswer({ answer: 'APPROVE', text: 'only the first two' }, el), 'Έγκριση: «only the first two»');
assert.equal(signedAnswer({ answer: 'DECLINE' }, el), 'Απόρριψη');
assert.equal(signedAnswer({ answer: 'ANSWER', text: 'x'.repeat(200) }, el), `«${'x'.repeat(119)}…»`);
assert.equal(signedAnswer({ option: 'Redo KYC now' }, el), 'Redo KYC now');
assert.equal(signedAnswer({}, el), 'Η απάντησή σου');
console.log('needs-logic signed answer: ok');

// Needs you redesign (dev dd375c4698, design §2): where the work is decides the group; deadline then newest inside it.
import { needsYouGroup, needsYouPlace } from '@space/contracts/needs-you-place';
import { byDueThenNewest, dueToday, soonestDue } from './needs-logic.ts';
const card = (fields: Record<string, unknown>) => ({ id: 'n', title: 't', body: 'b', paneId: 'pane:1', link: { target: null }, payload: {}, ...fields }) as never;
const go = { question: 'Install 0.2.13 on your phone', answer: { kind: 'PANE' }, options: ['Go now', 'Failed', 'Need links/steps'] };
assert.equal(needsYouPlace(card({ source: 'NOUS', kind: 'NEEDS_HANDS', payload: { ask: go } }), 'TERMINAL'), 'OFF_SPACE', 'a phone step on a CLI pane: off Space');
assert.equal(needsYouGroup(card({ source: 'AGENT', kind: 'NEEDS_YOU', payload: { ask: { question: 'Wed or Thu?', answer: { kind: 'PANE' }, options: ['Wed', 'Thu'] } } }), 'TERMINAL'), 'QUESTIONS', 'its own answers: answered here');
assert.equal(needsYouPlace(card({ source: 'AGENT', kind: 'NEEDS_YOU', payload: { ask: { question: 'Wed or Thu?', answer: { kind: 'PANE' }, options: ['Wed', 'Thu'] } } }), 'TERMINAL'), 'HERE');
assert.equal(needsYouPlace(card({ source: 'BROWSER_HANDOFF', kind: 'HANDOFF' })), 'PANE', 'a handoff is hands work in its pane');
assert.equal(needsYouGroup(card({ source: 'MAIL_COPILOT', kind: 'REVIEW' })), 'APPROVALS');
const now = new Date('2026-11-03T12:00:00');
assert.equal(soonestDue([{ dueAt: '2026-11-05T00:00:00Z' }, { dueAt: null }, { dueAt: '2026-11-04T00:00:00Z' }])?.dueAt, '2026-11-04T00:00:00Z');
assert.equal(dueToday({ dueAt: new Date('2026-11-03T18:00:00').toISOString() }, now), true);
assert.equal(dueToday({ dueAt: '2026-11-01T00:00:00Z', overdue: true }, now), true, 'overdue counts as due today');
assert.equal(dueToday({ dueAt: '2026-11-09T00:00:00Z' }, now), false);
assert.deepEqual([{ id: 'old', due: null, at: '1' }, { id: 'new', due: null, at: '2' }, { id: 'due', due: '2026-11-09', at: '0' }].sort(byDueThenNewest).map((row) => row.id), ['due', 'new', 'old']);
console.log('needs-logic places: ok');

// The window offers each alert once (dock a015016879): a late copy of the same alert is not new, an alert again is.
import { alertKey } from './needs-logic.ts';
assert.equal(alertKey({ id: 'notification:a', payload: { alertAt: '2026-11-04T10:00:00.000Z' } }), alertKey({ id: 'notification:a', payload: { alertAt: '2026-11-04T10:00:00.000Z', answeredSince: [] } }));
assert.notEqual(alertKey({ id: 'notification:a', payload: { alertAt: '2026-11-04T10:00:00.000Z' } }), alertKey({ id: 'notification:a', payload: { alertAt: '2026-11-04T11:00:00.000Z' } }));
assert.equal(alertKey({ id: 'notification:b', payload: null }), 'notification:b');

// The window stays above the keyboard its own code field raised (operator nous_msg:45826986, SMS code on the phone).
import { peekHidden } from './needs-logic.ts';
assert.equal(peekHidden({ onNeeds: false, typing: true, pinned: true }), false, 'answering in the card keeps it over the keyboard');
assert.equal(peekHidden({ onNeeds: false, typing: true, pinned: false }), true, 'typing a message moves it aside');
assert.equal(peekHidden({ onNeeds: true, typing: false, pinned: true }), true, 'Needs you already shows the card');
assert.equal(peekHidden({ onNeeds: false, typing: false, pinned: false }), false);
console.log('needs-logic peek: ok');

// SpaceApp 606715dd2a: numbered answers and which buttons show where.
import { NEEDS_YOU_DONE_ANSWERS, needsYouCompletedAnswer } from '@space/contracts/notifications';
import { cardAnswers, completedInput } from './needs-logic.ts';
const shape = (extra: Partial<Parameters<typeof cardAnswers>[0]> = {}) => cardAnswers({ place: 'HERE', code: false, typed: false, decision: false, answers: [],
  tiled: new Set<string>(), starred: (option) => option === 'Ship it', completed: true, ...extra });
const hands = shape({ place: 'PANE', answers: ['Done, all good', 'Later today', 'Use the old key'] });
assert.deepEqual([hands.hands, hands.numbered, hands.others, hands.alreadyDid, hands.menuCompleted], [true, ['Use the old key'], ['Later today'], true, false],
  'a hands card: Go, «I already did it» for Done, the agent\'s own answer numbered, the generic one under More, no Completed in the menu');
const question = shape({ answers: ['Wait', 'Ship it', 'Check again'] });
assert.deepEqual([question.numbered, question.others, question.menuCompleted], [['Ship it', 'Wait'], ['Check again'], true], 'a question: its own answers, the starred first; Completed in the menu');
assert.deepEqual(shape({ answers: ['Later today', 'Check again'] }).numbered, ['Later today', 'Check again'], 'generic answers numbered when they are all a card has');
assert.deepEqual(shape({ place: 'OFF_SPACE', answers: [...NEEDS_YOU_DONE_ANSWERS] }).numbered, ['Done, all good'], 'off Space: Done numbered, the problem is the words field');
assert.equal(shape({ place: 'OFF_SPACE', answers: [...NEEDS_YOU_DONE_ANSWERS] }).menuCompleted, false, 'never Completed beside its own Done, all good');
assert.deepEqual(shape({ answers: ['Ship it', 'Wait'], tiled: new Set(['Ship it']) }).numbered, ['Wait'], 'a tiled option leaves the list');
assert.deepEqual(shape({ code: true, place: 'PANE', answers: ['Wait'] }).numbered, [], 'a code card numbers nothing');
assert.equal(shape({ place: 'PANE', code: true }).hands, false, 'a code in a pane is not a hands card (Go waits in the menu)');
assert.equal(shape({ place: 'PANE', completed: false }).alreadyDid, false, 'no «I already did it» without a completed answer');
console.log('needs-logic answers: ok');

// SpaceApp 6b263a10fe: Completed on a Mail Copilot flag closes it as «I handled it»; a typed note goes with Completed.
const flag = (answer: Record<string, unknown>, options: string[]) => ({ payload: { ask: { question: 'Fix it?', options, answer } } }) as never;
const mail = flag({ kind: 'MAIL_FIX', account: 'a@x.example', threadId: 'm' }, ['I handled it', 'Draft a reply']);
assert.deepEqual(needsYouCompletedAnswer(mail), { option: 'I handled it' });
assert.deepEqual(completedInput(needsYouCompletedAnswer(mail), ['I handled it', 'Draft a reply'], ''), { option: 'I handled it' }, 'never "Done, all good" as a fix job');
assert.deepEqual(completedInput(needsYouCompletedAnswer(mail), ['I handled it', 'Draft a reply'], ' replied by phone '), { option: 'I handled it', text: 'replied by phone' });
assert.equal(needsYouCompletedAnswer(flag({ kind: 'MAIL_FIX', account: 'a@x.example', threadId: 'm' }, ['Draft a reply'])), null, 'a flag without «I handled it» offers no Completed');
assert.deepEqual(completedInput({ text: 'Done, all good' }, ['Go now'], ''), { text: 'Done, all good' }, 'a card that does not list it: as his words');
assert.deepEqual(completedInput({ text: 'Done, all good' }, ['Go now'], 'took 5 min'), { text: 'Done, all good: took 5 min' });
assert.deepEqual(completedInput({ option: 'Done, all good' }, ['Done, all good'], 'ok'), { option: 'Done, all good', text: 'ok' });
console.log('needs-logic completed: ok');

// Operator 5/12 nous_msg:0b844c99: a Mail review card shows the mail the reply answers (its own words, history folded) and the reply it sends.
const sent = (messageId: string, address: string, text = '') => ({ messageId, from: { name: null, address }, text });
const thread = { account: 'info@olla.example', messages: [sent('m1', 'manolis@example.invalid'), sent('m2', 'info@olla.example'), sent('m3', 'manolis@example.invalid')] };
assert.equal(answeredMail(thread, 'm1')?.messageId, 'm1');
assert.equal(answeredMail(thread)?.messageId, 'm3', 'the newest mail not from the mailbox');
assert.equal(answeredMail({ account: 'info@olla.example', messages: [sent('m2', 'INFO@olla.example')] }), undefined);
assert.deepEqual(mailQuoteSplit('Thanks!\n\nOn Fri, 5 Dec 2026, Olla\n<info@olla.example> wrote:\n> The lot is ready.'), { text: 'Thanks!', quoted: 'On Fri, 5 Dec 2026, Olla\n<info@olla.example> wrote:\n> The lot is ready.' });
assert.deepEqual(mailQuoteSplit('> only a quote'), { text: '> only a quote', quoted: '' });
assert.deepEqual(mailQuoteSplit('Plain words.'), { text: 'Plain words.', quoted: '' });
assert.deepEqual(cardReply({ review: { text: 'Καλησπέρα', from: 'info@olla.example', to: ['m@example.invalid'], subject: 'RE: Lot', inReplyTo: 'm3' } }),
  { from: 'info@olla.example', to: ['m@example.invalid'], cc: [], subject: 'RE: Lot', text: 'Καλησπέρα', attachments: [], inReplyTo: 'm3' });
assert.equal(cardReply({ review: { id: 'mkrev:1', channel: 'LINKEDIN', text: 'A post' } }), null, 'a Marketing review is no mail');
