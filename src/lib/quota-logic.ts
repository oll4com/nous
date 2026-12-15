// The dock's Quotas view (NousQuotas.tsx), what its provider cards show, apart from the screen so quota-logic.check.ts runs it in
// Node. Ported from the web's account-availability.ts, account-entries.ts and quota-overview.ts, keeping only what the cards need.
// One import: SpaceApp's own quota-at-reset functions.
import { quotaLeftAtReset, type QuotaLeftAtReset, type QuotaResetCredits } from '@space/contracts/gateway';
export { subscriptionQuotaAtReset } from '@space/contracts/gateway';

export type Availability = 'available' | 'soon' | 'exhausted' | 'unknown' | 'offline';
// resetCredits: week resets the operator can spend on the account (SpaceApp f08e447ae5), each one a fresh week.
export interface QuotaWindows { fiveHourRemainingPercent?: number | null; fiveHourResetAt?: string | null; weeklyRemainingPercent?: number | null; weeklyResetAt?: string | null; resetCredits?: number | null }
interface State { state: Availability; backAt: string | null }

export const AVAILABLE_THRESHOLD = 1;
/** A weekly limit that resets within one 5 h window is "back soon". */
const SOON_WINDOW_MS = 5 * 3_600_000;
const timeMs = (value: string | null | undefined) => { const ms = value ? Date.parse(value) : Number.NaN; return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY; };

/** One account's state (Settings › Resources' account rows); the Quotas cards never count accounts. */
export function classifyQuota(quota: QuotaWindows, clock: number, threshold = AVAILABLE_THRESHOLD): State {
  const fiveHour = quota.fiveHourRemainingPercent;
  const weekly = quota.weeklyRemainingPercent;
  if (fiveHour == null && weekly == null) return { state: 'unknown', backAt: null };
  if (weekly != null && weekly < threshold) {
    // A reset credit at hand: "Limit reached" until the operator spends it, never "Week exhausted".
    if ((quota.resetCredits ?? 0) > 0) return { state: 'soon', backAt: null };
    const backAt = quota.weeklyResetAt ?? null;
    return { state: timeMs(backAt) - clock <= SOON_WINDOW_MS ? 'soon' : 'exhausted', backAt };
  }
  if (fiveHour != null && fiveHour < threshold) return { state: 'soon', backAt: quota.fiveHourResetAt ?? null };
  return { state: 'available', backAt: null };
}

// Remaining share of the tightest window in the roomiest group, each reset credit one more week; -1 when nothing is known.
export function quotaCapacity(quotas: QuotaWindows[]): number {
  return Math.max(-1, ...quotas.map((quota) =>
    quota.fiveHourRemainingPercent == null && quota.weeklyRemainingPercent == null
      ? -1
      : Math.min(quota.fiveHourRemainingPercent ?? 100, (quota.weeklyRemainingPercent ?? 100) + 100 * Math.max(0, quota.resetCredits ?? 0))));
}

const hasData = (quota: QuotaWindows | null | undefined): quota is QuotaWindows => Boolean(quota && (quota.fiveHourRemainingPercent != null || quota.weeklyRemainingPercent != null));

export interface CodexAccount extends QuotaWindows { id?: string; label: string; planType?: string | null }
export interface AntigravityAccount { id: string; label?: string | null; email?: string | null; status: string; tier?: string | null; gemini?: QuotaWindows | null; claude?: QuotaWindows | null }
export interface ClaudeAccount extends QuotaWindows { label: string; email?: string | null; status: string; gatewayAccountId?: string | null; pool?: Array<QuotaWindows & { label?: string; signInRequired?: boolean }> | null }

/** One card per provider, never an account (operator 5/11 and 6/11): what is left now in each window, when it resets next. */
export interface ProviderCard {
  key: 'codex' | 'antigravity' | 'claude'; label: string;
  fiveHourAverage: number | null; weeklyAverage: number | null;
  fiveHourResetAt: string | null; weeklyResetAt: string | null;
}

const average = (values: Array<number | null | undefined>) => {
  const known = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
};
type Window = { percent: 'fiveHourRemainingPercent' | 'weeklyRemainingPercent'; reset: 'fiveHourResetAt' | 'weeklyResetAt' };
const FIVE_HOUR: Window = { percent: 'fiveHourRemainingPercent', reset: 'fiveHourResetAt' };
const WEEKLY: Window = { percent: 'weeklyRemainingPercent', reset: 'weeklyResetAt' };
/** The window's next reset still ahead among the rows that report it, or null. */
function nextReset(rows: QuotaWindows[], window: Window, clock: number): string | null {
  const next = Math.min(...rows.filter((row) => row[window.percent] != null).map((row) => timeMs(row[window.reset])).filter((ms) => ms > clock));
  return Number.isFinite(next) ? new Date(next).toISOString() : null;
}

/** One card per provider that has accounts, in the dock's order: Codex, Antigravity, Claude; the windows of its connected accounts. */
export function providerCards(sample: { codex: CodexAccount[]; agy: AntigravityAccount[]; claude: ClaudeAccount[] }, clock: number): ProviderCard[] {
  const agy = sample.agy.filter((account) => account.status === 'CONNECTED').flatMap((account) => [account.gemini, account.claude].filter(hasData));
  const sources: Array<[ProviderCard['key'], string, number, QuotaWindows[]]> = [
    ['codex', 'Codex', sample.codex.length, sample.codex],
    ['antigravity', 'Antigravity', sample.agy.length, agy],
    // The gateway's pool adds the accounts it routes to that are not listed on their own.
    ['claude', 'Claude', sample.claude.length, claudeSubscriptionAccounts({ data: sample.claude })],
  ];
  return sources.filter(([, , listed]) => listed > 0).map(([key, label, , rows]) => ({
    key, label,
    fiveHourAverage: average(rows.map((row) => row.fiveHourRemainingPercent)), weeklyAverage: average(rows.map((row) => row.weeklyRemainingPercent)),
    fiveHourResetAt: nextReset(rows, FIVE_HOUR, clock), weeklyResetAt: nextReset(rows, WEEKLY, clock),
  }));
}

const RANK: Record<Availability, number> = { available: 0, soon: 1, exhausted: 2, unknown: 3, offline: 4 };
/** Codex's exhaustion line (web CODEX_EXHAUSTION_THRESHOLD_PERCENT): under 3% left a Codex window counts as reached. */
const CODEX_THRESHOLD = 3;
/** One account of Resources' accounts panel (web account-entries.ts, ADMINs only since q-20261114-090634-f3ca), never with an e-mail. */
export interface AccountCard {
  provider: ProviderCard['key']; id: string; label: string; detail: string | null; availability: State;
  windows: Array<{ label: string | null; quota: QuotaWindows }>;
  /** The redemption route's account (Codex's own id, Claude's Space Gateway account), or null when it cannot take a reset. */
  resetId: string | null; credits: number | null; capacity: number;
}
const noEmail = (text: string) => withoutEmails(text) || text.split('@')[0]!;
const capitalized = (text?: string | null) => text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
const best = (states: State[]): State => states.sort((left, right) => RANK[left.state] - RANK[right.state] || timeMs(left.backAt) - timeMs(right.backAt))[0] ?? { state: 'unknown', backAt: null };
/** Resources' availability counts (web countAvailability): every account, then those available, back soon and exhausted. */
export type AvailabilityFilter = 'all' | 'available' | 'soon' | 'exhausted';
export function countAvailability(cards: Pick<AccountCard, 'availability'>[]): Record<AvailabilityFilter, number> {
  const counts = { all: cards.length, available: 0, soon: 0, exhausted: 0 };
  for (const { availability: { state } } of cards) if (state === 'available' || state === 'soon' || state === 'exhausted') counts[state] += 1;
  return counts;
}

/**
 * Every account with its windows and next resets, in the dock's order (Codex, Antigravity, Claude), each provider's as available first, then
 * sooner back, then roomier (credits counted, compareAvailability). The reset buttons are the operator's press alone (nous_msg:734436b0).
 */
export function accountCards(sample: { codex: CodexAccount[]; agy: AntigravityAccount[]; claude: ClaudeAccount[] }, clock: number): AccountCard[] {
  const codex = sample.codex.map((account, index): AccountCard => ({
    provider: 'codex', id: account.id ?? `${account.label}#${index}`, label: noEmail(account.label), detail: capitalized(account.planType), availability: classifyQuota(account, clock, CODEX_THRESHOLD),
    windows: [{ label: null, quota: account }], resetId: account.id ?? null, credits: account.resetCredits ?? null, capacity: quotaCapacity([account]),
  }));
  const agy = sample.agy.map((account): AccountCard => {
    const windows = ([['Gemini', account.gemini], ['Claude · GPT', account.claude]] as const).filter(([, quota]) => hasData(quota)).map(([label, quota]) => ({ label, quota: quota! }));
    return {
      provider: 'antigravity', id: account.id, label: noEmail(account.label || account.email || account.id), detail: capitalized(account.tier),
      availability: account.status === 'CONNECTED' ? best(windows.map((window) => classifyQuota(window.quota, clock))) : { state: 'offline', backAt: null },
      windows, resetId: null, credits: null, capacity: quotaCapacity(windows.map((window) => window.quota)),
    };
  });
  // The gateway's own pool row is not an account; a NOT_CONNECTED profile with figures is held by the gateway, so still counted.
  const claude = sample.claude.filter((account) => account.status !== 'GATEWAY').map((account, index): AccountCard => ({
    provider: 'claude', id: account.gatewayAccountId ?? `${account.label}#${index}`, label: noEmail(account.label), detail: null,
    availability: account.status === 'CONNECTED' || (account.status === 'NOT_CONNECTED' && hasData(account)) ? classifyQuota(account, clock) : { state: 'offline', backAt: null },
    windows: [{ label: null, quota: account }], resetId: account.gatewayAccountId ?? null, credits: account.resetCredits ?? null, capacity: quotaCapacity([account]),
  }));
  const order = (cards: AccountCard[]) => cards.sort((left, right) => RANK[left.availability.state] - RANK[right.availability.state]
    || timeMs(left.availability.backAt) - timeMs(right.availability.backAt) || right.capacity - left.capacity || left.label.localeCompare(right.label));
  return [...order(codex), ...order(agy), ...order(claude)];
}

type Translate = (text: string, vars?: Record<string, string | number>) => string;
// English as written; the app passes i18n.ts's t for the chosen language.
const fill: Translate = (text, vars) => text.replace(/\{(\w+)\}/g, (slot, key: string) => String(vars?.[key] ?? slot));

/** "in 52m", "in 3h 20m" within a day, the date and time further out ("20/12 17:00"). */
export function untilText(value: string, clock: number, t: Translate = fill): string | null {
  const ms = timeMs(value);
  if (!Number.isFinite(ms)) return null;
  if (ms <= clock) return t('now');
  const minutes = Math.ceil((ms - clock) / 60_000);
  const date = new Date(ms);
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  // A day or more out names the date, not the weekday: "20/12 17:00" in the phone's time (operator nous_msg:3c8544d3).
  if (minutes >= 24 * 60) return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')} ${time}`;
  // Inside a day the clock follows, "in 5h 37m · 21:53" (the web's formatUntil, nous_msg:b25f1b9e).
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${!hours ? t('in {minutes}m', { minutes }) : rest ? t('in {hours}h {minutes}m', { hours, minutes: rest }) : t('in {hours}h', { hours })} · ${time}`;
}

/** Only what this installation has (dev 520b8ba95c, plan clipboard:sJpyQIBFGszW): an API provider without a key (UNCONFIGURED) is not in it. */
export const configuredApiProviders = <T extends { status: string }>(providers: readonly T[] | null | undefined): T[] =>
  (providers ?? []).filter((provider) => provider.status !== 'UNCONFIGURED');
/** A Copilot or Kimi Code card is shown for an account or a failure; a runtime switched off (null) or with no account is not installed. */
export const installedBalance = (balance: { profiles: unknown[] } | string | null | undefined): boolean =>
  typeof balance === 'string' || Boolean(balance?.profiles.length);

/** An API provider's detail names its account's e-mail at times ("Account: x@y.example (Limited tier)"); Quotas never shows one (operator 6/11). */
export const withoutEmails = (text: string) =>
  text.replace(/(?:\bAccount:\s*)?[\w.+-]+@[\w-]+(?:\.[\w-]+)+\s*/gi, '').replace(/\s*·\s*(?=·|$)/g, '').trim();

/** The API providers' line: connected of all, and the balances that are in dollars added up (computeApiProviderMetrics). */
export function apiTotals(providers: Array<{ status: string; balance?: string | null }>): { connected: number; total: number; balanceUsd: number } {
  let balance = 0;
  for (const provider of providers) if (provider.balance?.startsWith('$')) { const usd = Number.parseFloat(provider.balance.slice(1)); if (!Number.isNaN(usd)) balance += usd; }
  return { connected: providers.filter((provider) => provider.status === 'CONNECTED').length, total: providers.length, balanceUsd: Math.round(balance * 100) / 100 };
}

// ---- Left at the reset (plan clipboard:FDitYcI63D9R) and the red quota icon (plan clipboard:mjpENip0ilmC) ----------------------------
// SpaceApp's own quotaLeftAtReset / subscriptionQuotaAtReset (contracts gateway): the figure the pane account menus, the dock's Quotas and
// the usage routes' `atReset` show, so the app agrees with them by construction.

const WEEK_MS = 10_080 * 60_000;
export type Pace = QuotaLeftAtReset['pace'];
// `now` is optional in the usage routes' `atReset` (contracts since 14/11) and nothing here reads it.
export type AtResetEntry = Omit<QuotaLeftAtReset, 'now'> & { scope: string | null; resetCredits?: QuotaResetCredits };

/** Copilot and Kimi Code (GET /api/cli/runtimes/:id/account-balance): each account's tightest window longer than 5 hours (the web's balancePeriods). */
export interface CliBalance { profiles: Array<{ usage: { windows: Array<{ id: string; remainingPercent: number; resetAt: string | null }> } }> }
const monthBefore = (resetAt: string) => { const start = new Date(resetAt); start.setUTCMonth(start.getUTCMonth() - 1); return Date.parse(resetAt) - start.getTime(); };
export function balanceAtReset(balance: CliBalance, at: number): AtResetEntry[] {
  const periods = balance.profiles.flatMap(({ usage }) => {
    const window = usage.windows.filter((entry) => entry.id !== 'limit_5h' && entry.resetAt).sort((left, right) => left.remainingPercent - right.remainingPercent)[0];
    return window?.resetAt ? [{ remaining: window.remainingPercent, resetAt: window.resetAt, periodMs: window.id === 'limit_7d' ? WEEK_MS : monthBefore(window.resetAt) }] : [];
  });
  const left = quotaLeftAtReset(periods, at);
  return left ? [{ ...left, scope: null }] : [];
}

/** Why a provider has no figure at reset (web quota-overview.ts providerQuotaAtReset): which accounts it would count and what they lack. */
export function atResetUnknown(provider: 'codex' | 'claude' | 'antigravity', list: { data: Array<WeeklySample & { status?: string; gemini?: WeeklySample | null; claude?: WeeklySample | null }> } | null): string {
  if (!list) return 'not read yet';
  const counted: Array<WeeklySample | null | undefined> = provider === 'codex' ? list.data
    : provider === 'claude' ? list.data.filter((account) => account.status === 'CONNECTED')
      : list.data.filter((account) => account.status === 'CONNECTED').flatMap((account) => [account.gemini, account.claude]);
  const weeks = counted.filter((week) => week?.weeklyRemainingPercent != null);
  return !counted.length ? (provider === 'codex' ? 'no account reported' : 'no connected account') : !weeks.length ? 'no weekly usage reported'
    : weeks.every((week) => !week?.weeklyResetAt) ? 'no weekly reset time reported' : 'weekly sample out of date';
}
type WeeklySample = { weeklyRemainingPercent?: number | null; weeklyResetAt?: string | null };

export const PACE_TEXT: Record<Pace, string> = { AHEAD: 'ahead of pace', ON: 'on pace', UNDER: 'under pace' };
/** "56% free at Fri 06:00 · on pace" (web QuotaAtReset.tsx). */
export function atResetText(entry: AtResetEntry, clock: number, t: Translate = fill): string {
  const until = untilText(entry.resetAt, clock);
  // A date and time takes "at"; "now" and "in 3h" stand alone.
  const when = !until ? t('at reset') : until === 'now' || until.startsWith('in ') ? untilText(entry.resetAt, clock, t)! : t('at {time}', { time: untilText(entry.resetAt, clock, t)! });
  const line = t('{scope}{percent}% free {when} · {pace}', { scope: entry.scope ? `${entry.scope} ` : '', percent: Math.round(entry.percent), when, pace: t(PACE_TEXT[entry.pace]) });
  // Codex reset credits (contracts quotaResetCreditsText): "+4 resets (≈ +200% of a week)".
  const credits = entry.resetCredits;
  return !credits ? line : `${line} · ${t(credits.credits === 1 ? '+{credits} reset (≈ +{percent}% of a week)' : '+{credits} resets (≈ +{percent}% of a week)', { credits: credits.credits, percent: credits.weekPercent })}`;
}
/** The pickers' colour (cliAccountAvailabilityColor): deep orange when nearly empty to green when full; red when nothing is left. */
export const shareColor = (percent: number) => {
  if (percent < 1) return 'hsl(0, 82%, 58%)';
  const share = Math.min(Math.max(percent, 0), 100) / 100;
  return `hsl(${Math.round(16 + share * 126)}, ${Math.round(78 - share * 14)}%, 52%)`;
};

/** Under this share left anywhere, the quota icon turns red (web desktop-widgets/quota-low.ts). */
export const QUOTA_LOW_PERCENT = 5;
export interface QuotaLowSources {
  codex?: { data: Array<CodexAccount> } | null; agy?: { data: AntigravityAccount[] } | null; claude?: { data: ClaudeAccount[] } | null;
}
/**
 * "Codex: 3% left (weekly)" for the lowest subscription window under 5% (" · 2 more under 5%"); null when none is. Unknown never counts.
 * API providers never count (operator 2/11, brief asevt:anx6Kfb39Pjc): their cards keep their own colours inside the tab.
 */
export function lowQuotaText(sources: QuotaLowSources | null | undefined, clock: number, t: Translate = fill): string | null {
  // One entry per provider and window, never an account (brief asevt:uSmuQNed-Sfw); the lowest account's sample wins.
  const byWindow = new Map<string, { label: string; percent: number; window: string }>();
  const check = (label: string, percent: number | null | undefined, resetAt: string | null | undefined, window: string) => {
    if (typeof percent !== 'number' || !Number.isFinite(percent) || percent >= QUOTA_LOW_PERCENT) return;
    // A window whose reset has passed has refilled; its old sample says nothing.
    if (resetAt && Date.parse(resetAt) <= clock) return;
    const key = `${label}\n${window}`;
    if (percent < (byWindow.get(key)?.percent ?? Infinity)) byWindow.set(key, { label, percent, window });
  };
  const windows = (label: string, quota: QuotaWindows | null | undefined) => {
    check(label, quota?.fiveHourRemainingPercent, quota?.fiveHourResetAt, '5h');
    check(label, quota?.weeklyRemainingPercent, quota?.weeklyResetAt, 'weekly');
  };
  for (const account of sources?.codex?.data ?? []) windows('Codex', account);
  for (const account of sources?.agy?.data ?? []) {
    if (account.status !== 'CONNECTED') continue;
    windows('Antigravity Gemini', account.gemini);
    windows('Antigravity Claude · GPT', account.claude);
  }
  for (const account of claudeSubscriptionAccounts(sources?.claude)) windows('Claude', account);
  const low = [...byWindow.values()].sort((left, right) => left.percent - right.percent);
  const first = low[0];
  if (!first) return null;
  const more = low.length > 1 ? ` · ${t('{count} more under {limit}%', { count: low.length - 1, limit: QUOTA_LOW_PERCENT })}` : '';
  return `${t('{label}: {percent}% left ({window})', { label: first.label, percent: Math.floor(first.percent), window: t(first.window) })}${more}`;
}

/** The Claude subscription accounts, each once: the gateway's pool lists the CONNECTED profiles' accounts again, by alias or email's local part (web quota-low.ts). */
export function claudeSubscriptionAccounts(list: { data: ClaudeAccount[] } | null | undefined): Array<QuotaWindows & { label: string }> {
  const seen = new Set<string>();
  const accounts: Array<QuotaWindows & { label: string }> = [];
  for (const account of list?.data ?? []) {
    if (account.status !== 'CONNECTED') continue;
    accounts.push(account);
    for (const key of [account.label, account.email, account.email?.split('@')[0]]) if (key) seen.add(key.toLowerCase());
  }
  for (const member of (list?.data ?? []).flatMap((account) => account.pool ?? [])) {
    const label = member.label ?? '';
    if (member.signInRequired || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    accounts.push({ ...member, label });
  }
  return accounts;
}

// ---- The AI quota summary: the subscription pool with the least room (web quota-aggregates.ts + the rail's quota tile, 6dc3e9577d) ----
// API budgets never take part (operator 3/11 nous_msg:7c5ae4e4); the cards and the API list below keep them.
type PoolItem = QuotaWindows & { weight: number };
const codexWeight = (plan?: string | null) => { const norm = (plan ?? '').trim().toLowerCase(); return norm === 'pro' ? 20 : ['prolite', 'pro-lite', 'pro_lite'].includes(norm) ? 5 : norm === 'free' ? 0 : 1; };
const agyWeight = (tier: string | null | undefined, status: string) => {
  if (status === 'UNLICENSED' || status === 'EXPIRED' || status === 'ERROR') return 0;
  const norm = (tier ?? '').trim().toLowerCase();
  return /pro|ultra|enterprise|paid/.test(norm) ? 5 : norm.includes('free') ? 0 : 1;
};
/**
 * One window's share left, weighted by tier, over the accounts that report it; null only when none reports (a missing Gemini group no longer
 * blanks Antigravity). An account without a 5h window counts in the 5h share at its weekly share (the week caps the 5h).
 */
function windowShare(items: PoolItem[], window: '5h' | 'weekly'): number | null {
  const counted = items.filter((item) => item.weeklyRemainingPercent != null || (window === '5h' && item.fiveHourRemainingPercent === 0));
  if (!counted.length) return null;
  const pool = counted.reduce((sum, item) => sum + item.weight * 100, 0);
  const left = counted.reduce((sum, item) => sum + item.weight * Math.max(0, window === 'weekly' ? item.weeklyRemainingPercent ?? 0
    : Math.min(item.fiveHourRemainingPercent ?? 100, item.weeklyRemainingPercent ?? 100)), 0);
  return pool > 0 ? (left / pool) * 100 : 0;
}
type UsageList<T> = { data: T[]; isStale?: boolean; error?: string | null } | null | undefined;
export interface QuotaPool { tag: string; label: string; percent: number | null; window: '5h' | 'weekly'; line: string }
/** Claude Max, Codex and Antigravity, each with "5h 42% (resets in 2h) · week 61% (resets Fri 06:00)" or why there is no data; never an account or a count of them (operator 6/11). */
export function quotaPools(sample: { codex?: UsageList<CodexAccount>; agy?: UsageList<AntigravityAccount>; claude?: UsageList<ClaudeAccount> } | null | undefined, clock: number, t: Translate = fill): QuotaPool[] {
  const agy = (sample?.agy?.data ?? []).flatMap((account) => (['gemini', 'claude'] as const)
    .flatMap((group) => account[group] ? [{ ...account[group]!, weight: agyWeight(account.tier, account.status) }] : []));
  const sources: Array<[string, string, UsageList<unknown>, PoolItem[]]> = [
    ['CLAUDE', 'Claude Max', sample?.claude, claudeSubscriptionAccounts(sample?.claude).map((account) => ({ ...account, weight: 1 }))],
    ['CODEX', 'Codex', sample?.codex, (sample?.codex?.data ?? []).map((account) => ({ ...account, weight: codexWeight(account.planType) }))],
    ['AGY', 'Antigravity', sample?.agy, agy],
  ];
  // Only pools this installation has (dev 520b8ba95c): a provider with no account is left out.
  return sources.filter(([, , list]) => Boolean((list?.data as unknown[] | undefined)?.length)).map(([tag, label, list, items]) => {
    const failed = Boolean(list?.error || list?.isStale);
    const fiveHour = failed ? null : windowShare(items, '5h');
    const week = failed ? null : windowShare(items, 'weekly');
    const percent = fiveHour ?? week;
    const share = (value: number | null, window: Window) => {
      const at = nextReset(items, window, clock);
      return value == null ? '—' : `${Math.round(value)}%${at ? ` (${t('resets {when}', { when: untilText(at, clock, t)! })})` : ''}`;
    };
    const reason = list?.error ? t('source failed: {error}', { error: list.error }) : list?.isStale ? t('source is stale') : !list ? t('not loaded yet')
      : !items.length ? t('no accounts') : t('no account reports a quota');
    const line = percent == null ? t('{label}: No data ({reason})', { label, reason })
      : `${label}: ${t('5h {share} · week {week}', { share: share(fiveHour, FIVE_HOUR), week: share(week, WEEKLY) })}`;
    return { tag, label, percent, window: fiveHour != null ? '5h' : 'weekly', line } as QuotaPool;
  });
}
/** The pool with the least room left, or null when no pool reports. */
export const leastRoom = (pools: QuotaPool[]): QuotaPool | null =>
  pools.reduce<QuotaPool | null>((low, pool) => pool.percent != null && (!low || pool.percent < low.percent!) ? pool : low, null);
/** The rail tile's tone: 5% or less is red, 20% or less amber. */
export const roomTone = (percent: number | null): 'unknown' | 'critical' | 'warning' | 'healthy' =>
  percent == null ? 'unknown' : percent <= 5 ? 'critical' : percent <= 20 ? 'warning' : 'healthy';
