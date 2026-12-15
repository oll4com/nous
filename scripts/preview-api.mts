/// <reference types="node" />
// App Studio's recorded API (preview-api/<METHOD>/<path>.json) for the web previews: sample data only, no real names or tokens.
// Typed against @space/contracts and parsed by the contracts' own schemas, so a changed shape fails here, not in a preview.
// Usage: node scripts/preview-api.mts   (npm run preview:api)
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Appointment } from '@space/contracts/appointments';
import type { CliSessionStats, HostMemoryDetails, UserLinkListResponse } from '@space/contracts/schemas';
import type { SystemHealthMetric, SystemHealthSnapshot } from '@space/contracts/system-health';
import { inboxBadge, inboxTabOf, inboxThreadCounts, inboxThreadState, type InboxEvent, type InboxPriority, type InboxThreadView } from '@space/contracts/inbox';
import { spaceNotificationSchema } from '@space/contracts/notifications';
import { NOUS_TURN_KINDS, nousAttachmentSchema, nousDecisionSchema, nousMessageSchema, nousOverviewSchema, nousSettingsSchema, nousSettingsWithProvider, nousStateSchema, type NousLoad, type NousProviderOption } from '@space/contracts/nous';
import { nousGoalHistoryPageSchema, nousGoalsViewSchema } from '@space/contracts/nous-goals';
import { nousPaneBoardSchema, nousPaneBoardSettingsSchema } from '@space/contracts/nous-pane-board';
import type { NousProgram } from '@space/contracts/nous-programs';
import type { NousCryptoReport, NousCryptoRow, NousJobApplicationRow, NousJobMail, NousJobReport } from '@space/contracts/nous-reports';
import type { NousSharedFile } from '../src/lib/nous-types.ts';
import type {
  Artifact, ClipboardItem, GoogleAccount, NousGoalHistoryEntry, TaskRunListResponse, NousAttachment, NousDecision, NousGoalsView, NousMessage, NousOverview, NousPaneBoard, NousPaneBoardPane,
  NousScorecard, NousState, Paginated, SpaceNotification,
} from '../src/lib/nous-types.ts';

// `done`: preview-api-done, the same answers plus one acknowledged and one open REQUEST_DONE (the Done tab's proof). Every notification
// query answers alike, so the main recording keeps none: its Done reads empty and Needs you shows no completed requests.
const variant = process.argv[2] === 'done' ? 'done' : null;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', variant ? 'preview-api-done' : 'preview-api');
const OWNER = 'user:operator';
const NOW = Date.now();
/** A time `minutes` from now (negative: ago), so "next turn" and "overdue" read the same on every preview. */
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

const record = (method: string, path: string, body: unknown, extra: { status?: number; headers?: Record<string, string> } = {}) => {
  const file = join(root, method, `${path}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ status: extra.status ?? 200, headers: extra.headers ?? {}, body }, null, 2)}\n`);
};

// The conversation: a folded run of steps with a helper, quotes, files, a plan named in an answer, a queued message and a draft.
const msg = (id: string, kind: NousMessage['kind'], minutes: number, content: string, extra: Partial<NousMessage> = {}): NousMessage =>
  nousMessageSchema.parse({ id: `nous_msg:${id}`, ownerUserId: OWNER, turnId: null, kind, status: 'DONE', content, meta: {}, createdAt: at(minutes), updatedAt: at(minutes), ...extra });
const messages: NousMessage[] = [
  msg('demo0001', 'OPERATOR', -50, 'What is happening in the rooms right now?'),
  msg('demo0002', 'TOOL', -49, 'Read the pane board'),
  msg('demo0003', 'TOOL', -49, 'Checked 3 rooms with helpers', { meta: { subagentId: 'helper-1' } }),
  msg('demo0004', 'TOOL', -48, 'Read the merge queue'),
  msg('demo0005', 'ANSWER', -47, 'Three rooms are busy:\n\n- **Space**: the merge queue deployed `q-1234` to dev.\n- **Design**: the icon request is in progress.\n- **App Studio**: building the Nous app; its notes are in release-notes.md.\n\nThe release train is clipboard:demoRelease1; one decision waits for you.', { meta: { replyTo: ['nous_msg:demo0001'], model: 'claude:claude-opus-5-5' } }),
  msg('demo0006', 'OPERATOR', -30, 'Here is the crash from my phone and the log.'),
  msg('demo0007', 'TOOL', -29, 'Read crash-log.txt'),
  msg('demo0008', 'ANSWER', -28, 'The crash is the tunnel restarting while the app is in the background. I asked App Studio to keep it up; the fix is in [the tunnel notes](https://github.com/oll4com/nous-app/blob/master/docs/toolchain.md).', { meta: { replyTo: ['nous_msg:demo0006'] } }),
  msg('demo0009', 'OPERATOR', -2, 'And check the Vault broker report.'),
];
const attachment = (id: string, kind: NousAttachment['kind'], filename: string, mimeType: string, byteSize: number, extra: Partial<NousAttachment> = {}): NousAttachment =>
  nousAttachmentSchema.parse({ id: `nous_file:${id}`, messageId: 'nous_msg:demo0006', kind, filename, mimeType, byteSize, width: null, height: null, durationSeconds: null, readable: null, createdAt: at(-30), ...extra });
const attachments = {
  'nous_msg:demo0006': [
    attachment('demoimg1', 'IMAGE', 'Screenshot_crash.png', 'image/png', 412_000, { width: 1080, height: 2400 }),
    attachment('demovid1', 'VIDEO', 'screen-recording.mp4', 'video/mp4', 8_400_000, { durationSeconds: 14 }),
    attachment('demodoc1', 'DOCUMENT', 'crash-log.txt', 'text/plain', 18_400, { readable: 'FULL' }),
  ],
};

// On the Space provider (dock 30d93520f2): Auto for every kind, the Gateway's order in Settings › Provider and models.
const settings = nousSettingsWithProvider(nousSettingsSchema.parse({ enabled: true, maxTurnsPerHour: 20, provider: 'space',
  models: Object.fromEntries(NOUS_TURN_KINDS.map((kind) => [kind, { model: 'auto', effort: 'high' }])) }));
const state: NousState = nousStateSchema.parse({
  status: 'THINKING', settings, model: 'auto', effort: 'high',
  running: { turnId: 'turn-demo', startedAt: at(-1), reason: 'OPERATOR', draft: 'Checking the Vault broker report now. The last run finished at 14:02 with **no failures**; the fence change' },
  turnsThisHour: 4, lastError: null, openDecisions: 1, inbox: 2,
  // Nous's own round queue: one fold under «Σε εξέλιξη» (Space 57913b1bc5), never in what waits for the operator.
  inboxItems: [
    { key: 'utilization-low', text: 'utilization-low: 3 of 10 CLI panes are idle in room:demo1 (pane:demo2, pane:demo3); the plan clipboard:demoRelease1 has two open steps.', at: at(-8) },
    { key: 'pane:demo4', text: 'App Studio finished the Nous app preview for the inbox fold.\nThe captures are in the pane.', at: at(-2) },
  ],
  away: { id: 'away-demo', startedAt: at(-90), until: null, reason: '', mandate: '', grant: ['TEST_PANES'] },
  goals: { active: 2, nextAt: at(12), held: null },
});
// The model that answers the running turn (core dbf7429c09); Settings keeps Auto, the header and Settings name this one.
Object.assign(state, { execution: { turnId: 'turn-demo', model: 'claude:claude-opus-5-5', effort: 'high', phase: 'responding' } });

const decision = (input: Partial<NousDecision> & Pick<NousDecision, 'id' | 'category' | 'title' | 'status'>): NousDecision => nousDecisionSchema.parse({
  ownerUserId: OWNER, body: '', options: [], recommendation: null, refs: {}, action: null, answer: null, outcome: null, createdAt: at(-20), answeredAt: null, ...input,
});
const decisions: NousDecision[] = [
  decision({
    id: 'nous_decision:demo0001', category: 'RELEASE', title: 'Promote dev to stable', status: 'OPEN', createdAt: at(-40),
    body: 'Dev holds 3 verified changes (pane board, Vault fix, docs). `live:verify:dev` passed at 15:02.', recommendation: 'Approve: all three passed their tests on dev.',
    refs: { roomId: 'room:demo1', paneId: 'pane:demo1', planId: 'clipboard:demoRelease1' },
    action: { type: 'SPACE_CONTROL', roomId: 'room:demo1', actions: [{ kind: 'pane', operation: 'prompt' }] },
  }),
  decision({ id: 'nous_decision:demo0002', category: 'EXTERNAL', title: 'Send the reply to the client', status: 'APPROVED', body: 'The draft is ready.', outcome: 'Sent', createdAt: at(-120), answeredAt: at(-110) }),
];

const FILLER: [string, string, string | null, string][] = [
  ['Mail Copilot labels', 'IN_PROGRESS', 'OPERATOR', 'Your pick of the label set'], ['Fiverr gig copy', 'IN_PROGRESS', 'OPERATOR', 'Your yes on the prices'],
  ['Backup restore drill', 'PLANNED', 'OPERATOR', 'A time for the restore window'], ['Proxmox kernel 6.12 rollout', 'IN_PROGRESS', 'SERVER', 'pve3 back online'],
  ['Security Copilot KEV sweep', 'IN_PROGRESS', 'NOUS', 'Nous picks the hosts'], ['Marketing week 44 posts', 'PAUSED', null, ''],
  ['Job Copilot queue cleanup', 'IN_PROGRESS', null, ''], ['Design brand kit v2', 'IN_PROGRESS', 'PLAN', 'Icon set'],
  ['Icon set', 'IN_PROGRESS', 'THIRD_PARTY', 'The Design pane delivery'], ['Upwork profile refresh', 'PLANNED', 'DATE', 'Next Monday'],
  ['Release train 1.1.8', 'PLANNED', 'PROMOTE', 'Release train 1.1.7'], ['Gateway quota alerts', 'IN_PROGRESS', null, ''],
  ['Video pane captions', 'IN_PROGRESS', 'THIRD_PARTY', 'Whisper model download'], ['Monitoring Loki retention', 'PLANNED', null, ''],
  ['Space Control health check', 'IN_PROGRESS', 'NOUS', 'Nous reviews the list'], ['Stripe test mode checkout', 'PLANNED', 'OPERATOR', 'The Stripe test keys'],
  ['Windows installer repair', 'IN_PROGRESS', 'SERVER', 'The Windows VM'], ['macOS devtest', 'PLANNED', 'SERVER', 'The macOS runner'],
  ['Clipboard dock search', 'IN_PROGRESS', null, ''], ['Docs screenshots', 'PLANNED', 'PLAN', 'Docs search index'],
  ['SEO audit oll4.com', 'PLANNED', 'THIRD_PARTY', 'The OpenSEO account'], ['Mail campaign November', 'PLANNED', 'DATE', '1 November'],
  ['CLI render stress', 'PAUSED', null, ''], ['Voice input Greek', 'IN_PROGRESS', null, ''],
  ['Agent Files cleanup', 'PLANNED', null, ''], ['Room switch benchmark', 'IN_PROGRESS', 'SERVER', 'VM207 free'],
  ['Nous load tab', 'IN_PROGRESS', 'PROMOTE', 'Promote to stable'],
];
const overview: NousOverview = nousOverviewSchema.parse({
  plans: [
    { id: 'clipboard:demoRelease1', title: 'Release train 1.1.7', progress: 80, status: 'IN_PROGRESS', room: 'Space', pane: 'Release captain', nextStep: 'Promote',
      hold: { kind: 'OPERATOR', what: 'Your approval of the promote', until: null, source: 'PLAN' }, dueAt: at(60 * 20) },
    { id: 'clipboard:demoVault1', title: 'Vault fence', progress: 45, status: 'IN_PROGRESS', room: 'Space', pane: 'Vault fix', nextStep: 'Scoped tests' },
    { id: 'clipboard:demoDocs1', title: 'Docs search index', progress: 60, status: 'IN_PROGRESS', room: 'Space', pane: 'Docs', nextStep: 'Rebuild the index', active: true },
    { id: 'clipboard:demoNous1', title: 'Nous app for Android', progress: 35, status: 'IN_PROGRESS', room: 'App Studio', pane: null, nextStep: 'FCM push',
      hold: { kind: 'THIRD_PARTY', what: 'A Firebase app for com.oll4.spaceapp.nous', until: null, source: 'PLAN' }, dependsOn: ['clipboard:demoVault1'], level: 1, dueAt: at(60 * 3) },
    { id: 'clipboard:demoMail1', title: 'Inbox zero for the support mailbox', progress: 10, status: 'PLANNED', room: null, pane: null, nextStep: null, paneClosed: true,
      hold: { kind: 'DATE', what: 'Monday morning', until: at(60 * 40), source: 'PLAN' } },
    // The real mix (31/10): ~34 open plans, 1-2 active; the rest wait on something or sit between turns.
    ...FILLER.map(([title, status, kind, what], index) => ({ id: `clipboard:demoFill${index}`, title, progress: (index * 13) % 90, status, room: 'Space', pane: null, nextStep: null,
      ...(kind ? { hold: { kind, what, until: null, source: 'PLAN' } } : {}) })),
  ],
  needsHands: [{ id: 'notification:demo0001', source: 'BROWSER_HANDOFF', title: 'Sign in to npm', room: 'Space' }],
  planMap: '- **Release train 1.1.7** waits for **Vault fence**.',
  trains: '',
  live: { rooms: 3, agents: { running: 4, waiting: 1, idle: 2, total: 7 } },
  panes: [{ paneId: 'pane:demo1', roomId: 'room:demo1', room: 'Space', pane: 'Release captain', state: 'waiting', checkedAt: at(-15), verdict: 'WAITING_OPERATOR', note: null, nextCheckAt: at(15), dueAt: at(15), overdue: false },
    { paneId: 'pane:demo2', roomId: 'room:demo1', room: 'Space', pane: 'Vault fix', state: 'working', checkedAt: at(-70), verdict: 'OK_WORKING', note: 'Tests running', nextCheckAt: null, dueAt: at(-10), overdue: true }],
  planHolds: {
    holds: [],
    unblockFirst: [
      { kind: 'OPERATOR', what: 'Your approval of the promote', planIds: ['clipboard:demoRelease1'], unsticks: 1 },
      { kind: 'THIRD_PARTY', what: 'A Firebase app for com.oll4.spaceapp.nous', planIds: ['clipboard:demoNous1'], unsticks: 1 },
      { kind: 'FINISH', what: 'Vault fence', planIds: ['clipboard:demoVault1'], unsticks: 1 },
    ],
    dates: [
      { kind: 'DUE', planId: 'clipboard:demoRelease1', title: 'Release train 1.1.7', at: at(60 * 20), overdue: false },
      { kind: 'RESUMES', planId: 'clipboard:demoMail1', title: 'Inbox zero for the support mailbox', at: at(60 * 40), overdue: false },
    ],
  },
});
// Plans › Closed, not finished (nous_msg:8076f33e): the vendored schema predates closedPlans, so it is added after the parse.
// The finished one (100%, not parked) checks that the app leaves it out.
overview.closedPlans = [
  { id: 'clipboard:demoClosed1', title: 'Stock sale, phase 2', progress: 69, status: 'COMPLETED', room: null, pane: null, paneId: null, paneClosed: true,
    nextStep: 'Phase 2: −50% on the remaining stock', parked: { reason: 'Waits on date: phase 2 on 26/11', met: 0, total: 1, conditions: [
      { who: 'DATE', what: 'Phase 2 −50% on 26/11', at: '2026-11-26T07:00:00.000Z', state: 'OPEN', metAt: null }] } },
  { id: 'clipboard:demoClosed2', title: 'Store listing texts', progress: 85, status: 'COMPLETED', room: 'App Studio', pane: 'Nous app', paneId: 'pane:demo3',
    nextStep: 'Greek screenshots', parked: { reason: 'Waits on a promote and on you', met: 1, total: 2, conditions: [
      { who: 'PROMOTE', what: 'Promote to stable', at: null, state: 'MET', metAt: at(-90) },
      { who: 'OPERATOR', what: 'Your choice of the app name', at: null, state: 'OPEN', metAt: null }] } },
  { id: 'clipboard:demoClosed3', title: 'Bulk mail cleanup', progress: 40, status: 'COMPLETED', room: null, pane: null, paneId: null, paneClosed: true, nextStep: null },
  { id: 'clipboard:demoClosed4', title: 'Finished: Docs search index v1', progress: 100, status: 'COMPLETED', room: null, pane: null, paneId: null, paneClosed: true, nextStep: null },
];

const pane = (id: string, name: string, mode: string, state: string, line: string, extra: Partial<NousPaneBoardPane> = {}): NousPaneBoardPane => ({
  paneId: `pane:${id}`, roomId: 'room:demo1', name, mode, runtimeId: 'cli:claude', model: 'Opus 5.5', state, plan: null, keptOpenForTask: null,
  summary: { line, waitsOn: 'NONE', needsOperator: false, until: null, detail: null, source: 'MODEL', model: 'claude-haiku-5-5', generatedAt: at(-5) },
  report: null, prompt: null, notifications: [], decisionIds: [], copilotItems: [], ...extra,
});
const board: NousPaneBoard = nousPaneBoardSchema.parse({
  paused: null, generatedAt: at(-5), callsToday: 42, settings: nousPaneBoardSettingsSchema.parse({}),
  rooms: [
    { roomId: 'room:demo1', name: 'Space', panes: [
      pane('demo1', 'Release captain', 'TERMINAL', 'waiting', 'Ready to promote; waits for your approval.', {
        summary: { line: 'Ready to promote; waits for your approval.', waitsOn: 'OPERATOR', needsOperator: true, until: null, detail: null, source: 'MODEL', model: 'claude-haiku-5-5', generatedAt: at(-5) },
        plan: { id: 'clipboard:demoRelease1', title: 'Release train 1.1.7', progress: 80, nextStep: 'Promote' },
        prompt: { question: 'Run the promote now?', options: [{ key: '1', label: 'Yes' }, { key: '2', label: 'Later' }] },
        report: { at: at(-3), status: 'waiting', summary: 'Candidate recorded; waits for the promote approval.' },
        notifications: [{ id: 'notification:demo0001', source: 'BROWSER_HANDOFF', kind: 'SIGN_IN', severity: 'ATTENTION', title: 'Sign in to npm', body: 'The publish step needs your npm sign-in.', card: true }],
        decisionIds: ['nous_decision:demo0001'],
      }),
      pane('demo2', 'Vault fix', 'CODE', 'working', 'Running the scoped tests for the fence change.', { plan: { id: 'clipboard:demoVault1', title: 'Vault fence', progress: 45, nextStep: 'Scoped tests' },
        report: { at: at(-4), status: 'working', summary: 'Scoped tests running for the fence change.' } }),
      // A colon-free id: the preview tools refuse ':' in a route path, so /pane/vaultkeys?card=… opens the pane a card brought the operator to.
      pane('vaultkeys', 'Vault keys', 'TERMINAL', 'waiting', 'Waits for your hardware key.', { paneId: 'vaultkeys',
        summary: { line: 'Waits for your hardware key.', waitsOn: 'OPERATOR', needsOperator: true, until: null, detail: null, source: 'MODEL', model: 'claude-haiku-5-5', generatedAt: at(-5) } }),
    ] },
    { roomId: 'room:demo2', name: 'App Studio', panes: [
      pane('demo3', 'Nous app', 'APP_STUDIO', 'waiting', 'Waits for the Firebase app for push.', {
        summary: { line: 'Waits for the Firebase app for push.', waitsOn: 'THIRD_PARTY', needsOperator: false, until: null, detail: null, source: 'FALLBACK', model: null, generatedAt: at(-25) },
      }),
    ] },
    // Engineer leads (SpaceApp 44c3ae3b16): one with projects (its line's counts), one with none yet; colon-free ids for the state recordings.
    { roomId: 'room:demo3', name: 'Engineer', panes: [
      pane('englead', 'Engineer Copilot', 'ENGINEER_COPILOT', 'working', 'Two workers on the queue; one project waits on a decision.', { paneId: 'englead' }),
      pane('engnew', 'Engineer Copilot (new)', 'ENGINEER_COPILOT', 'idle', 'Set up; no projects yet.', { paneId: 'engnew' }),
    ] },
  ],
});
const engineerProjects = (statuses: string[]) => ({ projects: statuses.map((status, index) => ({ id: `engproj:demo${index}`, status })) });

const notification = (input: Partial<SpaceNotification> & Pick<SpaceNotification, 'id' | 'source' | 'kind' | 'title'>): SpaceNotification => spaceNotificationSchema.parse({
  ownerUserId: OWNER, roomId: 'room:demo1', paneId: 'pane:demo1', severity: 'ATTENTION', body: '', link: {}, dedupeKey: null, status: 'OPEN', payload: {},
  createdAt: at(-10), updatedAt: at(-10), readAt: null, ackedAt: null, resolvedAt: null, ...input,
});
// One recording answers both of the app's notification reads (the preview ignores the query): the Needs you records.
const notifications: SpaceNotification[] = [
  notification({
    id: 'notification:demo0002', source: 'APP_STUDIO', kind: 'APP_STUDIO_QUESTION', title: 'Nous app: push', roomId: 'room:demo2', paneId: 'pane:demo3', createdAt: at(-30),
    body: 'Firebase project spaceapp-mobile has only com.oll4.spaceapp. Push to the Nous app needs a second Android app in that project.',
    payload: { ask: { question: 'Add the Nous app to Firebase for push?', options: ['I added it', 'Later: build without FCM'], recommended: 'I added it', answer: { kind: 'PANE' } } },
  }),
  notification({ id: 'notification:demo0001', source: 'BROWSER_HANDOFF', kind: 'SIGN_IN', title: 'Release captain: sign in to npm', body: 'The publish step needs your npm sign-in in the pane browser.', createdAt: at(-12),
    link: { target: 'url:https://www.npmjs.com/login' }, payload: { site: 'npmjs.com', answerError: { text: 'The pane was busy; try again.' } } }),
  // Go now (sent once, then the pane opens) and a one-time code answer (SMS autofill).
  notification({
    id: 'notification:demo0003', source: 'BROWSER_HANDOFF', kind: 'SIGN_IN', title: 'Job Copilot: sign in to LinkedIn', roomId: 'room:demo2', paneId: 'pane:demo4', createdAt: at(-6),
    body: 'The LinkedIn sign-in waits in the pane browser.', payload: { ask: { question: 'Sign in to LinkedIn in the pane browser now?', options: ['Go now', 'Later'], answer: { kind: 'PANE' } } },
  }),
  notification({
    id: 'notification:demo0004', source: 'BROWSER_HANDOFF', kind: 'MFA', title: 'Mail Copilot: Google code', roomId: 'room:demo2', paneId: 'pane:demo5', createdAt: at(-4),
    body: 'Google sent a 6-digit code to your phone.', payload: { ask: { question: 'Type the 6-digit code Google sent by SMS.', code: true, answer: { kind: 'PANE' } } },
  }),
  // Needs you redesign (dev dd375c4698): a step on the phone (off Space: "Done, all good" / "There is a problem", due today through its plan) and a
  // Mail Copilot reply to approve (Approvals, its mail opened from Details).
  notification({
    id: 'notification:demo0006', source: 'NOUS', kind: 'NEEDS_HANDS', title: 'Install SpaceApp 0.2.13 on your phone', roomId: 'room:demo1', paneId: 'pane:demo1', createdAt: at(-1),
    body: 'The new version fixes push notifications. It is done on your phone only.\n• Step 1: SpaceApp → Settings → About.\n• Step 2: Update, then Install.\n• Step 3: The version reads 0.2.13.',
    payload: { planId: 'clipboard:demoNous1', paneMode: 'TERMINAL', ask: { question: 'Install SpaceApp 0.2.13 on your phone', options: ['Go now', 'Failed', 'Need links/steps'], answer: { kind: 'NOUS' } } },
  }),
  notification({
    id: 'notification:demo0007', source: 'MAIL_COPILOT', kind: 'REVIEW', title: 'Mail Copilot: reply to Acme', roomId: 'room:demo2', paneId: 'pane:demo5', createdAt: at(-8),
    link: { target: 'thread:work@example.invalid:18c0a1b2c3d4e5f6' }, body: 'Acme asks to move the demo call. The draft offers Wednesday or Thursday at 12:00.',
    payload: { ask: { question: 'Send the reply to Acme: Wednesday or Thursday at 12:00?', options: ['Approve', 'Decline'], recommended: 'Approve', answer: { kind: 'COPILOT_DECISION', copilot: 'MAIL_COPILOT', item: 'REVIEW', itemId: 'review:demo1' } } },
  }),
  // The pane a card brings the operator to says why (dock 9346dbd951): text, numbered steps and its other answers.
  notification({
    id: 'notification:demo0005', source: 'AGENT', kind: 'NEEDS_YOU', title: 'Vault keys needs you', roomId: 'room:demo1', paneId: 'vaultkeys', createdAt: at(-2),
    body: 'The Vault on the backup host is sealed and waits for your hardware key.\n• Step 1: Open the Vault keys pane on your computer.\n• Step 2: Touch the YubiKey when the browser asks.\n• Step 3: Check that the status reads "sealed: false".\n• Step 4: Answer Done here.',
    payload: { ask: { question: 'Unlock the Vault with your key now?', options: ['Go now', 'Done', 'Later'], recommended: 'Done', answer: { kind: 'PANE' } } },
  }),
  ...(variant === 'done' ? [
    notification({ id: 'notification:done0001', source: 'NOUS', kind: 'REQUEST_DONE', title: 'Done: Vault broker report', status: 'ACKED', ackedAt: at(-20), createdAt: at(-90),
      body: 'Acknowledged with Got it: never listed again.', payload: { request: 'Check the Vault broker report.', summary: 'Read; nothing failed.', where: 'no code' } }),
    notification({ id: 'notification:done0002', source: 'NOUS', kind: 'REQUEST_DONE', title: 'Done: quotas tab test record', createdAt: at(-2),
      body: 'A test record for the Done tab.', payload: { request: 'Test record: show the quotas like the web app.', summary: 'Test record (preview only): an open REQUEST_DONE waits for Got it.', where: 'dev' } }),
    // Updates (R73): an unread program approval with its full report and a read note of what Nous carried out (sample programmes, no real mail).
    notification({ id: 'notification:upd0001', source: 'NOUS', kind: 'OPERATOR_UPDATE', roomId: null, paneId: null, title: 'Approved: NVIDIA › Inception', createdAt: at(-6), link: { surface: 'nous', target: 'updates' },
      body: '$25,000 in cloud credits · NVIDIA\'s programme for AI startups: cloud credits, courses and hardware discounts.',
      payload: { programId: 'nvidia-inception', links: [{ label: 'Program page', url: 'https://www.nvidia.com/en-us/startups/' }], report: [
        'What it is: NVIDIA\'s programme for AI startups: cloud credits, courses and hardware discounts.',
        'What it gives: $25,000 in cloud credits · valid until 30/09/2027',
        'How we use it: DGX Cloud credits run the model tests for SpaceApp; needs the founders account and a project per test.',
        'Account: founders@example.invalid · Project: SpaceApp',
        'Applied 25/09/2026 · Decided 14/10/2026',
        'Next step: Claim the DGX Cloud credits.',
        'Benefits:', '- DGX Cloud credits · $25,000 · $2,000/month', '- Deep Learning Institute courses',
        'Mails:', '- 14/10/2026 ← inception@example.invalid · "Welcome to NVIDIA Inception"'].join('\n') } }),
    notification({ id: 'notification:upd0002', source: 'NOUS', kind: 'OPERATOR_UPDATE', roomId: null, paneId: null, title: 'The November newsletter went out', status: 'READ', readAt: at(-30), createdAt: at(-60 * 3),
      link: { surface: 'nous', target: 'updates' }, body: 'Sent to the 412 subscribers of the SpaceApp list; nothing is needed from you.',
      payload: { links: [], report: 'Sent at 09:00 to the SpaceApp list (412 addresses, 3 bounced).\nChecked: the campaign page shows SENT and 409 deliveries.\nNext: the open rate is read on Friday.' } }),
  ] : []),
];

const goalBase = { ownerUserId: OWNER, limit: null, fingerprint: null, unchangedTurns: 0, createdAt: at(-60 * 48), updatedAt: at(-30), achievedAt: null };
const cost = (turns: number, costUsd: number) => ({ turns, costUsd, unpriced: 0 });
const goals: NousGoalsView = nousGoalsViewSchema.parse({
  loop: { on: true, running: null, nextAt: at(12), held: null },
  goals: [
    { ...goalBase, id: 'nous_goal:demo0001', text: 'Ship the Nous app 0.2.0 to my phone with push and the dock\'s views.', status: 'ACTIVE', priority: 1, progress: 55, limit: { kind: 'DATE', until: at(60 * 24 * 29) },
      criteria: 'A signed 0.2.0 APK installs over 0.1.0; every dock view is there; a decision arrives as a push.', planIds: ['clipboard:demoNous1', 'clipboard:demoRelease1'],
      waitsOn: { kind: 'THIRD_PARTY', what: 'A Firebase app for com.oll4.spaceapp.nous' }, note: 'Asked the operator for the Firebase app.', evidence: null,
      lastWorkedAt: at(-30), nextTurnAt: at(12), unchangedTurns: 1, cost: { today: cost(3, 1.42), month: cost(11, 6.8) },
      events: [{ id: 'event-demo-1', goalId: 'nous_goal:demo0001', at: at(-30), kind: 'WAITS', text: 'Waits on the Firebase app.', turnId: null },
        { id: 'event-demo-2', goalId: 'nous_goal:demo0001', at: at(-90), kind: 'PROGRESS', text: '35% → 55%: parity views built.', turnId: null }] },
    { ...goalBase, id: 'nous_goal:demo0002', text: 'Keep the support inbox under ten open threads.', status: 'PAUSED', priority: 2, progress: 20,
      criteria: null, planIds: [], waitsOn: null, note: null, evidence: null, lastWorkedAt: null, nextTurnAt: null, cost: { today: cost(0, 0), month: cost(2, 0.31) }, events: [] },
    { ...goalBase, id: 'nous_goal:demo0003', text: 'Move the Vault broker to its own VM.', status: 'ACHIEVED', priority: 3, progress: 100, achievedAt: at(-60 * 20), limit: { kind: 'TARGET', what: 'Every agent fill passes on the new VM' },
      criteria: 'The broker runs on its VM and every agent fill passes.', planIds: [], waitsOn: null, note: 'Done.', evidence: 'The broker answers on its VM since 26 Oct; 40 fills passed, none failed.',
      lastWorkedAt: at(-60 * 20), nextTurnAt: null, cost: { today: cost(0, 0), month: cost(5, 2.1) }, events: [] },
  ],
});

const plan = (id: string, title: string, progress: number, steps: Array<[string, string]>): ClipboardItem => ({
  id, text: `# ${title}\n\nSample plan text for the preview.\n\n1. ${steps.map(([name]) => name).join('\n1. ')}`, source: 'PLAN', title, minimumModel: null, isCompleted: false,
  executionStatus: 'IN_PROGRESS', progressPercentage: progress, activeAgent: null, lastProgressAt: at(-10), roomId: null, paneId: null, paneTitle: null, dependsOn: [], dueAt: null,
  waitsOn: null, parked: null, occurrenceCount: 1, characterCount: 120, createdAt: at(-60 * 72), lastUsedAt: at(-10),
  steps: steps.map(([name, status], index) => ({ id: `step-${index + 1}`, order: index + 1, title: name, status } as ClipboardItem['steps'][number])),
});
const plans: Paginated<ClipboardItem> = {
  data: [
    plan('clipboard:demoRelease1', 'Release train 1.1.7', 80, [['Collect the changes', 'COMPLETED'], ['Verify on dev', 'COMPLETED'], ['Promote', 'IN_PROGRESS'], ['Announce', 'PENDING']]),
    plan('clipboard:demoVault1', 'Vault fence', 45, [['Write the fence', 'COMPLETED'], ['Scoped tests', 'IN_PROGRESS'], ['Deploy', 'PENDING']]),
  ],
  pagination: { page: 1, pageSize: 100, totalItems: 2, totalPages: 1 },
};
const agentFile: Artifact = {
  id: 'artifact:demo0001', roomId: null, paneId: null, turnId: null, workflowId: null, kind: 'EXPORT', mimeType: 'text/markdown', storageUri: 'space-artifact://agent-files/demo/release-notes.md',
  sha256: '0'.repeat(64), byteSize: 2048, metadata: { originalFilename: 'release-notes.md' }, expiresAt: null, pinnedAt: null, deletedAt: null, createdAt: at(-60),
};
const accounts: GoogleAccount[] = [
  { id: 'g1', email: 'operator@example.invalid', displayName: 'Operator', isPrimary: true },
  { id: 'g2', email: 'work@example.invalid', displayName: null, isPrimary: false },
];
const progress: NousScorecard = { baselineDate: '2026-10-17', window: { turns: 182 }, enoughData: true, overall: 74.5, baselineOverall: 68, changePoints: 6.5, changePercent: 9.6 };
// Thumbnails and posters: SVG stand-ins, served as images.
const svg = (label: string, fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="264" height="192" viewBox="0 0 264 192"><rect width="264" height="192" fill="${fill}"/><text x="132" y="104" font-family="sans-serif" font-size="20" fill="#f4efe5" text-anchor="middle">${label}</text></svg>`;

rmSync(root, { recursive: true, force: true });
record('GET', 'auth/me', { user: { email: 'operator@example.invalid', role: 'ADMIN' }, settings: { dateTime: { timeZone: 'Asia/Bangkok' }, notifications: { quietHours: { enabled: true, start: '23:00', end: '09:00' } } } });
record('GET', 'auth/csrf', { csrfToken: 'preview-only' });
record('GET', 'auth/google/accounts', { accounts });
record('GET', 'nous', { state });
// Settings › Provider and models: the Space provider with its routes in the Gateway's order (Claude out until a known reset, OpenCode out of its
// daily allowance, no Antigravity account, the pay-per-token ones off), then single providers, one without an account.
const route = (r: NonNullable<NousProviderOption['routes']>[number]['route'], name: string, runtime: string, extra: { enabled?: boolean; available?: boolean; reason?: string; resetAt?: string } = {}) =>
  ({ route: r, name, runtime, enabled: true, available: true, reason: null, ...extra });
const claudeModels = [{ id: 'claude-opus-5-5', label: 'Claude Opus 5.5', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] }, { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', efforts: ['low', 'medium', 'high'] }];
const providers: NousProviderOption[] = [
  { id: 'space', name: 'Space (all providers)', available: true, reason: null,
    models: [{ id: 'auto', label: 'Auto: best model, Gateway order', efforts: ['low', 'medium', 'high', 'xhigh'] },
      { id: 'auto-balanced', label: 'Auto: balanced model, Gateway order', efforts: ['low', 'medium', 'high'] },
      { id: 'auto-light', label: 'Auto: light model, Gateway order', efforts: ['low', 'medium'] },
      { id: 'claude:claude-opus-5-5', label: 'Claude Opus 5.5 · Claude', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
      { id: 'codex:gpt-6-astra', label: 'GPT-6 Astra · Codex', efforts: ['low', 'medium', 'high', 'xhigh'] }],
    routes: [route('CLAUDE', 'Claude', 'Claude Code', { available: false, reason: 'out of quota (5-hour window)', resetAt: at(95) }), route('CODEX', 'Codex', 'Codex'),
      route('CLAUDE_OPENCODE', 'Claude via OpenCode', 'OpenCode', { available: false, reason: 'daily allowance reached', resetAt: at(60 * 9) }),
      route('ANTIGRAVITY', 'Antigravity', 'Gemini (native)', { available: false, reason: 'no Antigravity account in Space Gateway' })] },
  { id: 'claude', name: 'Claude (Anthropic)', available: false, reason: 'out of quota until the 5-hour reset', models: claudeModels },
  { id: 'codex', name: 'Codex (OpenAI)', available: true, reason: null, models: [{ id: 'gpt-6-astra', label: 'GPT-6 Astra', efforts: ['low', 'medium', 'high', 'xhigh'] }], atReset: { percent: 71, resetAt: at(60 * 50) } },
  { id: 'gemini', name: 'Gemini (Antigravity)', available: false, reason: 'no Antigravity account in Space Gateway', models: [] },
];
record('GET', 'nous/providers', { providers });
// hasMore: older dialogue exists (the preview answers every page alike, so one Load earlier ends it: nothing new came).
// readUpTo: the shared last-read mark (SpaceApp 6eeaacaf65), after the first answer: the yellow band covers the first exchange.
const readUpTo = messages.find((message) => message.id === 'nous_msg:demo0005')!.createdAt;
record('GET', 'nous/messages', { messages, hasMore: true, readUpTo, waiting: ['nous_msg:demo0009'], attachments });
record('PUT', 'nous/read-mark', { readUpTo });
record('GET', 'nous/decisions', { decisions });
record('GET', 'nous/overview', { overview });
// The Appointments tab and Overview's card (GET /api/appointments): formats, a strict and a flexible time, one outside the hours, notes by section.
const appointment = (id: string, minutes: number, title: string, kind: Appointment['kind'], fields: Partial<Appointment> = {}): Appointment => ({ id: `appointment:${id}`,
  ownerUserId: OWNER, title, kind, status: 'UPCOMING', startsAt: at(minutes), endsAt: null, format: null, timing: null, deadlineAt: null, timeZone: 'Asia/Bangkok',
  location: null, notes: null, sourceRef: null, remindersSent: [], createdAt: at(-600), updatedAt: at(-600), ...fields });
record('GET', 'appointments', { appointments: [
  appointment('demo0001', 95, 'Call with the accountant', 'CALL', { format: 'PHONE', timing: 'FIXED', endsAt: at(125), location: 'Phone +30 210 000 0000',
    notes: 'WHAT IT IS: Quarterly VAT review.\nWHY IT MATTERS: The filing is due on the 25th.\nWHAT YOU NEED: The Q3 invoices (artifact:demoInvoices01).' }),
  appointment('demo0002', 60 * 50, 'Interview: Expo developer', 'INTERVIEW', { format: 'LIVE_HUMAN_VIDEO', timing: 'FIXED', endsAt: at(60 * 51),
    location: 'https://teams.microsoft.com/l/meetup-join/demo Meeting ID 123 456', sourceRef: 'gmail:work@example.invalid:19a2b3c4d5',
    notes: 'WHAT IT IS: Second round with the mobile team.\nHOW TO JOIN: Teams link above, camera on.\nWHY IT MATTERS: Senior React Native role, remote.\nWHAT YOU NEED: Portfolio and the App Studio demo.' }),
  appointment('demo0003', 60 * 26, 'Acme AI screening', 'INTERVIEW', { format: 'AI_INTERVIEW', timing: 'FLEXIBLE', deadlineAt: at(60 * 70),
    location: 'https://app.acme-hiring.example/interview/demo', notes: 'WHAT IT IS: A 20-minute recorded AI interview.\nWHAT YOU NEED: A quiet room.' }),
  appointment('demo0004', 60 * 76, 'Webinar: EU AI Act for startups', 'WEBINAR', { format: 'WEBINAR', timing: 'FIXED', outOfHours: 'Outside 11:00–20:00',
    location: 'https://zoom.us/j/000000000', notes: 'WHAT IT IS: Live Q&A.' }),
], timeZone: 'Asia/Bangkok', hours: { start: '11:00', end: '20:00', timeZone: 'Asia/Bangkok' }, pane: null });
record('GET', 'nous/progress', { progress });
record('GET', 'nous/pane-board', { board });
record('GET', 'panes/englead/engineer-copilot/state', engineerProjects(['RUNNING', 'LEASED', 'WAITING_QUEUE', 'QUEUED', 'READY', 'BLOCKED', 'NEEDS_DECISION', 'DONE']));
record('GET', 'panes/engnew/engineer-copilot/state', engineerProjects([]));
record('GET', 'nous/goals', { view: goals });
// A goal's Work history (GET /api/nous/goals/:id/history): the first page, the Brief filter and a "Load earlier" page; the other goals have none yet.
const entry = (id: string, minutes: number, kind: NousGoalHistoryEntry['kind'], title: string, detail: string | null, refs: NousGoalHistoryEntry['refs'] = {}, since?: number): NousGoalHistoryEntry =>
  ({ id: `history-${id}`, at: at(minutes), ...(since !== undefined ? { since: at(since) } : {}), kind, title, detail, refs });
const historyCounts = { TURN: 9, BRIEF: 4, PANE: 2, PLAN: 3, REPORT: 5, TICKET: 1, DECISION: 1 };
const history = (path: string, entries: NousGoalHistoryEntry[], hasMore: boolean) =>
  record('GET', `nous/goals/nous_goal:demo0001/history${path}`, nousGoalHistoryPageSchema.parse({ entries, hasMore, counts: historyCounts }));
const firstPage = [
  entry('1', -30, 'TURN', 'Goal turn: asked for the Firebase app', 'Push needs a Firebase app for com.oll4.spaceapp.nous; asked the operator for it and left the rest of 0.2.0 running.'),
  entry('2', -32, 'DECISION', 'Asked you: create the Firebase app?', 'Answered: "Yes, use the oll4 Google account."', { decisionId: 'nous_decision:demo0001' }),
  entry('3', -45, 'BRIEF', 'Brief to App Studio: the dock\'s views in the app', 'Port Needs you, Done, Requests and Goals; prove each on the APK before done.', { paneId: 'pane:demo0001', roomId: 'room:demo0001', paneName: 'App Studio' }),
  entry('4', -60, 'REPORT', 'App Studio: 0.2.0 test build ready', 'APK 0.2.0 (versionCode 200) built; every view proven on the emulator.', { paneId: 'pane:demo0001', roomId: 'room:demo0001', paneName: 'App Studio' }),
  entry('5', -95, 'PLAN', 'Plan updated: Nous app 0.2.0, step 2 done', null, { planId: 'clipboard:demoNous1' }),
  entry('6', -180, 'TURN', '4 goal turns with nothing new', 'Waited on App Studio\'s build.', {}, -420),
];
history('', firstPage, true);
history('@kind=BRIEF', [firstPage[2]!, entry('7', -60 * 26, 'BRIEF', 'Brief to App Studio: push notifications', 'Decisions and needs-you as pushes; tapping one opens its view.', { paneId: 'pane:demo0001', roomId: 'room:demo0001', paneName: 'App Studio' })], false);
history(`@before=${firstPage.at(-1)!.at}`, [
  entry('8', -60 * 24, 'TICKET', 'Merge queue q-20261030-180203-8dcb on stable', 'The tunnel restart fix reached stable.'),
  entry('9', -60 * 25, 'PANE', 'Opened a Design pane for the app icon', null, { paneId: 'pane:demo0002', roomId: 'room:demo0001', paneName: 'Design' }),
], false);
for (const id of ['demo0002', 'demo0003']) record('GET', `nous/goals/nous_goal:${id}/history`, { entries: [], hasMore: false, counts: {} });
// Task runs (GET /api/tasks/runs, ADMIN only): one run in each common state.
const taskRuns: TaskRunListResponse = {
  hasMore: true, counts: { RUNNING: 1, SUCCEEDED: 18, FAILED: 2, WAITING: 1, NO_REPORT: 1, SKIPPED: 0, REMINDER: 3 },
  tasks: [{ taskId: 'task:demo0001', title: 'Morning backup check', runs: 14 }, { taskId: 'task:demo0002', title: 'Weekly invoice run', runs: 6 }, { taskId: 'task:demo0003', title: 'Renew the TLS certificates', runs: 6 }],
  runs: [
    { id: '26', taskId: 'task:demo0001', taskTitle: 'Morning backup check', roomId: 'room:demo0001', roomName: 'Ops', paneId: 'pane:demo0003', paneName: 'Monitoring', dueAt: at(-12), at: at(-12), status: 'RUNNING', typed: true, detail: 'Typed into Monitoring; waiting for its report.', reportAt: null, report: null },
    { id: '25', taskId: 'task:demo0002', taskTitle: 'Weekly invoice run', roomId: 'room:demo0001', roomName: 'Ops', paneId: 'pane:demo0004', paneName: 'Mail Copilot', dueAt: at(-60 * 20), at: at(-60 * 20), status: 'SUCCEEDED', typed: true, detail: 'Typed into Mail Copilot.', reportAt: at(-60 * 19), report: 'Six invoices sent; none bounced.' },
    { id: '24', taskId: 'task:demo0003', taskTitle: 'Renew the TLS certificates', roomId: null, roomName: null, paneId: null, paneName: null, dueAt: at(-60 * 26), at: at(-60 * 26), status: 'FAILED', typed: true, detail: 'Typed into Security Copilot.', reportAt: at(-60 * 25), report: 'The DNS challenge failed for one name; the others renewed.' },
    { id: '23', taskId: 'task:demo0001', taskTitle: 'Morning backup check', roomId: 'room:demo0001', roomName: 'Ops', paneId: 'pane:demo0003', paneName: 'Monitoring', dueAt: at(-60 * 36), at: at(-60 * 36), status: 'NO_REPORT', typed: true, detail: 'Typed into Monitoring; no report within 6 h.', reportAt: null, report: null },
  ],
};
record('GET', 'tasks/runs', taskRuns);
record('GET', 'notifications', { notifications });
// The Quotas tab: two providers with accounts in every state, and the API providers (sample data, no real accounts).
record('GET', 'admin/codex-usage-accounts', { data: [
  { id: 'cx1', label: 'work@example.invalid', planType: 'pro', fiveHourRemainingPercent: 72, fiveHourResetAt: at(150), weeklyRemainingPercent: 64, weeklyResetAt: at(60 * 70), resetCredits: 2 },
  { id: 'cx2', label: 'lab@example.invalid', planType: 'plus', fiveHourRemainingPercent: 1, fiveHourResetAt: at(52), weeklyRemainingPercent: 40, weeklyResetAt: at(60 * 90) },
] });
// Google now omits the Gemini group (6dc3e9577d): one account has none, the other reports it empty; Antigravity still has a share.
record('GET', 'admin/antigravity-usage-accounts', { data: [
  { id: 'ag1', label: 'studio@example.invalid', email: 'studio@example.invalid', status: 'CONNECTED', tier: 'Pro', gemini: null,
    claude: { fiveHourRemainingPercent: 70, fiveHourResetAt: at(130), weeklyRemainingPercent: 82, weeklyResetAt: at(60 * 60) } },
  { id: 'ag2', label: 'lab@example.invalid', email: 'lab@example.invalid', status: 'CONNECTED', tier: 'Pro', gemini: { fiveHourRemainingPercent: null, weeklyRemainingPercent: null },
    claude: { fiveHourRemainingPercent: null, weeklyRemainingPercent: 45, weeklyResetAt: at(60 * 80) } },
] });
record('GET', 'admin/claude-usage-accounts', { data: [
  { id: 'cl1', label: 'max@example.invalid', status: 'CONNECTED', plan: 'Max', fiveHourRemainingPercent: 38, fiveHourResetAt: at(200), weeklyRemainingPercent: 55, weeklyResetAt: at(60 * 40) },
  { id: 'cl2', label: 'team@example.invalid', status: 'CONNECTED', plan: 'Team', fiveHourRemainingPercent: 80, weeklyRemainingPercent: 0, weeklyResetAt: at(60 * 50) },
  { id: 'cl3', label: 'spare@example.invalid', status: 'EXPIRED' },
] });
record('GET', 'admin/api-provider-accounts', { data: [
  { id: 'ap1', label: 'OpenRouter', status: 'CONNECTED', balance: '$18.40', detail: 'Used by Space Gateway for fallback models.' },
  { id: 'ap2', label: 'DeepSeek', status: 'CONNECTED', balance: null, detail: null },
  { id: 'ap3', label: 'Mistral', status: 'UNCONFIGURED', balance: null, detail: 'Add a key in Space Gateway.' },
  // The ids stable sends for Gemini and the granted/free pools (brief asevt:RFBMj2AW8b3M): each opens its provider usage.
  { id: 'google-gemini', label: 'Google Gemini (WebSocket / API)', status: 'CONNECTED', balance: '$0.00', detail: 'Sample project · Billing: Active.' },
  { id: 'gateway-azure_openai', label: 'Azure OpenAI', status: 'CONNECTED', balance: '$150.00', detail: '$200.00 granted · about $150.00 left (75%) · until 2027-01-31.' },
  { id: 'gateway-groq', label: 'Groq', status: 'CONNECTED', balance: null, detail: 'Free tier · per-model requests and tokens per minute and day.' },
  // Providers outside Space Gateway (brief asevt:IjGDZonB7-q1): their screen shows every field the server keeps, then the not-through-the-gateway line.
  { id: 'gateway-mistral', providerId: 'mistral', label: 'Mistral', status: 'CONNECTED', balance: null, usage: '2100 tokens', detail: 'Free tier · 2.1k tokens used in 30 days · rate limited.',
    models: ['ministral-14b-latest', 'mistral-small-latest', 'codestral-latest'], sampledAt: at(-2) },
  { id: 'vercel-gateway', providerId: 'vercel-gateway', label: 'Vercel AI Gateway', status: 'EXHAUSTED', balance: '$-0.10', currency: 'USD', usage: '$5.00', limit: '$4.90',
    remainingPercent: 0, detail: 'Credits: $4.90 · Used: $5.00 · Account: sample@example.invalid (Limited tier)', sampledAt: at(-2) },
  { id: 'jev-typesafe', providerId: 'jev', label: 'Jev / TypeSafe', status: 'CONNECTED', balance: '$5.00', currency: 'USD', detail: 'Sample decision engine', models: ['jev-1.0.0'], sampledAt: at(-2) },
  { id: 'make-9526068', providerId: 'make', label: 'Make', status: 'CONNECTED', balance: null, usage: '30 credits', limit: '1,000 credits', remainingPercent: 97,
    detail: 'Free plan · Sample organization · 30 of 1,000 credits used · Resets 2026-12-04', sampledAt: at(-2) },
] });
// Copilot has one account; Kimi Code is switched off in Settings, so it has no card (only what this installation has, dev 520b8ba95c).
record('GET', 'cli/runtimes/cli:copilot/account-balance', { profiles: [{ usage: { windows: [{ id: 'limit_30d', remainingPercent: 64, resetAt: at(60 * 24 * 12) }] } }] });
record('GET', 'cli/runtimes/cli:kimi/account-balance', { error: { code: 'CLI_RUNTIME_DISABLED', message: 'Kimi Code is turned off in Settings.' } }, { status: 409 });
record('GET', 'clipboard-items', plans);
// Settings → Operations (docs/agents/server-operations.md): the stable instance, idle queue, one finished clean-disk run.
record('GET', 'admin/server-ops', { managedHere: true, queueActive: false, cleanDisk: { state: 'idle', result: 'success', startedAt: at(-180), finishedAt: at(-176) },
  deployRemotes: { state: 'idle', result: 'success', startedAt: at(-60), finishedAt: at(-59), lines: ['GitHub: up to date.', 'Gitea: up to date.'] },
  services: [{ id: 'browser-host', state: 'active' }, { id: 'pane-hosts', state: 'active' }] });
record('GET', 'admin/releases', { available: true, managedHere: true, defaultTarget: 'stable', stable: { commit: '9101d3d4d3', url: 'https://example.com' }, dev: { commit: '830946fcce', verifiedCommit: '830946fcce', url: 'https://dev.example.com' },
  pending: [], pendingCount: 3, promotion: null, hotfixes: [], devQueue: { queue: [], active: null } });
// Settings › Check for updates finds this one (Agent Files › Apps/Android).
const apk: Artifact = { ...agentFile, id: 'artifact:demoapk1', mimeType: 'application/vnd.android.package-archive', storageUri: 'space-artifact://agent-files/demo/Nous-Android-0.3.0.apk',
  sha256: 'b'.repeat(64), byteSize: 66_116_911, metadata: { originalFilename: 'Nous-Android-0.3.0.apk', folder: 'Apps/Android' }, createdAt: at(-30) };
// The Shared with you list (GET /api/nous/shared-files, a bare array as the server answers it).
const shared: NousSharedFile[] = [
  { shareId: 'share:demo4', artifactId: 'artifact:demoshr4', name: 'Phone-WireGuard.conf', folder: null, mime: 'text/plain', size: 320,
    note: 'The phone tunnel: import it, then remove this share.', sharedAt: at(-3), expiresAt: at(60 * 24) },
  { shareId: 'share:demo1', artifactId: 'artifact:demoshr1', name: 'store-banner-v3.png', folder: 'Marketing/Banners', mime: 'image/png', size: 412_000,
    note: 'Approve the new store banner before 10:00.', sharedAt: at(-20), expiresAt: at(220) },
  { shareId: 'share:demo2', artifactId: 'artifact:demoshr2', name: 'Invoice-2026-10.pdf', folder: 'Finance', mime: 'application/pdf', size: 88_000,
    note: null, sharedAt: at(-90), expiresAt: at(60 * 20) },
  { shareId: 'share:demo3', artifactId: 'artifact:demo0001', name: 'release-notes.md', folder: null, mime: 'text/markdown', size: 2048,
    note: 'What ships in 0.2.4, for a last look.', sharedAt: at(-5), expiresAt: at(45) },
];
record('GET', 'nous/shared-files', shared);
// The .conf's text for Import into WireGuard tunnel: sample keys, never a real one.
record('GET', 'artifacts/artifact:demoshr4/file', `[Interface]\nPrivateKey = ${'D'.repeat(42)}A=\nAddress = 10.66.0.2/32\nDNS = 10.66.0.1\n\n[Peer]\nPublicKey = ${'P'.repeat(42)}A=\nEndpoint = sg.example.net:51820\nAllowedIPs = 10.66.0.0/24\nPersistentKeepalive = 25\n`);
// The Requests tab (GET /api/nous/requests, NousOperatorRequest), sample rows in every status.
record('GET', 'nous/requests', { hasMore: true, counts: { DONE: 41, ANSWERED: 23, IN_PROGRESS: 2, WAITS_FOR_YOU: 3, NOT_DONE: 2, NOT_ANSWERED: 4 }, requests: [
  { messageId: 'nous_msg:demo0009', text: 'And check the Vault broker report.', createdAt: at(-4), status: 'IN_PROGRESS', planId: 'clipboard:demoPlan3', planPercent: 60 },
  { messageId: 'nous_msg:demo0006', text: 'Here is the crash from my phone and the log.', createdAt: at(-30), status: 'DONE', where: 'stable', tickets: ['q-20261030-180203-8dcb'],
    doneSummary: 'The tunnel restart while the app is in the background is fixed in 0.2.2; the fallback reconnects on its own.', planId: 'clipboard:demoPlan1', planPercent: 100 },
  { messageId: 'nous_msg:demo0012', text: 'Port the Requests search to the app and publish it.', createdAt: at(-20), status: 'NOT_DONE', answeredAt: at(-18) },
  { messageId: 'nous_msg:demo0001', text: 'What is happening in the rooms right now?', createdAt: at(-60), status: 'ANSWERED', answeredAt: at(-58) },
  { messageId: 'nous_msg:demoold1', text: 'Promote the Vault fence to stable after the tests.', createdAt: at(-60 * 20), status: 'WAITS_FOR_YOU', planId: 'clipboard:demoPlan2', planPercent: 45 },
  { messageId: 'nous_msg:demoold2', text: 'Draft the November newsletter.', createdAt: at(-60 * 26), status: 'NOT_ANSWERED' },
] });
// Startup programs and oll4.com funding (GET /api/nous/programs?page=): both pages in one answer, as the preview ignores the query and the
// screen keeps its own page. Public programmes with sample accounts, statuses, amounts and mails; no real thread or contact.
const program = (fields: Partial<NousProgram> & Pick<NousProgram, 'id' | 'page' | 'parent' | 'program' | 'status'>): NousProgram => ({
  givesMoney: null, project: null, url: null, statusReason: null, appliedAt: null, decidedAt: null, expectedReplyBy: null, validUntil: null, amount: null, commitments: null,
  account: 'founders@example.invalid', contacts: [], mails: [], nextAction: null, reapply: null, sources: ['programs file'], notes: null, whatItIs: null, howWeUse: null, benefits: [], tiers: [], tags: [],
  createdAt: at(-60 * 24 * 30), updatedAt: at(-60 * 5), ...fields,
});
const days = (n: number) => at(n * 60 * 24);
record('GET', 'nous/programs', { programs: [
  program({ id: 'nvidia-inception', page: 'startup', parent: 'NVIDIA', program: 'Inception', project: 'SpaceApp', status: 'APPROVED', url: 'https://www.nvidia.com/en-us/startups/',
    appliedAt: days(-40), decidedAt: days(-21), amount: { text: '$25,000 in cloud credits', value: 25_000, currency: 'USD' }, validUntil: days(330),
    statusReason: 'Accepted into the programme.', contacts: ['Inception team'], nextAction: 'Claim the DGX Cloud credits.', givesMoney: true,
    whatItIs: 'NVIDIA\'s programme for AI startups: cloud credits, courses and hardware discounts.', howWeUse: 'DGX Cloud credits run the model tests for SpaceApp; needs the founders account and a project per test.',
    // Benefit lines and tiers (dock c91b7c41c2): what it gave per account and month, used and left, and the tier above ours.
    benefits: [
      { what: 'DGX Cloud credits', account: 'founders@example.invalid', perMonth: { text: '$2,000', value: 2_000, currency: 'USD' }, total: { text: '$25,000', value: 25_000, currency: 'USD' },
        used: { text: '$4,250', value: 4_250, currency: 'USD' }, remaining: { text: '$20,750', value: 20_750, currency: 'USD' }, usageAt: days(-1), validUntil: days(330), status: 'ACTIVE',
        source: 'usage report', notes: null, allocations: [{ project: 'SpaceApp', percent: 70, purpose: 'model tests' }, { project: 'oll4.com', percent: 30, purpose: null }] },
      { what: 'Deep Learning Institute courses', account: null, perMonth: null, total: null, used: null, remaining: null, usageAt: null, validUntil: null, status: 'NOT_VERIFIED',
        source: null, notes: 'Two free self-paced courses a year.', allocations: [] },
    ],
    tiers: [
      { name: 'Inception member', status: 'REACHED', requires: null, gives: 'Cloud credits and courses', amount: null, source: null },
      { name: 'Inception Premier', status: 'NEXT', requires: 'A funded round or paying customers', gives: 'Go-to-market support', amount: { text: '$100,000 in credits', value: 100_000, currency: 'USD' }, source: 'programme page' },
    ],
    mails: [{ direction: 'SENT', date: days(-40), from: 'founders@example.invalid', to: ['inception@example.invalid'], subject: 'Inception application: SpaceApp', gmailAccount: 'founders@example.invalid', threadId: '18f0demo0001' },
      { direction: 'RECEIVED', date: days(-21), from: 'inception@example.invalid', to: ['founders@example.invalid'], subject: 'Welcome to NVIDIA Inception', gmailAccount: 'founders@example.invalid', threadId: '18f0demo0001' }] }),
  program({ id: 'google-cloud-startups', page: 'startup', parent: 'Google', program: 'Google for Startups Cloud Program', project: 'SpaceApp', status: 'APPLIED', givesMoney: true,
    appliedAt: days(-6), expectedReplyBy: days(8), amount: { text: 'Up to $200,000 in credits', value: null, currency: 'USD' } }),
  program({ id: 'aws-activate', page: 'startup', parent: 'Amazon', program: 'AWS Activate Founders', project: 'SpaceApp', status: 'REJECTED', decidedAt: days(-12),
    statusReason: 'Needs a company website on its own domain.', reapply: { needed: true, why: 'With the new site live', when: days(20) } }),
  program({ id: 'microsoft-founders-hub', page: 'startup', parent: 'Microsoft', program: 'Founders Hub', status: 'IN_PROGRESS', givesMoney: true, appliedAt: days(-3), expectedReplyBy: days(4),
    amount: { text: '$5,000 in Azure credits', value: 5_000, currency: 'USD' }, statusReason: 'Second step: the company details.' }),
  program({ id: 'oll4-eu-grant', page: 'startup', parent: 'European Innovation Council', program: 'EIC Accelerator', project: 'oll4.com', status: 'DRAFT', nextAction: 'Finish the short application.' }),
  program({ id: 'oll4-angel', page: 'startup', parent: 'Angel round', program: 'Pre-seed notes', project: 'oll4.com', status: 'APPROVED', givesMoney: true, decidedAt: days(-50),
    amount: { text: '€40,000', value: 40_000, currency: 'EUR' }, commitments: 'Quarterly update to the investors.' }),
  program({ id: 'oll4-greek-grant', page: 'startup', parent: 'Greek development fund', program: 'Digital transformation voucher', project: 'oll4.com', status: 'APPLIED',
    appliedAt: days(-70), expectedReplyBy: days(-10) }),
  // The Affiliate page (operator 14/11, dock NousPrograms Affiliate()): sample networks and ids; the sign-in is a Vault handle only.
  program({ id: 'demo-shop-affiliate', page: 'affiliate', parent: 'Demo Shop', program: 'Affiliate programme', project: 'oll4.com', status: 'APPROVED', appliedAt: days(-9), decidedAt: days(-4),
    whatItIs: 'A gadget shop\'s affiliate programme: commission on each sale through our links.', howWeUse: 'Product links and coupons in oll4.com posts.',
    affiliate: { network: 'Demo Network', publisherId: 'pub-1234', commission: 'Up to 8%', cookieDays: 30, trackingLink: 'https://shop.example.com/?p=pub-1234',
      couponFeed: 'Daily CSV feed', payout: 'Monthly, PayPal, from $50', signIn: 'vault_item:demoAffiliate1' } }),
  program({ id: 'demo-network-affiliate', page: 'affiliate', parent: 'Example Affiliate Network', program: 'Publisher account', project: 'oll4.com', status: 'APPROVED', decidedAt: days(-2),
    affiliate: { network: 'Example Affiliate Network', publisherId: '987654', commission: 'Per offer', cookieDays: null, trackingLink: null, couponFeed: null, payout: 'Net 30', signIn: null } }),
  program({ id: 'demo-travel-affiliate', page: 'affiliate', parent: 'Demo Travel', program: 'Partner programme', project: 'oll4.com', status: 'APPLIED', appliedAt: days(-1), expectedReplyBy: days(6),
    affiliate: { network: 'Demo Network', publisherId: null, commission: '4% per booking', cookieDays: 14, trackingLink: null, couponFeed: null, payout: null, signIn: null } }),
] });
// The linked SpaceApps' open decisions (GET /api/instance-links/decisions, Space Link v2 step 9c): one sample link and decision.
record('GET', 'instance-links/decisions', { decisions: [{ linkId: 'instance_link:demo1', label: 'Office SpaceApp', decision: {
  id: 'nous_decision:link0001', category: 'RELEASE', title: 'Promote dev to stable there', body: 'Dev on the office SpaceApp holds 2 verified changes.', options: [],
  recommendation: 'Approve: both passed live:verify:dev.', action: null, status: 'OPEN', createdAt: at(-15), refs: { fileHashes: null } } }] });
// Job applications (GET /api/nous/job-report, dock NousJobs.tsx): sample companies and roles, a funnel with every step and its notes (the
// narrow layout's proof: numbers and notes inside a 360 pt phone), and one company in process with two derived stages.
const jobMail = (id: string, kind: NousJobMail['kind'], minutes: number, subject: string, extra: Partial<NousJobMail> = {}): NousJobMail =>
  ({ id: `jobevt:${id}`, kind, at: at(minutes), subject, from: 'talent@example.invalid', threadId: null, account: 'jobs@example.invalid', ...extra });
const jobRow = (id: string, company: string, role: string, platform: string, status: string, daysAgo: number): NousJobApplicationRow =>
  ({ id: `jobapp:${id}`, company, role, platform, url: 'https://jobs.example.com/posting', status, appliedAt: status === 'SUBMITTED' || status === 'VERIFIED' ? days(-daysAgo) : null, createdAt: days(-daysAgo - 1), week: null });
const jobReport: NousJobReport = {
  generatedAt: at(-3), timeZone: 'Asia/Bangkok',
  funnel: { rows: 412, applied: 356, confirmed: 289, companies: 241, rejected: 118, invited: 27, passed: [9, 4, 1, 0], offers: 0, noReply: 96, pending: 3 },
  notSent: { FAILED: 31, NEEDS_USER: 14, QUEUED: 9, FILLING: 2 },
  platforms: [{ platform: 'Greenhouse', applied: 142, confirmed: 131, companies: 101, rejected: 52, invited: 13 }, { platform: 'Lever', applied: 88, confirmed: 70, companies: 64, rejected: 31, invited: 6 },
    { platform: 'Ashby', applied: 74, confirmed: 61, companies: 49, rejected: 22, invited: 5 }, { platform: 'Workday', applied: 52, confirmed: 27, companies: 27, rejected: 13, invited: 3 }],
  weeks: [{ week: days(-14).slice(0, 10), applied: 120, confirmed: 98, rejections: 35, invitations: 8 }, { week: days(-7).slice(0, 10), applied: 141, confirmed: 117, rejections: 47, invitations: 11 },
    { week: days(0).slice(0, 10), applied: 95, confirmed: 74, rejections: 36, invitations: 8 }],
  pending: [{ ...jobMail('p1', 'INTERVIEW', -60 * 20, 'Interview: Senior Platform Engineer', { deadline: days(2), open: true }), company: 'Northwind Analytics' },
    { ...jobMail('p2', 'TEST', -60 * 30, 'Your take-home assignment', { deadline: null, open: true }), company: 'Contoso Cloud' }],
  unmatched: [jobMail('u1', 'REJECTION', -60 * 50, 'Update on your application')],
  companies: [
    { name: 'Northwind Analytics', applicationIds: ['jobapp:j1'], stages: [jobMail('s1', 'TEST', -60 * 24 * 6, 'Online assessment'), jobMail('s2', 'INTERVIEW', -60 * 20, 'Interview: Senior Platform Engineer', { deadline: days(2), open: true })],
      rejections: [], offers: [], otherMails: [], outcome: 'IN_PROCESS' },
    { name: 'Fabrikam Robotics', applicationIds: ['jobapp:j2'], stages: [], rejections: [jobMail('r1', 'REJECTION', -60 * 24 * 2, 'Thank you for applying')], offers: [], otherMails: [], outcome: 'REJECTED' },
    { name: 'Contoso Cloud', applicationIds: ['jobapp:j3', 'jobapp:j4'], stages: [jobMail('s3', 'TEST', -60 * 30, 'Your take-home assignment', { open: true })], rejections: [], offers: [], otherMails: [], outcome: 'INVITED' },
    { name: 'Tailspin Health', applicationIds: ['jobapp:j5'], stages: [], rejections: [], offers: [], otherMails: [], outcome: 'NO_REPLY' },
  ],
  applications: [jobRow('j1', 'Northwind Analytics', 'Senior Platform Engineer', 'Greenhouse', 'VERIFIED', 9), jobRow('j2', 'Fabrikam Robotics', 'Staff Backend Engineer (Remote, EMEA)', 'Lever', 'VERIFIED', 8),
    jobRow('j3', 'Contoso Cloud', 'Site Reliability Engineer', 'Ashby', 'SUBMITTED', 6), jobRow('j4', 'Contoso Cloud', 'DevOps Engineer', 'Ashby', 'VERIFIED', 6),
    jobRow('j5', 'Tailspin Health', 'Engineering Manager, Infrastructure', 'Workday', 'VERIFIED', 4), jobRow('j6', 'Litware Payments', 'Senior Go Engineer', 'Greenhouse', 'FAILED', 2)],
};
record('GET', 'nous/job-report', { report: jobReport });
record('GET', 'job-apply/events', { events: [] });
// Crypto (GET /api/nous/crypto-report, dock NousCrypto.tsx): a sample final table, every verdict, a second check, reason groups and categories.
const method = (id: string, name: string, category: string, verdict: NousCryptoRow['verdict'], extra: Partial<NousCryptoRow> = {}): NousCryptoRow => ({
  id, method: name, category, success: '', monthly: '', capital: '', risk: 'Medium', verdict, verdictText: verdict === 'PASS' ? 'PASS (74% of 120 trades)' : verdict, sources: [],
  sourceText: '', registry: { where: 'Exchange testnet', 'test mode': 'paper', status: 'done', owner: 'crypto team' }, hours: 60, retestOf: null, retests: [], reasons: [], ...extra });
const cryptoRows: NousCryptoRow[] = [
  method('M01', 'Funding-rate arbitrage between two perpetual venues', 'Arbitrage', 'PASS', { success: '74% / 120 trades', monthly: '2.1%', capital: '$5,000', retests: ['M01-n2'],
    sources: [{ label: 'registry', path: 'nous/crypto/registry.md', line: 14 }] }),
  method('M01-n2', 'Funding-rate arbitrage, second check on fresh weeks', 'Arbitrage', 'PENDING', { retestOf: 'M01', hours: 8 }),
  method('M02', 'Grid bot on a ranging pair', 'Market making', 'FAIL', { reasons: ['Fees ate the edge'], success: '41% / 300 trades' }),
  method('M03', 'Breakout momentum on 4h candles', 'Trend', 'FAIL', { reasons: ['Fees ate the edge', 'Too few trades to judge'] }),
  method('M04', 'Cross-exchange triangular arbitrage', 'Arbitrage', 'SKIP', { reasons: ['Needs an account we do not have'], hours: null }),
  method('M05', 'On-chain whale wallet follow', 'Signals', 'INSUFFICIENT', { hours: 30 }),
  method('M06', 'Sentiment from public news headlines', 'Signals', 'RESEARCH', { hours: null }),
];
const cryptoReport: NousCryptoReport = {
  source: { path: 'nous/crypto/final-table.md', final: true, modifiedAt: at(-60 * 6), title: 'Crypto methods: final table' },
  notes: ['Pass means at least 70% profitable trades over the sample, after fees.', 'A -n2 row repeats a passed method on new weeks before any real money.'],
  rows: cryptoRows,
  verdicts: { PASS: 1, PENDING: 1, FAIL: 2, SKIP: 1, INSUFFICIENT: 1, RESEARCH: 1, OTHER: 0 },
  categories: [{ category: 'Arbitrage', total: 3, verdicts: { PASS: 1, PENDING: 1, SKIP: 1 } }, { category: 'Market making', total: 1, verdicts: { FAIL: 1 } },
    { category: 'Trend', total: 1, verdicts: { FAIL: 1 } }, { category: 'Signals', total: 2, verdicts: { INSUFFICIENT: 1, RESEARCH: 1 } }],
  reasons: [{ reason: 'Fees ate the edge', ids: ['M02', 'M03'] }, { reason: 'Too few trades to judge', ids: ['M03'] }, { reason: 'Needs an account we do not have', ids: ['M04'] }],
};
record('GET', 'nous/crypto-report', { report: cryptoReport });
// The Load tab (GET /api/nous/load; the preview ignores ?range=): sample parts, a day's series and the averages.
const load: NousLoad = {
  at: at(-1), overall: 72, target: 90, level: 'BUSY', limit: null, host: 'pve swap 3.1% (12 s old)', range: '24h',
  parts: [
    { key: 'cpu', label: 'CPU', percent: 64, detail: '16 cores, load 10.2' }, { key: 'memory', label: 'Memory', percent: 71, detail: '45 of 64 GB' },
    { key: 'load', label: 'Load', percent: 64, detail: '10.2 on 16 cores (5 min)' },
    { key: 'pressure', label: 'Pressure', percent: 6, detail: 'this VM: stalls cpu 2.4%, memory 0.3%, io 1.1% · swap 3%' },
    { key: 'tokens', label: 'Token pools', percent: 58, detail: 'Claude Max 42% left this week' }, { key: 'panes', label: 'CLI panes', percent: 80, detail: '12 of 15 working' },
  ],
  series: Array.from({ length: 24 }, (_, hour) => ({ at: at(-60 * (23 - hour)), value: 40 + Math.round(30 * Math.abs(Math.sin(hour / 4))) })),
  averages: { hour: { value: 72, previous: 65 }, today: { value: 61, previous: 55 }, week: { value: 58, previous: 52 }, month: { value: 54, previous: null },
    bestDay: { day: days(-2).slice(0, 10), value: 83 } },
};
record('GET', 'nous/load', load);
// The Resources tab (GET /api/system-health, /api/admin/cli-sessions and /api/admin/host-memory) and the Media tab's Music library (GET /api/links; the preview ignores ?page=).
const GB = 1024 ** 3;
const metric = (id: string, label: string, group: SystemHealthMetric['group'], unit: SystemHealthMetric['unit'], value: number, total: number | null, detail = ''): SystemHealthMetric =>
  ({ id, label, group, unit, value, total, detail, sampledAt: at(0) });
const service = (id: string, label: string, status: SystemHealthSnapshot['services'][number]['status'], detail: string) => ({ id, label, status, detail, checkedAt: at(0), values: [] });
record('GET', 'system-health', { sampledAt: at(0), uptimeSeconds: 86_400 * 6, coreCount: 16,
  // The API's own wording (apps/api/src/system-health-wiring.ts), which resources-text.ts rewords.
  services: [service('database', 'Database', 'healthy', 'PostgreSQL query succeeded'), service('worker', 'Temporal & worker', 'healthy', 'Temporal reachable with workflow and activity pollers'),
    service('provider', 'Active provider', 'warning', 'Claude Max · Latest provider verification')],
  requests: { windowSeconds: 300, requestCount: 1840, errorCount: 2, errorRatePercent: 0.1, p95Ms: 120, sampledAt: at(0) },
  metrics: [metric('cpu', 'CPU', 'cpu', 'PERCENT', 38, 100), metric('memory', 'Memory', 'memory', 'PERCENT', 71, 100), metric('memory-used', 'Memory used', 'memory', 'BYTES', 45 * GB, 64 * GB),
    metric('swap', 'Swap', 'swap', 'PERCENT', 3, 100), metric('swap-used', 'Swap used', 'swap', 'BYTES', 0.25 * GB, 8 * GB),
    metric('disk-root', 'Root disk', 'disk', 'PERCENT', 62, 100, '/'), metric('disk-root-free', 'Root disk free', 'disk', 'BYTES', 190 * GB, 500 * GB, '/'),
    metric('disk-app', 'Space disk', 'disk', 'PERCENT', 48, 100, '/srv/space'), metric('disk-app-free', 'Space disk free', 'disk', 'BYTES', 520 * GB, 1000 * GB, '/srv/space')] } satisfies SystemHealthSnapshot);
const proc = (pid: number, name: string, taskTitle: string | null, rssGb: number, cpuPercent: number) =>
  ({ pid, name, taskTitle, rssBytes: rssGb * GB, cpuPercent, state: 'S', isSpaceManaged: taskTitle !== null, cleanupEligible: false });
record('GET', 'admin/host-memory', { sampledAt: at(0),
  memory: { totalBytes: 64 * GB, usedBytes: 45 * GB, availableBytes: 19 * GB, usagePercent: 71, pageCacheBytes: 12 * GB, reclaimableBytes: 9 * GB },
  swap: { totalBytes: 8 * GB, usedBytes: 0.25 * GB, usagePercent: 3 }, pressure: { isUnderPressure: false, availablePercent: 29, canDropPageCache: true },
  topProcesses: [proc(4120, 'node', 'Space API', 2.4, 12), proc(5210, 'claude', 'Media view', 1.1, 4)],
  topCpuProcesses: [proc(4120, 'node', 'Space API', 2.4, 12), proc(6011, 'postgres', null, 0.8, 7)] } satisfies HostMemoryDetails);
record('GET', 'admin/cli-sessions', { summary: { running: 14, attached: 9, detached: 5, cleanupEligible: 1 }, sessions: [], sampledAt: at(0) } satisfies CliSessionStats);
const musicLink = (id: string, title: string, url: string): UserLinkListResponse['data'][number] => ({ id: `link:${id}`, title, description: '', url, openMode: 'NEW_TAB', category: 'MUSIC_LIBRARY', isQuick: false, sortOrder: 0, createdAt: at(-600), updatedAt: at(-600) });
record('GET', 'links', { data: [musicLink('demo0001', 'Deep work mix', 'https://www.youtube.com/playlist?list=PLx0sYbCqOb8TBPRdmBHs5Iftvv9TPboYG'),
  musicLink('demo0002', 'Rainy night synthwave', 'https://www.youtube.com/watch?v=4xDzrJKXOOY'), musicLink('demo0003', 'Bandcamp album', 'https://example.bandcamp.com/album/demo')],
  pagination: { page: 1, pageSize: 100, totalItems: 3, totalPages: 1 } } satisfies UserLinkListResponse);
// The Score tab (GET /api/nous/score and /score/history; dock 96fe0c6f5c): sample tiles that give and cost points, and a day's history.
const tile = (key: string, label: string, points: number, detail: string, items: Array<[string | null, string, number, string]> = []) =>
  ({ key, label, points, detail, items: items.map(([id, itemLabel, itemPoints, itemDetail]) => ({ id, label: itemLabel, points: itemPoints, detail: itemDetail })) });
record('GET', 'nous/score', {
  at: at(-4), score: -38.5, change24h: 12.5, change7d: -20,
  tiles: [
    tile('plans', 'Plans', 24, '6 plans moved a step today', [['clipboard:demo0001', 'Website relaunch', 10, 'step 4 of 6 done'], ['clipboard:demo0002', 'Tax papers', 8, 'finished']]),
    tile('goals', 'Goals', -32, '2 goals behind their pace', [['goal:demo0001', 'Ship the mobile app', -20, '3 days behind'], ['goal:demo0002', 'Weekly newsletter', -12, 'no draft yet']]),
    tile('lostTokens', 'Lost tokens', -18, 'Claude Max reset with 22% unused this week'),
    tile('browsers', 'Browsers', -4, '2 agent browsers left open for over an hour'),
    tile('marketing', 'Marketing', -9.5, 'Marketing score 41, under the target of 50 for 3 days'),
    tile('response', 'Response time', 6, 'answers in 40 s on average'),
    tile('dailyErrors', 'Errors', -5.5, '11 failed tool calls today'),
    tile('corrections', 'Corrections', 0, 'no correction from you today'),
  ],
  breakdown: [],
});
record('GET', 'nous/score/history', { range: '24h', points: Array.from({ length: 24 }, (_, hour) => ({ at: at(-60 * (23 - hour)), value: Math.round(-60 + hour * 1.6 + 12 * Math.sin(hour / 3)) })) });
// The Marketing tab (GET /api/nous/marketing-report; dock 43711d39df): sample posts on three platforms and the stats sources.
const numbers = (views: number | null, replies: number, likes: number, clicks = 0) => ({ views, replies, messages: 0, likes, clicks, followers: 0 });
const post = (number: number, channel: string, status: string, title: string, score: number | null, minutes: number, nums: ReturnType<typeof numbers>, failure: string | null = null) => ({
  number, id: `mkpost:demo${number}`, channel, status, title, target: channel === 'REDDIT' ? 'r/selfhosted' : null, url: status === 'PUBLISHED' ? `https://example.com/post/${number}` : null,
  at: at(minutes), measuredAt: score === null ? null : at(minutes + 120), score, failure, raw: nums.views === null ? {} : { impressions: nums.views, reactions: nums.likes }, ...nums,
});
record('GET', 'nous/marketing-report', { report: {
  generatedAt: at(-3), score: 41, postsScore: 46, outcomesScore: 33, trend7: -4, trend30: 9, daysWithoutResult: 2,
  totals: { ...numbers(5240, 31, 188, 64), posts: 9, published: 7, failed: 1, measured: 6, zeroReach: 1 },
  platforms: [
    { channel: 'LINKEDIN', posts: 4, published: 4, failed: 0, measured: 4, visits: 52, score: 58, ...numbers(3120, 12, 140, 41) },
    { channel: 'REDDIT', posts: 3, published: 2, failed: 1, measured: 1, visits: 18, score: 27, ...numbers(1900, 19, 44, 23) },
    { channel: 'X', posts: 2, published: 1, failed: 0, measured: 1, visits: null, score: 12, ...numbers(220, 0, 4, 0) },
  ],
  posts: [
    post(9, 'LINKEDIN', 'APPROVED', 'Self-hosting your AI agents: what we learned in a month', null, -30, numbers(null, 0, 0)),
    post(8, 'REDDIT', 'PUBLISHED', 'Show r/selfhosted: one box for your coding agents', 31, -60 * 20, numbers(1900, 19, 44, 23)),
    post(7, 'LINKEDIN', 'PUBLISHED', 'Why we run every agent in its own pane', 64, -60 * 30, numbers(1480, 6, 71, 22)),
    post(6, 'X', 'PUBLISHED', 'A week of agents in numbers', 12, -60 * 50, numbers(220, 0, 4)),
    post(5, 'REDDIT', 'FAILED', 'Agents that ask before they spend', 0, -60 * 70, numbers(null, 0, 0), 'The subreddit removed the post (rule 3: no self-promotion).'),
  ],
  sources: [
    { id: 'ga4', label: 'Google Analytics', connected: true, detail: 'Sessions of the last 30 days by referrer.', values: { sessions: 412 }, day: days(-1).slice(0, 10) },
    { id: 'github', label: 'GitHub', connected: true, detail: 'Stars and referrers of the repository.', values: { stars: 41 }, day: days(-1).slice(0, 10) },
    { id: 'npm', label: 'npm', connected: false, detail: 'Needs the package name in Settings › Marketing.', values: {}, day: null },
  ],
  // SpaceApp dca91521d1 / 68ef830cf6: visit to active install, and its install steps per launcher --ref code (sample counts).
  funnel: [['Site views', 1240], ['Install interest', 96], ['Launcher started', 31], ['Install completed', 24], ['First CLI pane', 17], ['Active a second day', 9]]
    .map(([step, count]) => ({ step, count })),
  funnelByRef: [
    { ref: 'reddit', started: 9, completed: 7, firstCli: 5, activeSecondDay: 3 }, { ref: 'linkedin', started: 6, completed: 5, firstCli: 4, activeSecondDay: 2 },
    { ref: 'hn', started: 4, completed: 3, firstCli: 2, activeSecondDay: 1 }, { ref: 'none', started: 12, completed: 9, firstCli: 6, activeSecondDay: 3 },
  ],
} });
// The Files tab's Agent Files (operator nous_msg:0093b06f): a video, a PDF, an image and notes in folders.
const file = (id: string, name: string, mimeType: string, byteSize: number, folder: string | null, minutes: number): Artifact => ({ ...agentFile, id: `artifact:${id}`, mimeType,
  storageUri: `space-artifact://agent-files/demo/${name}`, byteSize, metadata: { originalFilename: name, ...(folder ? { folder } : {}) }, createdAt: at(minutes) });
const files = [
  file('demovid1', 'site-walkthrough.mp4', 'video/mp4', 148_200_000, 'Videos', -12),
  file('demoimg1', 'store-banner-v3.png', 'image/png', 412_000, 'Marketing/Banners', -25),
  apk,
  file('demopdf1', 'Invoice-2026-10.pdf', 'application/pdf', 88_000, 'Finance', -200),
  agentFile,
];
record('GET', 'artifacts', { data: files, pagination: { page: 1, pageSize: 100, totalItems: files.length, totalPages: 1 } });
record('GET', 'artifacts/artifact:demoimg1/preview', svg('store-banner-v3', '#3b5b4a'), { headers: { 'content-type': 'image/svg+xml' } });
record('GET', 'artifacts/artifact:demo0001/file', '# Nous 0.2.38\n\n- **Upload** any file to Agent Files from the Files tab.\n- Preview videos, photos, PDFs and notes full screen.\n');
// The upload sheet's rooms (GET /api/rooms: every room; the app keeps the open workspaces).
const room = (id: string, name: string, kind = 'WORKSPACE') => ({ id: `room:${id}`, name, kind, archivedAt: null });
record('GET', 'rooms', { data: [room('demo1', 'Space'), room('demo2', 'Marketing'), room('demo3', 'Agent Proof', 'AGENT_PROOF')], pagination: { page: 1, pageSize: 100, totalItems: 3, totalPages: 1 } });
record('GET', 'nous/attachments/nous_file:demoimg1', svg('Screenshot', '#2b3a4a'), { headers: { 'content-type': 'image/svg+xml' } });
record('GET', 'nous/attachments/nous_file:demovid1', svg('Recording', '#3a2b4a'), { headers: { 'content-type': 'image/svg+xml' } });
// The text file's preview (sample lines, no real log).
record('GET', 'nous/attachments/nous_file:demodoc1', ['2026-10-30 21:58:02 I/WireGuard: tunnel up (wg0)', '2026-10-30 22:03:41 W/WireGuard: handshake timed out, retrying',
  '2026-10-30 22:03:44 E/NousApp: request /api/nous/messages failed: socket closed', '2026-10-30 22:04:10 I/WireGuard: tunnel up (wg0)'].join('\n'), { headers: { 'content-type': 'text/plain' } });
// Signing (plan clipboard:2qSLIT_csvPm step 4; contract on stable 41810db18e, @space/contracts/signatures): two sample requests in PDF
// points from the bottom left, the saved phone. Sample names only, no real contract.
const sigreq = (id: string, title: string, filename: string, placements: unknown[], fields: unknown[], minutes: number) => ({
  id, ownerUserId: 'user:operator', artifactId: `artifact:${id.slice(7)}`, title, note: null, placements, fields, roomId: 'room:demo0001', paneId: 'pane:demo0001',
  status: 'PENDING', signedArtifactId: null, signedAt: null, createdAt: at(minutes), updatedAt: at(minutes), document: { filename, folder: 'Documents/Lease' },
});
record('GET', 'signature-requests', { requests: [
  sigreq('sigreq:demo1', 'Lease renewal, office 2B', 'lease-renewal-2027.pdf', [{ page: 1, x: 60, y: 140, width: 180 }, { page: 3, x: 330, y: 90, width: 150 }],
    [{ page: 3, x: 60, y: 96, kind: 'PHONE', label: 'Phone', size: 11 }, { page: 3, x: 60, y: 70, kind: 'DATE', label: 'Date', size: 11 }], -35),
  sigreq('sigreq:demo2', 'Bank form: change of address', 'address-change.pdf', [{ page: 1, x: 320, y: 120, width: 200 }], [], -180),
] });
// Saved signatures (GET /api/signatures, contract a3d5a0b497): two samples, the first the default; each image is a sample stroke.
const ink = (color: string, d: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200" viewBox="0 0 600 200"><path d="${d}" stroke="${color}" stroke-width="6" fill="none" stroke-linecap="round"/></svg>`;
const savedSig = (id: string, label: string, isDefault: boolean, days: number) => ({ id, label, width: 600, height: 200, isDefault, artifactId: `artifact:${id}`, createdAt: at(-60 * 24 * days), updatedAt: at(-60 * 24 * days) });
// Space Link's status (the phone route): this SpaceApp answers to a superior Nous, the header's "Under Nous" mark (nuHo1D4ia1UA).
record('GET', 'instance-links/status', { remote: [], lease: null, takenBackAt: null, managing: [],
  superior: { deviceId: 'appdev:demo1', label: 'SpaceApp Athens', host: 'athens.example.com', since: at(-180), scopes: ['read', 'act', 'manage', 'nous'] } });
record('GET', 'signatures', { signatures: [savedSig('sigdemo1', 'Full signature', true, 9), savedSig('sigdemo2', 'Initials', false, 2)] });
record('GET', 'signature/details', { details: { phone: '+30 210 000 0000' } });
record('GET', 'signatures/sigdemo1/image', ink('#0d1b4c', 'M30 140 C60 40 90 40 100 120 S140 170 170 90 S220 60 240 130 L280 80 C300 50 330 160 360 110 S430 70 470 120 L570 100'), { headers: { 'content-type': 'image/svg+xml' } });
record('GET', 'signatures/sigdemo2/image', ink('#1a3a8c', 'M120 150 L170 50 L220 150 M150 110 L195 110 M300 60 C380 40 400 160 320 150 C280 140 300 100 340 100'), { headers: { 'content-type': 'image/svg+xml' } });
// Quotas › Token usage (GET /api/nous/token-usage?period=; dock c14a6a8dfa, categories since 84c81a44c1): sample figures, today in the owner's zone (the query is not recorded).
const use = (requests: number, inputTokens: number, cachedInputTokens: number, outputTokens: number, costUsd: number) => ({ requests, inputTokens, cachedInputTokens, cacheCreationTokens: Math.round(inputTokens * 0.04), outputTokens, costUsd });
record('GET', 'nous/token-usage', {
  period: 'day', timeZone: 'Asia/Bangkok', since: at(-600), until: at(-1), previousSince: at(-2040), previousUntil: at(-1441),
  totals: use(1284, 48_600_000, 41_200_000, 612_000, 38.4), previousTotals: use(1102, 39_900_000, 33_100_000, 540_000, 31.9),
  processes: [
    { key: 'nous:INBOX', label: 'Nous · inbox turns', kind: 'nous', detail: null, ...use(412, 17_300_000, 15_100_000, 182_000, 13.1) },
    { key: 'mode:APP_STUDIO', label: 'App Studio', kind: 'copilot', detail: '2 panes', ...use(286, 12_800_000, 11_000_000, 151_000, 9.8) },
    { key: 'mode:FREELANCE_COPILOT', label: 'Freelance Copilot', kind: 'copilot', detail: '1 pane', ...use(198, 7_900_000, 6_400_000, 98_000, 6.2) },
    { key: 'mode:TERMINAL', label: 'CLI panes', kind: 'pane', detail: '3 panes', ...use(104, 5_100_000, 4_300_000, 77_000, 4.1) },
    { key: 'nous:HEARTBEAT', label: 'Nous · away rounds', kind: 'nous', detail: null, ...use(223, 2_900_000, 2_400_000, 63_000, 3.2) },
    { key: 'mode:CLOSED', label: 'Closed or removed panes', kind: 'pane', detail: '1 closed pane', ...use(40, 1_800_000, 1_400_000, 29_000, 1.4) },
    { key: '', label: '(no project tag)', kind: 'other', detail: null, ...use(21, 800_000, 600_000, 12_000, 0.6) },
  ],
  providers: [{ key: 'anthropic', ...use(702, 30_100_000, 26_200_000, 371_000, 24.6) }, { key: 'openai', ...use(431, 14_200_000, 11_900_000, 198_000, 10.9) }, { key: 'google', ...use(151, 4_300_000, 3_100_000, 43_000, 2.9) }],
  days: [{ day: '2026-11-05', providers: { anthropic: 30_471_000, openai: 14_398_000, google: 4_343_000 } }],
  risers: [
    { key: 'mode:APP_STUDIO', label: 'App Studio', kind: 'copilot', tokens: 12_951_000, before: 7_400_000 },
    { key: 'nous:INBOX', label: 'Nous · inbox turns', kind: 'nous', tokens: 17_482_000, before: 15_900_000 },
  ],
});
// «Εισερχόμενα» (GET /api/inbox): two Θέματα waiting on the operator, so `?state=peek` shows the floating window with a card and "1 more".
const ask = (thread: string, minutes: number, title: string, body: string, priority: InboxPriority, options: string[]): InboxEvent =>
  ({ id: `inbox_evt:${thread}`, threadId: `inbox_thread:${thread}`, at: at(minutes), type: 'ASK', actor: 'nous', title, body, priority, ref: `nous_decision:${thread}`,
    ask: { open: true, forOperator: true, kind: 'APPROVAL', options, recommended: options[0] } });
const thread = (event: InboxEvent, title: string, originLabel: string): InboxThreadView => {
  const { openRequest, news, ...state } = inboxThreadState([event], title);
  return { id: event.threadId, ownerUserId: OWNER, key: event.ref!, title, origin: 'NOUS', originLabel, progress: null, refs: {}, createdAt: event.at, lastEventAt: event.at, ...state, openRequest, news: news ?? undefined };
};
const inboxThreads = [
  thread(ask('demoapk1', -3, 'Release the next Nous app APK?', 'The build passed on hz; Agent Files › Apps/Android gets it.', 'URGENT', ['Release', 'Wait']), 'Nous app build', 'App Studio'),
  thread(ask('demomail1', -12, 'Send the reply to the support mail?', 'The draft is in the Mail pane.', 'ATTENTION', ['Send', 'Not now']), 'Support mailbox', 'Mail Copilot'),
];
// The Archive (SpaceApp f426883907): closed Θέματα of any kind, a read update among them; the cursor brings «Load earlier» (`/inbox?state=archive`).
const closed = (id: string, minutes: number, type: InboxEvent['type'], title: string, body: string, originLabel: string): InboxThreadView => ({
  ...thread({ id: `inbox_evt:${id}`, threadId: `inbox_thread:${id}`, at: at(minutes), type, actor: 'nous', title, body, priority: 'INFO', ref: `nous_update:${id}` }, title, originLabel),
  closedAt: at(minutes + 5), unseen: false, waitingFor: 'NOBODY' });
const archived = [
  closed('demoupd1', -40, 'UPDATE', 'Space 0.9.12 is on stable', 'Deployed and verified live.', 'Nous'),
  closed('demoreq1', -180, 'REPORT', 'Tax papers sorted', 'The 2025 folder is in Agent Files › Taxes.', 'Plans'),
];
// The Done and Updates tabs (SpaceApp bfdef4de91): an unseen report with its where and ticket, an update; the counters are the server's rule.
const news = (id: string, minutes: number, type: InboxEvent['type'], title: string, body: string, originLabel: string, priority: InboxPriority = 'ATTENTION'): InboxThreadView =>
  thread({ id: `inbox_evt:${id}`, threadId: `inbox_thread:${id}`, at: at(minutes), type, actor: 'nous', title, body, priority, ref: `nous_update:${id}` }, title, originLabel);
const unread = [
  { ...news('demodone1', -25, 'REPORT', 'Inbox tabs in the Nous app', 'Four tabs and the Archive.', 'Nous'), report: 'Four tabs and the Archive, as on the web.\nChecked: tsc and the checks pass.', refs: { where: 'dev' as const, ticketIds: ['q-20261127-102228-6277'] } },
  news('demoupd2', -8, 'UPDATE', 'Backups ran', 'All three hosts backed up.', 'Monitoring Copilot'),
  news('demoinfo1', -30, 'ALERT', 'Disk at 71% on hz', 'Below the warning line.', 'System', 'INFO'),
];
// A request's Thread (`/inbox?thread=inbox_thread:demofu1`): rows whose body opens with their title show it once (contracts inboxRowTitle).
const fu = (n: number, minutes: number, type: InboxEvent['type'], actor: string, title: string, body: string): InboxEvent =>
  ({ id: `inbox_evt:demofu1-${n}`, threadId: 'inbox_thread:demofu1', at: at(minutes), type, actor, title, body, priority: 'INFO', ref: 'nous_msg:demofu1' });
const fuEvents = [
  fu(1, -50, 'REQUEST', 'You', 'Add a weekly summary card to the Inbox', 'Add a weekly summary card to the Inbox\nIt lists the week\'s done requests.'),
  fu(2, -48, 'ANSWER', 'Nous', 'Got it, working on it.', 'Got it, working on it. My answer follows shortly.'),
  fu(3, -20, 'PROGRESS', 'Nous', 'Card built', 'The card is live on dev; checks pass.'),
];
const fuThread: InboxThreadView = { ...thread(fuEvents[2]!, 'Add a weekly summary card to the Inbox', 'You'), origin: 'OPERATOR', ...inboxThreadState(fuEvents, 'Add a weekly summary card to the Inbox'), news: undefined, createdAt: at(-50) };
unread.push(fuThread);
record('GET', 'inbox/threads/inbox_thread:demofu1', { thread: fuThread, events: fuEvents });
const openThreads = [...inboxThreads, ...unread];
const tabCounts = { needs: 0, done: 0, updates: 0, requests: 0 };
for (const one of openThreads) if (inboxThreadCounts(one) || inboxTabOf(one) === 'REQUESTS') tabCounts[inboxTabOf(one).toLowerCase() as keyof typeof tabCounts] += 1;
record('GET', 'inbox', { ...inboxBadge(openThreads), threads: [...openThreads, ...archived], cursor: 'demo-cursor', summary: { operator: inboxThreads.length, unseen: unread.length, working: 0, tabs: tabCounts } });
console.log(`preview-api: ${messages.length} messages, ${decisions.length} decisions, ${overview.plans.length} plans, ${notifications.length} needs-you, ${goals.goals.length} goals`);
