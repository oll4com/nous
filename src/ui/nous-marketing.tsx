import Feather from '@expo/vector-icons/Feather';
import type { NousMarketingNumbers, NousMarketingPostRow, NousMarketingReport } from '@space/contracts/nous-reports';

// SpaceApp 1ab2943dbe's replies line; the vendored contracts (a3d5a0b497) predate it and stable may not send it yet.
type Conversations = NousMarketingNumbers & { posts: number; published: number; failed: number; measured: number };
// SpaceApp dca91521d1's visit-to-install funnel and 68ef830cf6's installs per launcher --ref code ("none" without one); same vendoring gap.
type InstallFunnel = { funnel?: Array<{ step: string; count: number }>; funnelByRef?: Array<{ ref: string; started: number; completed: number; firstCli: number; activeSecondDay: number }> };
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useForegroundPoll } from '@/lib/foreground';
import { attempt, messageOf } from '@/lib/busy';
import { caps, useT, type Translate } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { dateClock } from '@/lib/when';
import { Button, Notice, text } from '@/ui/kit';
import { Bar, Section, Table } from '@/ui/nous-jobs';
import { Chips } from '@/ui/nous-programs';
import { useOpenLink } from '@/ui/open-link';
import { Sensitive } from '@/ui/sensitive';
import { SignedOut } from '@/ui/signed-out';

/**
 * The dock's Marketing tab (NousMarketing.tsx, 43711d39df, operator 5/11 10:42 BKK): the overall marketing score and its trend on top,
 * each platform's score, the stats sources, then every Marketing Copilot post numbered; a post opens its numbers only on a tap.
 */
const POLL_MS = 60_000;
export const CHANNEL_LABELS: Record<string, string> = { X: 'X', LINKEDIN: 'LinkedIn', REDDIT: 'Reddit', HACKER_NEWS: 'Hacker News', PRODUCT_HUNT: 'Product Hunt',
  DEVTO: 'dev.to', BLOG: 'Blog', YOUTUBE: 'YouTube', GITHUB: 'GitHub' };
const STATUS: Record<string, [string, string]> = { PUBLISHED: ['Published', colors.success], FAILED: ['Failed', colors.danger], APPROVED: ['Held (approved, not yet out)', colors.warning],
  PUBLISHING: ['Publishing', colors.accent] };
const channelLabel = (channel: string) => CHANNEL_LABELS[channel] ?? channel;
const signed = (value: number | null) => (value === null ? '–' : `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}`);
const count = (value: number | null) => (value === null ? '–' : value.toLocaleString());

export function NousMarketing() {
  const t = useT();
  const { conn, client } = useSession();
  const { open: openLink, dialog } = useOpenLink();
  const [report, setReport] = useState<NousMarketingReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [channel, setChannel] = useState('all');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!conn) return;
    const read = await attempt(() => client.marketingReport(conn));
    if (read.ok) { setReport(read.value.report); setError(null); } else setError(messageOf(read.error, t('The marketing stats could not be loaded.')));
  }, [conn, client, t]);
  useForegroundPoll(load, POLL_MS);

  if (!conn) return <SignedOut />;
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (report?.posts ?? []).filter((row) => (channel === 'all' || row.channel === channel)
    && words.every((word) => [`#${row.number}`, row.title ?? '', row.target ?? '', row.url ?? '', channelLabel(row.channel)].some((field) => field.toLowerCase().includes(word))));
  const totals = report?.totals;
  const more = report as (NousMarketingReport & InstallFunnel & { conversations?: Conversations }) | null;
  const conversations = more?.conversations;
  const funnel = more?.funnel ?? [];
  const byRef = more?.funnelByRef ?? [];
  const tile = (label: string, value: string, down = false, main = false) => (
    <View key={label} style={[styles.tile, main && styles.tileMain]} accessible accessibilityLabel={`${t(label)}: ${value}`}>
      <Text style={styles.tileLabel}>{t(label)}</Text>
      <Text style={[styles.tileValue, main && styles.tileValueMain, down && { color: colors.danger }]}>{value}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <View style={styles.gap}><Notice text={t(error)} onDismiss={() => setError(null)} /><Button label={t('Retry')} icon="refresh-cw" onPress={() => void load()} /></View> : null}
        {!report && !error ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the marketing stats')} /> : null}
        {report && !report.posts.length ? (
          <View style={styles.empty}>
            <Feather name="bar-chart-2" size={40} color={colors.muted} />
            <Text style={styles.emptyTitle}>{t('No marketing posts yet')}</Text>
            <Text style={[text.muted, styles.center]}>{t('This page lists every post the Marketing Copilot publishes, with its numbers and score.')}</Text>
          </View>
        ) : null}
        {report && totals && report.posts.length ? <>
          <View style={styles.tiles} accessibilityLabel={t('Marketing performance')}>
            {tile('Marketing score', report.score === null ? '–' : `${report.score}/100`, false, true)}
            {tile('7 days', signed(report.trend7), report.trend7 !== null && report.trend7 < 0)}
            {tile('30 days', signed(report.trend30), report.trend30 !== null && report.trend30 < 0)}
            {tile('Published', count(totals.published))}
            {tile('Failed', count(totals.failed), totals.failed > 0)}
            {tile('No reach', count(totals.zeroReach), totals.zeroReach > 0)}
            {tile('Not measured', count(totals.published - totals.measured))}
            {tile('Days without a result (7)', count(report.daysWithoutResult), report.daysWithoutResult > 3)}
          </View>
          <Text style={text.muted}>{t('Posts score {posts} · outcomes score {outcomes} (stars, downloads, installs, visitors) · updated {date}',
            { posts: report.postsScore ?? '–', outcomes: report.outcomesScore ?? '–', date: dateClock(report.generatedAt) })}</Text>
          {conversations?.posts ? <Text style={text.muted}>{t('Conversations (replies, outside the posts score): {published} published · {views} views · {replies} replies',
            { published: conversations.published, views: count(conversations.views), replies: count(conversations.replies) })}</Text> : null}
          <View style={styles.gap} accessibilityLabel={t('Score by platform')}>
            <Text accessibilityRole="header" style={styles.factLabel}>{caps(t('Score by platform (last 30 days)'))}</Text>
            {report.platforms.map((platform) => (
              <Bar key={platform.channel} label={channelLabel(platform.channel)} value={platform.score ?? 0} base={100}
                note={t('{posts} posts · {views} views · {replies} replies', { posts: platform.posts, views: count(platform.views), replies: platform.replies })} />
            ))}
          </View>
          <Section title={t('Platforms in numbers')} count={report.platforms.length}>
            <Table head={['Platform', 'Posts', 'Published', 'Failed', 'Views', 'Replies', 'Messages', 'Likes', 'Clicks', 'Followers', 'Visits', 'Score'].map((label) => t(label))}
              rows={report.platforms.map((platform) => [channelLabel(platform.channel), ...[platform.posts, platform.published, platform.failed, platform.views, platform.replies,
                platform.messages, platform.likes, platform.clicks, platform.followers, platform.visits, platform.score].map(count)])} />
          </Section>
          <Section title={t('Stats sources')} count={report.sources.filter((source) => source.connected).length}>
            {report.sources.map((source) => (
              <View key={source.id} style={styles.source}>
                <View style={styles.tags}>
                  <Text style={[text.body, styles.bold]}>{source.label}</Text>
                  <Text style={[styles.status, { color: source.connected ? colors.success : colors.danger, borderColor: source.connected ? colors.success : colors.danger }]}>
                    {t(source.connected ? 'Connected' : 'Not connected')}</Text>
                </View>
                <Text style={text.muted}>{source.detail}</Text>
                {Object.keys(source.values).length ? <Text style={text.muted}>{Object.entries(source.values).map(([key, value]) => `${key} ${value.toLocaleString()}`).join(' · ')}{source.day ? ` (${source.day})` : ''}</Text> : null}
              </View>
            ))}
          </Section>
          {funnel.length ? (
            <View style={styles.gap} accessibilityLabel={t('Visit to active install')}>
              <Text accessibilityRole="header" style={styles.factLabel}>{caps(t('Visit to active install (history period)'))}</Text>
              {funnel.map((step) => <Bar key={step.step} label={t(step.step)} value={step.count} base={Math.max(...funnel.map((entry) => entry.count))} />)}
            </View>
          ) : null}
          {byRef.length ? (
            <Section title={t('Installs by channel (--ref)')} count={byRef.length}>
              <Table head={['Channel', 'Launcher started', 'Install completed', 'First CLI pane', 'Active a second day'].map((label) => t(label))}
                rows={byRef.map((row) => [row.ref === 'none' ? t('No channel') : row.ref, ...[row.started, row.completed, row.firstCli, row.activeSecondDay].map(count)])} />
            </Section>
          ) : null}
          <Chips label={t('Show posts')} value={channel} onChange={setChannel} options={[
            { id: 'all', label: `${t('All')} ${report.posts.length}` },
            ...report.platforms.map((platform) => ({ id: platform.channel, label: `${channelLabel(platform.channel)} ${platform.posts}` })),
          ]} />
          <TextInput value={query} onChangeText={setQuery} style={styles.input} placeholder={t('Search posts')} placeholderTextColor={colors.muted}
            accessibilityLabel={t('Search posts')} returnKeyType="search" />
          {shown.length ? shown.map((row) => <PostRow key={row.id} row={row} expanded={open === row.id} onToggle={() => setOpen((current) => (current === row.id ? null : row.id))}
            onLink={(url) => void openLink(url)} t={t} />) : <Text style={text.muted}>{t('No post matches.')}</Text>}
        </> : null}
      </ScrollView>
      {dialog}
    </SafeAreaView>
  );
}

function PostRow({ row, expanded, onToggle, onLink, t }: { row: NousMarketingPostRow; expanded: boolean; onToggle(): void; onLink(url: string): void; t: Translate }) {
  const [status, tone] = STATUS[row.status] ?? [row.status, colors.muted];
  const numbers = (entry: NousMarketingNumbers) => `${t('views')} ${count(entry.views)} · ${t('replies')} ${entry.replies} · ${t('likes')} ${entry.likes}`
    + `${entry.messages ? ` · ${t('messages')} ${entry.messages}` : ''}${entry.clicks ? ` · ${t('clicks')} ${entry.clicks}` : ''}`;
  const fact = (label: string, value: string | number | null | undefined) => (value !== null && value !== undefined && value !== '' ? (
    <View key={label} style={styles.fact}><Text style={styles.factLabel}>{caps(t(label))}</Text><Sensitive><Text style={text.body}>{value}</Text></Sensitive></View>
  ) : null);
  const title = row.title ?? row.target ?? row.id;
  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`#${row.number} ${title}, ${t(status)}`} onPress={onToggle}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}>
        <Feather name={expanded ? 'chevron-down' : 'chevron-right'} size={18} color={colors.muted} />
        <View style={styles.flex}>
          <Sensitive><Text style={[text.body, styles.bold]}>#{row.number} {title}</Text></Sensitive>
          <View style={styles.tags}>
            <Text style={[styles.status, { color: tone, borderColor: tone }]}>{t(status)}</Text>
            <Text style={text.muted}>{channelLabel(row.channel)} · {dateClock(row.at)}</Text>
          </View>
          <Text style={text.muted}>{row.score === null ? t('not measured') : t('score {score}', { score: row.score })} · {numbers(row)}</Text>
        </View>
      </Pressable>
      {expanded ? (
        <View style={styles.gap}>
          {fact('Platform', channelLabel(row.channel))}{fact('Where', row.target)}
          {fact('Views', count(row.views))}{fact('Replies', row.replies)}{fact('Messages', row.messages)}{fact('Likes', row.likes)}{fact('Clicks', row.clicks)}{fact('Followers', row.followers)}
          {fact('Score', row.score === null ? t('not measured') : `${row.score}/100`)}
          {fact('Measured', row.measuredAt ? dateClock(row.measuredAt) : t('never'))}
          {fact('As read', Object.keys(row.raw).length ? Object.entries(row.raw).map(([key, value]) => `${key.replace(/_/g, ' ')} ${value}`).join(' · ') : null)}
          {fact('Failure', row.failure)}
          {row.url && /^https?:\/\//i.test(row.url) ? <Button label={t('Open the post')} icon="external-link" onPress={() => onLink(row.url!)} /> : null}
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
  center: { textAlign: 'center' },
  pressed: { opacity: 0.75 },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: 140, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: 2 },
  tileMain: { flexBasis: '100%' },
  tileLabel: { color: colors.muted, fontSize: 12 },
  tileValue: { color: colors.text, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  tileValueMain: { fontSize: 32 },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, minHeight: 44, paddingTop: space.xs },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  status: { fontSize: 12, fontWeight: '700', borderWidth: 1, borderRadius: 10, paddingHorizontal: space.sm, paddingVertical: 2, overflow: 'hidden' },
  source: { gap: 2 },
  fact: { gap: 2 },
  factLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
});
