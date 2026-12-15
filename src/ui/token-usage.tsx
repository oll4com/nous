import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/lib/http';
import { messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { rangeFits } from '@/lib/load-logic';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import {
  changeAgainstBefore, changeOf, dailyTokens, tokens, tokenTotal, TOKEN_USAGE_PERIODS, TOKEN_USAGE_SPAN, usd,
  type TokenUsageBreakdown, type TokenUsageFigures, type TokenUsagePeriod,
} from '@/lib/token-usage';
import { useRemembered } from '@/lib/ui-state';
import { clock } from '@/lib/when';
import { Chips } from '@/ui/chips';
import { text } from '@/ui/kit';
import { LoadWave } from '@/ui/load-wave';

/**
 * Quotas › Token usage (dock c14a6a8dfa NousTokenUsage.tsx, operator 5/11 17:26 BKK): who used the tokens per day, week and month: each
 * process, each provider, a graph per day in the Load style and what grew against the span before. Read every minute while
 * Quotas is shown; a SpaceApp without the route (404) shows nothing. With `provider` (a Space Gateway provider) only its usage, by model
 * (operator 9/11 00:01 BKK, nous_msg:d818e183).
 */
export function TokenUsage({ provider }: { provider?: string }) {
  const { conn, client } = useSession();
  const { historyDays } = useNous();
  const t = useT();
  const periods = TOKEN_USAGE_PERIODS.filter((entry) => rangeFits(entry.days, historyDays));
  const [chosen, setPeriod] = useRemembered<TokenUsagePeriod>('tokenUsage.period', 'day', (value) => TOKEN_USAGE_PERIODS.some((entry) => entry.id === value));
  const period = periods.some((entry) => entry.id === chosen) ? chosen : 'day';
  const [data, setData] = useState<TokenUsageBreakdown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [unfiltered, setUnfiltered] = useState(false);
  useFocusEffect(useCallback(() => {
    if (!conn) return;
    let stopped = false;
    const read = () => void client.tokenUsage(conn, period, provider).then((next) => { if (!stopped) { setData(next); setError(null); } }, (failure: unknown) => {
      if (stopped) return;
      if (failure instanceof ApiError && failure.status === 404) setMissing(true);
      // A SpaceApp before 9/11 refuses the unknown `provider` query.
      else if (provider && failure instanceof ApiError && failure.status === 400) setUnfiltered(true);
      else setError(messageOf(failure, t('Token usage could not be read.')));
    });
    read();
    const timer = setInterval(() => { if (AppState.currentState === 'active') read(); }, 60_000);
    return () => { stopped = true; clearInterval(timer); };
  }, [conn, client, period, provider, t]));
  const shown = data?.period === period && data.provider === provider ? data : null;
  const daily = useMemo(() => (shown ? dailyTokens(shown) : []), [shown]);
  if (missing) return null;
  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={styles.title}>{t('Token usage')}</Text>
      <Chips label={t('Token usage period')} value={period} options={periods.map((entry) => ({ id: entry.id, label: t(entry.label) }))} onChange={setPeriod} />
      {unfiltered ? <Text style={text.muted}>{t('This SpaceApp does not break token usage down by provider yet; it does once it is updated.')}</Text>
        : shown ? <Breakdown data={shown} daily={daily} /> : <Text style={text.muted}>{error ?? t('Reading token usage…')}</Text>}
    </View>
  );
}

function Breakdown({ data, daily }: { data: TokenUsageBreakdown; daily: number[] }) {
  const t = useT();
  const total = tokenTotal(data.totals);
  const change = changeAgainstBefore(data);
  const top = Math.max(1, ...daily);
  const span = t(TOKEN_USAGE_SPAN[data.period]);
  return (
    <>
      <LoadWave values={daily.length ? daily : [0]} target={top} bounds={[0, top]} animate={false}
        label={t('Tokens per day over {span}: {values}', { span, values: daily.map(tokens).join(', ') })} />
      <View accessibilityLiveRegion="polite">
        <Text style={styles.total}>{tokens(total)}</Text>
        <Text style={text.muted}>{t('tokens {span} · {requests} requests · {cost}', { span, requests: data.totals.requests.toLocaleString('en-US'), cost: usd(data.totals.costUsd) })}</Text>
        <Change change={change} line={(percent) => t('{percent}% against the same span before ({before})', { percent, before: tokens(tokenTotal(data.previousTotals)) })} />
        <Change change={changeOf(data.totals.requests, data.previousTotals.requests)}
          line={(percent) => t('Requests {percent}% against the span before ({before})', { percent, before: data.previousTotals.requests.toLocaleString('en-US') })} />
        <Change change={changeOf(data.totals.costUsd, data.previousTotals.costUsd)}
          line={(percent) => t('Cost {percent}% against the span before ({before})', { percent, before: usd(data.previousTotals.costUsd) })} />
        <Text style={text.muted}>{t('Input {input}, of it cache re-read {cached} · output {output}', { input: tokens(data.totals.inputTokens), cached: tokens(data.totals.cachedInputTokens), output: tokens(data.totals.outputTokens) })}</Text>
      </View>
      <Rows title={t('By process')} total={total} rows={data.processes.map((row) => ({ ...row, name: row.label, note: row.detail }))} />
      {data.provider ? null : <Rows title={t('By provider')} total={total} rows={data.providers.map((row) => ({ ...row, name: row.key, note: null }))} />}
      <Rows title={t('By model')} total={total} rows={(data.models ?? []).map((row) => ({ ...row, name: row.key, note: null }))} />
      <Text accessibilityRole="header" style={styles.heading}>{t('Grew most against the span before')}</Text>
      {data.risers.length ? data.risers.map((row) => (
        <View key={row.key} style={styles.line} accessible accessibilityLabel={`${row.label}: ${tokens(row.before)} → ${tokens(row.tokens)}`}>
          <Text style={[text.body, styles.flex]} numberOfLines={1}>{row.label}</Text>
          <Text style={styles.value}>{tokens(row.before)} → {tokens(row.tokens)}</Text>
        </View>
      )) : <Text style={text.muted}>{t('Nothing grew.')}</Text>}
      <Text style={text.muted}>{t('Space Gateway request logs · days in {zone}', { zone: data.timeZone })} · {t('Updated {at}', { at: clock(data.until) })}</Text>
    </>
  );
}

/** "▲ 12% against the same span before (1.2M)" for tokens, requests or cost; nothing when there was nothing before. */
function Change({ change, line }: { change: number | null; line: (percent: number) => string }) {
  return change === null ? null : <Text style={text.muted}>{change >= 0 ? '▲' : '▼'} {line(Math.abs(change))}</Text>;
}

function Rows({ title, total, rows }: { title: string; total: number; rows: Array<TokenUsageFigures & { key: string; name: string; note: string | null }> }) {
  const t = useT();
  if (!rows.length) return null;
  return (
    <>
      <Text accessibilityRole="header" style={styles.heading}>{title}</Text>
      {rows.map((row) => {
        const used = tokenTotal(row);
        const share = total ? (used / total) * 100 : 0;
        const perRequest = tokens(row.requests ? row.inputTokens / row.requests : 0);
        const detail = `${share.toFixed(1)}% · ${t('{count} req', { count: row.requests.toLocaleString('en-US') })} · ${perRequest}/req · ${usd(row.costUsd)}${row.note ? ` · ${row.note}` : ''}`;
        return (
          <View key={row.key} style={styles.row} accessible accessibilityLabel={`${row.name}: ${tokens(used)}, ${detail}`}>
            <View style={styles.line}>
              <Text style={[styles.name, styles.flex]} numberOfLines={2}>{row.name}</Text>
              <Text style={styles.value}>{tokens(used)}</Text>
            </View>
            <View style={styles.track}><View style={[styles.fill, { width: `${share}%` }]} /></View>
            <Text style={styles.detail}>{detail}</Text>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  heading: { color: colors.text, fontSize: 14, fontWeight: '700', marginTop: space.sm },
  total: { color: colors.text, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  flex: { flex: 1 },
  row: { gap: 4, paddingVertical: 2 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  name: { color: colors.text, fontSize: 14, fontWeight: '600' },
  value: { color: colors.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  detail: { color: colors.muted, fontSize: 12 },
  track: { height: 3, borderRadius: 2, backgroundColor: colors.soft, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2, backgroundColor: colors.accent },
});
