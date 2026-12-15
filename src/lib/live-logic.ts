// Nous Live (plan clipboard:f5TgJ4IIJF1m, §1): the live sheet's states, the sentences it speaks, and the summary of a past session.
// Pure, so live-logic.check.ts runs it under Node.

export type LiveState = 'idle' | 'permission' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'working' | 'paused' | 'error';
export type LiveEvent =
  | 'open' | 'granted' | 'opened' | 'heard' | 'answered' | 'handedOff' | 'spoken' | 'tap' | 'mute' | 'unmute' | 'background' | 'resume' | 'fail' | 'close';

/**
 * One step of the sheet. `error` and `paused` leave only by the operator's tap (open/resume): nothing retries on its own (lesson
 * bcf8c591, a phone reopened its mic every 32 s). `mute` keeps the session and only closes the mic; `tap` while speaking is barge-in.
 */
export function liveStep(state: LiveState, event: LiveEvent): LiveState {
  if (event === 'close') return 'idle';
  if (event === 'fail') return state === 'idle' ? 'idle' : 'error';
  // Android's microphone prompt sends the app to the background: that is not the operator leaving (0.6.0 opened «Paused»).
  if (event === 'background') return state === 'idle' || state === 'error' || state === 'permission' ? state : 'paused';
  switch (state) {
    case 'idle': case 'error': return event === 'open' ? 'permission' : state;
    case 'permission': return event === 'granted' ? 'connecting' : state;
    case 'paused': return event === 'resume' ? 'listening' : state;
    case 'connecting': return event === 'opened' ? 'listening' : state;
    case 'listening': return event === 'heard' ? 'thinking' : event === 'mute' ? 'paused' : state;
    case 'thinking': return event === 'answered' ? 'speaking' : event === 'handedOff' ? 'working' : state;
    case 'speaking': return event === 'spoken' || event === 'tap' ? 'listening' : event === 'handedOff' ? 'working' : state;
    // Nous's answer to a handoff is read aloud when it comes; a tap goes back to listening without waiting.
    case 'working': return event === 'answered' ? 'speaking' : event === 'tap' ? 'listening' : state;
  }
}

/** The microphone is open only while listening, so the Android mic indicator matches what the sheet shows. */
export const micOpen = (state: LiveState) => state === 'listening';

/** Speech per sentence, so the first one starts before the whole answer is voiced; Markdown marks are not read out. */
export function sentences(text: string): string[] {
  const plain = text.replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]+/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  return plain.split(/(?<=[.!?;;…])\s+|\n+/).map((part) => part.trim()).filter(Boolean);
}

interface LiveLine { id: string; kind: string; createdAt: string; meta: Record<string, unknown> }
export interface LiveRun<T extends LiveLine> { session: string; lines: T[]; turns: number; minutes: number }

/** The session a conversation line came from, when it is a Live line. */
export const liveSessionOf = (line: LiveLine): string | null => line.meta.via === 'live' && typeof line.meta.liveSession === 'string' ? line.meta.liveSession : null;

/** «Live · 4′ · 6 turns»: the turns are the operator's lines, the minutes from the first line to the last (at least 1). */
export function liveRun<T extends LiveLine>(lines: T[]): LiveRun<T> {
  const span = lines.length ? Date.parse(lines.at(-1)!.createdAt) - Date.parse(lines[0]!.createdAt) : 0;
  return { session: liveSessionOf(lines[0]!) ?? '', lines, turns: lines.filter((line) => line.kind === 'OPERATOR').length, minutes: Math.max(1, Math.round(span / 60_000)) };
}

/** Nous's answer to a handed-off turn: the ANSWER that replies to the handoff message. */
export function handoffAnswer<T extends LiveLine & { content: string }>(messages: readonly T[], handoffId: string): T | null {
  return messages.find((message) => message.kind === 'ANSWER' && Array.isArray(message.meta.replyTo) && message.meta.replyTo.includes(handoffId)) ?? null;
}

export interface DeviceVoice { identifier: string; language: string; quality: string }
/**
 * The phone's best voice for `lang` (the default sounded robotic, nous_msg:7f739948): the same language, then the exact region, an
 * Enhanced voice, a network (neural) one. Undefined leaves the phone's default.
 */
export function bestVoice(voices: readonly DeviceVoice[], lang: string): string | undefined {
  const tag = (value: string) => value.replace(/_/g, '-').toLowerCase();
  const want = tag(lang);
  const score = (voice: DeviceVoice) => (tag(voice.language) === want ? 4 : 0) + (voice.quality === 'Enhanced' ? 2 : 0) + (/network/i.test(voice.identifier) ? 1 : 0);
  return voices.filter((voice) => tag(voice.language).split('-')[0] === want.split('-')[0]).sort((a, b) => score(b) - score(a))[0]?.identifier;
}
