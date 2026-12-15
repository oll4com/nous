/** A row's box in the list's content (px from its top). */
export type ReadBox = { top: number; bottom: number };

/**
 * The Conversation's last-read mark (operator nous_msg:443bb5d5, the dock's nous-read-mark.ts): the newest time of the last row read. `ats`
 * are the rows' newest times, oldest first; `box(i)` the row's box. A row is read once the view showed it whole. `seen` keeps the rows whose
 * end the view has shown, and the mark moves through the unbroken run of seen rows after it: opening at the newest message jumps past the
 * first unread row and leaves it unread, while a row that shifted out of view after it was seen (rows above taking their real height after
 * Up's jump, operator 27/11, SpaceApp c497395d72) no longer stops the band. `swept.at` is the newest row whose end the last measure showed
 * (the caller passes none while its own scroll moves the list, a jump or opening at the newest message): the rows after it up to the newest
 * shown now count as seen, so a fast scroll (fling) that passes rows between two scroll events still reads them (operator 30/11, phone;
 * SpaceApp 12edf1e457).
 */
export function nextReadMark(ats: readonly string[], box: (index: number) => ReadBox, mark: string | null, view: ReadBox, seen: Set<string>,
  swept: { at: string | null } = { at: null }): string | null {
  let last = -1;
  for (let low = 0, high = ats.length - 1; low <= high;) {
    const middle = (low + high) >> 1;
    if (box(middle).bottom <= view.bottom + 1) { last = middle; low = middle + 1; } else high = middle - 1;
  }
  if (last < 0) return mark;
  const from = swept.at;
  swept.at = ats[last]!;
  if (mark === null) return ats[last]!;
  for (let index = last; index >= 0 && (box(index).bottom > view.top || (from !== null && ats[index]! > from)); index--) seen.add(ats[index]!);
  let read = readRows(ats, mark);
  while (read < ats.length && seen.has(ats[read]!)) read++;
  return read && ats[read - 1]! > mark ? ats[read - 1]! : mark;
}

/**
 * Whether the app's own animated jump (Up, a search hit) reached the offset it went to, the farthest the list can scroll at most: until then
 * the scroll events it passes through read nothing (operator 30/11, SpaceApp 236989ab3e/cb11cdd5ce: a jump marks no rows before it lands).
 */
export const jumpLanded = (to: number | null, y: number, maxY: number): boolean => to === null || Math.abs(Math.min(to, Math.max(0, maxY)) - y) <= 4;

/** How many rows (oldest first) the mark covers. */
export const readRows = (ats: readonly string[], mark: string | null): number => mark === null ? 0 : ats.filter((at) => at <= mark).length;

/** The mark only moves forward: a page read before this phone's last write never takes it back. */
export const laterMark = (current: string | null | undefined, next: string | null): string | null =>
  current && (!next || current > next) ? current : next;
