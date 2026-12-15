import { needsYouPlace } from '@space/contracts/needs-you-place';
import { NEEDS_YOU_DONE_ANSWERS, NEEDS_YOU_GO_NOW, needsYou, needsYouAsk, needsYouAskRisk, type NotificationAnswerInput } from '@space/contracts/notifications';
import { withoutAccountFacts } from '@space/contracts/nous';
import type { InboxActInput, InboxThread, InboxThreadView } from '@space/contracts/inbox';
import type { NousDecision, NousDecisionAnswer, NousMessage, SpaceNotification } from './nous-types';

/** What a notification carries back to the app. */
export type NotifyData = { kind: 'answer' } | { kind: 'decision'; decisionId: string } | { kind: 'card'; cardId: string; paneId: string | null; options?: string[]; option?: string; updates?: true; sign?: string }
  /** A newer Nous release: the tap opens Settings, where Update to X.Y.Z installs it. */
  | { kind: 'update'; version: string }
  /** «Εισερχόμενα» v2 §7: one post per Θέμα; `askId` (its open ask's ref) when the shade may answer it, with a card's options as above. */
  | { kind: 'thread'; threadId: string; askId?: string; options?: string[]; option?: string }
  /** SpaceApp's own push (FCM data-only), shown by Expo when the app's check posted nothing for it. */
  | { kind?: undefined; notificationId: string }
  /** SpaceApp's appointment reminder (operator 17/11, nous_msg:e58363a2): Expo shows it on the «Ραντεβού» channel; a tap or Join opens `joinUrl`. */
  | { kind: 'APPOINTMENT_REMINDER'; notificationId?: string; joinUrl?: string };
/** `risky`: a decision a paired phone signs (SIGNED_DECISIONS); its notification gets Approve (opens the app) and Decline, no words.
 * `decision`: a Θέμα's post whose open ask is a decision, so it gets a decision's buttons. */
export interface Post { title: string; body: string; data: NotifyData; actions?: CardActions; risky?: true; decision?: true }
/** A needs-you card's buttons: the answer one tap sends (Done, all good or the recommended), There is a problem with words, Answer with words. */
export interface CardActions { option: string | null; problem: boolean; reply: boolean }
/** Ids already notified (or already there on the first look), so nothing is posted twice; `threads`: `<id>@<lastEventAt>` of the Θέματα that rang. */
export interface Seen { version: 1; answers: string[]; decisions: string[]; cards: string[]; threads?: string[] }

export const DECISION_CATEGORY = 'nous-decision';
export const RISKY_DECISION_CATEGORY = 'nous-decision-risky';
/** Decision categories whose every answer a paired phone signs behind a fingerprint (§4). */
export const SIGNED_DECISIONS: ReadonlySet<string> = new Set(['RELEASE', 'DESTRUCTIVE', 'EXTERNAL']);
/** The decisions an inbox act reaches that a paired phone signs, as SpaceApp's inboxActSignature (dev mobile/checks.ts); more than one is 409 INBOX_SIGN_ONE. */
export const actDecisions = <D extends Pick<NousDecision, 'id' | 'category'>>(refs: string[], decisions: D[]): D[] =>
  decisions.filter((decision) => refs.includes(decision.id) && SIGNED_DECISIONS.has(decision.category));
export const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT';
export const ACTION_APPROVE = 'approve';
export const ACTION_DECLINE = 'decline';
export const ACTION_REPLY = 'reply';
export const ACTION_OPTION = 'needs-option';
export const ACTION_PROBLEM = 'needs-problem';
export const APPOINTMENT_CHANNEL = 'appointments';
export const APPOINTMENT_CATEGORY = 'appointment';
export const ACTION_JOIN = 'appointment-join';
/** The appointment's link a tap or Join opens; only http(s), as SpaceApp sends it. */
export const appointmentUrl = (data: NotifyData | undefined, action: string): string | null =>
  data?.kind === 'APPOINTMENT_REMINDER' && (action === DEFAULT_ACTION || action === ACTION_JOIN) && typeof data.joinUrl === 'string' && /^https?:\/\//i.test(data.joinUrl) ? data.joinUrl : null;
const [DONE_OK, PROBLEM] = NEEDS_YOU_DONE_ANSWERS;
const PER_KIND = 3;
const SEEN_MAX = 500;

// Account facts (sign-ins, Google accounts, Vault logins) never reach the lock screen either (dock 71805a8c56).
const plain = (text: string, limit = 200) => {
  const flat = withoutAccountFacts(text).replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>|]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
};
const capped = (ids: string[]) => ids.slice(-SEEN_MAX);

/** Spec v2 §7, as SpaceApp's inboxThreadAlerts: a Θέμα rings while it waits on the operator, or is new, at ATTENTION or more; INFO never. */
export const threadAlerts = (thread: Pick<InboxThread, 'closedAt' | 'priority' | 'waitingFor' | 'unseen'>) =>
  !thread.closedAt && thread.priority !== 'INFO' && (thread.waitingFor === 'OPERATOR' || thread.unseen);
/** §7 quiet hours 23:00-09:00: only URGENT rings; the rest enters the flow silently (SpaceApp's 09:00 summary tells of them). */
// shortcut: the phone's own clock, not the operator's BKK working zone; right while the phone is in Bangkok, read the zone from Space if he travels.
export const quietAt = (now: Date) => now.getHours() >= 23 || now.getHours() < 9;
const threadKey = (thread: InboxThread) => `${thread.id}@${thread.lastEventAt}`;

/** A Θέμα's post; the shade answers only its open decision or a needs-you card that cardActions allows (no risky ask: MASVS AUTH-3). */
function threadPost(thread: InboxThreadView, input: { decisions: NousDecision[]; cards: SpaceNotification[] }): Post {
  const ask = thread.openAsks.find((event) => event.ask?.forOperator)?.ref;
  const decision = ask ? input.decisions.find((item) => item.id === ask) : undefined;
  const card = ask && !decision ? input.cards.find((item) => item.id === ask) : undefined;
  const actions = card ? cardActions(card) : null;
  return {
    title: thread.title, body: plain(thread.now),
    data: { kind: 'thread', threadId: thread.id, ...(decision || actions ? { askId: ask } : {}), ...(actions ? { options: needsYouAsk(card!).options ?? [], ...(actions.option ? { option: actions.option } : {}) } : {}) },
    ...(decision ? { decision: true as const, ...(SIGNED_DECISIONS.has(decision.category) ? { risky: true as const } : {}) } : {}), ...(actions ? { actions } : {}),
  };
}

/**
 * New answers, open decisions and unread cards since the last look; the first look only records what is there. With `threads` (a SpaceApp with
 * the «Εισερχόμενα», §7) decisions and cards ring as their Θέμα instead: one post per Θέμα, again when a new event reaches it while it rings.
 */
export function newPosts(seen: Seen | null, input: { messages: NousMessage[]; decisions: NousDecision[]; cards: SpaceNotification[]; threads?: InboxThreadView[] },
  now = new Date()): { posts: Post[]; seen: Seen } {
  const answers = input.messages.filter((message) => message.kind === 'ANSWER');
  const decisions = input.decisions.filter((decision) => decision.status === 'OPEN' && !(decision as { runsWhen?: string | null }).runsWhen);
  const cards = input.cards.filter((card) => !card.readAt);
  const ringing = input.threads?.filter(threadAlerts);
  if (!seen) return { posts: [], seen: { version: 1, answers: capped(answers.map((m) => m.id)), decisions: capped(decisions.map((d) => d.id)), cards: capped(cards.map((c) => c.id)), ...(ringing ? { threads: capped(ringing.map(threadKey)) } : {}) } };
  const fresh = <T extends { id: string }>(items: T[], known: string[]) => { const set = new Set(known); return items.filter((item) => !set.has(item.id)); };
  const newAnswers = fresh(answers, seen.answers);
  const newDecisions = fresh(decisions, seen.decisions);
  const newCards = fresh(cards, seen.cards);
  // The first look with a Θέμα list (just updated to a SpaceApp with it) only records them, as any first look.
  const known = seen.threads ? new Set(seen.threads) : null;
  const newThreads = ringing && known ? ringing.filter((thread) => !known.has(threadKey(thread))) : [];
  const threads = ringing ? { threads: capped(known ? [...seen.threads!, ...newThreads.map(threadKey)] : ringing.map(threadKey)) } : seen.threads ? { threads: seen.threads } : {};
  const posts: Post[] = ringing ? newThreads.filter((thread) => !quietAt(now) || thread.priority === 'URGENT').slice(0, PER_KIND * 2).map((thread) => threadPost(thread, input)) : [
    ...newDecisions.slice(-PER_KIND).map((decision) => ({ title: `Decision: ${decision.title}`, body: plain(decision.recommendation ? `Nous recommends: ${decision.recommendation}` : decision.body), data: { kind: 'decision' as const, decisionId: decision.id }, ...(SIGNED_DECISIONS.has(decision.category) ? { risky: true as const } : {}) })),
    ...newCards.slice(-PER_KIND).map((card) => {
      const actions = cardActions(card);
      return { title: card.title, body: plain(card.body), data: { kind: 'card' as const, cardId: card.id, paneId: card.paneId, ...(card.link?.target === 'updates' ? { updates: true as const } : {}), ...(/^sign:./.test(card.link?.target ?? '') ? { sign: card.link!.target!.slice(5) } : {}), ...(actions ? { options: needsYouAsk(card).options ?? [], ...(actions.option ? { option: actions.option } : {}) } : {}) }, ...(actions ? { actions } : {}) };
    }),
  ];
  posts.push(...newAnswers.slice(-PER_KIND).map((answer) => ({ title: 'Nous', body: plain(answer.content), data: { kind: 'answer' as const } })));
  return { posts, seen: { version: 1, answers: capped([...seen.answers, ...newAnswers.map((m) => m.id)]), decisions: capped([...seen.decisions, ...newDecisions.map((d) => d.id)]), cards: capped([...seen.cards, ...newCards.map((c) => c.id)]), ...threads } };
}

/**
 * A needs-you card's buttons by where the work is (design §3.6): off Space "Done, all good" / "There is a problem" (with his words); here the
 * recommended answer and Answer; in a pane, an approval or any other card none: the tap opens it.
 * A risky ask has none anywhere: the app signs its answer behind a fingerprint (askSig), the shade neither signs nor passes the lock (MASVS AUTH-3).
 */
export function cardActions(card: SpaceNotification): CardActions | null {
  if (!needsYou(card) || needsYouAskRisk(card) !== 'NONE') return null;
  const place = needsYouPlace(card);
  if (place === 'OFF_SPACE') return { option: DONE_OK, problem: true, reply: false };
  const ask = needsYouAsk(card);
  if (place !== 'HERE' || ask.answer.kind === 'COPILOT_DECISION') return null;
  const safe = ask.recommended && ask.recommended !== NEEDS_YOU_GO_NOW;
  return { option: safe ? ask.recommended! : null, problem: false, reply: true };
}

/** The shade id of a card's or decision's post, so each shows at most once (plan clipboard:aE7U1J_gU9OV step 5: one push per card); `space` keeps a paired SpaceApp's apart. */
export const postId = (space: string, data: NotifyData) =>
  data.kind === 'decision' ? `${space}|decision:${data.decisionId}` : data.kind === 'card' ? `${space}|card:${data.cardId}` : data.kind === 'thread' ? `${space}|thread:${data.threadId}` : undefined;

/**
 * Step 5, answered anywhere closes it everywhere: the shown posts of `space` whose decision was answered or whose card no longer waits.
 * `card(id)` reads a card the open list lacks (it holds only Nous's 100 newest unread ones); a card it cannot read stays shown.
 */
export async function closedPosts(shown: Array<{ identifier: string; data: NotifyData | undefined }>, space: string, input: { decisions: NousDecision[]; cards: SpaceNotification[]; threads?: InboxThreadView[] },
  card: (id: string) => Promise<SpaceNotification | null>, thread: (id: string) => Promise<InboxThread | null> = async () => null): Promise<string[]> {
  const open = new Set(input.cards.map((item) => item.id));
  const closed: string[] = [];
  for (const { identifier, data } of shown) {
    if (!identifier.startsWith(`${space}|`) || !data) continue;
    if (data.kind === 'decision' && input.decisions.some((item) => item.id === data.decisionId && item.status !== 'OPEN')) closed.push(identifier);
    if (data.kind === 'card' && !open.has(data.cardId)) {
      const now = await card(data.cardId);
      if (now && now.status !== 'OPEN' && now.status !== 'READ') closed.push(identifier);
    }
    // §7: a Θέμα that stopped waiting for him, was seen, said OK or closed no longer rings (the page lacks the older closed ones: read it).
    if (data.kind === 'thread') {
      const now = input.threads?.find((item) => item.id === data.threadId) ?? await thread(data.threadId);
      if (now && !threadAlerts(now)) closed.push(identifier);
    }
  }
  return closed;
}

export function readSeen(text: string | null): Seen | null {
  try { const value = text ? JSON.parse(text) as Seen : null; return value?.version === 1 && Array.isArray(value.answers) && Array.isArray(value.decisions) && Array.isArray(value.cards) ? value : null; } catch { return null; }
}

/** A notification's data. The background task gets Expo's raw response, where a local notification's data is still the JSON string `dataString`
 * (the listener's is parsed): without this every Decline, Reply and needs-you answer from the shade did nothing. */
export const notificationData = (content: { data?: unknown; dataString?: unknown }) =>
  (content.data ?? (typeof content.dataString === 'string' ? JSON.parse(content.dataString) : undefined)) as NotifyData | undefined;

export interface ActionDeps {
  answerDecision(decisionId: string, input: NousDecisionAnswer): Promise<unknown>;
  markRead(notificationId: string): Promise<unknown>;
  answerNotification(notificationId: string, input: NotificationAnswerInput): Promise<unknown>;
  /** A Θέμα's verb (POST /api/inbox/threads/:id/act). */
  act(threadId: string, input: InboxActInput): Promise<unknown>;
}

/** As the card's own buttons (needs.tsx pick): an answer the ask lists goes as its option, else as his words. */
const pick = (options: string[], option: string, words?: string) => (options.includes(option) ? { option, ...(words ? { text: words } : {}) } : { text: words ? `${option}: ${words}` : option });
export type ActionResult = { kind: 'done'; message: string } | { kind: 'open'; route: string; approveDecisionId?: string } | { kind: 'url'; url: string } | { kind: 'ignored' };

/**
 * A tap on a notification or one of its buttons. Decline and Reply answer from the shade; Approve only opens the app, where the
 * biometric lock (or, with the lock off, a fresh authentication) comes before the approval: never from the lock screen.
 */
export async function handleAction(input: { actionIdentifier: string; userText?: string; data: NotifyData | undefined }, deps: ActionDeps): Promise<ActionResult> {
  const data = input.data;
  if (!data) return { kind: 'ignored' };
  if (data.kind === undefined) {
    if (input.actionIdentifier !== DEFAULT_ACTION || typeof data.notificationId !== 'string') return { kind: 'ignored' };
    await deps.markRead(data.notificationId).catch(() => undefined);
    return { kind: 'open', route: '/inbox' };
  }
  if (data.kind === 'APPOINTMENT_REMINDER') {
    if (data.notificationId) await deps.markRead(data.notificationId).catch(() => undefined);
    const url = appointmentUrl(data, input.actionIdentifier);
    return url ? { kind: 'url', url } : { kind: 'open', route: '/inbox' };
  }
  if (data.kind === 'thread') {
    // §7: the shade answers through the Θέμα's act; a tap and Approve opens the Θέμα, where the lock comes first.
    const words = input.userText?.trim().slice(0, 1_900);
    const options = data.options ?? [];
    const act: InboxActInput | null = !data.askId ? null : input.actionIdentifier === ACTION_DECLINE ? { verb: 'DECLINE', askId: data.askId }
      : input.actionIdentifier === ACTION_OPTION && data.option ? { verb: 'ANSWER', askId: data.askId, ...pick(options, data.option) }
        : input.actionIdentifier === ACTION_PROBLEM && words ? { verb: 'ANSWER', askId: data.askId, ...pick(options, PROBLEM, words) }
          : input.actionIdentifier === ACTION_REPLY && words ? { verb: 'ANSWER', askId: data.askId, text: words } : null;
    if (!act) return { kind: 'open', route: `/inbox?thread=${encodeURIComponent(data.threadId)}` };
    await deps.act(data.threadId, act);
    return { kind: 'done', message: act.verb === 'DECLINE' ? 'Declined.' : 'Your answer was sent.' };
  }
  if (input.actionIdentifier === DEFAULT_ACTION) {
    if (data.kind === 'answer') return { kind: 'open', route: '/' };
    if (data.kind === 'decision') return { kind: 'open', route: '/inbox' };
    if (data.kind === 'update') return { kind: 'open', route: '/settings' };
    await deps.markRead(data.cardId).catch(() => undefined);
    // Operator 3/11 19:25 BKK: a tap opens the «Εισερχόμενα», never its pane (design §3.6); v2 has one flow, no pills (plan step 4).
    return { kind: 'open', route: data.sign ? `/signature?request=${encodeURIComponent(data.sign)}` : '/inbox' };
  }
  if (data.kind === 'card') {
    const words = input.userText?.trim().slice(0, 1_900);
    const answer = input.actionIdentifier === ACTION_OPTION && data.option ? pick(data.options ?? [], data.option)
      : input.actionIdentifier === ACTION_PROBLEM && words ? pick(data.options ?? [], PROBLEM, words)
        : input.actionIdentifier === ACTION_REPLY && words ? { text: words } : null;
    if (!answer) return { kind: 'open', route: '/inbox' };
    await deps.answerNotification(data.cardId, answer);
    return { kind: 'done', message: 'Your answer was sent.' };
  }
  if (data.kind !== 'decision') return { kind: 'ignored' };
  if (input.actionIdentifier === ACTION_APPROVE) return { kind: 'open', route: '/inbox', approveDecisionId: data.decisionId };
  if (input.actionIdentifier === ACTION_DECLINE) {
    await deps.answerDecision(data.decisionId, { answer: 'DECLINE' });
    return { kind: 'done', message: 'Declined.' };
  }
  if (input.actionIdentifier === ACTION_REPLY) {
    const text = input.userText?.trim();
    if (!text) return { kind: 'open', route: '/inbox' };
    await deps.answerDecision(data.decisionId, { answer: 'ANSWER', text: text.slice(0, 2_000) });
    return { kind: 'done', message: 'Your answer was sent.' };
  }
  return { kind: 'ignored' };
}
