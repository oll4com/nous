// The web export exists only for App Studio's previews: nothing is persisted there.
const memory = new Map<string, string>();

export const secure = {
  get: async (key: string) => memory.get(key) ?? null,
  set: async (key: string, value: string) => void memory.set(key, value),
  remove: async (key: string) => void memory.delete(key),
};
