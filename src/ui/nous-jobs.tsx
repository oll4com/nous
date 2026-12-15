import Feather from '@expo/vector-icons/Feather';
import type { JobApplyEvent } from '@space/contracts/job-apply';
import type { NousJobApplicationRow, NousJobCompany, NousJobMail, NousJobReport } from '@space/contracts/nous-reports';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useForegroundPoll } from '@/lib/foreground';
import { attempt, messageOf } from '@/lib/busy';
import { caps, useT, type Translate } from '@/lib/i18n';
import { JOB_FILTERS, JOB_OUTCOMES, JOB_STATUSES, MAIL_KINDS, SENT, companyMails, jobTests, matchesJob, share, type JobFilter } from '@/lib/jobs-logic';
import { useSession } from '@/lib/session';
import { useRemembered } from '@/lib/ui-state';
import { colors, radius, space } from '@/lib/theme';
import { dateClock, localDate } from '@/lib/when';
import { Button, Notice, text } from '@/ui/kit';
import { Chips } from '@/ui/nous-programs';
import { useOpenLink } from '@/ui/open-link';
import { Sensitive } from '@/ui/sensitive';
import { SignedOut } from '@/ui/signed-out';

const PAGE = 100;
const POLL_MS = 300_000;
const day = (iso: string | null | undefined) => iso ? localDate(new Date(iso), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const OUTCOME_COLORS: Record<NousJobCompany['outcome'], string> = { OFFER: colors.success, REJECTED: colors.danger, IN_PROCESS: colors.accent, INVITED: colors.accent, NO_REPLY: colors.muted };

/**
 * The dock's Job applications (NousJobs.tsx, stable d2ea450350): the funnel on top, every application below; a row opens its company's
 * mails and the copilot's events only on a tap (operator rule 3/11). The funnel is the dock's narrow layout (c9130eff88, f103d6f9c7): the
 * note goes under its bar, so the number and note stay inside a phone. Stages, merged steps and their dates come from the server's report.
 */
export function NousJobs() {
  const t = useT();
  const { conn, client } = useSession();
  const { open: openLink, dialog } = useOpenLink();
  const [report, setReport] = useState<NousJobReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useRemembered<JobFilter>('jobs.filter', 'sent', (value) => JOB_FILTERS.some(([id]) => id === value));
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!conn) return;
    const read = await attempt(() => client.jobReport(conn));
    if (read.ok) { setReport(read.value.report); setError(null); } else setError(messageOf(read.error, t('The applications could not be loaded.')));
  }, [conn, client, t]);
  useForegroundPoll(load, POLL_MS);
  const companyOf = useMemo(() => new Map((report?.companies ?? []).flatMap((company) => company.applicationIds.map((id) => [id, company] as const))), [report]);

  if (!conn) return <SignedOut />;
  const tests = jobTests(companyOf);
  const matching = (report?.applications ?? []).filter((row) => matchesJob(row, query, companyOf.get(row.id), t));
  const rows = matching.filter(tests[filter]);
  const funnel = report?.funnel;
  const n = (value: number) => value.toLocaleString();

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <View style={styles.gap}><Notice text={t(error)} onDismiss={() => setError(null)} /><Button label={t('Retry')} icon="refresh-cw" onPress={() => void load()} /></View> : null}
        {!report && !error ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the applications')} /> : null}
        {report && !report.applications.length ? (
          <View style={styles.empty}>
            <Feather name="briefcase" size={40} color={colors.muted} />
            <Text style={styles.emptyTitle}>{t('No applications yet')}</Text>
            <Text style={[text.muted, styles.center]}>{t('The Job Copilot records every application here.')}</Text>
          </View>
        ) : null}
        {report && funnel && report.applications.length ? <>
          <Text style={text.body}>{t('{sent} applications sent to {companies} companies ({rows} rows in all)', { sent: n(funnel.applied), companies: n(funnel.companies), rows: n(funnel.rows) })}
            <Text style={styles.muted}> · {t('read {date}', { date: dateClock(report.generatedAt) })}</Text></Text>
          <View style={styles.funnel} accessibilityLabel={t('Funnel')}>
            <Text accessibilityRole="header" style={styles.factLabel}>{caps(t('Applications'))}</Text>
            <Bar label={t('Sent')} value={funnel.applied} base={funnel.applied} note={t('of {count} rows', { count: n(funnel.rows) })} />
            <Bar label={t('Confirmed (verified)')} value={funnel.confirmed} base={funnel.applied} note={t('{percent} of sent', { percent: share(funnel.confirmed, funnel.applied) })} />
            <Text accessibilityRole="header" style={[styles.factLabel, styles.groupGap]}>{caps(t('Companies'))} <Text style={styles.headNote}>{t('from their mails; stages derived')}</Text></Text>
            <Bar label={t('Applied to')} value={funnel.companies} base={funnel.companies} />
            <Bar label={t('Rejected us')} value={funnel.rejected} base={funnel.companies} note={share(funnel.rejected, funnel.companies)} />
            <Bar label={t('Invited to a test or interview')} value={funnel.invited} base={funnel.companies} note={share(funnel.invited, funnel.companies)} />
            {funnel.passed.map((count, index) => (
              <Bar key={index} label={t('Passed stage {stage} (derived)', { stage: index + 1 })} value={count} base={funnel.companies}
                note={t('{percent} of companies · {share} of stage {stage}', { percent: share(count, funnel.companies), share: share(count, index ? funnel.passed[index - 1]! : funnel.invited), stage: index + 1 })} />
            ))}
            <Bar label={t('Offer')} value={funnel.offers} base={funnel.companies} note={share(funnel.offers, funnel.companies)} />
            <Bar label={t('No reply yet')} value={funnel.noReply} base={funnel.companies} note={share(funnel.noReply, funnel.companies)} />
          </View>
          <Section title={t('Pending tests and interviews')} count={report.pending.length}>
            {report.pending.length ? report.pending.map((mail) => (
              <View key={mail.id} style={styles.mail}>
                <Text style={text.muted}>{mail.deadline ? dateClock(mail.deadline) : t('Deadline not stated')}{mail.deadline && Date.parse(mail.deadline) < Date.now() ? ` · ${t('deadline passed')}` : ''} · {t(MAIL_KINDS[mail.kind])}</Text>
                <Sensitive><Text style={text.body}>{mail.company ?? t('No company we applied to')}: {mail.subject}</Text>{mail.from ? <Text style={text.muted}>{mail.from}</Text> : null}</Sensitive>
              </View>
            )) : <Text style={text.muted}>{t('None open.')}</Text>}
          </Section>
          <Section title={t('By platform')} count={report.platforms.length}>
            <Table head={[t('Platform'), t('Sent'), t('Confirmed'), t('Companies'), t('Rejected us'), t('Invited')]}
              rows={report.platforms.map((row) => [row.platform, n(row.applied), `${n(row.confirmed)} (${share(row.confirmed, row.applied)})`, n(row.companies),
                `${n(row.rejected)} (${share(row.rejected, row.companies)})`, `${n(row.invited)} (${share(row.invited, row.companies)})`])} />
          </Section>
          <Section title={t('By week')} count={report.weeks.length}>
            <Table head={[t('Week of'), t('Sent'), t('Confirmed'), t('Rejections'), t('Tests and interviews')]}
              rows={report.weeks.map((row) => [day(`${row.week}T12:00:00Z`), n(row.applied), n(row.confirmed), n(row.rejections), n(row.invitations)])} />
          </Section>
          <Section title={t('Not sent')} count={Object.values(report.notSent).reduce((sum, count) => sum + count, 0)}>
            <Table head={[t('Status'), t('Rows')]} rows={Object.entries(report.notSent).map(([status, count]) => [t(JOB_STATUSES[status] ?? status), n(count)])} />
          </Section>
          {report.unmatched.length ? <Section title={t('Mails naming no company we applied to')} count={report.unmatched.length}><Mails mails={report.unmatched} t={t} /></Section> : null}
          <Chips label={t('Show applications')} value={filter} onChange={(next) => { setFilter(next); setShown(PAGE); }}
            options={JOB_FILTERS.map(([id, label]) => ({ id, label: `${t(label)} ${matching.filter(tests[id]).length}` }))} />
          <TextInput value={query} onChangeText={(next) => { setQuery(next); setShown(PAGE); }} style={styles.input} placeholder={t('Search applications')}
            placeholderTextColor={colors.muted} accessibilityLabel={t('Search applications')} returnKeyType="search" />
          {rows.length ? rows.slice(0, shown).map((row) => <ApplicationRow key={row.id} row={row} company={companyOf.get(row.id) ?? null} expanded={open === row.id}
            onToggle={() => setOpen((current) => (current === row.id ? null : row.id))} onLink={(url) => void openLink(url)} t={t} />)
            : <Text style={text.muted}>{t('No application matches.')}</Text>}
          {rows.length > shown ? <Button label={t('Show {count} more of {left}', { count: Math.min(PAGE, rows.length - shown), left: rows.length - shown })} onPress={() => setShown((count) => count + PAGE)} /> : null}
        </> : null}
      </ScrollView>
      {dialog}
    </SafeAreaView>
  );
}

/** One funnel step (also Crypto's): the label, a single-hue bar against its group's first step and the number; the note under the bar (the dock below 40rem). */
export function Bar({ label, value, base, note }: { label: string; value: number; base: number; note?: string }) {
  const width = base ? Math.max(value ? 0.6 : 0, (value / base) * 100) : 0;
  return (
    <View style={styles.bar} accessible accessibilityLabel={`${label}: ${value.toLocaleString()}${note ? ` (${note})` : ''}`}>
      <Text style={styles.barLabel}>{label}</Text>
      <View style={styles.barRight}>
        <View style={styles.barLine}>
          <View style={styles.track}><View style={[styles.fill, { width: `${width}%` }]} /></View>
          <Text style={styles.barValue}>{value.toLocaleString()}</Text>
        </View>
        {note ? <Text style={styles.barNote}>{note}</Text> : null}
      </View>
    </View>
  );
}

/** A section that opens only on a tap, as the dock's details. */
export function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.section}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={count === undefined ? title : `${title} ${count}`} onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.sectionHead, pressed && styles.pressed]}>
        <Feather name={open ? 'chevron-down' : 'chevron-right'} size={18} color={colors.muted} />
        <Text style={[text.body, styles.bold, styles.flex]}>{title}{count === undefined ? null : <Text style={styles.muted}> {count}</Text>}</Text>
      </Pressable>
      {open ? <View style={[styles.gap, styles.sectionBody]}>{children}</View> : null}
    </View>
  );
}

/** The dock's tables; wider than a phone, so they scroll sideways inside their section. */
export function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  const cell = (value: string, at: number, header: boolean) => (
    <Text key={at} style={[styles.cell, at === 0 && styles.cellFirst, header ? styles.th : at === 0 ? styles.bold : null]}>{value}</Text>
  );
  return (
    <ScrollView horizontal>
      <Sensitive>
        <View style={styles.tr}>{head.map((value, at) => cell(value, at, true))}</View>
        {rows.map((row, index) => <View key={index} style={styles.tr}>{row.map((value, at) => cell(value, at, false))}</View>)}
      </Sensitive>
    </ScrollView>
  );
}

function Mails({ mails, t }: { mails: NousJobMail[]; t: Translate }) {
  return <>{mails.map((mail) => (
    <View key={mail.id} style={styles.mail}>
      <Text style={text.muted}>{dateClock(mail.at)} · {t(MAIL_KINDS[mail.kind])}{mail.deadline ? ` · ${t('deadline or start {date}', { date: dateClock(mail.deadline) })}` : ''}{mail.open ? ` · ${t('open')}` : ''}</Text>
      <Sensitive><Text style={text.body}>{mail.subject || t('(no subject)')}</Text>
        {mail.from || mail.account ? <Text style={text.muted}>{[mail.from, mail.account].filter(Boolean).join(' → ')}</Text> : null}</Sensitive>
    </View>
  ))}</>;
}

function ApplicationRow({ row, company, expanded, onToggle, onLink, t }: { row: NousJobApplicationRow; company: NousJobCompany | null; expanded: boolean; onToggle(): void;
  onLink(url: string): void; t: Translate }) {
  const outcome = company?.outcome ?? null;
  const status = t(JOB_STATUSES[row.status] ?? row.status);
  const statusColor = SENT.has(row.status) ? (row.status === 'VERIFIED' ? colors.success : colors.warning) : colors.muted;
  const mails = companyMails(company);
  const fact = (label: string, value: string | number | null | undefined) => value || value === 0 ? (
    <View key={label} style={styles.fact}><Text style={styles.factLabel}>{caps(t(label))}</Text><Sensitive><Text style={text.body}>{value}</Text></Sensitive></View>
  ) : null;
  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${row.company}, ${row.role}, ${status}`} onPress={onToggle}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}>
        <Feather name={expanded ? 'chevron-down' : 'chevron-right'} size={18} color={colors.muted} />
        <View style={styles.flex}>
          <Sensitive><Text style={[text.body, styles.bold]}>{row.company}<Text style={text.muted}>{`  ${row.role}`}</Text></Text></Sensitive>
          <View style={styles.tags}>
            <Text style={[styles.status, { color: statusColor, borderColor: statusColor }]}>{status}</Text>
            {outcome && outcome !== 'NO_REPLY' ? <Text style={[styles.status, { color: OUTCOME_COLORS[outcome], borderColor: OUTCOME_COLORS[outcome] }]}>
              {t(JOB_OUTCOMES[outcome])}{company!.stages.length ? ` · ${t('{count} stages', { count: company!.stages.length })}` : ''}</Text> : null}
            <Text style={text.muted}>{row.platform}{row.appliedAt ? ` · ${day(row.appliedAt)}` : ''}</Text>
          </View>
        </View>
      </Pressable>
      {expanded ? (
        <View style={styles.gap}>
          {fact('Role', row.role)}{fact('Platform', row.platform)}{fact('Status', status)}{fact('Sent', row.appliedAt ? dateClock(row.appliedAt) : null)}{fact('Added', dateClock(row.createdAt))}
          {company ? fact(t('Applications to {company}', { company: company.name }), company.applicationIds.length) : null}
          {/^https?:\/\//i.test(row.url) ? <Button label={t('Job posting')} icon="external-link" onPress={() => onLink(row.url)} /> : null}
          <Text accessibilityRole="header" style={styles.factLabel}>{caps(t('Mails from {company}', { company: company?.name ?? row.company }))} {mails.length}</Text>
          {mails.length ? <Mails mails={mails} t={t} /> : <Text style={text.muted}>{t('No mail recorded.')}</Text>}
          {company && company.applicationIds.length > 1 && mails.length ? <Text style={text.muted}>{t("A company's mails rarely name the role, so they show under each of its applications.")}</Text> : null}
          <CopilotEvents applicationId={row.id} t={t} />
        </View>
      ) : null}
    </View>
  );
}

/** The copilot's own record of the application (started, filled, sent, verified…), read when the row opens. */
function CopilotEvents({ applicationId, t }: { applicationId: string; t: Translate }) {
  const { conn, client } = useSession();
  const [events, setEvents] = useState<JobApplyEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!conn) return;
    let live = true;
    // shortcut: the route returns at most 500 events; an application has a few dozen. Page it with `since` if one ever has more.
    client.jobApplyEvents(conn, applicationId).then((result) => { if (live) setEvents(result.events); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [conn, client, applicationId]);
  return (
    <>
      <Text accessibilityRole="header" style={styles.factLabel}>{caps(t('Copilot events'))} {events?.length ?? ''}</Text>
      {failed ? <Text style={text.muted}>{t('The events could not be loaded.')}</Text> : events === null ? <Text style={text.muted}>{t('Loading…')}</Text>
        : events.length ? [...events].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((event) => (
          <View key={event.id} style={styles.mail}><Text style={text.muted}>{dateClock(event.createdAt)} · {event.type}</Text><Sensitive><Text style={text.body}>{event.message}</Text></Sensitive></View>
        )) : <Text style={text.muted}>{t('No event recorded.')}</Text>}
    </>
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
  funnel: { gap: space.sm },
  groupGap: { paddingTop: space.sm },
  headNote: { fontWeight: '500', letterSpacing: 0, textTransform: 'none' },
  bar: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  barLabel: { flexBasis: '40%', maxWidth: 176, flexShrink: 0, color: colors.text, fontSize: 14, lineHeight: 19 },
  barRight: { flex: 1, minWidth: 48, gap: 2 },
  barLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 19 },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.raised, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  barValue: { minWidth: 40, color: colors.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'], textAlign: 'right' },
  barNote: { color: colors.muted, fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
  section: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: space.sm, gap: space.sm },
  sectionBody: { paddingBottom: space.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, minHeight: 44, paddingTop: space.xs },
  tr: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  cell: { width: 104, paddingVertical: space.xs, paddingRight: space.sm, color: colors.text, fontSize: 13, fontVariant: ['tabular-nums'] },
  cellFirst: { width: 140 },
  th: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  status: { fontSize: 12, fontWeight: '700', borderWidth: 1, borderRadius: 10, paddingHorizontal: space.sm, paddingVertical: 2, overflow: 'hidden' },
  fact: { gap: 2 },
  factLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  mail: { gap: space.xs, borderLeftWidth: 2, borderLeftColor: colors.border, paddingLeft: space.sm },
});
