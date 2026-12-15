import assert from 'node:assert/strict';
// @ts-expect-error Node requires the source extension.
import { executionLabel, messageModelLabel } from './nous-types.ts';
const configured = { model: 'auto', effort: 'high' };
assert.equal(executionLabel(configured as never), 'Waiting for the first model response');
const current = { ...configured, execution: { turnId: 'turn', model: 'codex:gpt-6-astra', effort: 'high', phase: 'responding' } };
assert.equal(executionLabel(current as never), 'GPT-6 Astra · Codex · high');
current.execution.model = 'claude:claude-opus-5-5';
assert.equal(executionLabel(current as never), 'Claude Opus 5.5 · Claude · high');
assert.equal(messageModelLabel({ model: 'codex:gpt-6-astra' }), 'GPT-6 Astra · Codex');
current.execution.phase = 'starting';
assert.match(executionLabel(current as never), /Connecting/);
assert.equal(messageModelLabel({ model: 'auto' }), null);
console.log('Nous actual model provenance: passed');
