// Error and busy handling for components. Kept out of them: the React Compiler skips a whole component that holds
// try/finally or throws inside try (docs/toolchain.md), so components await these instead.

export const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

export type Outcome<T> = { ok: true; value: T } | { ok: false; error: unknown };

/** The work's value, or what it threw. */
export async function attempt<T>(work: () => Promise<T>): Promise<Outcome<T>> {
  try { return { ok: true, value: await work() }; } catch (error) { return { ok: false, error }; }
}

/** `attempt` with a busy flag on while it runs. */
export async function whileBusy<T>(setBusy: (busy: boolean) => void, work: () => Promise<T>): Promise<Outcome<T>> {
  setBusy(true);
  try { return await attempt(work); } finally { setBusy(false); }
}

let lastKey = 0;
/** A key unique in this run (pending files, toasts). */
export const nextKey = (prefix: string) => `${prefix}-${++lastKey}`;
