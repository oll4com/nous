// Needs you as the dock lists it (web NousNeedsYou.tsx): needs-you records and Nous's open decisions in one list, newest first, with no
// filters (operator 3/11 12:36 BKK, nous_msg:15e7b144, dock f8b8617cab). No imports, so node runs needs-logic.check.ts as is.

interface Notice { id: string; paneId: string | null; payload: Record<string, unknown> }
interface Plan { id: string; paneId?: string | null; hold?: { what: string } | null }

/** The open plans a card unblocks: it names the plan or what the plan waits on names it by id; a pane's other plans are not its card's
 * (web namesPlan 4b41b93412, nous_msg:832a500e). The plan page adds the pane tie itself. */
export function noticePlans(item: Notice, plans: Plan[]): string[] {
  const planIds = [item.payload.planId, ...(Array.isArray(item.payload.items) ? item.payload.items.map((entry) => (entry as { ref?: unknown } | null)?.ref) : [])]
    .filter((ref): ref is string => typeof ref === 'string' && ref.startsWith('clipboard:'));
  return plans.filter((plan) => planIds.includes(plan.id) || Boolean(plan.hold?.what.includes(item.id))).map((plan) => plan.id);
}

/** When the card asked: a pane's card is one record refreshed per ask, so its createdAt is the pane's first ask (web needsYouAskedAt 4b41b93412). */
export const askedAt = (item: { createdAt: string; payload: Record<string, unknown> | null }): string =>
  typeof item.payload?.alertAt === 'string' ? item.payload.alertAt : item.createdAt;

/** The pane's report since the card asked, never one about another plan (web NeedsYouCard movedOn 033f903614, pane board report.planId). */
export function sinceReport<R extends { at: string; planId?: string | null }>(item: { createdAt: string; payload: Record<string, unknown> | null }, report: R | null | undefined): R | null {
  const cardPlan = typeof item.payload?.planId === 'string' ? item.payload.planId : null;
  return report && report.at > askedAt(item) && !(cardPlan && report.planId && report.planId !== cardPlan) ? report : null;
}

/** The server's header before what Nous checked (contracts NEEDS_YOU_CHECKED_HEADER); a translation keeps it as it is. */
export const CHECKED_HEADER = '\n\nChecked first:\n';
/** The end of an agent's needs-you question past 300 characters; its whole ask is in the body. shortcut: a copy of contracts NEEDS_YOU_QUESTION_MORE (dev d045fa4df1); import it once a synced stable has it. */
export const QUESTION_MORE = ' … (the whole ask is under Details)';
const STEP_LINE = /^\s*(?:•\s*)?(?:(?:Step|Βήμα)\s+)?\d+\s*[.):]\s/i;
/** Why a card asks and its steps (dock splitSteps, 33b60a668d): only one run of numbered lines is the steps; steps in several places stay with their text. */
export function splitSteps(text: string): { why: string; steps: string } {
  const lines = text.split('\n');
  const first = lines.findIndex((line) => STEP_LINE.test(line));
  if (first < 0) return { why: text, steps: '' };
  let end = first;
  while (end < lines.length && STEP_LINE.test(lines[end]!)) end += 1;
  if (lines.slice(end).some((line) => STEP_LINE.test(line))) return { why: text, steps: '' };
  return { why: [...lines.slice(0, first), ...lines.slice(end)].join('\n').trim(), steps: lines.slice(first, end).join('\n') };
}
/** A card's or decision's own words and what Nous checked before asking (after CHECKED_HEADER), each trimmed. */
export function splitChecked(body: string): { own: string; checked: string } {
  const split = body.lastIndexOf(CHECKED_HEADER);
  return { own: (split < 0 ? body : body.slice(0, split)).trim(), checked: split < 0 ? '' : body.slice(split + CHECKED_HEADER.length).trim() };
}
export const httpsLinks = (text: string) => [...new Set(text.match(/https?:\/\/[^\s<>()"'`]+[^\s<>()"'`.,;:!?]/g) ?? [])];

/**
 * A needs-you card said once, as the dock (web NousNeedsYou.tsx 33b60a668d, 5717a10290; operator 1/11 23:09 BKK «επεξηγηματικα»): `shown` is
 * the text on screen (the translation, else the original), `own` the card's original. When the original body holds the ask's question (a
 * clipped copilot or Space question, an old-layout "Needs:" line; d045fa4df1), the heading is the line(s) holding it and the rest is the why;
 * else the heading is the question.
 */
export function cardParts(shown: { body: string; question: string }, own: { body: string; question: string; options?: string[] }) {
  const { own: details, checked } = splitChecked(shown.body);
  // An agent's question past 300 characters ends with QUESTION_MORE (pane-reports.ts askQuestion): the rest is in its body.
  const asked = own.question.endsWith(QUESTION_MORE) ? `${own.question.slice(0, -QUESTION_MORE.length)}…` : own.question;
  const stem = asked.replace(/[\s.…]+$/, '');
  // Agents' cards raised before 1/11 17:50 UTC list their parts under labels: a summary clipped with "…" that the report repeats whole,
  // "Needs: <the ask>", "Options: …" (the buttons) and "Report:". The repeats and labels go, the translation's lines at the same places too.
  const ownLines = splitChecked(own.body).own.split('\n');
  const said = (line: string, index: number) => {
    const text = line.trim();
    const clipped = text.endsWith('…') ? text.slice(0, -1).trim() : '';
    return text === 'Report:' || (Boolean(own.options?.length) && text.startsWith('Options: '))
      || (clipped.length >= 40 && ownLines.slice(index + 1).some((later) => later.trim().startsWith(clipped)));
  };
  const kept = ownLines.map((line, index) => !said(line, index));
  const label = ownLines.map((line) => line.startsWith('Needs: '));
  const detailLines = details.split('\n');
  const ownKept = ownLines.flatMap((line, index) => (kept[index] ? [label[index] ? line.slice('Needs: '.length) : line] : []));
  const ownText = ownKept.join('\n');
  const lines = detailLines.length === ownLines.length
    ? detailLines.flatMap((line, index) => (kept[index] ? [label[index] ? line.replace(/^[^:\n]{1,40}:\s*/, '') : line] : [])) : detailLines;
  // Where the old "Needs:" line starts in ownText: the ask is there, whatever the lines before it say.
  const needsRow = ownLines.slice(0, label.indexOf(true)).filter((_, index) => kept[index]).length;
  const needsAt = label.includes(true) ? ownKept.slice(0, needsRow).join('\n').length + (needsRow ? 1 : 0) : -1;
  const at = !stem ? -1 : needsAt >= 0 && ownText.startsWith(stem, needsAt) ? needsAt : ownText.startsWith(stem) || asked.endsWith('…') ? ownText.indexOf(stem) : -1;
  const leads = at >= 0 && lines.length === ownText.split('\n').length;
  const from = leads ? ownText.slice(0, at).split('\n').length - 1 : 0;
  // A question clipped mid-list ("1. … 2. …") takes the list's next items too: they are the ask, not steps.
  const ownRows = ownText.split('\n');
  let to = leads ? ownText.slice(0, at + stem.length).split('\n').length : 0;
  if (leads && asked !== own.question && STEP_LINE.test(ownRows[from] ?? '')) while (to < ownRows.length && STEP_LINE.test(ownRows[to]!)) to += 1;
  const rest = lines.join('\n').trim();
  return { leads, heading: leads ? lines.slice(from, to).join(' ').trim() : shown.question, checked, links: httpsLinks(details),
    ...splitSteps(leads ? [...lines.slice(0, from), ...lines.slice(to)].join('\n').trim() : shown.question.includes(rest) ? '' : rest) };
}

/** shortcut: a copy of contracts artifactIdsIn (dev 4a6a2e4650); import it from @space/contracts/notifications once a synced stable has it. */
export const artifactIdsIn = (text: string): string[] => [...new Set(text.match(/\bartifact:[A-Za-z0-9_-]{6,120}/g) ?? [])];
/** An option's words without the ids it names ("Variant B (artifact:x1)" reads "Variant B"): the tile shows the file itself (web choiceCaption, dev 17a45eb3e7). */
export const choiceCaption = (words: string) => words.replace(/\s*[([]?\bartifact:[A-Za-z0-9_-]{6,120}[)\]]?/g, '').replace(/\s*[:,–-]\s*$/, '').trim();
export interface NeedsYouChoice { id: string; option: string | null; caption: string }
/** S4 (plan clipboard:T2uboz26Oh3q): the files a card names, each once: under the option that names it (its tile answers it when it is one
 * of `answers`), else under its own name (caption ''). */
export function cardChoices(options: string[], answers: string[], label: (option: string) => string, text: string): NeedsYouChoice[] {
  const named = new Map<string, NeedsYouChoice>();
  for (const option of options) for (const id of artifactIdsIn(option)) if (!named.has(id)) named.set(id, { id, option: answers.includes(option) ? option : null, caption: choiceCaption(label(option)) });
  for (const id of artifactIdsIn(text)) if (!named.has(id)) named.set(id, { id, option: null, caption: '' });
  return [...named.values()];
}
export type NeedsYouLayout = 'VISUAL' | 'HANDS' | 'REVIEW' | 'SECURITY' | 'QUESTION';
/** shortcut: a copy of contracts needsYouLayout (dev 17a45eb3e7) over the card's group; import it from @space/contracts/needs-you-place once a synced stable has it. */
export function needsYouLayout(group: string, source: string, options: string[]): NeedsYouLayout {
  if (group === 'PANE' || group === 'OFF_SPACE') return 'HANDS';
  if (source === 'SECURITY_COPILOT' || source === 'MONITORING_COPILOT') return 'SECURITY';
  if (['DESIGN', 'VIDEO', 'APP_STUDIO'].includes(source) || options.some((option) => artifactIdsIn(option).length)) return 'VISUAL';
  return group === 'APPROVALS' ? 'REVIEW' : 'QUESTION';
}

// The generic hands answers (SpaceApp 606715dd2a): under More's Other answers, unless they are all a card has.
const GENERIC_ANSWERS = new Set(['Go now', 'Failed', 'Need links/steps', 'Later today', 'Check again']);
/**
 * Which answers a card shows where (SpaceApp 606715dd2a, plan clipboard:va__qa_eBMYr). A hands card in a pane numbers Go, then «I already did it»
 * (when it offers Completed), then the agent's own answers; any other card numbers its own answers (the starred first) and Completed («Done, all
 * good», contracts needsYouCompletedAnswer, `completed` not null) goes in its ⋯ menu unless it already lists that answer. "There is a problem" is
 * the words field, never a button. `completed` is false on a signature (the app signs it instead).
 */
export function cardAnswers(card: { place: string; code: boolean; typed: boolean; decision: boolean; answers: string[]; tiled: ReadonlySet<string>; starred(option: string): boolean; completed: boolean }) {
  const hands = card.place === 'PANE' && !card.code && !card.typed && !card.decision;
  const own = card.answers.filter((option) => option !== 'There is a problem' && !card.tiled.has(option) && !(hands && option === 'Done, all good'))
    .sort((a, b) => Number(card.starred(b)) - Number(card.starred(a)));
  const plain = own.filter((option) => !GENERIC_ANSWERS.has(option));
  const split = hands || plain.length > 0;
  return {
    hands, numbered: card.code ? [] : split ? plain : own, others: split ? own.filter((option) => GENERIC_ANSWERS.has(option)) : [],
    alreadyDid: hands && card.completed, menuCompleted: !hands && card.completed && !card.answers.includes('Done, all good'),
  };
}
/** An answer the ask lists goes as its option (his words as its note); one it does not list (Space's own off-Space words) goes as his words. */
export const pickInput = (options: string[], option: string, words?: string): { option: string; text?: string } | { text: string } =>
  options.includes(option) ? { option, ...(words ? { text: words } : {}) } : { text: words ? `${option}: ${words}` : option };
/** Completed (SpaceApp 6b263a10fe): the card's own completed answer (a Mail Copilot flag's «I handled it», never "Done, all good" as a fix job),
 *  with the note he typed. `completed` is contracts needsYouCompletedAnswer. */
export const completedInput = (completed: { option: string } | { text: string } | null, options: string[], note: string) =>
  pickInput(options, completed && 'option' in completed ? completed.option : 'Done, all good', note.trim() || undefined);

/** Review A6: the answer a decide signature covers, said in the biometric prompt under the title (`say` is the screen's t). */
export function signedAnswer(body: { answer?: string; verb?: string; option?: string; text?: string; always?: boolean }, say: (text: string) => string): string {
  // An «Εισερχόμενα» act names its answer `verb` (contracts inbox.ts).
  const answer = body.answer ?? body.verb;
  const choice = answer === 'APPROVE' ? say(body.always ? 'Always approve' : 'Approve') : answer === 'DECLINE' ? say('Decline') : answer === 'DISMISS' ? say('Not for me') : body.option ? say(body.option) : '';
  const words = body.text ? `«${body.text.length > 120 ? `${body.text.slice(0, 119)}…` : body.text}»` : '';
  return [choice, words].filter(Boolean).join(': ') || say('Your answer');
}

/** The soonest due date among the plans a card unblocks (dock soonestDue, dd375c4698). */
export const soonestDue = <T extends { dueAt?: string | null }>(plans: T[]): T | undefined => plans.filter((plan) => plan.dueAt).sort((left, right) => left.dueAt!.localeCompare(right.dueAt!))[0];
/** Due today on this phone's clock, or already overdue (dock needsYouDueToday). */
export const dueToday = (plan: { dueAt?: string | null; overdue?: boolean } | undefined, now = new Date()): boolean =>
  Boolean(plan?.dueAt && (plan.overdue || new Date(plan.dueAt).toDateString() === now.toDateString()));
/** The order inside a Needs you group (design §3.3): the nearest deadline first, then the newest. */
export const byDueThenNewest = (left: { due: string | null; at: string }, right: { due: string | null; at: string }): number =>
  (left.due ?? '￿').localeCompare(right.due ?? '￿') || right.at.localeCompare(left.at);

/** One alert of a card (dock needs-you-view.ts a015016879): the window offers each once; the same card alerting again (a new alertAt) is new. */
export const alertKey = (item: { id: string; payload?: Record<string, unknown> | null }): string =>
  typeof item.payload?.alertAt === 'string' ? `${item.id}@${item.payload.alertAt}` : item.id;

/** The peek steps aside while the keyboard is up for another field (he is typing), never while he answers in it or has it open (nous_msg:45826986). */
export const peekHidden = (state: { onNeeds: boolean; typing: boolean; pinned: boolean }): boolean => state.onNeeds || (state.typing && !state.pinned);

interface CardMail { messageId: string; from: { name: string | null; address: string }; text: string }
/** The reply a Mail review's card carries (SpaceApp notify.ts mailReview, operator 5/12 nous_msg:0b844c99); null on older cards and other reviews. */
export function cardReply(payload: Record<string, unknown>): { from: string; to: string[]; cc: string[]; subject: string; text: string; attachments: string[]; inReplyTo: string | null } | null {
  const review = payload.review as Record<string, unknown> | undefined;
  if (typeof review?.text !== 'string' || typeof review.subject !== 'string' || !Array.isArray(review.to)) return null;
  const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
  return { from: String(review.from ?? ''), to: list(review.to), cc: list(review.cc), subject: review.subject, text: review.text, attachments: list(review.attachments),
    inReplyTo: typeof review.inReplyTo === 'string' ? review.inReplyTo : null };
}
// shortcut: copies of SpaceApp contracts answeredMail and mailQuoteSplit (mail-copilot.ts, 5/12); import them after the next sync:contracts.
/** The mail a review's reply answers: its inReplyTo message, else the newest not from the mailbox. */
export function answeredMail<M extends CardMail>(thread: { account: string; messages: M[] }, inReplyTo?: string | null): M | undefined {
  const account = thread.account.toLowerCase();
  return thread.messages.find((message) => inReplyTo && message.messageId === inReplyTo)
    ?? [...thread.messages].reverse().find((message) => message.from.address.toLowerCase() !== account);
}
const QUOTED_FROM = /^(?:>|-{2,}\s*Original Message\s*-{2,}|_{10,}$)|(?:wrote|έγραψε|a écrit|schrieb|escribió|ha scritto):$/i;
const QUOTE_INTRO = /^(?:On|Στις|Le|Am|El|Il)\s/;
/** A mail's own words and its quoted history ("On … wrote:", "> ", Original Message), so the card shows the words and folds the rest. */
export function mailQuoteSplit(text: string): { text: string; quoted: string } {
  const lines = text.split('\n');
  let at = lines.findIndex((line) => QUOTED_FROM.test(line.trim()));
  if (at > 0 && !QUOTE_INTRO.test(lines[at]!) && QUOTE_INTRO.test(lines[at - 1]!)) at -= 1;
  return at > 0 ? { text: lines.slice(0, at).join('\n').trimEnd(), quoted: lines.slice(at).join('\n') } : { text, quoted: '' };
}
