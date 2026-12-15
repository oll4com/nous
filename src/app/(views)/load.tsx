import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { rangeFits, trendOf } from '@/lib/load-logic';
import type { NousLoad, NousLoadAverage, NousLoadRange } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { uiState, useRemembered } from '@/lib/ui-state';
import { clock } from '@/lib/when';
import { Chips } from '@/ui/chips';
import { LoadWave } from '@/ui/load-wave';
import { Notice, text } from '@/ui/kit';
import { SignedOut } from '@/ui/signed-out';

/**
 * The dock's Load tab (NousLoad.tsx, AGENTS.md "Nous Load"): the share of the server's capacity and of the token pools in use, as a
 * flowing graph with no numbers on it, the parts as bars and the averages. Read every 10 s and moving only while the tab is shown.
 */
const RANGES: Array<{ id: NousLoadRange; label: string }> = [{ id: '1h', label: '1 h' }, { id: '24h', label: '24 h' }, { id: '7d', label: '7 days' }, { id: '30d', label: '30 days' }];
const RANGE_WORDS: Record<NousLoadRange, string> = { '1h': 'the last hour', '24h': 'the last 24 hours', '7d': 'the last 7 days', '30d': 'the last 30 days' };
const POLL_MS = 10_000;
const whole = (value: number | null) => (value === null ? '–' : `${Math.round(value)}%`);
// The last answer per range shows at once when the tab opens again, after a restart too (the web keeps it in localStorage).
const lastRead = (range: NousLoadRange) => (uiState.get(`load.last:${range}`) as NousLoad | undefined) ?? null;

export default function LoadScreen() {
  const { conn, client } = useSession();
  const { historyDays } = useNous();
  const t = useT();
  // No range longer than the History period (operator 1/11 03:37 BKK): a remembered longer one falls back to the longest that fits.
  const ranges = RANGES.filter((entry) => rangeFits(entry.id, historyDays));
  const [remembered, setRange] = useRemembered<NousLoadRange>('load.range', '1h', (value) => RANGES.some((entry) => entry.id === value));
  const range = ranges.some((entry) => entry.id === remembered) ? remembered : ranges.at(-1)!.id;
  const [load, setLoad] = useState<NousLoad | null>(() => lastRead(range));
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => { setLoad(lastRead(range)); }, [range]);
  useFocusEffect(useCallback(() => {
    if (!conn) return;
    let stopped = false;
    setShown(AppState.currentState === 'active');
    const read = () => void client.load(conn, range).then((next) => {
      if (stopped) return;
      uiState.set(`load.last:${range}`, next);
      setLoad(next);
      setError(null);
    }, (failure: unknown) => { if (!stopped) setError(messageOf(failure, t('The load could not be read.'))); });
    read();
    const timer = setInterval(() => { if (AppState.currentState === 'active') read(); }, POLL_MS);
    const sub = AppState.addEventListener('change', (next) => setShown(next === 'active'));
    return () => { stopped = true; clearInterval(timer); sub.remove(); setShown(false); };
  }, [conn, client, range, t]));

  if (!conn) return <SignedOut />;
  if (!load) {
    return (
      <View style={[styles.screen, styles.center]}>
        {error ? <Notice text={error} /> : <ActivityIndicator color={colors.accent} accessibilityLabel={t('Reading the load')} />}
      </View>
    );
  }
  const overall = load.overall ?? 0;
  const { averages } = load;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Chips label={t('Load range')} value={range} options={ranges.map((entry) => ({ ...entry, label: t(entry.label) }))} onChange={setRange} />
        <LoadWave values={load.series.map((point) => point.value)} target={load.target} animate={shown}
          label={t('Share of capacity in use over {range}; {now} now, target {target}%', { range: t(RANGE_WORDS[range]), now: whole(load.overall), target: load.target })} />
        <View style={styles.now} accessibilityLiveRegion="polite">
          <Text style={styles.percent}>{Math.round(overall)}<Text style={styles.percentSign}>%</Text></Text>
          <View style={styles.flex}>
            <Text style={text.muted}>{t('of capacity in use · target {target}%', { target: load.target })}</Text>
            {load.limit ? <Text style={styles.limit}>{t('At a limit: {limit}', { limit: load.limit })}</Text>
              : load.overall !== null ? <Text style={styles.headroom}>{overall < load.target ? t('{points}% headroom to use', { points: Math.round(load.target - overall) }) : t('At or above the target')}</Text> : null}
          </View>
        </View>
        <View style={styles.parts} accessibilityLabel={t('Parts')}>
          {load.parts.map((part) => (
            <View key={part.key} style={styles.part} accessibilityLabel={`${part.label}: ${whole(part.percent)}, ${part.detail}`}>
              <View style={styles.partHead}>
                <Text style={styles.partLabel}>{part.label}</Text>
                <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.min(100, Math.max(0, part.percent ?? 0))}%` }]} /></View>
                <Text style={styles.partValue}>{whole(part.percent)}</Text>
              </View>
              <Text style={text.muted} numberOfLines={2}>{part.detail}</Text>
            </View>
          ))}
        </View>
        <View style={styles.averages} accessibilityLabel={t('Averages')}>
          <Average label={t('Last hour')} average={averages.hour} versus={t('the hour before')} />
          <Average label={t('Today')} average={averages.today} versus={t('yesterday')} />
          <Average label={t('7 days')} average={averages.week} versus={t('the 7 days before')} />
          <Average label={t('30 days')} average={averages.month} versus={t('the 30 days before')} />
        </View>
        <View style={styles.footer}>
          <Text style={text.muted}>{averages.bestDay ? t('Best day {day}: {value}%', { day: averages.bestDay.day, value: Math.round(averages.bestDay.value) }) : t('No full day yet')}</Text>
          <Text style={text.muted}>{error ?? (load.at ? t('Updated {at}', { at: clock(load.at) }) : t('No sample yet'))}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Average({ label, average, versus }: { label: string; average: NousLoadAverage; versus: string }) {
  const t = useT();
  const move = trendOf(average.value, average.previous);
  const said = !move ? '' : move.trend === 'flat' ? t('about the same as {versus}', { versus })
    : t(move.trend === 'up' ? 'up {change} points from {versus}' : 'down {change} points from {versus}', { change: Math.abs(move.change), versus });
  return (
    <View style={styles.average} accessibilityLabel={`${label}: ${whole(average.value)}${said ? `, ${said}` : ''}`}>
      <Text style={text.muted}>{label}</Text>
      <View style={styles.averageRow}>
        <Text style={styles.averageValue}>{whole(average.value)}</Text>
        {move ? (
          <Text style={[styles.trend, { color: move.trend === 'up' ? colors.warning : move.trend === 'down' ? colors.success : colors.muted }]}>
            {move.trend === 'up' ? '▲' : move.trend === 'down' ? '▼' : '▬'}{move.trend === 'flat' ? '' : ` ${Math.abs(move.change)}`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.xl },
  content: { padding: space.lg, gap: space.md },
  flex: { flex: 1 },
  now: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  percent: { color: colors.text, fontSize: 40, fontWeight: '800' },
  percentSign: { fontSize: 20, fontWeight: '700', color: colors.muted },
  headroom: { color: colors.success, fontSize: 14, fontWeight: '600' },
  limit: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  parts: { gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
  part: { gap: 2 },
  partHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  partLabel: { color: colors.text, fontSize: 14, fontWeight: '600', width: 84 },
  bar: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.soft },
  barFill: { height: '100%', backgroundColor: colors.accent },
  partValue: { color: colors.text, fontSize: 13, fontWeight: '700', width: 44, textAlign: 'right' },
  averages: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  average: { flexGrow: 1, flexBasis: 140, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: 2 },
  averageRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  averageValue: { color: colors.text, fontSize: 20, fontWeight: '800' },
  trend: { fontSize: 13, fontWeight: '700' },
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.sm },
});
