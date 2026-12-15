// node src/lib/token-usage.check.ts: the token usage figures read as the dock's (c14a6a8dfa NousTokenUsage.tsx).
import assert from 'node:assert/strict';
import { changeAgainstBefore, changeOf, dailyTokens, gatewayProvider, tokens, tokenTotal, usd, type TokenUsageBreakdown, type TokenUsageFigures } from './token-usage.ts';

const figures = (inputTokens: number, outputTokens: number): TokenUsageFigures => ({ requests: 1, inputTokens, cachedInputTokens: 0, cacheCreationTokens: 0, outputTokens, costUsd: 0 });
const data = (now: TokenUsageFigures, before: TokenUsageFigures): TokenUsageBreakdown => ({
  period: 'week', timeZone: 'Asia/Bangkok', since: '', until: '', totals: now, previousTotals: before, processes: [], providers: [], risers: [],
  days: [{ day: '2026-11-04', providers: { anthropic: 1000, openai: 500 } }, { day: '2026-11-05', providers: {} }],
});

assert.equal(tokenTotal(figures(1200, 300)), 1500);
assert.deepEqual([tokens(999), tokens(1499), tokens(2_340_000), tokens(1_250_000_000)], ['999', '1k', '2.3M', '1.25B']);
assert.deepEqual([usd(3.456), usd(123.4)], ['$3.46', '$123']);
assert.deepEqual(dailyTokens(data(figures(0, 0), figures(0, 0))), [1500, 0]);
assert.equal(changeAgainstBefore(data(figures(1500, 0), figures(1000, 0))), 50);
assert.equal(changeAgainstBefore(data(figures(500, 0), figures(1000, 0))), -50);
assert.equal(changeAgainstBefore(data(figures(500, 0), figures(0, 0))), null, 'nothing before: no change shown');
assert.equal(changeOf(3, 2), 50);
assert.equal(changeOf(3, 0), null);
// Each Quotas card reads its own gateway provider (nous_msg:d818e183): every card id stable 46c2deaca8 sends (api-provider-balance-services.ts).
assert.deepEqual(['claude', 'codex', 'antigravity', 'Kimi Code', 'Copilot', 'anthropic', 'openai', 'deepseek', 'openrouter', 'google', 'google-gemini', 'vercel-gateway', 'make-123', 'jev-typesafe'].map(gatewayProvider),
  ['CLAUDE', 'CODEX', 'ANTIGRAVITY', 'KIMI', 'COPILOT', 'ANTHROPIC_API', 'OPENAI_API', 'DEEPSEEK', 'OPENROUTER', 'GOOGLE_AI', 'GOOGLE_AI', null, null, null]);
// Every free or granted pool row (`gateway-<provider lowercased>`, free-ledger.ts GATEWAY_FREE_POOL_NAMES) opens its own usage.
const pools = ['INCEPTION', 'JINA', 'FREEAI', 'ADAPTION', 'AGENTROUTER', 'MIXEDBREAD', 'AZURE_OPENAI', 'AMD_TOKEN_LAB', 'GROQ', 'NVIDIA', 'CLOUDFLARE_AI', 'GOOGLE_AI', 'OPENROUTER', 'ZAI', 'SILICONFLOW', 'OVH', 'MISTRAL', 'BEDROCK', 'VERTEX'];
assert.deepEqual(pools.map((provider) => gatewayProvider(`gateway-${provider.toLowerCase()}`)), pools);
console.log('token-usage: ok');
