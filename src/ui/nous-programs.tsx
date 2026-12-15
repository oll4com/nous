import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { nousProgramGmailUrl, type NousProgram, type NousProgramAffiliate, type NousProgramBenefit, type NousProgramPage, type NousProgramTier } from '@space/contracts/nous-programs';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useForegroundPoll } from '@/lib/foreground';
import { attempt, messageOf } from '@/lib/busy';
import { caps, useT, type Translate } from '@/lib/i18n';
import { AMOUNT_RANGES, BENEFIT_LABELS, PROGRAM_FILTERS, PROGRAM_STATUS_LABELS, TIER_LABELS, USAGE_LABELS, amountRange, approvedTotal, approvedUsed, groupPrograms, isProgramFilter, matchesProgram,
  monthlyTotal, nextDate, programUsage, usedPercent, type AmountRange, type ProgramFilter, type ProgramUsage } from '@/lib/programs-logic';
import { DEMO, useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { useRemembered } from '@/lib/ui-state';
import { dateClock } from '@/lib/when';
import { Button, Notice, text } from '@/ui/kit';
import { useOpenLink } from '@/ui/open-link';
import { Sensitive } from '@/ui/sensitive';
import { SignedOut } from '@/ui/signed-out';

const POLL_MS = 60_000;
const STATUS_COLORS: Partial<Record<NousProgram['status'], string>> = { APPROVED: colors.success, REJECTED: colors.danger, IN_PROGRESS: colors.accent, APPLIED: colors.warning };
const BENEFIT_COLORS: Partial<Record<NousProgramBenefit['status'], string>> = { ACTIVE: colors.success, PENDING: colors.warning, USED_UP: colors.danger, EXPIRED: colors.danger };
const TIER_COLORS: Partial<Record<NousProgramTier['status'], string>> = { REACHED: colors.success, PENDING: colors.warning, NEXT: colors.accent };
const day = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : null;

/**
 * The dock's Startup programs and oll4.com funding (NousPrograms.tsx, stable 74ad07733b, plan clipboard:17yLAnH5ZpyF): counts that filter,
 * the approved total per currency, search, grouping by parent or project, one line per program; its details and mails open only on a tap
 * (operator rule 3/11: nothing opens by itself). Read only, as the dock. Money & credits narrows the counts and totals; each program says what
 * it gave (benefit lines per account and month, used and left) and its tiers (dock c91b7c41c2 and after, stable 541946e42d).
 */
export function NousPrograms({ page }: { page: NousProgramPage }) {
  const t = useT();
  const { conn, client } = useSession();
  const { open: openLink, dialog } = useOpenLink();
  const [programs, setPrograms] = useState<NousProgram[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useRemembered<ProgramFilter>(`programs-filter:${page}`, 'all', isProgramFilter);
  const [groupBy, setGroupBy] = useRemembered<'parent' | 'project'>(`programs-group:${page}`, 'parent', (value) => value === 'parent' || value === 'project');
  const [query, setQuery] = useState('');
  const [moneyOnly, setMoneyOnly] = useState(false);
  const [usage, setUsage] = useState<ProgramUsage | null>(null);
  const [ranges, setRanges] = useState<ReadonlySet<AmountRange>>(new Set());
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  // App Studio's demo build only: ?state=open shows the first program with mails opened, for the screenshot.
  const { state: demoState } = useLocalSearchParams<{ state?: string }>();
  const load = useCallback(async () => {
    if (!conn) return;
    const read = await attempt(() => client.programs(conn, page));
    // The server answers one page; the filter also keeps App Studio's recorded preview (one answer for every query) to its own page.
    if (read.ok) { setPrograms(read.value.programs.filter((program) => program.page === page)); setError(null); }
    else setError(messageOf(read.error, t('The programs could not be loaded.')));
  }, [conn, client, page, t]);
  useForegroundPoll(load, POLL_MS);

  if (!conn) return <SignedOut />;
  const matching = (programs ?? []).filter((program) => matchesProgram(program, query));
  // Money & credits (operator 3/11): combined with the status chips; their counts and the totals follow it.
  // Usage (one chip) and amount ranges (any, OR-ed) join them with AND (SpaceApp aacb805844); each row's counts follow the other filters.
  const byUsage = (program: NousProgram) => !usage || programUsage(program) === usage;
  const byRange = (program: NousProgram) => { const range = amountRange(program); return ranges.size === 0 || (range !== null && ranges.has(range)); };
  const money = moneyOnly ? matching.filter((program) => program.givesMoney) : matching;
  const inScope = money.filter((program) => byUsage(program) && byRange(program));
  const inStatus = money.filter(PROGRAM_FILTERS.find(([id]) => id === filter)![2]);
  const shown = inStatus.filter((program) => byUsage(program) && byRange(program));
  const counted = programs ? (moneyOnly ? programs.filter((program) => program.givesMoney) : programs) : null;
  const total = counted ? approvedTotal(counted) : null;
  const used = counted ? approvedUsed(counted) : null;
  const demoOpen = DEMO && demoState?.startsWith('open') ? shown.find((program) => program.mails.length)?.id : undefined;
  const toggle = (id: string) => setOpen((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <View style={styles.gap}><Notice text={error} onDismiss={() => setError(null)} /><Button label={t('Retry')} icon="refresh-cw" onPress={() => void load()} /></View> : null}
        {programs === null && !error ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the programs')} /> : null}
        {programs?.length === 0 ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name={page === 'startup' ? 'rocket-launch-outline' : 'handshake-outline'} size={40} color={colors.muted} />
            <Text style={styles.emptyTitle}>{t('No programs yet')}</Text>
            <Text style={[text.muted, styles.center]}>{t("Nous fills this list from the programs registry (space_programs) and the data panes' files.")}</Text>
          </View>
        ) : null}
        {programs?.length ? <>
          <Chips label={t('Show programs')} value={filter} onChange={setFilter}
            options={PROGRAM_FILTERS.map(([id, label, test]) => ({ id, label: `${t(label)} ${inScope.filter(test).length}`, attention: id === 'reapply' }))} />
          <Chips label={t('Cash, investment and credits with a value (API usage, cloud, GPU); not courses, memberships or free tiers')} value={moneyOnly ? 'money' : ''}
            onChange={() => setMoneyOnly(!moneyOnly)} options={[{ id: 'money', label: `${t('Money & credits')} ${matching.filter((program) => program.givesMoney).length}` }]} />
          {page === 'startup' ? <>
            <Chips label={t('Program usage')} value={usage ?? ''} onChange={(id) => setUsage((on) => on === id ? null : id || null)}
              options={(Object.keys(USAGE_LABELS) as ProgramUsage[]).map((id) => ({ id, label: `${t(USAGE_LABELS[id])} ${inStatus.filter((program) => programUsage(program) === id && byRange(program)).length}` }))} />
            <Chips label={t('Program amounts')} value="" selected={(id) => ranges.has(id)}
              onChange={(id) => setRanges((on) => { const next = new Set(on); if (next.has(id)) next.delete(id); else next.add(id); return next; })}
              options={AMOUNT_RANGES.map(([id, label]) => ({ id, label: `${label} ${inStatus.filter((program) => amountRange(program) === id && byUsage(program)).length}` }))} />
          </> : null}
          {total ? <Sensitive><Text style={text.body}>{t('Approved in total')}: <Text style={styles.bold}>{total}</Text>{used ? <> · {t('Used')} <Text style={styles.bold}>{used}</Text></> : null}</Text></Sensitive> : null}
          <TextInput value={query} onChangeText={setQuery} style={styles.input} placeholder={t('Search programs')} placeholderTextColor={colors.muted}
            accessibilityLabel={t('Search programs')} returnKeyType="search" />
          <Chips label={t('Group programs')} value={groupBy} onChange={setGroupBy} options={[{ id: 'parent', label: t('By parent') }, { id: 'project', label: t('By project') }]} />
          {shown.length === 0 ? <Text style={text.muted}>{t('No program matches.')}</Text> : null}
          {groupPrograms(shown, groupBy, t('No project')).map(([name, rows]) => (
            <View key={name} style={styles.gap} accessibilityLabel={name}>
              <Sensitive><Text accessibilityRole="header" style={styles.group}>{name} <Text style={text.muted}>{rows.length}</Text></Text></Sensitive>
              {rows.map((program) => <ProgramRow key={program.id} program={program} other={groupBy === 'parent' ? program.project : program.parent}
                expanded={open.has(program.id) || program.id === demoOpen} onToggle={() => toggle(program.id)} onLink={(url) => void openLink(url)} t={t} />)}
            </View>
          ))}
        </> : null}
      </ScrollView>
      {dialog}
    </SafeAreaView>
  );
}

/** Chips that filter, a count in each (also the Jobs page's). */
export function Chips<T extends string>({ label, value, onChange, options, selected: isSelected }: {
  label: string; value: T | ''; onChange(value: T): void; options: Array<{ id: T; label: string; attention?: boolean }>; selected?(id: T): boolean;
}) {
  return (
    <View style={styles.chips} accessibilityLabel={label}>
      {options.map((option) => {
        // `selected`: several chips at once (the amount ranges).
        const selected = isSelected ? isSelected(option.id) : option.id === value;
        return (
          <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => onChange(option.id)}
            style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}>
            <Text style={[styles.chipText, option.attention && styles.attention, selected && styles.chipTextSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ProgramRow({ program, other, expanded, onToggle, onLink, t }: { program: NousProgram; other: string | null; expanded: boolean; onToggle(): void; onLink(url: string): void; t: Translate }) {
  const next = nextDate(program);
  const status = t(PROGRAM_STATUS_LABELS[program.status]);
  const fact = (label: string, value: string | null | undefined) => value ? (
    <View key={label} style={styles.fact}><Text style={styles.factLabel}>{caps(t(label))}</Text><Sensitive><Text style={text.body}>{value}</Text></Sensitive></View>
  ) : null;
  const reapply = program.reapply?.needed
    ? [program.reapply.why, program.reapply.when ? t('from {date}', { date: day(program.reapply.when)! }) : null].filter(Boolean).join(' · ') || t('Yes') : null;
  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${program.program}, ${status}`} onPress={onToggle}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}>
        <Feather name={expanded ? 'chevron-down' : 'chevron-right'} size={18} color={colors.muted} />
        <View style={styles.flex}>
          <Sensitive><Text style={[text.body, styles.bold]}>{program.program}{other ? <Text style={text.muted}>{`  ${other}`}</Text> : null}</Text></Sensitive>
          <View style={styles.tags}>
            <Text style={[styles.status, { color: STATUS_COLORS[program.status] ?? colors.muted, borderColor: STATUS_COLORS[program.status] ?? colors.border }]}>{status}</Text>
            {program.affiliate?.network || program.affiliate?.commission ? <Sensitive><Text style={text.body}>{[program.affiliate.network, program.affiliate.commission].filter(Boolean).join(' · ')}</Text></Sensitive> : null}
            {program.amount ? <Sensitive><Text style={text.body}>{program.amount.text}</Text></Sensitive> : null}
            {next ? <Text style={[text.muted, next.overdue && styles.overdue]}>{t(next.label)} {day(next.at)}</Text> : null}
            {program.benefits.length ? <Text style={text.muted}>{t(program.benefits.length === 1 ? '1 benefit' : '{count} benefits', { count: program.benefits.length })}</Text> : null}
            {program.reapply?.needed ? <Text style={styles.attention}>↻ {t('Re-apply')}</Text> : null}
            {program.page === 'startup' ? <Text style={[styles.status, programUsage(program) === 'used' ? styles.used : styles.usage]}>{t(USAGE_LABELS[programUsage(program)])}</Text> : null}
          </View>
        </View>
      </Pressable>
      {expanded ? (
        <View style={styles.gap}>
          {/* What it is and how we use it lead (R73, dock ccf142dc6e); then tiers and the next step, then what it gave (dock 5cd8d8cac2). */}
          {fact('What it is', program.whatItIs)}{fact('How we use it', program.howWeUse)}
          {/* The verified usage's evidence (SpaceApp 66a673fdfd; the dock shows it as the tag's title). */}
          {fact('Usage', program.usage ? `${t(USAGE_LABELS[programUsage(program)])}: ${program.usage.evidence}` : null)}
          {program.affiliate ? <Affiliate affiliate={program.affiliate} fact={fact} /> : null}
          {program.tiers.length || program.nextAction ? <Tiers tiers={program.tiers} nextAction={program.nextAction} t={t} /> : null}
          {program.benefits.length ? <Benefits benefits={program.benefits} t={t} /> : null}
          {fact('Parent organization', program.parent)}{fact('Project', program.project)}{fact('Why', program.statusReason)}
          {fact('Applied', day(program.appliedAt))}{fact('Reply expected by', day(program.expectedReplyBy))}{fact('Decided', day(program.decidedAt))}
          {fact('Valid until', day(program.validUntil))}{fact('Amount', program.amount?.text)}{fact('Commitments', program.commitments)}
          {fact('Account', program.account)}{fact('Contacts', program.contacts.join(', '))}{fact('Next action', program.nextAction)}
          {fact('Re-apply', reapply)}{fact('Notes', program.notes)}{fact('Sources', program.sources.join(', '))}{fact('Updated', dateClock(program.updatedAt))}
          {/^https?:\/\//i.test(program.url ?? '') ? <Button label={t('Program page')} icon="external-link" onPress={() => onLink(program.url!)} /> : null}
          <Text accessibilityRole="header" style={styles.factLabel}>{caps(t('Mails'))} {program.mails.length}</Text>
          {program.mails.length ? program.mails.map((mail, index) => {
            const gmail = nousProgramGmailUrl(mail);
            return (
              <View key={`${mail.date}-${index}`} style={[styles.mail, mail.direction === 'SENT' && styles.mailSent]}>
                <Text style={text.muted}>{dateClock(mail.date)} · {t(mail.direction === 'SENT' ? 'Sent' : 'Received')}{mail.gmailAccount ? ` · ${mail.gmailAccount}` : ''}</Text>
                <Sensitive><Text style={text.body}>{mail.subject || t('(no subject)')}</Text><Text style={text.muted}>{mail.from} → {mail.to.join(', ')}</Text></Sensitive>
                {gmail ? <Button label={t('Open in Gmail')} icon="external-link" onPress={() => onLink(gmail)} /> : null}
              </View>
            );
          }) : <Text style={text.muted}>{t('No mail recorded.')}</Text>}
        </View>
      ) : null}
    </View>
  );
}

/** What an affiliate approval gives (dock Affiliate(), operator 14/11 nous_msg:de448bc7); the sign-in is a Vault handle only, never a secret. */
function Affiliate({ affiliate: a, fact }: { affiliate: NousProgramAffiliate; fact(label: string, value: string | null | undefined): ReactNode }) {
  return <>{fact('Network', a.network)}{fact('Publisher ID', a.publisherId)}{fact('Commission', a.commission)}{fact('Cookie days', a.cookieDays === null ? null : String(a.cookieDays))}
    {fact('Tracking link', a.trackingLink)}{fact('Coupons and feed', a.couponFeed)}{fact('Payout', a.payout)}{fact('Sign-in (Vault)', a.signIn)}</>;
}

/** What a program gave: one card per line, its facts wrapping under their labels (the dock's own layout for a narrow column). */
function Benefits({ benefits, t }: { benefits: NousProgramBenefit[]; t: Translate }) {
  const monthly = monthlyTotal(benefits);
  const fact = (label: string, value: string | null | undefined) => value ? <Text style={text.body}><Text style={styles.muted}>{t(label)}</Text> {value}</Text> : null;
  return (
    <View style={styles.gap} accessibilityLabel={t('What we got')}>
      <Text accessibilityRole="header" style={styles.factLabel}>{caps(t('What we got'))} {benefits.length}{monthly ? <Text style={styles.monthly}>  {t('{amount} a month', { amount: monthly })}</Text> : null}</Text>
      {benefits.map((line, index) => {
        const percent = usedPercent(line);
        const usage = [line.used ? t('used {amount}', { amount: line.used.text }) : null, line.remaining ? t('left {amount}', { amount: line.remaining.text }) : null,
          line.usageAt ? t('as of {date}', { date: day(line.usageAt)! }) : null].filter(Boolean).join(' · ');
        return (
          <View key={`${line.what}-${index}`} style={styles.line}>
            <View style={styles.tags}>
              <Sensitive style={styles.flex}><Text style={[text.body, styles.bold]}>{line.what}</Text></Sensitive>
              <Text style={[styles.status, { color: BENEFIT_COLORS[line.status] ?? colors.muted, borderColor: BENEFIT_COLORS[line.status] ?? colors.border }]}>{t(BENEFIT_LABELS[line.status])}</Text>
            </View>
            <Sensitive>
              {fact('Account', line.account)}{fact('Per month', line.perMonth?.text)}{fact('Total', line.total?.text)}{fact('Usage', usage)}{fact('Valid until', day(line.validUntil))}
            </Sensitive>
            {percent !== null ? (
              <View style={styles.meterRow} accessibilityLabel={t('{percent}% used', { percent })}>
                <View style={styles.meter}><View style={[styles.meterFill, { width: `${percent}%` }]} /></View>
                <Text style={text.muted}>{t('{percent}% used', { percent })}</Text>
              </View>
            ) : null}
            {line.allocations.length ? <Sensitive><Text style={text.muted}>{line.allocations.map((share) => `${share.project}${share.percent !== null ? ` ${share.percent}%` : ''}${share.purpose ? ` (${share.purpose})` : ''}`).join(' · ')}</Text></Sensitive> : null}
            {line.notes ? <Sensitive><Text style={text.muted}>{line.notes}</Text></Sensitive> : null}
            {line.source ? <Sensitive><Text style={text.muted}>{t('Source')}: {line.source}</Text></Sensitive> : null}
          </View>
        );
      })}
    </View>
  );
}

/** A program's tiers and the next step: what the tier under review (else the next) gives if approved, then every tier. */
function Tiers({ tiers, nextAction, t }: { tiers: NousProgramTier[]; nextAction: string | null; t: Translate }) {
  const next = tiers.find((tier) => tier.status === 'PENDING') ?? tiers.find((tier) => tier.status === 'NEXT');
  return (
    <View style={styles.gap} accessibilityLabel={t('Tiers and next step')}>
      <Text accessibilityRole="header" style={styles.factLabel}>{caps(t('Tiers and next step'))}</Text>
      <Sensitive style={styles.gap}>
        {nextAction ? <Text style={text.body}><Text style={styles.bold}>{t('Next step')}:</Text> {nextAction}</Text> : null}
        {next ? <Text style={text.body}><Text style={styles.bold}>{t('If approved')}:</Text> {next.name}{next.gives ? ` — ${next.gives}` : ''}{next.amount ? ` (${next.amount.text})` : ''}</Text> : null}
      </Sensitive>
      {tiers.map((tier, index) => (
        <View key={`${tier.name}-${index}`} style={styles.line}>
          <View style={styles.tags}>
            <Text style={[styles.status, { color: TIER_COLORS[tier.status] ?? colors.muted, borderColor: TIER_COLORS[tier.status] ?? colors.border }]}>{t(TIER_LABELS[tier.status])}</Text>
            <Sensitive style={styles.flex}><Text style={[text.body, styles.bold]}>{tier.name}</Text></Sensitive>
          </View>
          <Sensitive>
            {tier.gives ? <Text style={text.body}>{t('Gives')}: {tier.gives}{tier.amount ? ` (${tier.amount.text})` : ''}</Text> : tier.amount ? <Text style={text.body}>{tier.amount.text}</Text> : null}
            {tier.requires ? <Text style={text.body}>{t('Requires')}: {tier.requires}</Text> : null}
            {tier.source ? <Text style={text.muted}>{tier.source}</Text> : null}
          </Sensitive>
        </View>
      ))}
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
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: 22, borderWidth: 1, borderColor: colors.border },
  chipSelected: { backgroundColor: colors.raised, borderColor: colors.accent },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  chipTextSelected: { color: colors.text },
  attention: { color: colors.warning, fontSize: 13, fontWeight: '600' },
  pressed: { opacity: 0.75 },
  group: { color: colors.text, fontSize: 15, fontWeight: '700', paddingTop: space.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, minHeight: 44 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  status: { fontSize: 12, fontWeight: '700', borderWidth: 1, borderRadius: 10, paddingHorizontal: space.sm, paddingVertical: 2, overflow: 'hidden' },
  overdue: { color: colors.danger },
  used: { color: colors.success, borderColor: colors.success },
  usage: { color: colors.muted, borderColor: colors.border },
  fact: { gap: 2 },
  factLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  mail: { gap: space.xs, borderLeftWidth: 2, borderLeftColor: colors.border, paddingLeft: space.sm },
  mailSent: { borderLeftColor: colors.accent },
  muted: { color: colors.muted },
  monthly: { color: colors.success, textTransform: 'none', letterSpacing: 0 },
  line: { gap: space.xs, borderLeftWidth: 2, borderLeftColor: colors.border, paddingLeft: space.sm },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  meter: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.raised, overflow: 'hidden' },
  meterFill: { height: 6, backgroundColor: colors.accent },
});
