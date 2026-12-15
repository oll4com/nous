import { useEffect, useRef, useState } from 'react';

import { ACTIVE_KEY, UI_STATE_FILE } from './keys';
import { instanceSpace, localFiles } from './local-files';
import { secure } from './secure';
import { parseUiState, pruneIds, rememberedOr, rememberIn } from './ui-state-logic';

// Operator 31/10 08:53: the tab, the goals, the sections and filters he opened or closed stay so across restarts (an app-private file),
// one file per SpaceApp in use (Nous Pro 1c-2).
let saved: Map<string, unknown> | null = null;
let space = localFiles.current();
const load = () => {
  const at = space;
  return localFiles.read(UI_STATE_FILE, at).then((text) => { if (at === space) saved = parseUiState(text); }, () => { if (at === space) saved = new Map(); });
};
let chosen = false;
// Cold start: the views mount (and the header restores its tab) before the session reads the pairing in use and calls switchSpace, so the
// first file read is that pairing's, as mobile-link stores it; reading '' first left them on the Google sign-in's file while writes went
// to instances/<id>/ (0.6.6). A switchSpace before this resolves decides instead.
const start: Promise<void> = secure.get(ACTIVE_KEY).then(instanceSpace, () => space).then((first) => {
  if (!chosen) space = first;
  return loading === start ? load() : loading;
});
let loading = start;
let timer: ReturnType<typeof setTimeout> | null = null;
const write = () => { timer = null; void localFiles.write(UI_STATE_FILE, JSON.stringify([...(saved ?? [])]), space).catch(() => undefined); };
const persist = () => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(write, 400);
};
const switched = new Set<() => void>();
/** Runs `change` on this space's map once it is read, unless another SpaceApp came into use meanwhile (a change before the start knows the space lands in it). */
const inSpace = (change: (map: Map<string, unknown>) => boolean) => { const at = loading; void at.then(() => { if (at === loading && change(saved!)) persist(); }); };

export const uiState = {
  get ready() { return loading; },
  get: (key: string): unknown => saved?.get(key),
  set: (key: string, value: unknown) => inSpace((map) => { rememberIn(map, key, value); return true; }),
  /** Drops what was remembered for ids that no longer exist (deleted goals, answered requests, closed rooms). */
  prune: (prefix: string, live: Iterable<string>) => inSpace((map) => pruneIds(map, prefix, live)),
  /** Sign-out: what the last account opened goes with its other local data. */
  clear: async (at = space) => {
    if (at === space) { await loading; if (at === space) saved = new Map(); }
    await localFiles.remove(UI_STATE_FILE, at);
  },
};

/** Another SpaceApp in use (null: the Google sign-in): its own files and what was opened there; the views read it again. */
export function switchSpace(deviceId: string | null) {
  const next = instanceSpace(deviceId);
  chosen = true;
  // The start may have read this space's file already; the other files still follow here.
  localFiles.use(next);
  if (next === space) return;
  if (timer) { clearTimeout(timer); write(); }
  space = next;
  saved = null;
  loading = load();
  void loading.then(() => switched.forEach((reread) => reread()));
}

/** useState that the app remembers under `key`; before the file is read, and for a corrupt value, it shows `initial`. */
export function useRemembered<T>(key: string, initial: T, valid?: (value: T) => boolean): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => rememberedOr(saved?.get(key), initial, valid));
  const rendered = useRef(loading);
  useEffect(() => {
    let live = true;
    const reread = () => setValue(rememberedOr(saved?.get(key), initial, valid));
    if (!saved) void loading.then(() => { if (live && saved?.has(key)) reread(); });
    // A switch that finished between the first render and this effect told `switched` before reread listened.
    else if (rendered.current !== loading) reread();
    switched.add(reread);
    return () => { live = false; switched.delete(reread); };
  }, [key]);
  return [value, (next: T) => { setValue(next); uiState.set(key, next); }];
}
