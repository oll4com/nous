// Self-check: node src/lib/live-realtime-logic.check.ts. The Gemini Live messages of Nous Live's realtime voice (nous_msg:7f739948).
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { audioMessage, firstAudioMs, nousAnswerMessage, pcmMs, readServer, realtimeUrl, toolResponseMessage } from './live-realtime-logic.ts';

assert.deepEqual(readServer({ setupComplete: {} }), [{ type: 'ready' }]);
// One message can carry what was heard, the voice and its words, and the end of the turn, in that order.
assert.deepEqual(readServer({ serverContent: {
  inputTranscription: { text: 'Τι γίνεται;' },
  modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }, { text: 'thinking' }, { inlineData: { mimeType: 'image/png', data: 'x' } }] },
  outputTranscription: { text: 'Όλα καλά.' }, turnComplete: true,
} }), [{ type: 'heard', text: 'Τι γίνεται;' }, { type: 'audio', data: 'AAAA' }, { type: 'said', text: 'Όλα καλά.' }, { type: 'turnComplete' }]);
assert.deepEqual(readServer({ serverContent: { interrupted: true } }), [{ type: 'interrupted' }]);
assert.deepEqual(readServer({ toolCall: { functionCalls: [{ id: 'c1', name: 'ask_nous', args: { task: 'Deploy' } }, { id: 'c2', name: 'time_now' }, { id: 'c3' }] } }),
  [{ type: 'tools', calls: [{ id: 'c1', name: 'ask_nous', args: { task: 'Deploy' } }, { id: 'c2', name: 'time_now', args: {} }] }]);
for (const junk of [null, 'x', [], { serverContent: 'x' }, { toolCall: { functionCalls: [] } }]) assert.deepEqual(readServer(junk), []);

assert.deepEqual(audioMessage('QQ=='), { realtimeInput: { audio: { data: 'QQ==', mimeType: 'audio/pcm;rate=16000' } } });
assert.deepEqual(toolResponseMessage([{ id: 'c1', name: 'time_now', output: '10:00' }]), { toolResponse: { functionResponses: [{ id: 'c1', name: 'time_now', response: { output: '10:00' } }] } });
assert.equal(nousAnswerMessage('Done.').clientContent.turns[0]!.parts[0]!.text, 'Nous answers: Done.');
// 4800 bytes of 24 kHz 16-bit mono = 100 ms; base64 of 4800 bytes is 6400 characters.
assert.equal(pcmMs('A'.repeat(6400)), 100);
assert.equal(pcmMs('AAE='), 2 / 2 / 24_000 * 1000);
assert.equal(firstAudioMs(1000, 1640), 640);
assert.equal(firstAudioMs(null, 1640), undefined);
assert.equal(firstAudioMs(2000, 1640), undefined);
assert.equal(realtimeUrl('/api/nous/live/relay/abc', 'https://space.example:4911/'), 'wss://space.example:4911/api/nous/live/relay/abc');
assert.equal(realtimeUrl('/api/nous/live/relay/abc', 'http://10.0.0.2:4911'), 'ws://10.0.0.2:4911/api/nous/live/relay/abc');
assert.equal(realtimeUrl('wss://generativelanguage.googleapis.com/ws/x', 'https://space.example'), 'wss://generativelanguage.googleapis.com/ws/x');
console.log('live-realtime-logic: ok');
