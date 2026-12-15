import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import Feather from '@expo/vector-icons/Feather';

import { appointmentHoursOf, appointmentOutOfHours, appointmentSections, type AppointmentHours } from '@space/contracts/appointment-content';
import { appointmentOverdue, type Appointment, type AppointmentList } from '@space/contracts/appointments';
import { afterCall, appointmentDraft, appointmentLink, changedFields, countdown, dayFromText, draftFields, dayText, FORMAT, KIND, type Kind, monthText, monthWeeks, notesWithAfterCall, recontact, recurrenceLabel,
  searchAppointments, sourceHref, swipeStep, type AppointmentDraft } from '@/lib/appointments-logic';
import { api, type Connection } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { DEMO, useSession } from '@/lib/session';
import { isChannel } from '@/lib/mobile-link';
import { colors, radius, space } from '@/lib/theme';
import { useRemembered } from '@/lib/ui-state';
import { dayLabel, dayOf, monthDays, settingsClock, settingsDateClock, shiftDay, shiftMonth, weekDays, type DateTimePrefs } from '@/lib/when';
import { useAgentFiles } from '@/ui/agent-files';
import { AppointmentForm } from '@/ui/appointment-form';
import { useConfirm } from '@/ui/confirm';
import { Button, Card, IconButton, text, type IconName } from '@/ui/kit';
import { FileNames } from '@/ui/markdown';
import { useOpenLink } from '@/ui/open-link';
import { SignedOut } from '@/ui/signed-out';

// The dock's APPOINTMENT_KIND_COLORS, and its kind icons in Feather.
const KIND_COLOR: Record<Kind, string> = { CALL: '#4f9df7', INTERVIEW: '#a37ef5', WEBINAR: '#2bb8a3', DEADLINE: '#ec6a5e', OTHER: '#8f9aa6' };
const KIND_ICON: Record<Kind, IconName> = { CALL: 'phone', INTERVIEW: 'users', WEBINAR: 'video', DEADLINE: 'clock', OTHER: 'calendar' };
// The dock's JOINS: these kinds are joined, the rest opened.
const JOINS: ReadonlySet<Kind> = new Set(['CALL', 'INTERVIEW', 'WEBINAR']);
type Mode = 'list' | 'week' | 'month';
const MODES: Array<[mode: Mode, icon: IconName, label: string]> = [['list', 'list', 'List view'], ['week', 'columns', 'Week view'], ['month', 'calendar', 'Month view']];
const isMode = (value: Mode) => MODES.some(([mode]) => mode === value);
const WEEK_CHIPS = 4;
// An http(s) address or an Agent File id (the contracts' file-mentions ARTIFACT).
// shortcut: workspace paths (~/agent-workspace/..., nous/...) stay plain text; link them when a note names one.
const LINK_PART = /(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"]|artifact:[A-Za-z0-9_-]{6,80}(?![A-Za-z0-9_-]))/;

/** Text whose http(s) addresses open after the address check and whose Agent Files (ids and names) open the preview (the dock's LinkedText). */
function Linked({ value, onLink, onFile }: { value: string; onLink(url: string): void; onFile(artifactId: string): void }) {
  const t = useT();
  return (
    // Android: selectable text with link spans swallows the swipe, so long notes did not scroll (lab 0.2.34, 9/11).
    <Text style={text.body} selectable={Platform.OS !== 'android'}>
      {value.split(LINK_PART).map((part, index) => !(index % 2) ? <FileNames key={index} source={part} />
        : part.startsWith('artifact:')
          ? <Text key={index} accessibilityRole="link" accessibilityHint={t('Opens the Agent Files preview')} style={styles.file} onPress={() => onFile(part)}>{part}</Text>
          : <Text key={index} accessibilityRole="link" style={styles.link} onPress={() => onLink(part)}>{part}</Text>)}
    </Text>
  );
}

/** Post-call notes and Set recontact on an upcoming or completed record (the dock's AppointmentFollowUp, SpaceApp ffbd6a520d, ae9d2c7e13): the notes
 * replace its post-call section; Set recontact copies the whole record to the typed day (Settings date pattern), completes this one and links both. */
function FollowUp({ conn, item, hours, prefs, onChanged, onRecontact }: {
  conn: Connection; item: Appointment; hours: AppointmentHours; prefs: DateTimePrefs; onChanged(): void; onRecontact(created: Appointment, message: string): void;
}) {
  const t = useT();
  const saved = afterCall(item.notes);
  const [notes, setNotes] = useState(saved);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const pattern = prefs.dateFormat ?? 'DD/MM/YYYY';
  const day = dayFromText(typed, pattern);
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setStatus(null);
    try { await work(); setStatus(done); onChanged(); }
    catch (cause) { setStatus(cause instanceof Error && cause.message ? cause.message : t('That did not work.')); }
    finally { setBusy(false); }
  };
  const setRecontact = (when: string) => run(async () => {
    const { input, closed } = recontact(item, when, hours, notes, pattern);
    const created = await api.addAppointment(conn, input);
    await api.updateAppointment(conn, item.id, { status: 'DONE', notes: closed(created) });
    onRecontact(created, t('Recontact set for {day}: «{title}» copied there, this one completed.', { day: dayText(when, pattern), title: item.title }));
  }, t('Recontact set for {day}.', { day: dayText(when, pattern) }));
  // The paired-phone channel takes only an appointment's status (contracts mobile-channel statusOnly, no POST): notes and recontact stay on a computer.
  if (isChannel(conn)) return (
    <View style={styles.section}>
      <Text style={styles.sectionHead}>{t('Post-call notes')}</Text>
      {saved ? <Text style={text.body} selectable>{saved}</Text> : null}
      <Text style={text.muted}>{t('On a paired phone this is shown only; change it with the Google sign-in or on a computer.')}</Text>
    </View>
  );
  return (
    <View style={styles.section}>
      <Text style={styles.sectionHead}>{t('Post-call notes')}</Text>
      <TextInput value={notes} onChangeText={setNotes} multiline style={[styles.input, styles.notes]} accessibilityLabel={t('Post-call notes')} placeholderTextColor={colors.muted} />
      <View style={styles.actions}>
        <Button label={t('Save notes')} icon="save" busy={busy} disabled={notes.trim() === saved}
          onPress={() => void run(() => api.updateAppointment(conn, item.id, { notes: notesWithAfterCall(item.notes, notes) }), t('Notes saved.'))} />
      </View>
      <Text style={styles.sectionHead}>{t('Recontact')}</Text>
      <TextInput value={typed} onChangeText={setTyped} style={styles.input} placeholder={pattern} placeholderTextColor={colors.muted}
        accessibilityLabel={t('Recontact')} accessibilityHint={t('Use {pattern}.', { pattern })} keyboardType="numbers-and-punctuation" />
      {typed.trim() && !day ? <Text style={styles.warning}>{t('Use {pattern}.', { pattern })}</Text> : null}
      <View style={styles.actions}>
        <Button label={t('Set recontact')} icon="corner-up-right" busy={busy} disabled={!day} onPress={() => { if (day) void setRecontact(day); }} />
      </View>
      {status ? <Text style={text.muted} accessibilityLiveRegion="polite">{status}</Text> : null}
    </View>
  );
}

/** The fullscreen dock's Appointments (NousAppointments.tsx, AppointmentsPane.tsx, AppointmentDetail.tsx): a one-line head with the
 * List / Week / Month icons, Upcoming / Past and "Show by final deadline"; the list by day, each row its clock and title with a kind-coloured
 * edge, its badges (format, FIXED or FLEXIBLE with the deadline, outside the owner's Appointment hours) and its Join / Open button; a Monday-first week of
 * kind-tinted chips (a chip opens its appointment) and a month of kind dots, a swipe moving either, a day opening its appointments below.
 * The search above finds by every word in the title, place, notes, source, kind and format (the dock's searchAppointments). The detail has the time in the Settings zone and the
 * booked one, the link, the notes with their links and Agent Files, the mail thread, Completed / Cancel or Restore.
 * `full`: the Appointments tab (operator nous_msg:b4fb6958, 9/11): list + detail side by side from 600 dp, a detail screen on a phone.
 * Otherwise Overview's card, a row opening in place, hidden when SpaceApp does not answer (the phone channel serves no appointments). */
export function Appointments({ full = false }: { full?: boolean }) {
  const t = useT();
  const { conn } = useSession();
  const { overview } = useNous();
  const files = useAgentFiles();
  const { width } = useWindowDimensions();
  const wide = full && width >= 600;
  // App Studio previews: ?state=open opens the first row, ?state=week and ?state=month show those on the first appointment's day.
  const { state: demoState, q: demoQuery } = useLocalSearchParams<{ state?: string; q?: string }>();
  const demo = DEMO ? demoState : undefined;
  const [remembered, setMode] = useRemembered<Mode>('appointments.view', 'list', isMode);
  const mode: Mode = demo === 'week' || demo === 'month' ? demo : remembered;
  const [past, setPast] = useState(false);
  const [byDeadline, setByDeadline] = useRemembered('appointments.byDeadline', false);
  const [list, setList] = useState<AppointmentList | null>(null);
  const [prefs, setPrefs] = useState<DateTimePrefs | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // The day the week or month shows and the day opened under it; today until the operator moves.
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(DEMO && demoQuery ? demoQuery : '');
  // Where a finger went down on the calendar, for a swipe to the previous or next week or month.
  const [touch, setTouch] = useState<{ x: number; y: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Add (item null) or Edit open in the detail's place; the paired-phone channel takes no POST and only a status, so it has neither.
  const [form, setForm] = useState<{ item: Appointment | null } | null>(null);
  const { open: openLink, dialog } = useOpenLink();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const fail = (cause: unknown) => setFailure(cause instanceof Error && cause.message ? cause.message : t('That did not work.'));
  // The calendars also show what is done or cancelled.
  const reload = () => {
    if (conn) api.appointments(conn, mode !== 'list' ? 'all' : past ? 'past' : 'upcoming').then(setList, (cause: unknown) => { setList(null); if (full) fail(cause); });
  };
  // Re-read with the overview (every 30 s and on the stream's events), the Date & time settings too, so a change there shows here.
  useEffect(reload, [conn, overview, mode, past]);
  useEffect(() => { if (conn) api.me(conn).then((me) => setPrefs(me.settings?.dateTime ?? null), () => undefined); }, [conn, overview]);
  // A phone's back button closes the detail screen before it leaves the tab.
  useEffect(() => {
    if (!full || (wide && !form) || (!openId && !form)) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (form) setForm(null); else setOpenId(null); return true; });
    return () => sub.remove();
  }, [full, wide, openId, form]);
  if (!conn) return full ? <SignedOut /> : null;
  if (!list) {
    if (!full) return null;
    return (
      <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
        <View style={styles.content}>
          {failure ? <Text style={styles.warning} accessibilityRole="alert">{failure}</Text> : <ActivityIndicator color={colors.accent} />}
        </View>
      </SafeAreaView>
    );
  }
  const now = Date.now();
  const when = prefs ?? { timeZone: list.timeZone };
  const zone = when.timeZone && when.timeZone !== 'system' ? when.timeZone : list.timeZone;
  // Servers before the Appointment hours setting send no hours: the contracts' defaults.
  const hours = list.hours ?? appointmentHoursOf(null, list.timeZone);
  const every = list.appointments;
  const items = searchAppointments(every, query, t);
  // The dock's appointmentWhen: "Show by final deadline" places and times a flexible one by its deadline.
  const at = (item: Appointment) => byDeadline && item.deadlineAt ? item.deadlineAt : item.startsAt;
  const ordered = byDeadline ? [...items].sort((a, b) => Date.parse(at(a)) - Date.parse(at(b))) : items;
  const count = every.filter((item) => item.status === 'UPCOMING').length;
  const days = new Map<string, Appointment[]>();
  for (const item of ordered) { const day = dayOf(at(item), zone); days.set(day, [...(days.get(day) ?? []), item]); }
  const next = ordered.find((item) => item.status === 'UPCOMING' && !appointmentOverdue(item, now))?.id;
  const nextId = mode === 'list' && !past ? next : undefined;
  const today = dayOf(new Date(now).toISOString(), zone);
  const demoDay = demo && items[0] ? dayOf(items[0].startsAt, zone) : null;
  const focus = cursor ?? demoDay ?? today;
  const chosen = selected ?? demoDay ?? today;
  // The tab's wide detail starts on the next one; the preview's ?state=open on the first.
  const openedId = openId ?? (demo === 'open' ? ordered[0]?.id : wide ? next ?? ordered[0]?.id : undefined) ?? null;
  const shown = full ? items.find((item) => item.id === openedId) : undefined;
  // Days in the Settings date pattern (SpaceApp ae9d2c7e13), the weekday in the app's language.
  const dayWords = (day: string, weekday: 'short' | 'long' = 'short') => `${dayLabel(day, { weekday })}, ${dayText(day, when.dateFormat)}`;
  const shortDay = (day: string) => dayWords(day);
  const repeats = (item: Appointment) => recurrenceLabel(item, when.dateFormat, t);
  const mark = async (item: Appointment, status: 'UPCOMING' | 'DONE' | 'CANCELLED') => {
    // Completed on a recurring one completes its whole period, so it asks first (the dock's appointmentCompleteAllowed).
    const rule = status === 'DONE' ? repeats(item) : null;
    if (rule && !(await confirm({ title: t('Complete the whole series?'), confirmLabel: t('Yes'),
      message: t('Completed applies to the whole period and all its repetitions ({rule}). Yes completes it for every day.', { rule }) }))) return;
    setNotice(null);
    setBusy(true);
    setFailure(null);
    try { await api.setAppointmentStatus(conn, item.id, status); setOpenId(null); reload(); }
    catch (cause) { fail(cause); }
    finally { setBusy(false); }
  };
  // An Agent File id in the notes opens the same preview as a name: its name and type first, so the preview knows how to show it.
  const openFile = (artifactId: string) => {
    setFailure(null);
    api.artifactMeta(conn, artifactId).then(({ artifact }) =>
      files.show({ id: artifactId, name: artifact.filename, mime: artifact.mimeType, size: artifact.byteSize }), fail);
  };
  const select = (day: string) => { setSelected(day); setOpenId(null); };
  const editable = full && !isChannel(conn);
  const pattern = when.dateFormat ?? 'DD/MM/YYYY';
  const saveForm = async (item: Appointment | null, draft: AppointmentDraft): Promise<string | null> => {
    const read = draftFields(draft, zone, pattern);
    if ('problem' in read) return t(read.problem, { pattern });
    try {
      const before = item ? draftFields(appointmentDraft(item, zone, pattern), zone, pattern) : null;
      const changed = item && before && 'fields' in before ? changedFields(before.fields, read.fields) : read.fields;
      if (item && !Object.keys(changed).length) { setForm(null); return null; }
      const saved = item ? await api.updateAppointment(conn, item.id, changed)
        : await api.addAppointment(conn, { ...read.fields, timeZone: zone });
      const day = dayOf(saved.startsAt, zone);
      setForm(null); setCursor(day); setSelected(day); setOpenId(saved.id); setNotice(t(item ? 'Appointment saved.' : 'Appointment added.')); reload();
      return null;
    } catch (cause) { return cause instanceof Error && cause.message ? cause.message : t('That did not work.'); }
  };
  const state = (item: Appointment) => appointmentOverdue(item, now) ? t('Expired')
    : item.status === 'UPCOMING' ? countdown(at(item), now, t) : t(item.status === 'DONE' ? 'Completed' : 'Cancelled');

  const dayHeading = (day: string) => {
    const relative = day === today ? 'Today' : day === shiftDay(today, 1) ? 'Tomorrow' : day === shiftDay(today, -1) ? 'Yesterday' : null;
    return (
      <Text accessibilityRole="header" style={styles.dayHead}>
        {relative ? <Text style={styles.relative}>{t(relative)} </Text> : null}{shortDay(day)}
      </Text>
    );
  };

  const badgesOf = (item: Appointment): Array<{ icon: string; label: string; spoken?: string; warning?: boolean }> => {
    // A deadline is a cut-off, not a meeting, so its hour is no warning (the contracts' appointmentOutOfHours).
    const outside = appointmentOutOfHours(item, hours);
    const until = t('until {when}', { when: item.deadlineAt ? settingsDateClock(item.deadlineAt, when) : '--' });
    return [
      item.format ? { icon: FORMAT[item.format][0], label: t(FORMAT[item.format][1]) } : null,
      item.timing === 'FIXED' ? { icon: '⏰', label: t('Strict time') } : null,
      // Short on screen; a screen reader still hears "Flexible" first.
      item.timing === 'FLEXIBLE' ? { icon: '⏳', label: until, spoken: `${t('Flexible')} ${until}` } : null,
      outside ? { icon: '⚠️', label: t('Outside {from}–{to}', { from: hours.start, to: hours.end }), warning: true } : null,
    ].filter((badge) => badge !== null);
  };
  const badges = (item: Appointment) => {
    const list = badgesOf(item);
    return list.length ? (
      <View style={styles.badges}>
        {list.map((badge) => (
          <Text key={badge.label} accessibilityLabel={badge.spoken ?? badge.label} style={[styles.badge, badge.warning && styles.badgeWarning]}>{`${badge.icon} `}{badge.label}</Text>
        ))}
      </View>
    ) : null;
  };

  // The dock's AppointmentDetail; `head` adds its badges and title (Overview's row shows those already).
  const details = (item: Appointment, head: boolean) => {
    const link = appointmentLink(item);
    const source = sourceHref(item.sourceRef);
    const span = (at: DateTimePrefs) => `${settingsClock(item.startsAt, at)}${item.endsAt ? `–${settingsClock(item.endsAt, at)}` : ''}`;
    return (
      <>
        {head ? badges(item) : null}
        {head ? <Text accessibilityRole="header" style={styles.detailTitle}>{item.title}</Text> : null}
        <Text style={text.body}>
          {t(KIND[item.kind])} · {dayWords(dayOf(item.startsAt, zone), 'long')} {span(when)} ({zone})
          {item.timeZone !== zone ? ` · ${span({ ...when, timeZone: item.timeZone })} ${item.timeZone}` : ''}{repeats(item) ? ` · ${repeats(item)}` : ''} · {state(item)}
        </Text>
        {head && link ? <Button label={t('Open {host}', { host: link.host })} icon="external-link" tone="primary" onPress={() => void openLink(link.href)} /> : null}
        {item.location ? <Linked value={item.location} onLink={(url) => void openLink(url)} onFile={openFile} /> : null}
        {/* The notes by their sections (WHAT IT IS, TIME, HOW TO JOIN, ...), each heading over its text (the dock's AppointmentDetail). */}
        {appointmentSections(item.notes).map((section, index) => (
          <View key={index} style={styles.section}>
            {section.heading ? <Text accessibilityRole="header" style={styles.sectionHead}>{section.heading}</Text> : null}
            <Linked value={section.text} onLink={(url) => void openLink(url)} onFile={openFile} />
          </View>
        ))}
        {!item.sourceRef ? null : source ? <Button label={t('Open the mail thread')} icon="mail" onPress={() => void openLink(source)} />
          : <Text style={text.muted}>{t('Source: {source}', { source: item.sourceRef })}</Text>}
        {editable ? <View style={styles.actions}><Button label={t('Edit')} icon="edit-2" onPress={() => { setNotice(null); setForm({ item }); }} /></View> : null}
        {item.status === 'UPCOMING' ? (
          <View style={styles.actions}>
            <Button label={t('Completed')} icon="check" busy={busy} onPress={() => void mark(item, 'DONE')} />
            <Button label={t('Cancel')} icon="x" tone="danger" busy={busy} onPress={() => void mark(item, 'CANCELLED')} />
          </View>
        ) : item.status === 'CANCELLED' ? (
          <View style={styles.actions}><Button label={t('Restore')} icon="rotate-ccw" busy={busy} onPress={() => void mark(item, 'UPCOMING')} /></View>
        ) : null}
        {item.status !== 'CANCELLED' ? <FollowUp key={item.id} conn={conn} item={item} hours={hours} prefs={when} onChanged={reload}
          onRecontact={(created, message) => { const day = dayOf(created.startsAt, zone); setCursor(day); setSelected(day); setOpenId(created.id); setNotice(message); }} /> : null}
      </>
    );
  };

  const row = (item: Appointment) => {
    const open = item.id === openedId;
    const color = KIND_COLOR[item.kind];
    const upcoming = item.status === 'UPCOMING';
    const link = appointmentLink(item);
    const stateText = state(item);
    return (
      <View key={item.id} style={[styles.item, { borderLeftColor: color }, !upcoming && styles.faded, full && open && styles.chosen]}>
        <Pressable accessibilityRole="button" accessibilityState={full ? { selected: open } : { expanded: open }}
          onPress={() => setOpenId(full ? item.id : open ? null : item.id)}
          accessibilityLabel={[item.title, settingsDateClock(at(item), when), t(KIND[item.kind]), stateText, ...badgesOf(item).map((badge) => badge.spoken ?? badge.label)].join(', ')}
          style={styles.itemHead}>
          <View style={styles.line}>
            <Text style={[styles.when, { color }]}>{settingsClock(at(item), when)}</Text>
            <Text style={[styles.title, item.status === 'CANCELLED' && styles.struck]} numberOfLines={1}>{item.title}</Text>
          </View>
          <View style={styles.line}>
            <Feather name={KIND_ICON[item.kind]} size={13} color={color} />
            <Text style={styles.meta} numberOfLines={1}>
              {item.id === nextId ? <Text style={styles.relative}>{t('Next up')} · </Text> : null}{t(KIND[item.kind])} · <Text style={appointmentOverdue(item, now) && styles.warning}>{stateText}</Text>
              {repeats(item) ? ` · ${repeats(item)}` : ''}
            </Text>
          </View>
          {badges(item)}
        </Pressable>
        {/* The call or interview link on the row itself: Android hands Teams, Zoom, Meet and WhatsApp links to their apps. */}
        {link ? (
          <View style={styles.join}>
            <Button label={t(JOINS.has(item.kind) ? 'Join {host}' : 'Open {host}', { host: link.host })} icon="external-link" onPress={() => void openLink(link.href)} />
          </View>
        ) : null}
        {!full && open ? <View style={styles.detail}>{details(item, false)}</View> : null}
      </View>
    );
  };

  const calendar = () => {
    const month = focus.slice(0, 7);
    const period = mode === 'week' ? weekDays(focus) : monthWeeks(monthDays(month), month);
    const title = mode === 'week'
      ? `${dayText(period[0]!, when.dateFormat)} – ${dayText(period[6]!, when.dateFormat)}`
      : monthText(month, when.dateFormat);
    const move = (by: number) => { setCursor(mode === 'week' ? shiftDay(focus, 7 * by) : `${shiftMonth(month, by)}-01`); setOpenId(null); };
    const dayCount = (day: string) => {
      const total = days.get(day)?.length ?? 0;
      return t(total === 1 ? '{day}: 1 appointment' : '{day}: {count} appointments', { day: shortDay(day), count: total });
    };
    const agenda = days.get(chosen) ?? [];
    return (
      <>
        <View style={styles.period}>
          <IconButton label={t(mode === 'week' ? 'Previous week' : 'Previous month')} icon="chevron-left" onPress={() => move(-1)} />
          <Button label={t('Today')} onPress={() => { setCursor(null); setSelected(null); setOpenId(null); }} />
          <IconButton label={t(mode === 'week' ? 'Next week' : 'Next month')} icon="chevron-right" onPress={() => move(1)} />
          <Text style={styles.periodTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} accessibilityLiveRegion="polite">{title}</Text>
        </View>
        <View style={styles.grid} onTouchStart={(event) => setTouch({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
          onTouchEnd={(event) => { const by = touch ? swipeStep(event.nativeEvent.pageX - touch.x, event.nativeEvent.pageY - touch.y) : 0; setTouch(null); if (by) move(by); }}>
          {mode === 'month' ? period.slice(0, 7).map((day) => (
            <Text key={`head-${day}`} style={styles.weekday} accessibilityElementsHidden importantForAccessibility="no">{dayLabel(day, { weekday: 'narrow' })}</Text>
          )) : null}
          {period.map((day) => {
            const dayItems = days.get(day) ?? [];
            return (
              <Pressable key={day} accessibilityRole="button" accessibilityState={{ selected: day === chosen }} accessibilityLabel={dayCount(day)}
                onPress={() => select(day)} style={styles.cell}>
                <View style={[mode === 'week' ? styles.weekDay : styles.monthDay, day === chosen && styles.chosen, mode === 'month' && !day.startsWith(month) && styles.faded]}>
                  {mode === 'week' ? <Text style={styles.weekdayName}>{dayLabel(day, { weekday: 'short' })}</Text> : null}
                  <Text style={[styles.date, day === today && styles.relative]}>{Number(day.slice(8))}</Text>
                  {mode === 'week' ? dayItems.slice(0, WEEK_CHIPS).map((item) => (
                    // The whole clock fits the chip (dock b756735dd4); a 12 h clock shrinks to fit on a phone.
                    <Text key={item.id} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} accessibilityRole="button"
                      accessibilityLabel={`${settingsClock(at(item), when)} ${item.title}`} onPress={() => { setSelected(day); setOpenId(item.id); }}
                      style={[styles.chip, { borderLeftColor: KIND_COLOR[item.kind], backgroundColor: `${KIND_COLOR[item.kind]}55` },
                        item.status !== 'UPCOMING' && styles.faded, item.status === 'CANCELLED' && styles.struck]}>
                      {settingsClock(at(item), when)}
                    </Text>
                  )) : (
                    <View style={styles.dots}>
                      {dayItems.slice(0, 3).map((item) => (
                        <View key={item.id} style={[styles.dot, { backgroundColor: KIND_COLOR[item.kind] }, item.status !== 'UPCOMING' && styles.faded]} />
                      ))}
                    </View>
                  )}
                  {mode === 'week' && dayItems.length > WEEK_CHIPS ? <Text style={styles.more}>+{dayItems.length - WEEK_CHIPS}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.day}>
          {dayHeading(chosen)}
          {agenda.length ? agenda.map(row) : <Text style={text.muted}>{t('Nothing on this day.')}</Text>}
        </View>
      </>
    );
  };

  const toggle = (key: string, label: string, on: boolean, onPress: () => void, content: React.ReactNode) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={[styles.mode, on && styles.modeOn]}>
      {content}
    </Pressable>
  );
  const body = (
    <Card>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.h}>{t('Appointments')}</Text>
        {count ? <Text style={styles.count}>{count}</Text> : null}
        {editable ? <Button label={t('Add')} icon="plus" tone="primary" onPress={() => { setNotice(null); setForm({ item: null }); }} /> : null}
        <View style={styles.modes} accessibilityLabel={t('Appointments view')}>
          {MODES.map(([id, icon, label]) => toggle(id, t(label), mode === id, () => { setMode(id); setOpenId(null); },
            <Feather name={icon} size={18} color={mode === id ? colors.accent : colors.muted} />))}
        </View>
      </View>
      <View style={styles.head}>
        {mode === 'list' ? (
          <View style={styles.modes}>
            {([['upcoming', 'Upcoming'], ['past', 'Past']] as const).map(([id, label]) => toggle(id, t(label), past === (id === 'past'), () => { setPast(id === 'past'); setOpenId(null); },
              <Text style={[styles.modeText, past === (id === 'past') && styles.relative]}>{t(label)}</Text>))}
          </View>
        ) : null}
        <View style={[styles.modes, styles.end]}>
          {toggle('deadline', t('Show by final deadline'), byDeadline, () => setByDeadline(!byDeadline),
            <Feather name="flag" size={18} color={byDeadline ? colors.accent : colors.muted} />)}
        </View>
      </View>
      <TextInput value={query} onChangeText={setQuery} style={styles.input} placeholder={t('Search appointments')} placeholderTextColor={colors.muted}
        accessibilityLabel={t('Search appointments')} returnKeyType="search" />
      {failure ? <Text style={styles.warning} accessibilityRole="alert">{failure}</Text> : null}
      {notice ? <Text style={text.muted} accessibilityLiveRegion="polite">{notice}</Text> : null}
      {mode !== 'list' ? calendar() : items.length === 0
        ? <Text style={text.muted}>{t(query.trim() ? 'No appointment matches.' : past ? 'No past appointments.' : 'No upcoming appointments.')}</Text>
        : [...days].map(([day, dayItems]) => <View key={day} style={styles.day}>{dayHeading(day)}{dayItems.map(row)}</View>)}
    </Card>
  );
  if (!full) return <>{body}{dialog}{confirmDialog}</>;

  const detailCard = shown ? (
    <Card>
      {wide ? null : <View style={styles.actions}><Button label={t('Back')} icon="chevron-left" onPress={() => setOpenId(null)} /></View>}
      {details(shown, true)}
    </Card>
  ) : <Card><Text style={text.muted}>{t('Pick an appointment to see it here.')}</Text></Card>;
  const formCard = form ? <AppointmentForm key={form.item?.id ?? 'new'} initial={appointmentDraft(form.item, zone, pattern)} editing={!!form.item} pattern={pattern} zone={zone}
    save={(draft) => saveForm(form.item, draft)} onCancel={() => setForm(null)} /> : null;
  const side = formCard ?? detailCard;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      {wide ? (
        <View style={styles.split}>
          <ScrollView style={styles.flex} contentContainerStyle={styles.content}>{body}</ScrollView>
          <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{side}</ScrollView>
        </View>
      ) : (
        // The list stays mounted under the detail, so Back returns to the same place in it; the detail opens at its top.
        <>
          <ScrollView style={(shown || form) && styles.hidden} contentContainerStyle={styles.content}>{body}</ScrollView>
          {shown || form ? <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{side}</ScrollView> : null}
        </>
      )}
      {dialog}
      {confirmDialog}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg },
  flex: { flex: 1 },
  split: { flex: 1, flexDirection: 'row' },
  hidden: { display: 'none' },
  h: { color: colors.text, fontSize: 17, fontWeight: '700' },
  // wrap: in a tablet's split column the title and the three view toggles did not fit (lab 900x1440, 9/11).
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm },
  count: { color: colors.accent, backgroundColor: colors.accentSoft, fontSize: 13, fontWeight: '700', borderRadius: radius.sm, paddingHorizontal: 7, paddingVertical: 1, overflow: 'hidden' },
  modes: { flexDirection: 'row', marginLeft: 'auto', padding: 2, gap: 2, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm },
  end: { marginLeft: 'auto' },
  mode: { minWidth: 44, height: 40, paddingHorizontal: space.xs, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm - 2 },
  modeOn: { backgroundColor: colors.accentSoft },
  modeText: { color: colors.muted, fontSize: 14, fontWeight: '600', paddingHorizontal: space.xs },
  day: { gap: space.xs },
  dayHead: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  relative: { color: colors.accent },
  item: { borderWidth: 1, borderLeftWidth: 3, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.raised },
  faded: { opacity: 0.6 },
  struck: { textDecorationLine: 'line-through' },
  itemHead: { gap: 2, minHeight: 44, paddingHorizontal: space.sm, paddingVertical: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  when: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  title: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  detailTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  meta: { flex: 1, color: colors.muted, fontSize: 13 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: 2 },
  badge: { color: colors.text, fontSize: 12, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' },
  badgeWarning: { color: colors.warning, borderColor: colors.warning },
  warning: { color: colors.warning },
  join: { flexDirection: 'row', paddingHorizontal: space.sm, paddingBottom: space.sm },
  detail: { gap: space.sm, paddingHorizontal: space.sm, paddingBottom: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  link: { color: colors.accent, textDecorationLine: 'underline' },
  file: { color: colors.accent, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  period: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  periodTitle: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '600', textAlign: 'right' },
  // Seven columns of at least 44 pt on a 360 pt phone: the grid takes half the card's padding on each side.
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space.sm },
  // 7 × (100/7)% rounds past the row on Android (Yoga) and wraps Sunday to its own line; 14.28% leaves 0.04%.
  cell: { width: '14.28%', padding: 1 },
  weekday: { width: '14.28%', color: colors.muted, fontSize: 11, fontWeight: '600', textAlign: 'center' },
  weekDay: { minHeight: 104, gap: 3, padding: 2, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.raised },
  monthDay: { minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 3, borderWidth: 1, borderColor: 'transparent', borderRadius: radius.sm, backgroundColor: colors.raised },
  chosen: { borderColor: colors.accent },
  weekdayName: { color: colors.muted, fontSize: 10, textAlign: 'center' },
  date: { color: colors.text, fontSize: 14, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
  chip: { color: colors.text, fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'], borderLeftWidth: 2, borderRadius: 4, paddingHorizontal: 2, paddingVertical: 1, overflow: 'hidden' },
  more: { color: colors.muted, fontSize: 10, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 2, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  section: { gap: 2 },
  notes: { minHeight: 88, paddingVertical: space.sm, textAlignVertical: 'top' },
  sectionHead: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.4 },
});
