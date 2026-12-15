// What the operator opened or closed, as stored in its file, apart from the hook so ui-state-logic.check.ts runs it in Node. No imports.

/** Many goals, steps and cards each have their own key: the newest 500 stay, the oldest go first (fixed keys never go). */
export const UI_STATE_LIMIT = 500;

/** The file's text back to the map; a damaged or missing file starts empty. */
export function parseUiState(text: string | null): Map<string, unknown> {
  try {
    const pairs: unknown = text ? JSON.parse(text) : [];
    return new Map(Array.isArray(pairs) ? pairs.filter((pair): pair is [string, unknown] => Array.isArray(pair) && typeof pair[0] === 'string') : []);
  } catch { return new Map(); }
}

/** Sets `key` as the newest entry and drops the oldest beyond `limit`. */
export function rememberIn(state: Map<string, unknown>, key: string, value: unknown, limit = UI_STATE_LIMIT): void {
  state.delete(key);
  state.set(key, value);
  // Only per-id keys (`goal:<id>`) age out; a tab's filter (`requests.filter`) stays however many cards were folded since (nous_msg:40a252b1).
  for (const oldest of state.keys()) { if (state.size <= limit) break; if (oldest.includes(':')) state.delete(oldest); }
}

/** A remembered value counts only when it is of the default's kind and passes `valid`; a corrupt one is today's default. */
export function rememberedOr<T>(value: unknown, initial: T, valid?: (value: T) => boolean): T {
  const kind = (item: unknown) => (Array.isArray(item) ? 'array' : typeof item);
  // A null default (no choice yet) takes any stored kind; valid() still guards it.
  if (value === undefined || (initial !== null && kind(value) !== kind(initial))) return initial;
  if (Array.isArray(value) && !value.every((item) => typeof item === 'string')) return initial;
  return valid && !valid(value as T) ? initial : (value as T);
}

/** Drops the `prefix` keys of ids that no longer exist (a deleted goal, an answered request); true when something went. */
export function pruneIds(state: Map<string, unknown>, prefix: string, live: Iterable<string>): boolean {
  const keep = new Set(live);
  let changed = false;
  for (const key of [...state.keys()]) if (key.startsWith(prefix) && !keep.has(key.slice(prefix.length))) { state.delete(key); changed = true; }
  return changed;
}
