import { useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { messageOf } from '@/lib/busy';
import { useForegroundPoll } from '@/lib/foreground';
import { ApiError } from '@/lib/http';
import { isChannel } from '@/lib/mobile-link';
import type { ApiProviderAccountList, CliAccountBalance, CodexResetCreditRedemptionResponse } from '@/lib/nous-types';
import { caps, useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import {
  accountCards, apiTotals, countAvailability, atResetText, configuredApiProviders, installedBalance, atResetUnknown, balanceAtReset, leastRoom, lowQuotaText, providerCards, quotaPools, roomTone, shareColor, subscriptionQuotaAtReset,
  untilText, withoutEmails, type AccountCard, type AvailabilityFilter, type AtResetEntry, type ProviderCard, type QuotaPool,
} from '@/lib/quota-logic';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { gatewayProvider } from '@/lib/token-usage';
import { clock, dateClock } from '@/lib/when';
import { Button, IconButton, Notice, text } from '@/ui/kit';
import { useConfirm } from '@/ui/confirm';
import { SignedOut } from '@/ui/signed-out';
import { TokenUsage } from '@/ui/token-usage';

/** The web's shared quota sample lives a minute; the tab reads again as often while it is in front. */
const SAMPLE_MS = 60_000;

/** The dock's Quotas view (NousQuotas.tsx): one card per AI provider (operator 5/11, 6/11), for ADMINs every account too (q-20261114-090634-f3ca), then the API providers. */
export default function QuotasScreen() {
  return <Quotas />;
}

/**
 * The view, or with `only` one provider's screen (operator 9/11 00:01 BKK, nous_msg:d818e183: tap a provider for its full analysis): its card
 * (quota windows, or balance) and its token usage. `only` is a subscription card's key, Copilot's or Kimi Code's label lowercased, or an API
 * provider's id; every card in the view opens its own.
 */
export function Quotas({ only }: { only?: string }) {
  const { conn } = useSession();
  const router = useRouter();
  const { quotas: sample, readQuotas, admin } = useNous();
  const t = useT();
  useForegroundPoll(readQuotas, SAMPLE_MS);

  if (!conn) return <SignedOut />;
  const cards = sample ? providerCards({ codex: sample.codex?.data ?? [], agy: sample.agy?.data ?? [], claude: sample.claude?.data ?? [] }, sample.at) : [];
  // The usage route's own `atReset` (SpaceApp since 31/10 15:06), else the same function over the same accounts here.
  const atReset = (key: ProviderCard['key']): AtResetEntry[] => !sample ? []
    : key === 'codex' ? sample.codex?.atReset ?? subscriptionQuotaAtReset('codex', sample.codex?.data ?? [], sample.at)
    : key === 'claude' ? sample.claude?.atReset ?? subscriptionQuotaAtReset('claude', sample.claude?.data ?? [], sample.at)
    : sample.agy?.atReset ?? subscriptionQuotaAtReset('antigravity', sample.agy?.data ?? [], sample.at);
  const providers = configuredApiProviders(sample?.api?.data);
  const balances = sample ? ([['Copilot', sample.copilot], ['Kimi Code', sample.kimi]] as const).filter(([, balance]) => installedBalance(balance)) : [];
  const totals = apiTotals(providers);
  const low = sample ? lowQuotaText(sample, sample.at, t) : null;
  const pools = sample ? quotaPools(sample, sample.at, t) : [];
  const room = leastRoom(pools);
  // In the view a card opens its provider; on a provider's screen only its own card shows.
  const open = (id: string, label: string, card: ReactNode) => only === undefined ? (
    <Pressable key={id} accessibilityRole="button" accessibilityHint={t('Opens its full usage')} onPress={() => router.push(`/provider/${encodeURIComponent(id)}`)}
      style={({ pressed }) => pressed && styles.pressed}>{card}</Pressable>
  ) : id === only ? <View key={id} accessibilityLabel={label}>{card}</View> : null;
  // ADMINs also get Resources' accounts panel (q-20261114-090634-f3ca, nous_msg:b25f1b9e): every account, its next resets and its Resets button.
  const accounts = admin && sample ? accountCards({ codex: sample.codex?.data ?? [], agy: sample.agy?.data ?? [], claude: sample.claude?.data ?? [] }, sample.at)
    .filter((card) => only === undefined || card.provider === only) : [];
  const accountsPanel = accounts.length ? <Accounts cards={accounts} now={sample!.at} tabs={only === undefined} /> : null;
  const subscriptionCards = cards.map((entry) => open(entry.key, entry.label, <Provider card={entry} now={sample!.at} atReset={atReset(entry.key)}
    unknown={t('unknown ({reason})', { reason: t(atResetUnknown(entry.key, entry.key === 'codex' ? sample!.codex : entry.key === 'claude' ? sample!.claude : sample!.agy)) })} />));
  const balanceCards = balances.map(([label, balance]) => open(label.toLowerCase(), label, <Balance label={label} balance={balance!} now={sample!.at} />));
  const apiRows = providers.map((provider) => open(provider.id, provider.label, <ApiRow provider={provider} full={only !== undefined} />));
  const gateway = only === undefined ? undefined : gatewayProvider(only);
  const found = [...subscriptionCards, ...balanceCards, ...apiRows].some(Boolean);
  if (only !== undefined) return (
    <ScrollView contentContainerStyle={styles.content}>
      {sample?.error ? <Notice text={sample.error} /> : null}
      {!sample ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading quotas')} /> : null}
      {sample && !sample.error && !found ? <Notice text={t("Space could not read this provider's account just now; it reads again every minute.")} /> : null}
      {subscriptionCards}{accountsPanel}{balanceCards}{apiRows}
      {gateway ? <TokenUsage provider={gateway} /> : <Text style={text.muted}>{t('This provider is not reached through Space Gateway, so Space has no token usage for it.')}</Text>}
    </ScrollView>
  );
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {pools.length ? <Room pools={pools} room={room} low={Boolean(low)} /> : null}
        {sample?.error ? <Notice text={sample.error} /> : null}
        {!sample ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading quotas')} /> : null}
        {subscriptionCards}
        {accountsPanel}
        {sample && !cards.length && !providers.length && !balances.length && !sample.error ? <Text style={text.muted}>{t('No AI accounts or API keys are connected in this installation yet.')}</Text> : null}
        {sample ? (
          <>
            {balanceCards}
            {providers.length ? (
              <Text accessibilityRole="header" style={styles.section}>
                {t('API providers · {connected}/{total} connected', { connected: totals.connected, total: totals.total })}{totals.balanceUsd > 0 ? ` · $${totals.balanceUsd.toFixed(2)}` : ''}
              </Text>
            ) : null}
            {apiRows}
            <View style={styles.footer}>
              <Text style={[text.muted, styles.flex]}>{t('Updated {at}', { at: clock(new Date(sample.at).toISOString()) })}</Text>
              <IconButton label={t('Refresh quotas now')} icon="refresh-cw" onPress={() => void readQuotas()} />
            </View>
          </>
        ) : null}
        <TokenUsage />
      </ScrollView>
    </SafeAreaView>
  );
}

const ROOM_TONE = { unknown: colors.muted, critical: colors.danger, warning: colors.warning, healthy: colors.success } as const;
/** The rail's AI quota tile (web 6dc3e9577d): the subscription pool with the least room, then every pool with 5h, week and next resets (its tooltip). */
function Room({ pools, room, low }: { pools: QuotaPool[]; room: QuotaPool | null; low: boolean }) {
  const t = useT();
  const percent = room ? Math.round(room.percent!) : null;
  const tone = low ? colors.danger : ROOM_TONE[roomTone(percent)];
  const summary = room ? t('{label} {percent}% ({window}), the least of {count} providers', { label: room.label, percent: percent!, window: t(room.window), count: pools.filter((pool) => pool.percent != null).length }) : t('No data');
  return (
    <View style={styles.card} accessibilityLabel={t('AI quota left: {summary}', { summary })}>
      <Text style={styles.atResetLabel}>{caps(t('AI quota left'))}</Text>
      <View style={styles.roomHead}>
        {room ? <Text style={[styles.ready, { color: tone, borderColor: tone }]}>{room.tag}</Text> : null}
        <Text style={[styles.roomValue, { color: tone }]}>{percent == null ? t('No data') : `${percent}%`}</Text>
      </View>
      <Text style={text.body}>{summary}</Text>
      {pools.map((pool) => <Text key={pool.tag} style={text.muted}>{pool.line}</Text>)}
    </View>
  );
}

/** "At reset 56% free at Fri 06:00 · on pace" in the pickers' colour, or unknown when no account reports its week. */
function AtReset({ entries, now, unknown }: { entries: AtResetEntry[]; now: number; unknown?: string }) {
  const t = useT();
  return (
    <View style={styles.atReset}>
      <Text style={styles.atResetLabel}>{caps(t('At reset'))}</Text>
      {entries.length ? entries.map((entry) => {
        const line = atResetText(entry, now, t);
        const share = `${Math.round(entry.percent)}%`;
        const at = line.indexOf(share);
        return (
          <Text key={entry.scope ?? 'all'} style={text.body} accessibilityLabel={t('At the current pace, {line}', { line })}>
            {line.slice(0, at)}<Text style={[styles.share, { color: shareColor(entry.percent) }]}>{share}</Text>{line.slice(at + share.length)}
          </Text>
        );
      }) : <Text style={text.muted}>{unknown ?? t('unknown')}</Text>}
    </View>
  );
}

/** Copilot or Kimi Code: the share left at its accounts' reset, or unknown with the server's reason. */
function Balance({ label, balance, now }: { label: string; balance: CliAccountBalance | string; now: number }) {
  const entries = typeof balance === 'string' ? [] : balanceAtReset(balance, now);
  const t = useT();
  return (
    <View style={styles.card} accessibilityLabel={label}>
      <Text style={styles.name}>{label}</Text>
      <AtReset entries={entries} now={now} unknown={typeof balance === 'string' ? t('unknown · {reason}', { reason: balance }) : t('unknown · no account reports its quota period')} />
    </View>
  );
}

type ApiProvider = ApiProviderAccountList['data'][number];
/** The model picker's words for an API key (apiProviderAvailability): the balance or budget left, unknown with the reason. */
function ApiRow({ provider, full }: { provider: ApiProvider; full?: boolean }) {
  const percent = provider.remainingPercent ?? null;
  const money = provider.balance && /^\$/.test(provider.balance) ? provider.balance : null;
  const t = useT();
  const [label, color] = provider.status === 'ERROR' ? [t('Unknown'), colors.muted]
    : provider.status === 'EXHAUSTED' ? [t('No balance'), colors.danger]
    : money ? [t('{money} left', { money }), percent == null ? colors.text : shareColor(percent)]
    : percent == null ? [t('Unknown'), colors.muted] : [t('{percent}% left', { percent: Math.round(percent) }), shareColor(percent)];
  const detail = provider.detail ? withoutEmails(provider.detail) : null;
  const why = label === t('Unknown') ? (detail ? t('Balance not reported · {detail}', { detail }) : t('Balance not reported')) : detail;
  // On its own screen, every field Space keeps for the account (operator 9/11, nous_msg:d818e183: a full analysis of every provider).
  const status = { CONNECTED: t('Connected'), EXHAUSTED: t('Exhausted'), ERROR: t('Error'), UNCONFIGURED: t('No key') }[provider.status];
  const facts: Array<[string, string | null | undefined]> = full ? [
    [t('Status'), status],
    [t('Balance'), provider.balance && provider.currency && !provider.balance.startsWith('$') ? `${provider.balance} ${provider.currency}` : provider.balance],
    [t('Used so far'), provider.usage],
    [t('Limit'), provider.limit],
    [t('Left'), provider.remainingPercent == null ? null : `${Math.round(provider.remainingPercent)}%`],
    // The first three only: a pool's 30-100 models would push its token usage off the screen.
    [t('Models ({count})', { count: provider.models?.length ?? 0 }), provider.models?.length
      ? provider.models.slice(0, 3).join(' · ') + (provider.models.length > 3 ? ` +${provider.models.length - 3}` : '') : null],
    [t('Last checked'), provider.sampledAt ? dateClock(provider.sampledAt) : null],
  ] : [];
  return (
    <View style={styles.apiRow}>
      <View style={styles.apiHead}>
        <Text style={styles.apiName} numberOfLines={full ? undefined : 1}>{provider.label}</Text>
        <Text style={[styles.badge, { color }]}>{label}</Text>
      </View>
      {why ? <Text style={text.muted}>{why}</Text> : null}
      {facts.filter(([, value]) => value).map(([name, value]) => (
        <View key={name} style={styles.fact}>
          <Text style={[text.muted, styles.factName]}>{name}</Text>
          <Text style={[text.body, styles.flex]}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

function Provider({ card, now, atReset, unknown }: { card: ProviderCard; now: number; atReset: AtResetEntry[]; unknown: string }) {
  const t = useT();
  return (
    <View style={styles.card} accessibilityLabel={card.label}>
      <Text style={styles.name}>{card.label}</Text>
      <Text style={styles.atResetLabel}>{caps(t('Left now'))}</Text>
      <Meter label="5h" value={card.fiveHourAverage} resetAt={card.fiveHourResetAt} now={now} />
      <Meter label="Week" value={card.weeklyAverage} resetAt={card.weeklyResetAt} now={now} />
      <AtReset entries={atReset} now={now} unknown={unknown} />
    </View>
  );
}

const OUTCOME: Record<CodexResetCreditRedemptionResponse['outcome'], string> = {
  RESET: 'Reset credit applied. Usage and credits were refreshed.',
  ALREADY_REDEEMED: 'Reset was already applied. Usage and credits were refreshed.',
  NOTHING_TO_RESET: 'The account no longer needs a reset. Usage and credits were refreshed.',
  NO_CREDIT: 'No reset credit is currently available. Usage and credits were refreshed.',
};
const PROVIDER_NAME: Record<AccountCard['provider'], string> = { codex: 'Codex', antigravity: 'Antigravity', claude: 'Claude' };
const STATE_TONE = { available: colors.success, soon: colors.warning, exhausted: colors.danger, unknown: colors.muted, offline: colors.muted } as const;
/**
 * Resources' accounts panel (web ToolbarMetrics accounts, ADMINs): each account's state, windows and next resets, and "Resets N" on Codex and
 * Claude accounts. Spending one is the operator's press alone (nous_msg:734436b0, «Τα reset τα κανω μονο εγω»), after a confirm; a paired phone only shows them.
 */
const FILTERS: Array<[AvailabilityFilter, string]> = [['all', 'All'], ['available', 'Available'], ['soon', 'Back soon'], ['exhausted', 'Exhausted']];
const FILTER_TONE = { all: undefined, available: colors.success, soon: colors.warning, exhausted: colors.danger } as const;
function Accounts({ cards: every, now, tabs }: { cards: AccountCard[]; now: number; tabs: boolean }) {
  const t = useT();
  // Resources' provider tabs (filling the row, wrapping) and its four availability counts, two by two on a phone (q-20261114-093206-2da8, -094131-c1fa).
  const [provider, setProvider] = useState<AccountCard['provider'] | 'all'>('all');
  const [filter, setFilter] = useState<AvailabilityFilter>('all');
  const present = (Object.keys(PROVIDER_NAME) as AccountCard['provider'][]).filter((key) => every.some((card) => card.provider === key));
  const scoped = present.includes(provider as AccountCard['provider']) ? every.filter((card) => card.provider === provider) : every;
  const counts = countAvailability(scoped);
  const cards = filter === 'all' ? scoped : scoped.filter((card) => card.availability.state === filter);
  const { conn, client } = useSession();
  const { readQuotas } = useNous();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  // An unknown outcome keeps its key, so Retry asks the same request again instead of spending a second credit.
  const [retry, setRetry] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const readOnly = isChannel(conn);
  const drop = (accountId: string) => setRetry(({ [accountId]: _gone, ...rest }) => rest);
  const redeem = async (accountId: string, label: string) => {
    if (!conn || busy) return;
    const key = retry[accountId];
    if (!key && !(await confirm({ title: t('Use a reset on {label}?', { label }), message: t('One reset credit gives this account a fresh week now. It cannot be undone.'), confirmLabel: t('Use reset') }))) return;
    const idempotencyKey = key ?? Crypto.randomUUID();
    setBusy(accountId);
    setMessage(null);
    try {
      const result = await client.redeemResetCredit(conn, accountId, idempotencyKey);
      drop(accountId);
      setMessage(t(OUTCOME[result.outcome]));
      await readQuotas();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CODEX_RESET_OUTCOME_UNKNOWN') {
        setRetry((current) => ({ ...current, [accountId]: idempotencyKey }));
        setMessage(t('The reset result is unknown. Retry reset to safely check the same request.'));
      } else {
        drop(accountId);
        setMessage(messageOf(err, t('Reset credit redemption failed.')));
      }
    } finally {
      setBusy(null);
    }
  };
  const state = ({ state: kind, backAt }: AccountCard['availability']) => {
    const when = backAt ? untilText(backAt, now, t) : null;
    return kind === 'available' ? t('Available') : kind === 'unknown' ? t('Unknown') : kind === 'offline' ? t('Not connected')
      : !when ? t('Limit reached') : t(kind === 'soon' ? 'Back {when}' : 'Week exhausted · back {when}', { when });
  };
  return (
    <View style={styles.accounts}>
      {dialog}
      <Text accessibilityRole="header" style={styles.section}>{t('Accounts')}</Text>
      {tabs && present.length > 1 ? (
        <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel={t('Account providers')}>
          {(['all', ...present] as const).map((key) => {
            const selected = key === provider || (key === 'all' && !present.includes(provider as AccountCard['provider']));
            return (
              <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => setProvider(key)} style={[styles.tab, selected && styles.tabOn]}>
                <Text style={[styles.tabText, selected && styles.tabTextOn]} numberOfLines={1}>{key === 'all' ? t('All') : PROVIDER_NAME[key]}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={styles.counts} accessibilityLabel={t('Account availability')}>
        {FILTERS.map(([key, label]) => {
          const selected = key === filter;
          return (
            <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`${t(label)} (${counts[key]})`} onPress={() => setFilter(key)}
              style={[styles.count, selected && styles.tabOn]}>
              <Text style={styles.countValue}>{counts[key]}</Text>
              <Text style={[styles.tabText, selected && styles.tabTextOn]}>{FILTER_TONE[key] ? <Text style={{ color: FILTER_TONE[key] }}>● </Text> : null}{t(label)}</Text>
            </Pressable>
          );
        })}
      </View>
      {!cards.length ? <Text style={text.muted}>{t('No accounts match the active filters.')}</Text> : null}
      {cards.map((card, index) => (
        <View key={`${card.provider}:${card.id}`} style={styles.card} accessibilityLabel={`${PROVIDER_NAME[card.provider]} · ${card.label}`}>
          {card.provider !== cards[index - 1]?.provider ? <Text style={styles.atResetLabel}>{caps(PROVIDER_NAME[card.provider])}</Text> : null}
          <View style={styles.apiHead}>
            <Text style={styles.apiName} numberOfLines={1}>{card.detail ? `${card.label} · ${card.detail}` : card.label}</Text>
            <Text style={[styles.badge, { color: STATE_TONE[card.availability.state] }]}>{state(card.availability)}</Text>
          </View>
          {card.windows.map((window) => (
            <View key={window.label ?? 'all'}>
              {window.label ? <Text style={text.muted}>{window.label}</Text> : null}
              <Meter label="5h" value={window.quota.fiveHourRemainingPercent ?? null} resetAt={window.quota.fiveHourResetAt ?? null} now={now} single />
              <Meter label="Week" value={window.quota.weeklyRemainingPercent ?? null} resetAt={window.quota.weeklyResetAt ?? null} now={now} single />
            </View>
          ))}
          {card.resetId ? (
            <View style={styles.resetRow}>
              {readOnly ? <Text style={text.muted}>{card.credits == null ? t('Resets —') : t('Resets {count}', { count: card.credits })}</Text> : (
                <Button label={busy === card.resetId ? t('Resetting…') : retry[card.resetId] ? t('Retry reset') : card.credits == null ? t('Resets —') : t('Resets {count}', { count: card.credits })}
                  busy={busy === card.resetId} disabled={Boolean(busy) || (!retry[card.resetId] && !card.credits)} onPress={() => void redeem(card.resetId!, card.label)} />
              )}
            </View>
          ) : null}
        </View>
      ))}
      {readOnly && cards.some((card) => card.resetId) ? <Text style={text.muted}>{t('A paired phone only shows the resets; use one with the Google sign-in or on a computer.')}</Text> : null}
      {message ? <Text style={text.muted} accessibilityRole="alert">{message}</Text> : null}
    </View>
  );
}

/** Quota left now in one window (the average over the provider's connected accounts, or one account's when `single`), red under 1 %, amber up to 30 %, and its next reset. */
function Meter({ label, value, resetAt, now, single }: { label: string; value: number | null; resetAt: string | null; now: number; single?: boolean }) {
  const t = useT();
  const tone = value == null ? colors.muted : value < 1 ? colors.danger : value <= 30 ? colors.warning : colors.success;
  const when = resetAt ? untilText(resetAt, now, t) : null;
  return (
    <View>
      <View style={styles.meter} accessibilityRole="progressbar" accessibilityLabel={t(single ? (label === '5h' ? '5-hour quota left' : 'Weekly quota left') : label === '5h' ? 'Average 5-hour quota left' : 'Average weekly quota left')}
        accessibilityValue={value == null ? undefined : { min: 0, max: 100, now: Math.round(value) }}>
        <Text style={styles.meterLabel}>{t(label)}</Text>
        <View style={styles.track}><View style={{ width: `${Math.min(Math.max(value ?? 0, 0), 100)}%`, height: '100%', backgroundColor: tone }} /></View>
        <Text style={styles.meterValue}>{value == null ? '—' : `${Math.round(value)}%`}</Text>
      </View>
      {when ? <Text style={[text.muted, styles.resets]}>{t('resets {when}', { when })}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: space.sm },
  name: { color: colors.text, fontSize: 17, fontWeight: '700' },
  ready: { fontSize: 12, fontWeight: '700', borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2 },
  meter: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  meterLabel: { color: colors.muted, fontSize: 12, width: 40 },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.soft },
  meterValue: { color: colors.text, fontSize: 13, fontWeight: '700', width: 44, textAlign: 'right' },
  resets: { marginLeft: 40 + space.sm },
  section: { color: colors.text, fontSize: 15, fontWeight: '700', paddingTop: space.sm },
  apiRow: { backgroundColor: colors.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: 2 },
  apiHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  apiName: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  badge: { flexShrink: 1, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tab: { flexGrow: 1, minHeight: 36, paddingHorizontal: space.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised },
  tabOn: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  tabText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  tabTextOn: { color: colors.text },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  count: { flexBasis: '45%', flexGrow: 1, minHeight: 48, padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised },
  countValue: { color: colors.text, fontSize: 17, fontWeight: '700' },
  fact: { flexDirection: 'row', gap: space.sm, paddingTop: space.xs },
  factName: { width: 112 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  accounts: { gap: space.md },
  atReset: { gap: 2 },
  resetRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: space.xs },
  atResetLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  share: { fontWeight: '800' },
  roomHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm },
  roomValue: { fontSize: 28, fontWeight: '800' },
});
