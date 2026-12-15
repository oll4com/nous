import Feather from '@expo/vector-icons/Feather';
import type { NousCryptoReport, NousCryptoRow, NousCryptoVerdict } from '@space/contracts/nous-reports';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useForegroundPoll } from '@/lib/foreground';
import { attempt, messageOf } from '@/lib/busy';
import { VERDICTS, VERDICT_ORDER, cryptoTest, daysRun, matchesMethod, registryField, type CryptoFilter } from '@/lib/crypto-logic';
import { caps, useT, type Translate } from '@/lib/i18n';
import { share } from '@/lib/jobs-logic';
import { useSession } from '@/lib/session';
import { useRemembered } from '@/lib/ui-state';
import { colors, radius, space } from '@/lib/theme';
import { dateClock } from '@/lib/when';
import { Button, Notice, text } from '@/ui/kit';
import { Bar, Section, Table } from '@/ui/nous-jobs';
import { Chips } from '@/ui/nous-programs';
import { Sensitive } from '@/ui/sensitive';
import { SignedOut } from '@/ui/signed-out';

const POLL_MS = 60_000;
const TONES: Record<NousCryptoVerdict, string> = { PASS: colors.success, FAIL: colors.danger, SKIP: colors.danger, INSUFFICIENT: colors.warning, RESEARCH: colors.muted, PENDING: colors.accent, OTHER: colors.muted };

/**
 * The dock's Crypto (NousCrypto.tsx, stable 94db0aa607): every method the crypto team tested, from its final table (the draft until
 * final-table.md exists). Counts and reasons on top, the funnel in the Jobs page's phone layout; a method opens its registry facts and
 * evidence only on a tap (operator rule 3/11). Verdicts, categories and reason groups are the server's.
 */
export function NousCrypto() {
  const t = useT();
  const { conn, client } = useSession();
  const [report, setReport] = useState<NousCryptoReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useRemembered<CryptoFilter>('crypto.filter', 'all', (value) => value === 'all' || value === 'second' || (VERDICT_ORDER as string[]).includes(value));
  const [reason, setReason] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const load = useCallback(async () => {
    if (!conn) return;
    const read = await attempt(() => client.cryptoReport(conn));
    if (read.ok) { setReport(read.value.report); setError(null); } else setError(messageOf(read.error, t('The crypto table could not be loaded.')));
  }, [conn, client, t]);
  useForegroundPoll(load, POLL_MS);

  if (!conn) return <SignedOut />;
  const rows = report?.rows ?? [];
  const total = rows.length;
  const retests = rows.filter((row) => row.retestOf).length;
  const matching = rows.filter((row) => matchesMethod(row, query));
  const shown = matching.filter(cryptoTest(filter)).filter((row) => !reason || row.reasons.includes(reason));
  const rejected = report ? report.verdicts.FAIL + report.verdicts.SKIP : 0;
  const toggle = (id: string) => setOpen((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const columns = VERDICT_ORDER.filter((verdict) => verdict !== 'OTHER');

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <View style={styles.gap}><Notice text={t(error)} onDismiss={() => setError(null)} /><Button label={t('Retry')} icon="refresh-cw" onPress={() => void load()} /></View> : null}
        {!report && !error ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the crypto table')} /> : null}
        {report && (!report.source || !total) ? (
          <View style={styles.empty}>
            <Feather name="trending-up" size={40} color={colors.muted} />
            <Text style={styles.emptyTitle}>{t('No crypto table yet')}</Text>
            <Text style={[text.muted, styles.center]}>{t("This page reads the crypto team's final table (nous/crypto/final-table.md, or its draft) when it exists.")}</Text>
          </View>
        ) : null}
        {report?.source && total ? <>
          <Sensitive><Text style={text.body}>{t(report.source.final ? 'Final table' : 'Draft of the final table')}: <Text style={styles.bold}>{report.source.title}</Text>
            <Text style={styles.muted}> · {t('file updated {date}', { date: dateClock(report.source.modifiedAt) })}{report.source.final ? '' : ` · ${t('the final table replaces it here by itself')}`}</Text></Text></Sensitive>
          <View style={styles.gap} accessibilityLabel={t('Methods by result')}>
            <Text accessibilityRole="header" style={styles.factLabel}>{caps(t('{rows} rows: {methods} methods and {retests} second checks', { rows: total, methods: total - retests, retests }))}</Text>
            {VERDICT_ORDER.filter((verdict) => report.verdicts[verdict] || verdict !== 'OTHER').map((verdict) => (
              <Bar key={verdict} label={t(VERDICTS[verdict])} value={report.verdicts[verdict]} base={total} note={share(report.verdicts[verdict], total)} />
            ))}
            <Bar label={t('Passed to a second check (-n2)')} value={retests} base={total} note={share(retests, total)} />
          </View>
          <Section title={t('Why methods failed or were skipped')} count={rejected}>
            <Text style={text.muted}>{t("Grouped by the words of each row's stated reason; a row can name more than one. Click a reason to list its methods.")}</Text>
            {report.reasons.map((entry) => {
              const pressed = reason === entry.reason;
              return (
                <Pressable key={entry.reason} accessibilityRole="button" accessibilityState={{ selected: pressed }} onPress={() => setReason(pressed ? null : entry.reason)}
                  style={({ pressed: down }) => [styles.reason, pressed && styles.reasonOn, down && styles.pressed]}>
                  <Text style={[text.body, styles.flex]}>{t(entry.reason)}</Text>
                  <Text style={[text.body, styles.bold]}>{entry.ids.length}</Text>
                  <Text style={text.muted}>{share(entry.ids.length, rejected)}</Text>
                </Pressable>
              );
            })}
          </Section>
          <Section title={t('By category')} count={report.categories.length}>
            <Table head={[t('Category'), t('Rows'), ...columns.map((verdict) => t(VERDICTS[verdict]))]}
              rows={report.categories.map((row) => [row.category, String(row.total), ...columns.map((verdict) => String(row.verdicts[verdict] ?? 0))])} />
          </Section>
          {report.notes.length ? <Section title={t('How the table reads (its own notes)')}>
            <Sensitive style={styles.gap}>{report.notes.map((note, index) => <Text key={index} style={text.body}>• {note}</Text>)}</Sensitive>
          </Section> : null}
          <Chips<CryptoFilter> label={t('Show methods')} value={filter} onChange={setFilter} options={[
            { id: 'all' as const, label: `${t('All')} ${matching.length}` },
            ...VERDICT_ORDER.filter((verdict) => report.verdicts[verdict]).map((verdict) => ({ id: verdict, label: `${t(VERDICTS[verdict])} ${matching.filter(cryptoTest(verdict)).length}` })),
            { id: 'second' as const, label: `${t('Second check')} ${matching.filter(cryptoTest('second')).length}` },
          ]} />
          <TextInput value={query} onChangeText={setQuery} style={styles.input} placeholder={t('Search methods')} placeholderTextColor={colors.muted}
            accessibilityLabel={t('Search methods')} returnKeyType="search" />
          {reason ? <Button label={t('Reason: {reason} ×', { reason: t(reason) })} onPress={() => setReason(null)} /> : null}
          {shown.length ? shown.map((row) => <MethodRow key={row.id} row={row} expanded={open.has(row.id)} onToggle={() => toggle(row.id)} t={t} />)
            : <Text style={text.muted}>{t('No method matches.')}</Text>}
        </> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function MethodRow({ row, expanded, onToggle, t }: { row: NousCryptoRow; expanded: boolean; onToggle(): void; t: Translate }) {
  const days = daysRun(row.hours);
  const verdict = t(VERDICTS[row.verdict]);
  const logged = registryField(row, 'h logged');
  const fact = (label: string, value: string | null | undefined) => value ? (
    <View key={label} style={styles.fact}><Text style={styles.factLabel}>{caps(t(label))}</Text><Sensitive><Text style={text.body}>{value}</Text></Sensitive></View>
  ) : null;
  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${row.id} ${row.method}, ${verdict}`} onPress={onToggle}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}>
        <Feather name={expanded ? 'chevron-down' : 'chevron-right'} size={18} color={colors.muted} />
        <View style={styles.flex}>
          <Sensitive><Text style={[text.body, styles.bold]}><Text style={styles.id}>{row.id}</Text> {row.method}<Text style={text.muted}>{`  ${row.category}`}</Text></Text></Sensitive>
          <View style={styles.tags}>
            <Text style={[styles.status, { color: TONES[row.verdict], borderColor: TONES[row.verdict] }]}>{verdict}</Text>
            {row.retests.length ? <Text style={text.muted}>{t('second check {ids}', { ids: row.retests.join(', ') })}</Text> : null}
            {row.retestOf ? <Text style={text.muted}>{t('second check of {id}', { id: row.retestOf })}</Text> : null}
            {days ? <Text style={text.muted}>{t('{days} run', { days })}</Text> : null}
          </View>
        </View>
      </Pressable>
      {expanded ? (
        <View style={styles.gap}>
          {fact('Result', row.verdictText)}{fact('Success rate / sample', row.success)}{fact('Expected per month', row.monthly)}{fact('Capital', row.capital)}{fact('Risk', row.risk)}
          {fact('Where it ran', registryField(row, 'where'))}{fact('Test mode', registryField(row, 'test mode'))}{fact('Started', registryField(row, 'started'))}
          {fact('Hours logged', logged ? `${logged}${days ? ` (${days})` : ''}` : null)}
          {fact('Registry status', registryField(row, 'status'))}{fact('Owner', registryField(row, 'owner'))}{fact('Evidence', registryField(row, 'evidence'))}
          {row.reasons.length ? fact('Reason group', row.reasons.map((entry) => t(entry)).join(' · ')) : null}
          {fact('Source', row.sourceText)}
          {row.sources.length ? <>
            <Text accessibilityRole="header" style={styles.factLabel}>{caps(t('Source files'))} {row.sources.length}</Text>
            <Sensitive style={styles.gap}>{row.sources.map((source, index) => (
              <Text key={index} style={text.body}><Text style={styles.bold}>{source.label}</Text> <Text style={styles.code}>{source.path}{source.line ? `:${source.line}` : ''}</Text></Text>
            ))}</Sensitive>
          </> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  gap: { gap: space.sm },
  flex: { flex: 1, minWidth: 0, gap: space.xs },
  bold: { fontWeight: '700' },
  muted: { color: colors.muted },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.75 },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  factLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  reason: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, paddingHorizontal: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm },
  reasonOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, minHeight: 44 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  status: { fontSize: 12, fontWeight: '700', borderWidth: 1, borderRadius: 10, paddingHorizontal: space.sm, paddingVertical: 2, overflow: 'hidden' },
  fact: { gap: 2 },
  id: { color: colors.accent, fontVariant: ['tabular-nums'] },
  code: { color: colors.muted, fontSize: 13, fontFamily: 'monospace' },
});
