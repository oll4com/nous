// «Εισερχόμενα» v2 (spec v2 §3-§6, plan clipboard:aE7U1J_gU9OV): the flow's groups, a Θέμα's «τώρα» prefix and its timeline, from what
// SpaceApp sends (the state is the server's, never counted here). Pure, so node runs inbox-logic.check.ts.
import { inboxTabOf, inboxThreadCounts, type InboxAsk, type InboxEvent, type InboxPage, type InboxTab, type InboxThreadView } from '@space/contracts/inbox';
import { NEEDS_YOU_DONE_ANSWERS } from '@space/contracts/notifications';

export type InboxGroup = 'you' | 'new' | 'working' | 'closed';

/** The server's split (routes.ts GET /api/inbox): what waits for him, what is new, what runs, then the closed ones. */
export const groupOf = (thread: Pick<InboxThreadView, 'closedAt' | 'waitingFor' | 'unseen'>): InboxGroup =>
  (thread.closedAt ? 'closed' : thread.waitingFor === 'OPERATOR' ? 'you' : thread.unseen ? 'new' : 'working');

/** Plan clipboard:LkwKdOOh2mXK step 10: a `held` Θέμα (waits only on Nous or an agent) is one folded line, never a card or in its group's
 * count, like the server's summary.working (Space 06e608453a). */
export const splitHeld = <T extends Pick<InboxThreadView, 'held'>>(threads: T[]) =>
  ({ cards: threads.filter((thread) => !thread.held), held: threads.filter((thread) => thread.held) });

/** The open asks for him, oldest first: the card acts on the first, the Θέμα shows them all (§2.2). */
/** The asks waiting on the operator; `answering` (an act on its way) is left out at once (operator 13/11: every action reacts at once). */
export const operatorAsks = (thread: InboxThreadView, answering?: string | null) =>
  thread.openAsks.filter((event) => event.ask?.forOperator && (!answering || event.ref !== answering));

/** The bold start of the «τώρα» line (mockup 04), as English for t(); null when the line says it alone. */
export function nowPrefix(thread: InboxThreadView): string | null {
  const ask = operatorAsks(thread)[0]?.ask;
  if (ask) return ask.kind === 'APPROVAL' ? 'Asks for approval:' : ask.kind === 'QUESTION' ? 'Question:' : ask.kind === 'HANDS' ? 'Needs your hands:' : 'Outside Space:';
  if (thread.closedAt) return null;
  if (thread.openAsks.length) return 'Nous handles it:';
  return thread.unseen ? 'New:' : null;
}

/** The card's «τώρα» line: /api/inbox's `now` as sent, never the title again (Space f7fbf7d023 takes it from the body); none when blank. */
export function nowLine(thread: InboxThreadView): { prefix: string | null; text: string } | null {
  const prefix = nowPrefix(thread);
  return prefix || thread.now ? { prefix, text: thread.now } : null;
}

/** SpaceApp bfdef4de91 + f426883907: the Inbox's four tabs over the same Θέματα, then the Archive (every closed one, paged). */
export type InboxTabChoice = InboxTab | 'ARCHIVE';
export const INBOX_TABS: InboxTabChoice[] = ['NEEDS', 'DONE', 'UPDATES', 'REQUESTS', 'ARCHIVE'];

/** A tab's counter as the server counts it (summary.tabs); the Archive has none. */
export const tabCount = (summary: InboxPage['summary'] | undefined, tab: InboxTabChoice): number =>
  (tab === 'ARCHIVE' ? 0 : summary?.tabs?.[tab.toLowerCase() as Lowercase<InboxTab>] ?? 0);

/** The tab shown when he chose none: the first with a count, else Needs you. */
export const firstTab = (summary: InboxPage['summary'] | undefined): InboxTabChoice => INBOX_TABS.find((tab) => tabCount(summary, tab) > 0) ?? 'NEEDS';

/** A tab's cards and its fold, as the web's NousInbox: Updates puts a request's news first, then what counts; what does not count (INFO alerts)
 * folds (c343f52afb). Requests folds the held ones (splitHeld). Held Θέματα are cards in no tab. */
export function tabThreads(threads: InboxThreadView[], tab: InboxTabChoice): { cards: InboxThreadView[]; folded: InboxThreadView[] } {
  if (tab === 'ARCHIVE') return { cards: threads.filter((thread) => thread.closedAt), folded: [] };
  const open = threads.filter((thread) => !thread.closedAt);
  const { cards, held } = splitHeld(open);
  const inTab = cards.filter((thread) => (thread.tab ?? inboxTabOf(thread)) === tab);
  if (tab === 'UPDATES') return { cards: [...open.filter((thread) => thread.requestNews), ...inTab.filter(inboxThreadCounts)], folded: inTab.filter((thread) => !inboxThreadCounts(thread)) };
  return { cards: inTab, folded: tab === 'REQUESTS' ? held : [] };
}

/** A card's one-tap close: «Seen it» on a report or a request's news (b333ba6a92), else «OK»; only a new Θέμα or a request's news offers it. */
export const seenLabel = (thread: Pick<InboxThreadView, 'requestNews' | 'news'>) => (thread.requestNews || thread.news === 'REPORT' ? 'Seen it' : 'OK');

/** The timeline (mockup 05): each event in order, a run of 2+ notes folded into one row. */
export type TimelineRow = { event: InboxEvent } | { notes: InboxEvent[] };
export function timeline(events: InboxEvent[]): TimelineRow[] {
  const rows: TimelineRow[] = [];
  for (const event of events) {
    const last = rows.at(-1);
    if (event.type === 'NOTE' && last && 'notes' in last) last.notes.push(event);
    else if (event.type === 'NOTE' && last && 'event' in last && last.event.type === 'NOTE') rows[rows.length - 1] = { notes: [last.event, event] };
    else rows.push({ event });
  }
  return rows;
}

/** «περιμένει 12′»: minutes, then hours, then days. */
export function waited(since: string, now: number): { n: number; unit: 'm' | 'h' | 'd' } {
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / 60_000));
  return minutes < 60 ? { n: minutes, unit: 'm' } : minutes < 48 * 60 ? { n: Math.floor(minutes / 60), unit: 'h' } : { n: Math.floor(minutes / 1440), unit: 'd' };
}

/** The first page with the closed ones read further down appended once; a Θέμα that reopened shows only where the first page has it. */
export function withMore(first: InboxThreadView[], more: InboxThreadView[]): InboxThreadView[] {
  const ids = new Set(first.map((thread) => thread.id));
  return [...first, ...more.filter((thread) => !ids.has(thread.id))];
}

/** Operator 20/11 (Nous app): a card he does himself, in a pane or off Space, closes in one tap, Completed, sent as "Done, all good" (as needs.tsx's offersCompleted);
 * never on an approval or a question (codes and typed values are questions), nor when its own answers already hold it. */
export const askOffersCompleted = (ask: Pick<InboxAsk, 'kind' | 'options'>): boolean =>
  (ask.kind === 'HANDS' || ask.kind === 'OFF_SPACE') && !ask.options.includes(NEEDS_YOU_DONE_ANSWERS[0]);
