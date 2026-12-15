// Token usage by process and provider (dock c14a6a8dfa, operator 5/11 17:26 BKK): GET /api/nous/token-usage?period=day|week|month.
import { gatewayProviderSchema } from '@space/contracts/gateway';
import type { TokenUsageBreakdown as Breakdown, TokenUsageFigures, TokenUsagePeriod } from '@space/contracts/token-usage-breakdown';

export type { TokenUsageFigures, TokenUsagePeriod };
/** `provider` and `models` come from SpaceApp since 9/11 (dc3b089c19); a build vendored from an older SpaceApp lacks them. */
export type TokenUsageBreakdown = Breakdown & { provider?: string; models?: Array<TokenUsageFigures & { key: string }> };

/**
 * The Space Gateway provider of a Quotas card (operator 9/11, nous_msg:d818e183: tap a provider for its full usage): a subscription card's key,
 * Copilot or Kimi Code, or an API provider row's id (the gateway's key pools are `gateway-<provider lowercased>`).
 */
export function gatewayProvider(id: string): string | null {
  const known: Record<string, string> = { codex: 'CODEX', claude: 'CLAUDE', antigravity: 'ANTIGRAVITY', copilot: 'COPILOT', 'kimi code': 'KIMI', 'kimi-code': 'KIMI',
    anthropic: 'ANTHROPIC_API', openai: 'OPENAI_API', google: 'GOOGLE_AI', 'google-gemini': 'GOOGLE_AI' };
  const pool = id.toLowerCase().startsWith('gateway-');
  const key = id.toLowerCase().replace(/^gateway-/, '');
  const provider = known[key] ?? key.toUpperCase();
  // A `gateway-` row is named by the server from its own provider list, newer than the vendored one (Azure OpenAI, Inception, Adaption...).
  // Null for a provider Space Gateway does not route (Vercel, Make...): its screen shows the balance only.
  return pool || gatewayProviderSchema.safeParse(provider).success ? provider : null;
}

/** The dock's periods; `days` is what Settings › History must keep for the period to be offered. */
export const TOKEN_USAGE_PERIODS: Array<{ id: TokenUsagePeriod; label: string; days: string }> = [
  { id: 'day', label: 'Day', days: '1d' }, { id: 'week', label: 'Week', days: '7d' }, { id: 'month', label: 'Month', days: '30d' }];
export const TOKEN_USAGE_SPAN: Record<TokenUsagePeriod, string> = { day: 'today so far', week: 'the last 7 days', month: 'the last 30 days' };

export const tokenTotal = (figures: Pick<TokenUsageFigures, 'inputTokens' | 'outputTokens'>) => figures.inputTokens + figures.outputTokens;
export const tokens = (value: number) => value >= 1e9 ? `${(value / 1e9).toFixed(2)}B` : value >= 1e6 ? `${(value / 1e6).toFixed(1)}M`
  : value >= 1e3 ? `${Math.round(value / 1e3)}k` : String(Math.round(value));
export const usd = (value: number) => `$${value >= 100 ? value.toFixed(0) : value.toFixed(2)}`;

/** Each day's tokens over every provider, for the graph. */
export const dailyTokens = (data: TokenUsageBreakdown) => data.days.map((day) => Object.values(day.providers).reduce((sum, value) => sum + value, 0));

/** Percent against the same span before, or null when there was nothing before. */
export const changeOf = (now: number, before: number): number | null => before ? Math.round((now / before - 1) * 100) : null;
export const changeAgainstBefore = (data: TokenUsageBreakdown) => changeOf(tokenTotal(data.totals), tokenTotal(data.previousTotals));
