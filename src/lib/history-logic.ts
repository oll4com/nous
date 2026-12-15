// The conversation's history and "Go to my last message", apart from the screen so history-logic.check.ts runs them in Node. No imports.

/**
 * One conversation from the polled latest page and the pages loaded further back, oldest first (the web's nous-history.ts mergeMessages):
 * the page's copy of a row wins, and rows of one millisecond keep the server's order (an older page before the rows already here).
 */
export function mergeMessages<T extends { id: string; createdAt: string }>(current: readonly T[] | null, incoming: readonly T[], older = false): T[] {
  // A `since` poll that found nothing new keeps the same array: the conversation does not re-render (the web's rule, Space 6b42387751).
  if (current && !incoming.length) return current as T[];
  const fresh = new Set(incoming.map((message) => message.id));
  const kept = (current ?? []).filter((message) => !fresh.has(message.id));
  return (older ? [...incoming, ...kept] : [...kept, ...incoming]).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * Where a press of "Go to my last message" goes, by the web dock's rule (NousDock.tsx jumpToMine): not scrolled by hand since the last
 * press, the one before it; at the end, the newest; scrolled by hand, the nearest one above the view. `tops` are the loaded operator
 * messages' tops, oldest first; `lastJump` the index the last press went to, null once the operator scrolled by hand. Before the oldest
 * loaded one: 'OLDER' while older messages exist on the server, else the newest again.
 */
export function mineStep(tops: readonly number[], view: { y: number; atEnd: boolean }, lastJump: number | null, hasOlder: boolean): number | 'OLDER' {
  const index = !tops.length ? -1 : lastJump !== null ? lastJump - 1 : view.atEnd ? tops.length - 1 : tops.findLastIndex((top) => top < view.y - 4);
  if (index >= 0) return index;
  return hasOlder ? 'OLDER' : tops.length - 1;
}

/** The operator's message before the oldest loaded one, from the server's index of them all (oldest first); after the oldest, the newest. */
export function olderTarget(index: ReadonlyArray<{ id: string }>, oldestLoaded: string | undefined): string | null {
  const at = index.findIndex((ref) => ref.id === oldestLoaded);
  return (at > 0 ? index[at - 1] : index.at(-1))?.id ?? null;
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ');

/**
 * The conversation search (operator nous_msg:c591996d): the loaded messages (oldest first) whose text holds every word of the query, case-
 * and accent-free (appointments-logic's rule). Newest first, so a page loaded further back only adds hits at the end and "3/12" stays.
 */
export function searchHits<T extends { id: string }>(messages: readonly T[], query: string, textOf: (message: T) => string): string[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return messages.filter((message) => { const text = fold(textOf(message)); return words.every((word) => text.includes(word)); }).map((message) => message.id).reverse();
}

/** The hit a press goes to: `dir` 1 older, -1 newer. Past the oldest loaded one 'OLDER' while older pages exist, else the newest again. */
export function searchStep(count: number, at: number, dir: 1 | -1, hasOlder: boolean): number | 'OLDER' {
  const next = at + dir;
  if (next >= count) return hasOlder ? 'OLDER' : 0;
  return next < 0 ? Math.max(0, count - 1) : next;
}
