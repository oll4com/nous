import type { NousScore, NousScoreHistory, NousScoreRange, NousScoreTile } from '@space/contracts/nous';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { rangeFits, scoreBounds, scoreRows, signedPoints } from '@/lib/load-logic';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { useRemembered } from '@/lib/ui-state';
import { clock } from '@/lib/when';
import { Chips } from '@/ui/chips';
import { Notice, text } from '@/ui/kit';
import { LoadWave } from '@/ui/load-wave';
import { SignedOut } from '@/ui/signed-out';

/**
 * The dock's Score tab (NousScore.tsx, compact since 96fe0c6f5c, operator 5/11 10:36 BKK): the score with its 24 h and 7 day change, a
 * still graph, then ONE list of what gives and costs points, biggest cost first with its share; a row opens its detail and items only on a
 * tap. The least load: the score is read every 5 minutes while the tab is shown and the app in front; the history only on a range change or
 * a newer score.
 */
const RANGES: Array<{ id: NousScoreRange; label: string }> = [{ id: '24h', label: '24 h' }, { id: '7d', label: '7 days' }, { id: '30d', label: '30 days' }];
const RANGE_WORDS: Record<NousScoreRange, string> = { '24h': 'the last 24 hours', '7d': 'the last 7 days', '30d': 'the last 30 days' };
const POLL_MS = 5 * 60_000;
const toneOf = (value: number) => (value < 0 ? colors.danger : value > 0 ? colors.success : colors.muted);

export default function ScoreScreen() {
  const { conn, client } = useSession();
  const { historyDays } = useNous();
  const t = useT();
  const ranges = RANGES.filter((entry) => rangeFits(entry.id, historyDays));
  const [remembered, setRange] = useRemembered<NousScoreRange>('score.range', '24h', (value) => RANGES.some((entry) => entry.id === value));
  const range = ranges.some((entry) => entry.id === remembered) ? remembered : '24h';
  const [score, setScore] = useState<NousScore | null>(null);
  const [history, setHistory] = useState<NousScoreHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<NousScoreTile['key'] | null>(null);
  useFocusEffect(useCallback(() => {
    if (!conn) return;
    let stopped = false;
    let seenAt: string | null = null;
    const failed = (failure: unknown) => { if (!stopped) setError(messageOf(failure, t('The score could not be read.'))); };
    const readHistory = () => void client.scoreHistory(conn, range).then((next) => { if (!stopped) setHistory(next); }, failed);
    const read = () => void client.score(conn).then((next) => {
      if (stopped) return;
      setScore(next);
      setError(null);
      // A newer score is a newer snapshot: only then is the history read again.
      if (seenAt && next.at !== seenAt) readHistory();
      seenAt = next.at;
    }, failed);
    read();
    readHistory();
    const timer = setInterval(() => { if (AppState.currentState === 'active') read(); }, POLL_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [conn, client, range, t]));
  const values = useMemo(() => history?.points.map((point) => point.value) ?? (score ? [score.score] : []), [history, score]);
  // The rows are the chosen range's own (dock 68fdb34d60, operator nous_msg:cf45a823); the headline and graph stay the 7 days' score.
  const shown = score?.periods?.[range] ?? score;
  const rows = useMemo(() => (shown ? scoreRows(shown.tiles) : []), [shown]);

  if (!conn) return <SignedOut />;
  if (!score) {
    return (
      <View style={[styles.screen, styles.center]}>
        {error ? <Notice text={error} /> : <ActivityIndicator color={colors.accent} accessibilityLabel={t('Reading the score')} />}
      </View>
    );
  }
  const widest = Math.max(1, ...rows.map((row) => Math.abs(row.points)));
  const share = (value: number) => (value < 0.5 ? '<1 %' : `${Math.round(value)} %`);
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.head} accessibilityLiveRegion="polite">
          <Text style={[styles.value, { color: score.score < 0 ? colors.danger : colors.text }]} accessibilityLabel={t('Score: {points} points', { points: signedPoints(score.score) })}>
            {score.score < 0 ? '−' : ''}{Math.abs(Math.round(score.score)).toLocaleString('en-US')}<Text style={styles.unit}> {t('pts')}</Text>
          </Text>
          <View style={styles.changes}>
            <Change label={t('24 h')} value={score.change24h} />
            <Change label={t('7 d')} value={score.change7d} />
          </View>
        </View>
        <Chips label={t('Score range')} value={range} options={ranges.map((entry) => ({ ...entry, label: t(entry.label) }))} onChange={setRange} />
        <LoadWave values={values} target={0} bounds={scoreBounds(values)} animate={false}
          label={t('Score over {range}; {now} now', { range: t(RANGE_WORDS[range]), now: signedPoints(score.score) })} />
        {shown && shown !== score ? <Text style={text.muted}>{t(range === '24h' ? 'Over the last 24 hours: {points} pts' : 'Over the last 30 days: {points} pts', { points: signedPoints(shown.score) })}</Text> : null}
        <View style={styles.list} accessibilityLabel={t('Breakdown')}>
          {rows.map((row) => {
            const expanded = open === row.key;
            return (
              <View key={row.key}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
                  accessibilityLabel={`${row.label}: ${signedPoints(row.points)}${row.share === null ? '' : `, ${share(row.share)}`}`}
                  onPress={() => setOpen(expanded ? null : row.key)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                  <View style={styles.rowLine}>
                    <Text style={styles.rowLabel}>{row.label}</Text>
                    <Text style={[styles.rowValue, { color: toneOf(row.points) }]}>{signedPoints(row.points)}</Text>
                    <Text style={styles.rowShare}>{row.share === null ? '' : share(row.share)}</Text>
                  </View>
                  {/* The bar is a thin line under its row, so it stays at every width (dock 2a0b63d675). */}
                  <View style={styles.track}><View style={[styles.fill, { width: `${(Math.abs(row.points) / widest) * 100}%`, backgroundColor: toneOf(row.points) }]} /></View>
                </Pressable>
                {expanded ? (
                  <View style={styles.more}>
                    <Text style={text.muted}>{row.share === null ? '' : `${t('{share} of the negative', { share: share(row.share) })} · `}{row.detail}</Text>
                    {row.items.map((item, index) => (
                      <View key={`${item.id ?? 'item'}-${index}`} style={styles.item}>
                        <View style={styles.rowLine}>
                          <Text style={[text.body, styles.flex]}>{item.label}{item.id ? <Text style={text.muted}> {item.id}</Text> : null}</Text>
                          <Text style={[styles.rowValue, { color: toneOf(item.points) }]}>{signedPoints(item.points)}</Text>
                        </View>
                        <Text style={text.muted}>{item.detail}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
        <View style={styles.footer}>
          <Text style={text.muted}>{t('Recomputed every 15 minutes and 2 minutes after you write; kept 30 days')}</Text>
          <Text style={text.muted}>{error ?? t('Updated {at}', { at: clock(score.at) })}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Change({ label, value }: { label: string; value: number | null }) {
  const t = useT();
  const trend = value === null ? null : value > 0.4 ? 'up' : value < -0.4 ? 'down' : 'flat';
  const said = value === null ? t('{label}: no data yet', { label }) : trend === 'flat' ? t('{label}: about the same', { label })
    : t(trend === 'up' ? '{label}: up {points} points' : '{label}: down {points} points', { label, points: Math.abs(Math.round(value * 10) / 10) });
  return (
    <Text style={[styles.change, { color: trend === 'up' ? colors.success : trend === 'down' ? colors.danger : colors.muted }]} accessibilityLabel={said}>
      {trend === 'up' ? '▲ ' : trend === 'down' ? '▼ ' : ''}{value === null ? '–' : signedPoints(value)} <Text style={styles.changeLabel}>{label}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.xl },
  content: { padding: space.lg, gap: space.md },
  flex: { flex: 1 },
  pressed: { opacity: 0.75 },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  value: { fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  unit: { fontSize: 18, fontWeight: '700', color: colors.muted },
  changes: { flexDirection: 'row', gap: space.md },
  change: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  changeLabel: { fontSize: 12, fontWeight: '500', color: colors.muted },
  list: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md, paddingVertical: space.xs },
  row: { minHeight: 44, justifyContent: 'center', gap: 4, paddingVertical: space.xs },
  rowLine: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  rowLabel: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '600' },
  rowValue: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rowShare: { width: 44, color: colors.muted, fontSize: 12, textAlign: 'right', fontVariant: ['tabular-nums'] },
  track: { height: 3, borderRadius: 2, backgroundColor: colors.soft, overflow: 'hidden' },
  fill: { height: 3, borderRadius: 2 },
  more: { gap: space.sm, paddingBottom: space.sm, paddingLeft: space.sm, borderLeftWidth: 2, borderLeftColor: colors.border },
  item: { gap: 2 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.sm },
});
