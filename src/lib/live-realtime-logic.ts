// Nous Live's realtime voice (nous_msg:7f739948): the Gemini Live messages the phone sends and reads, the voice's length and the
// first-audio time. Pure, so live-realtime-logic.check.ts runs it under Node.

export type RealtimeCall = { id: string; name: string; args: Record<string, unknown> };
export type RealtimeEvent =
  | { type: 'ready' } | { type: 'audio'; data: string } | { type: 'heard'; text: string } | { type: 'said'; text: string }
  | { type: 'interrupted' } | { type: 'turnComplete' } | { type: 'tools'; calls: RealtimeCall[] };

/** A mic chunk louder than this (RMS of full scale, about -34 dBFS) is the operator speaking; the echo canceller keeps the voice under it. */
export const VOICE_LEVEL = 0.02;

const record = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

/** What one server message says, in order; anything unknown is skipped. */
export function readServer(message: unknown): RealtimeEvent[] {
  const body = record(message);
  if (!body) return [];
  const events: RealtimeEvent[] = [];
  if (body.setupComplete) events.push({ type: 'ready' });
  const content = record(body.serverContent);
  if (content) {
    const heard = record(content.inputTranscription)?.text;
    if (typeof heard === 'string' && heard) events.push({ type: 'heard', text: heard });
    if (content.interrupted) events.push({ type: 'interrupted' });
    const parts = record(content.modelTurn)?.parts;
    for (const part of Array.isArray(parts) ? parts : []) {
      const inline = record(record(part)?.inlineData);
      if (typeof inline?.data === 'string' && String(inline.mimeType ?? '').startsWith('audio/pcm')) events.push({ type: 'audio', data: inline.data });
    }
    const said = record(content.outputTranscription)?.text;
    if (typeof said === 'string' && said) events.push({ type: 'said', text: said });
    if (content.turnComplete) events.push({ type: 'turnComplete' });
  }
  const calls = record(body.toolCall)?.functionCalls;
  if (Array.isArray(calls) && calls.length) events.push({ type: 'tools', calls: calls.flatMap((call) => {
    const entry = record(call);
    return typeof entry?.name === 'string' ? [{ id: String(entry.id ?? ''), name: entry.name, args: record(entry.args) ?? {} }] : [];
  }) });
  return events;
}

export const setupMessage = (setup: Record<string, unknown>) => ({ setup });
export const audioMessage = (data: string) => ({ realtimeInput: { audio: { data, mimeType: 'audio/pcm;rate=16000' } } });
export const toolResponseMessage = (answers: Array<{ id: string; name: string; output: string }>) =>
  ({ toolResponse: { functionResponses: answers.map((answer) => ({ id: answer.id, name: answer.name, response: { output: answer.output } })) } });
/** Nous's answer to a handed-off task, for the voice to say (its system prompt says what "Nous answers:" means). */
export const nousAnswerMessage = (text: string) => ({ clientContent: { turns: [{ role: 'user', parts: [{ text: `Nous answers: ${text}` }] }], turnComplete: true } });

/** Milliseconds of 16-bit mono PCM at `rate` in a base64 chunk. */
export function pcmMs(base64: string, rate = 24_000): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return (Math.floor(base64.length * 3 / 4) - padding) / 2 / rate * 1000;
}

/** From the operator's last loud mic chunk to the first audio of the answer; nothing when either is missing or out of order. */
export const firstAudioMs = (lastVoiceAt: number | null, firstAudioAt: number | null): number | undefined =>
  lastVoiceAt !== null && firstAudioAt !== null && firstAudioAt >= lastVoiceAt ? Math.round(firstAudioAt - lastVoiceAt) : undefined;

/** The server hands a relayed voice (Vercel, Local PC) a path on its own host; the phone opens it on the Space it is signed in to. */
export const realtimeUrl = (url: string, server: string) => url.startsWith('/') ? server.replace(/^http/, 'ws').replace(/\/+$/, '') + url : url;
