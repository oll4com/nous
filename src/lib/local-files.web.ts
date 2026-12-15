// The web export is only App Studio's preview: files live in the page's localStorage, so a reload is the preview's app restart
// (scripts/ui-check.mjs checks that what was opened stays open). Each preview capture starts with an empty browser.
const store = globalThis.localStorage as Storage | undefined;
const memory = new Map<string, string>();
let current = '';
const keyOf = (name: string, space = current) => `nous:${space}${name}`;

export const instanceSpace = (deviceId: string | null) => (deviceId ? `instances/${deviceId}/` : '');

export const localFiles = {
  use: (space: string) => { current = space; },
  current: () => current,
  read: async (name: string, space?: string) => (store ? store.getItem(keyOf(name, space)) : memory.get(keyOf(name, space)) ?? null),
  write: async (name: string, text: string, space?: string) => { if (store) store.setItem(keyOf(name, space), text); else memory.set(keyOf(name, space), text); },
  remove: async (name: string, space?: string) => { if (store) store.removeItem(keyOf(name, space)); else memory.delete(keyOf(name, space)); },
  drop: async (space: string) => {
    if (!space) return;
    if (store) Object.keys(store).filter((key) => key.startsWith(`nous:${space}`)).forEach((key) => store.removeItem(key));
    else [...memory.keys()].filter((key) => key.startsWith(`nous:${space}`)).forEach((key) => memory.delete(key));
  },
};
