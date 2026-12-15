// Operator 30/11 «Δεν εμφανίζει το σκέφτομαι ούτε ενεργοποιεί το gif στο logo»: a box answered "Ai" in ~18 s, between two 20 s polls, so the app
// never read THINKING. SpaceApp's `waiting` (its operator messages without an answer yet) says Nous is on it from the moment one is stored.
// No app imports: the self-check runs in Node.

/**
 * Operator 30/11 (nous_msg:4e9fee56): Stop left «Σκέφτομαι…», the emblem's loop and the stop square on. SpaceApp keeps a stopped message
 * waiting for the next turn, so these are not being answered: the ones waiting when Stop was pressed here, and those before a "Stopped." line.
 */
export function notStopped(waiting: readonly string[], messages: readonly { id: string; kind: string; content: string; createdAt: string }[] | null, stopped: ReadonlySet<string>): string[] {
  const at = (messages ?? []).reduce((last, message) => message.kind === 'ERROR' && message.content === 'Stopped.' && message.createdAt > last ? message.createdAt : last, '');
  const before = new Set((messages ?? []).filter((message) => message.createdAt < at).map((message) => message.id));
  return waiting.filter((id) => !stopped.has(id) && !before.has(id));
}

/** The state shown as THINKING while one of the operator's messages waits for its answer and Nous can run (IDLE, OFF: it still answers); paused or held stays as it is. */
export function withAnswering<S extends { status: string }>(state: S | null, waiting: readonly string[]): S | null {
  return state && waiting.length && (state.status === 'IDLE' || state.status === 'OFF') ? { ...state, status: 'THINKING' } as S : state;
}
