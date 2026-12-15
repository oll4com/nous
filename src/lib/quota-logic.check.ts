// Self-check: node src/lib/quota-logic.check.ts. The Quotas tab tells the same as the dock's (operator 31/10 00:50).
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension; Metro and tsc resolve it without.
import { quotaLeftAtReset } from '@space/contracts/gateway';
// @ts-ignore: as above.
import { apiTotals, atResetText, atResetUnknown, balanceAtReset, accountCards, classifyQuota, countAvailability, quotaCapacity, lowQuotaText, providerCards, shareColor, subscriptionQuotaAtReset, untilText } from './quota-logic.ts';

const now = Date.parse('2026-10-31T08:00:00Z');
const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
const hm = (minutes: number) => new Date(now + minutes * 60_000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

// A weekly limit decides first; it is "soon" when it resets within 5 h, else exhausted. Then the 5 h window.
assert.deepEqual(classifyQuota({ fiveHourRemainingPercent: 50, weeklyRemainingPercent: 0, weeklyResetAt: at(120) }, now), { state: 'soon', backAt: at(120) });
assert.deepEqual(classifyQuota({ fiveHourRemainingPercent: 50, weeklyRemainingPercent: 0, weeklyResetAt: at(60 * 30) }, now), { state: 'exhausted', backAt: at(60 * 30) });
assert.deepEqual(classifyQuota({ fiveHourRemainingPercent: 0, fiveHourResetAt: at(40), weeklyRemainingPercent: 60 }, now), { state: 'soon', backAt: at(40) });
assert.equal(classifyQuota({}, now).state, 'unknown');
// One card per provider, never an account (operator 6/11): the windows' averages over connected accounts and each window's next reset.
const cards = providerCards({
  codex: [{ label: 'a@x', fiveHourRemainingPercent: 2, fiveHourResetAt: at(30), weeklyRemainingPercent: 80, weeklyResetAt: at(-5) }, { label: 'b@x', fiveHourRemainingPercent: 60, fiveHourResetAt: at(90), weeklyRemainingPercent: 40 }],
  agy: [
    { id: 'g1', label: 'G1', status: 'CONNECTED', gemini: { fiveHourRemainingPercent: 0, fiveHourResetAt: at(90), weeklyRemainingPercent: 50 }, claude: { fiveHourRemainingPercent: 70, weeklyRemainingPercent: 70 } },
    { id: 'g2', label: 'G2', status: 'EXPIRED', gemini: { fiveHourRemainingPercent: 100, weeklyRemainingPercent: 100 } },
  ],
  claude: [{ label: 'Gateway', status: 'GATEWAY', pool: [{ label: 'lab', fiveHourRemainingPercent: 0, fiveHourResetAt: at(10), weeklyRemainingPercent: 90 }, { label: 'off', signInRequired: true, fiveHourRemainingPercent: 90 }] }],
}, now);
assert.deepEqual(cards.map((card) => card.key), ['codex', 'antigravity', 'claude']);
const [codex, agy, claude] = cards;
assert.deepEqual(Object.keys(codex!).sort(), ['fiveHourAverage', 'fiveHourResetAt', 'key', 'label', 'weeklyAverage', 'weeklyResetAt'], 'no counts, no account names');
assert.equal(codex!.fiveHourAverage, 31);
assert.equal(codex!.fiveHourResetAt, at(30), 'the earliest 5h reset still ahead');
assert.equal(codex!.weeklyResetAt, null, 'a passed reset is no next reset');
assert.equal(agy!.fiveHourAverage, 35, 'G1 only: (0 + 70) / 2; the expired account adds nothing');
// The gateway's pool counts its usable accounts (it was 0/1 ready with no figures before).
assert.equal(claude!.fiveHourAverage, 0);
assert.equal(claude!.weeklyAverage, 90);
assert.equal(claude!.fiveHourResetAt, at(10));
assert.equal(providerCards({ codex: [], agy: [], claude: [] }, now).length, 0, 'no accounts, no cards');
assert.equal(classifyQuota({ fiveHourRemainingPercent: 2, weeklyRemainingPercent: 50 }, now, 3).state, 'soon', 'Resources keeps its account states');

assert.equal(untilText(at(52), now), `in 52m · ${hm(52)}`);
assert.equal(untilText(at(200), now), `in 3h 20m · ${hm(200)}`, 'inside a day the clock follows (web formatUntil)');
assert.equal(untilText(at(120), now), `in 2h · ${hm(120)}`);
assert.ok(!untilText(at(24 * 60), now)!.startsWith('in '), 'a day or more: the date and time');
assert.match(untilText(at(24 * 60 * 3), now)!, /^\d{2}\/\d{2} \d{2}:\d{2}$/, 'a week reset reads dd/MM HH:mm (nous_msg:3c8544d3)');
assert.equal(untilText(at(-1), now), 'now');
assert.deepEqual(apiTotals([{ status: 'CONNECTED', balance: '$12.50' }, { status: 'ERROR', balance: '€3' }, { status: 'CONNECTED', balance: '$0.25' }]), { connected: 2, total: 3, balanceUsd: 12.75 });
// Left at the reset: half the week passed with half used leaves 0 % at this pace; a quarter used leaves 50 % (under pace).
const week = 10_080 * 60_000;
const half = new Date(now + week / 2).toISOString();
assert.equal(Math.round(quotaLeftAtReset([{ remaining: 50, resetAt: half, periodMs: week }], now)!.percent), 0);
const under = quotaLeftAtReset([{ remaining: 75, resetAt: half, periodMs: week }], now)!;
assert.equal(Math.round(under.percent), 50);
assert.equal(under.pace, 'UNDER');
assert.equal(quotaLeftAtReset([{ remaining: null, resetAt: half, periodMs: week }, { remaining: 40, resetAt: at(-5), periodMs: week }], now), null, 'unknown or reset: nothing to say');
// Codex counts every account, Claude only connected ones; Antigravity per model group.
assert.equal(subscriptionQuotaAtReset('claude', [{ status: 'API_KEY', weeklyRemainingPercent: 75, weeklyResetAt: half }], now).length, 0);
assert.equal(subscriptionQuotaAtReset('codex', [{ weeklyRemainingPercent: 75, weeklyResetAt: half }], now).length, 1);
assert.deepEqual(subscriptionQuotaAtReset('antigravity', [{ status: 'CONNECTED', gemini: { weeklyRemainingPercent: 75, weeklyResetAt: half }, claude: {} }], now).map((entry) => entry.scope), ['Gemini']);
assert.match(atResetText({ ...under, scope: null }, now), /^50% free at \d\d\/\d\d \d\d:\d\d · under pace$/);
assert.equal(atResetText({ ...under, resetAt: at(90), scope: 'Gemini' }, now), `Gemini 50% free in 1h 30m · ${hm(90)} · under pace`);
assert.equal(atResetText({ ...under, resetAt: at(90), scope: null, resetCredits: { credits: 4, accounts: 2, weekPercent: 200 } }, now), `50% free in 1h 30m · ${hm(90)} · under pace · +4 resets (≈ +200% of a week)`);
assert.equal(subscriptionQuotaAtReset('codex', [{ weeklyRemainingPercent: 75, weeklyResetAt: half, resetCredits: 1 }], now)[0]?.resetCredits?.weekPercent, 100);
// Copilot's month and Kimi's week from their balance windows; the 5 h window never counts.
const monthly = balanceAtReset({ profiles: [{ usage: { windows: [{ id: 'limit_5h', remainingPercent: 1, resetAt: at(60) }, { id: 'premium', remainingPercent: 75, resetAt: half }] } }] }, now);
assert.equal(monthly.length, 1);
assert.ok(monthly[0]!.percent > 50, 'a month-long period at a quarter used after half a week leaves more than half');
assert.equal(shareColor(0.5), 'hsl(0, 82%, 58%)');
assert.equal(shareColor(100), 'hsl(142, 64%, 52%)');
// Red under 5 % in a subscription window: the lowest first, unknown and refilled windows never count; API providers never do (operator 2/11).
const api = { data: [{ label: 'OpenRouter', status: 'CONNECTED', limit: '$10.00', remainingPercent: 0 }, { label: 'DeepSeek', status: 'EXHAUSTED', limit: '$5.00', remainingPercent: 0 }] };
const withApi = { codex: { data: [{ label: 'a@x', weeklyRemainingPercent: 4, weeklyResetAt: half }, { label: 'b@x', fiveHourRemainingPercent: 2, fiveHourResetAt: at(-1) }] }, api };
assert.equal(lowQuotaText(withApi, now), 'Codex: 4% left (weekly)');
const onlyApi = { codex: { data: [{ label: 'a@x', weeklyRemainingPercent: 30 }] }, api };
assert.equal(lowQuotaText(onlyApi, now), null);
assert.equal(lowQuotaText({ codex: { data: [{ label: 'a@x', weeklyRemainingPercent: 30 }] } }, now), null);
// lowQuotaText counts each Claude window once (brief asevt:Adu9o95_y5Gp): the gateway's pool lists the connected accounts again (stable 2/11).
const pooled = (lab: string, solo: object[] = []) => ({ claude: { data: [
  { label: 'acct', status: 'CONNECTED', fiveHourRemainingPercent: 2, fiveHourResetAt: at(110), weeklyRemainingPercent: 100 },
  { label: 'lab', status: 'CONNECTED', fiveHourRemainingPercent: 4, fiveHourResetAt: lab },
  { label: 'Space Gateway (pooled)', status: 'GATEWAY', pool: [
    { label: 'acct', signInRequired: false, fiveHourRemainingPercent: 2, fiveHourResetAt: at(110), weeklyRemainingPercent: 66 },
    { label: 'lab', signInRequired: false, fiveHourRemainingPercent: 3, fiveHourResetAt: lab }, ...solo] }] } });
assert.equal(lowQuotaText(pooled(at(-1)), now), 'Claude: 2% left (5h)', 'lowQuotaText: Claude 5h once, lab refilled');
assert.equal(lowQuotaText(pooled(at(30), [{ label: 'solo', signInRequired: false, weeklyRemainingPercent: 1, weeklyResetAt: half }]), now),
  'Claude: 1% left (weekly) · 1 more under 5%', 'lowQuotaText: per provider and window, never an account (brief asevt:uSmuQNed-Sfw)');
// No figure at reset says why (web quota-overview.ts).
assert.equal(atResetUnknown('claude', null), 'not read yet');
assert.equal(atResetUnknown('claude', { data: [{ status: 'API_KEY' }] }), 'no connected account');
assert.equal(atResetUnknown('codex', { data: [] }), 'no account reported');
assert.equal(atResetUnknown('antigravity', { data: [{ status: 'CONNECTED', gemini: {}, claude: {} }] }), 'no weekly usage reported');
assert.equal(atResetUnknown('codex', { data: [{ weeklyRemainingPercent: 40 }] }), 'no weekly reset time reported');

// The least-room pool (web 6dc3e9577d): Antigravity without its Gemini group still counts; API budgets never take part; each Claude account once.
// @ts-ignore: as above.
import { claudeSubscriptionAccounts, configuredApiProviders, installedBalance, leastRoom, quotaPools, roomTone, withoutEmails } from './quota-logic.ts';
const pools = quotaPools({
  claude: { data: [{ label: 'acct', email: 'acct@x.example', status: 'CONNECTED', fiveHourRemainingPercent: 42, fiveHourResetAt: at(90), weeklyRemainingPercent: 70, weeklyResetAt: at(60 * 30) },
    { label: 'Gateway', status: 'GATEWAY', pool: [{ label: 'acct', signInRequired: false, fiveHourRemainingPercent: 1, weeklyRemainingPercent: 1 }] }] },
  codex: { data: [{ label: 'a', planType: 'pro', fiveHourRemainingPercent: 90, weeklyRemainingPercent: 50 }, { label: 'b', planType: 'plus', fiveHourRemainingPercent: 90, weeklyRemainingPercent: 100 }] },
  agy: { data: [{ id: 'g', label: 'G', status: 'CONNECTED', tier: 'Free', gemini: null, claude: { fiveHourRemainingPercent: null, weeklyRemainingPercent: 60 } },
    { id: 'h', label: 'H', status: 'CONNECTED', tier: 'Pro', gemini: { fiveHourRemainingPercent: null, weeklyRemainingPercent: null }, claude: { fiveHourRemainingPercent: 80, weeklyRemainingPercent: 60 } }] },
}, now);
assert.deepEqual(pools.map((pool) => [pool.tag, pool.percent === null ? null : Math.round(pool.percent), pool.window]), [['CLAUDE', 42, '5h'], ['CODEX', 52, '5h'], ['AGY', 60, '5h']]);
assert.equal(pools[0]!.line, `Claude Max: 5h 42% (resets in 1h 30m · ${hm(90)}) · week 70% (resets Sun 14:00)`.replace('Sun 14:00', untilText(at(60 * 30), now)!), 'acct once: the pool repeat is left out');
assert.equal(Math.round(quotaPools({ codex: { data: [{ label: 'a', planType: 'pro', weeklyRemainingPercent: 50 }, { label: 'b', weeklyRemainingPercent: 100 }] } }, now)[0]!.percent!), 52, 'week by tier: (20*50 + 100) / 21');
assert.doesNotMatch(pools.map((pool) => pool.line).join('\n'), /account|partial|without/, 'per provider only: no account counts (operator 6/11)');
assert.equal(leastRoom(pools)?.label, 'Claude Max');
// Only pools this installation has (dev 520b8ba95c): a provider with no account, or none loaded, is no pool.
assert.deepEqual(quotaPools({ agy: { data: [], error: 'boom' } }, now), []);
assert.deepEqual(quotaPools(null, now), []);
assert.equal(quotaPools({ agy: { data: [{ id: 'g', label: 'G', status: 'CONNECTED', tier: 'Free', gemini: null, claude: { fiveHourRemainingPercent: null, weeklyRemainingPercent: null } }] } }, now)[0]!.line, 'Antigravity: No data (no account reports a quota)');
assert.equal(leastRoom(quotaPools(null, now)), null);
// An API provider without a key is not in this installation; Copilot/Kimi show for an account or a failure, not switched off or empty.
assert.deepEqual(configuredApiProviders([{ id: 'a', status: 'CONNECTED' }, { id: 'b', status: 'UNCONFIGURED' }, { id: 'c', status: 'ERROR' }]).map((p) => p.id), ['a', 'c']);
assert.deepEqual(configuredApiProviders(null), []);
assert.deepEqual([installedBalance({ profiles: [{}] }), installedBalance({ profiles: [] }), installedBalance('SpaceApp could not be reached.'), installedBalance(null)], [true, false, true, false]);
assert.deepEqual([roomTone(5), roomTone(20), roomTone(21), roomTone(null)], ['critical', 'warning', 'healthy', 'unknown']);
assert.deepEqual(claudeSubscriptionAccounts({ data: [{ label: 'Work', email: 'nik@x', status: 'CONNECTED' }, { label: 'GW', status: 'GATEWAY', pool: [{ label: 'nik' }, { label: 'lab' }, { label: 'off', signInRequired: true }] }] }).map((account) => account.label), ['Work', 'lab']);
assert.equal(withoutEmails('Credits: $4.77 · Used: $5.00 · Account: someone@mail.example (Limited tier)'), 'Credits: $4.77 · Used: $5.00 · (Limited tier)');
assert.equal(withoutEmails('Key of a.b+c@sub.x.example · Budget $5'), 'Key of · Budget $5');
assert.equal(withoutEmails('Budget $5 · a@b.example'), 'Budget $5');
console.log('quota-logic: ok');

// Claude reset credits (SpaceApp f08e447ae5): a spent week with a credit at hand is "Limit reached", each credit counts as a week,
// one reset row per Space Gateway account (never the GATEWAY pool row, never an e-mail), available first.
assert.deepEqual(classifyQuota({ fiveHourRemainingPercent: 50, weeklyRemainingPercent: 0, weeklyResetAt: at(60 * 30), resetCredits: 2 }, now), { state: 'soon', backAt: null });
assert.equal(quotaCapacity([{ fiveHourRemainingPercent: 90, weeklyRemainingPercent: 0, resetCredits: 1 }]), 90);
assert.equal(quotaCapacity([{ weeklyRemainingPercent: 10, resetCredits: 2 }]), 100);
assert.equal(quotaCapacity([{ weeklyRemainingPercent: 10 }, {}]), 10);
assert.equal(quotaCapacity([{}]), -1);
// Resources' accounts panel (ADMINs, q-20261114-090634-f3ca): every account, no e-mail, available first; resets on Codex ids and Gateway accounts.
const accounts = accountCards({
  codex: [{ id: 'cx-1', label: 'a@x.example', planType: 'pro', fiveHourRemainingPercent: 2, fiveHourResetAt: at(30), weeklyRemainingPercent: 80, resetCredits: 1 }, { id: 'cx-2', label: 'b', weeklyRemainingPercent: 50 }],
  agy: [{ id: 'ag-1', email: 'g@x.example', status: 'CONNECTED', tier: 'pro', gemini: { weeklyRemainingPercent: 0, weeklyResetAt: at(60) }, claude: { fiveHourRemainingPercent: 70 } }, { id: 'ag-2', label: 'off', status: 'EXPIRED' }],
  claude: [
    { label: 'max@example.invalid', status: 'CONNECTED', gatewayAccountId: 'gw-1', weeklyRemainingPercent: 0, weeklyResetAt: at(60 * 30), resetCredits: 0 },
    { label: 'second', status: 'CONNECTED', gatewayAccountId: 'gw-2', fiveHourRemainingPercent: 80, weeklyRemainingPercent: 40, resetCredits: 3 },
    { label: 'pool', status: 'GATEWAY', gatewayAccountId: 'gw-3', resetCredits: 5 },
    { label: 'held', status: 'NOT_CONNECTED', weeklyRemainingPercent: 10 },
    { label: 'gone', status: 'NOT_CONNECTED' },
  ],
}, now);
assert.deepEqual(accounts.map((card) => [card.provider, card.label, card.availability.state, card.resetId, card.credits]), [
  ['codex', 'b', 'available', 'cx-2', null], ['codex', 'a', 'soon', 'cx-1', 1],
  ['antigravity', 'g', 'available', null, null], ['antigravity', 'off', 'offline', null, null],
  ['claude', 'second', 'available', 'gw-2', 3], ['claude', 'held', 'available', null, null], ['claude', 'max', 'exhausted', 'gw-1', 0], ['claude', 'gone', 'offline', null, null],
]);
assert.equal(accounts[0]!.windows.length, 1);
assert.deepEqual(accounts[2]!.windows.map((window) => window.label), ['Gemini', 'Claude · GPT']);
assert.equal(accounts[1]!.detail, 'Pro');
assert.ok(accounts.every((card) => !card.label.includes('@')), 'never an e-mail');
assert.deepEqual(countAvailability(accounts), { all: 8, available: 4, soon: 1, exhausted: 1 }, 'offline and unknown count only in All');
