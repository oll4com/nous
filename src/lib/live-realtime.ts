import { NOUS_LIVE_TOOLS, type NousLiveRealtimeSession, type NousLiveTool } from '@space/contracts/nous-live';

import type { api, Connection } from '@/lib/api';
import { logDiag } from '@/lib/diag-log';
import { audioMessage, firstAudioMs, nousAnswerMessage, pcmMs, readServer, realtimeUrl, toolResponseMessage, VOICE_LEVEL } from '@/lib/live-realtime-logic';
import { NousLiveAudio } from '../../modules/nous-live-audio';

export type RealtimeHandlers = {
  ready(): void;
  level(level: number): void;
  heard(text: string): void;
  /** The first audio of an answer: the sheet shows "Speaking" (the operator can talk over it). */
  speaking(): void;
  said(text: string): void;
  /** The voice finished and played out: the sheet shows "Listening". */
  listening(): void;
  /** One exchange is over: both lines for the sheet's list. */
  exchange(heard: string, said: string): void;
  handoff(messageId: string): void;
  sign(ids: string[]): void;
  fail(reason: string): void;
  /** The silence bound passed: the sheet closes. */
  silent(): void;
};

/**
 * Nous Live's realtime voice (nous_msg:7f739948): the phone talks straight to the provider's Live socket with the one-use token the
 * server minted (Nous's context and tools are locked into it), plays its voice, lets the operator talk over it (echo cancelled), runs
 * its tool calls through the server and writes each exchange to the conversation like a text turn.
 */
export function startRealtime(session: NousLiveRealtimeSession, conn: Connection, client: typeof api, on: RealtimeHandlers) {
  const audio = NousLiveAudio!;
  logDiag('live', 'start', { session: session.sessionId });
  const socket = new WebSocket(realtimeUrl(session.websocketUrl, conn.server));
  socket.binaryType = 'arraybuffer';
  let stopped = false, muted = false, relayed = false, count = 0;
  let heard = '', said = '', playUntil = 0, lastVoiceAt: number | null = null, firstAt: number | null = null, lastActivity = Date.now();
  let toListening: ReturnType<typeof setTimeout> | undefined;
  const send = (message: unknown) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); };
  // The microphone can refuse (permission taken back, another app holds it): the session ends with its reason.
  const capture = () => { try { audio.startCapture(); return true; } catch (err) { end(err instanceof Error ? err.message : String(err)); return false; } };
  const clientId = () => `live:${session.sessionId}:${Date.now()}:${count += 1}`;

  const end = (reason: string | null) => {
    if (stopped) return;
    stopped = true;
    logDiag('live', 'end', { reason: reason ?? 'closed' });
    clearInterval(idle);
    clearTimeout(toListening);
    mic.remove();
    audio.end();
    socket.close(1000);
    if (reason) {
      void client.liveRealtimeExchange(conn, { sessionId: session.sessionId, heard: '', said: '', failure: reason.slice(0, 300) }).catch(() => undefined);
      on.fail(reason);
    }
  };

  const mic = audio.addListener('onAudio', ({ data, level }) => {
    if (stopped || muted) return;
    on.level(level);
    if (level > VOICE_LEVEL) { lastVoiceAt = Date.now(); lastActivity = lastVoiceAt; }
    send(audioMessage(data));
  });
  // The server's silence bound: no voice either way for that long closes the session.
  const idle = setInterval(() => { if (Date.now() - lastActivity > session.silenceCloseMs) { end(null); on.silent(); } }, 5_000);

  const tools = async (calls: Array<{ id: string; name: string; args: Record<string, unknown> }>) => {
    const answers = await Promise.all(calls.map(async (call) => {
      if (!(NOUS_LIVE_TOOLS as readonly string[]).includes(call.name)) return { ...call, output: `No tool named ${call.name}.` };
      try {
        const result = await client.liveRealtimeTool(conn, { sessionId: session.sessionId, name: call.name as NousLiveTool, args: call.args, clientId: clientId() });
        if (result.handoff) on.handoff(result.handoff.messageId);
        if (result.needsSignature.length) on.sign(result.needsSignature);
        return { ...call, output: result.output };
      } catch (err) { return { ...call, output: `The tool failed: ${err instanceof Error ? err.message : String(err)}` }; }
    }));
    send(toolResponseMessage(answers));
  };

  const turnDone = () => {
    const [h, s, wasRelayed] = [heard.trim(), said.trim(), relayed];
    const measured = firstAudioMs(lastVoiceAt, firstAt);
    heard = ''; said = ''; firstAt = null; relayed = false;
    clearTimeout(toListening);
    toListening = setTimeout(() => { if (!stopped) on.listening(); }, Math.max(0, playUntil - Date.now()));
    if (!h && !s) return;
    on.exchange(h, s);
    // Nous's own answer, said again by the voice, is already in the conversation.
    if (wasRelayed && !h) return;
    void client.liveRealtimeExchange(conn, { sessionId: session.sessionId, heard: h, said: s, clientId: clientId(), ...(measured !== undefined ? { firstAudioMs: measured } : {}) })
      .then((result) => { if (result.needsSignature.length) on.sign(result.needsSignature); }, () => undefined);
  };

  socket.onopen = () => send({ setup: session.setup });
  socket.onmessage = (event) => {
    let message: unknown;
    try { message = JSON.parse(typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data as ArrayBuffer)); } catch { return; }
    lastActivity = Date.now();
    for (const item of readServer(message)) {
      if (item.type === 'ready') { if (capture()) on.ready(); }
      else if (item.type === 'heard') { heard += item.text; on.heard(heard.trim()); }
      else if (item.type === 'audio') {
        const now = Date.now();
        if (firstAt === null) { firstAt = now; on.speaking(); }
        playUntil = Math.max(playUntil, now) + pcmMs(item.data);
        audio.play(item.data);
      }
      else if (item.type === 'said') { said += item.text; on.said(said.trim()); }
      else if (item.type === 'interrupted') { audio.flush(); playUntil = 0; }
      else if (item.type === 'turnComplete') turnDone();
      else if (item.type === 'tools') void tools(item.calls);
    }
  };
  socket.onerror = () => undefined;
  socket.onclose = (event) => { if (!stopped) end(event.reason || `The voice connection closed (${event.code}).`); };

  return {
    /** Nous answered a handed-off task: the voice says its gist. */
    relay(text: string) { relayed = true; send(nousAnswerMessage(text)); },
    mute(on: boolean) { muted = on; if (on) audio.stopCapture(); else capture(); },
    /** The operator tapped while the voice spoke: drop what is queued. */
    hush() { audio.flush(); playUntil = 0; },
    stop() { end(null); },
  };
}
