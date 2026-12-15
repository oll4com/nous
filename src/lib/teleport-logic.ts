/** Teleport (operator 13/11 nous_msg:6d87d2a6, 3bbf77d1): what his touch and keyboard become on the remote page. */

/** The pane modes that are a Space browser (the teleport drives their page). */
export const BROWSER_MODES = new Set(['BROWSER', 'YOUTUBE', 'JOB_APPLY', 'MARKETING_COPILOT', 'FREELANCE_COPILOT']);
/** Where Go to pane leads (operator 14/11 nous_msg:8596b29a): a browser pane opens straight in the teleport, any other its details. */
export const paneRoute = (paneId: string, mode?: string | null) => `/${BROWSER_MODES.has(mode ?? '') ? 'teleport' : 'pane'}/${encodeURIComponent(paneId)}`;
/** Where Inbox's Go now lands (operator 20/11, 0.6.2: it only answered): the browser pane holding the card's page now (the teleport finds its
 *  tab from `card`), else the pane the card names; null when it names none, which the caller shows as an error. */
export function goNowRoute(cardId: string, place: { paneId: string } | null | undefined, pane: { paneId: string; mode?: string | null } | null | undefined) {
  const route = place ? paneRoute(place.paneId, 'BROWSER') : pane ? paneRoute(pane.paneId, pane.mode) : null;
  return route?.startsWith('/teleport/') ? `${route}?card=${encodeURIComponent(cardId)}` : route;
}

/**
 * Frames at the best rate the link allows (operator 14/11 nous_msg:8596b29a «με όσο καλύτερα fps»): two long polls are out at once, so
 * while one frame travels back the next is already asked for. One lane waits for the next frame and the other for the one after it, so a
 * still page's change travels once; a frame both lanes brought (the page changed faster than a round trip) sends that lane back half its
 * trip later, which keeps the lanes out of step. `get` answers 'restart' when the teleport opened again (its frames count from 1).
 */
export async function pollFrames<F extends { sequence: number }>(get: (after: number) => Promise<F | null | 'restart'>, show: (frame: F) => void,
  live: () => boolean, { lanes = 2, now = Date.now, sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)) } = {}) {
  let shown = 0;
  const waiting: number[] = [];
  const lane = async () => {
    while (live()) {
      let after = shown;
      while (waiting.includes(after)) after += 1;
      waiting.push(after);
      const started = now();
      const frame = await get(after).finally(() => waiting.splice(waiting.indexOf(after), 1));
      if (!live()) return;
      if (frame === 'restart') shown = 0;
      else if (frame && frame.sequence > shown) { shown = frame.sequence; show(frame); }
      else if (frame) await sleep((now() - started) / lanes); // a twin lane steps out of the others' beat
    }
  };
  await Promise.all(Array.from({ length: lanes }, lane));
}

/** Captcha mode's frame lanes (operator 14/11 nous_msg:6345d547): fps is about lanes / round trip. A paired phone's calls share its channel,
 *  which carries at most 16 at once (IN_FLIGHT_MAX, SpaceApp mobile/channel.ts): 12 lanes leave room for the input post and the app's other
 *  calls (16.7 fps measured where a round trip takes 670 ms). A direct connection goes through Android's HTTP client, raised to 16 requests to
 *  one host (plugins/okhttp-per-host.js; its default 5 held a Nous Cloud phone to 4 lanes, 2-4 fps on the 4/12 lab box), so it gets 12 too. */
export const CAPTCHA_LANES = 12;

/** One input post: in Captcha mode every move with the time the finger made it (`at`, played by the server with the same gaps), else the
 *  moves a newer one already passed are dropped. */
export function inputBatch<T extends { type: string; eventType?: string }>(queue: Array<{ input: T; at: number }>, timed: boolean) {
  const inputs = queue.map((entry) => entry.input);
  return timed ? { inputs, at: queue.map((entry) => entry.at) } : { inputs: coalesceMoves(inputs) };
}

type Key = { type: 'KEY'; eventType: 'keyDown' | 'keyUp' | 'char'; key: string; code?: string; text?: string };

/** A point on the shown frame in the page's CSS pixels (the frame covers the page's whole viewport). */
export function toPage(x: number, y: number, shown: { width: number; height: number }, page: { width: number; height: number }) {
  const clamp = (value: number, max: number) => Math.max(0, Math.min(max, Math.round(value * 10) / 10));
  return { x: clamp((x * page.width) / shown.width, page.width), y: clamp((y * page.height) / shown.height, page.height) };
}

/** Moves waiting behind a newer move add nothing: only the last of each run of touchMove goes (a slow link sends fewer, never late ones). */
export function coalesceMoves<T extends { type: string; eventType?: string }>(inputs: T[]): T[] {
  return inputs.filter((input, index) => !(input.type === 'TOUCH' && input.eventType === 'touchMove'
    && inputs[index + 1]?.type === 'TOUCH' && inputs[index + 1]?.eventType === 'touchMove'));
}

const press = (key: string, extra: Partial<Key> = {}): Key[] => [
  { type: 'KEY', eventType: 'keyDown', key, code: key, ...extra }, { type: 'KEY', eventType: 'keyUp', key, code: key }];

/** The keys that turn what the hidden field held into what it holds now: deleted characters as Backspace, the rest typed (a paste or a
 *  keyboard's word goes whole, as the dock's paste). An autocorrected word is deleted back to where it differs, then typed again. */
export function typedKeys(before: string, after: string): Key[] {
  let same = 0;
  while (same < before.length && same < after.length && before[same] === after[same]) same += 1;
  const keys: Key[] = [];
  for (let index = same; index < before.length; index += 1) keys.push(...press('Backspace'));
  const added = after.slice(same);
  if (added) keys.push({ type: 'KEY', eventType: 'char', key: added.length === 1 ? added : 'Unidentified', text: added });
  return keys;
}

export const enterKeys = (): Key[] => press('Enter', { text: '\r' });
export const backspaceKeys = (): Key[] => press('Backspace');
