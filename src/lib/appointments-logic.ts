// The fullscreen dock's Appointments rules (SpaceApp apps/web/src/features/nous/NousAppointments.tsx and appointments/*), apart from the
// screen so appointments-logic.check.ts runs them in `node`.
import { appointmentJoinUrl, appointmentSections, type AppointmentHours, type AppointmentSectionKey } from '@space/contracts/appointment-content';
import type { Appointment, AppointmentInput } from '@space/contracts/appointments';

type Translate = (text: string, vars?: Record<string, string | number>) => string;
export type Kind = Appointment['kind'];
export type Format = NonNullable<Appointment['format']>;

export const KIND: Record<Kind, string> = { CALL: 'Call', INTERVIEW: 'Interview', WEBINAR: 'Webinar', DEADLINE: 'Deadline', OTHER: 'Other' };
/** The dock's AppointmentBadges icons and words. */
export const FORMAT: Record<Format, [icon: string, label: string]> = {
  AI_INTERVIEW: ['🤖', 'AI interview'], RECORDED_VIDEO: ['🎥', 'Recorded video'], LIVE_HUMAN_VIDEO: ['👤', 'Live with a person'], PHONE: ['📞', 'Phone'],
  IN_PERSON: ['🤝', 'In person'], WEBINAR: ['🖥️', 'Webinar'], TEST: ['📝', 'Test'], OTHER: ['📅', 'Other'],
};

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ');

/** The dock's searchAppointments (operator 7/11, nous_msg:a36ca9d4): every word, case- and accent-free, somewhere in the title, place, notes,
 * source, or the kind and format names in English or the interface language. */
export function searchAppointments(items: Appointment[], query: string, t: Translate): Appointment[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((item) => {
    const labels = [KIND[item.kind], ...(item.format ? [FORMAT[item.format][1]] : [])];
    const text = fold([item.title, item.location, item.notes, item.sourceRef, ...labels, ...labels.map((label) => t(label))].join(' '));
    return words.every((word) => text.includes(word));
  });
}

/** The dock's appointmentCountdown: "in 2 d 4 h", "in 3 h 5 min", "in 12 min", "now", "40 min ago". */
export function countdown(at: string, now: number, t: Translate): string {
  const ms = Date.parse(at) - now;
  const minutes = Math.round(Math.abs(ms) / 60_000);
  if (minutes < 1) return t('now');
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), rest = minutes % 60;
  const text = days ? `${days} ${t('d')}${hours ? ` ${hours} ${t('h')}` : ''}` : hours ? `${hours} ${t('h')}${rest ? ` ${rest} ${t('min')}` : ''}` : `${rest} ${t('min')}`;
  return t(ms > 0 ? 'in {time}' : '{time} ago', { time: text });
}

/** -1 back, 1 on, 0 when a swipe is short or mostly vertical (the list keeps its scroll); the dock's horizontalStep, a finger's right is back. */
export const swipeStep = (dx: number, dy: number) => (Math.abs(dx) >= 50 && Math.abs(dx) > 2 * Math.abs(dy) ? -Math.sign(dx) : 0);

/** A month shows only the weeks that hold its days (the dock trims monthDays the same way). */
export const monthWeeks = (period: string[], month: string) =>
  period.slice(0, Math.ceil((period.map((day) => day.startsWith(month)).lastIndexOf(true) + 1) / 7) * 7);

/** `gmail:<account>:<threadId>` opens that thread in the account's Gmail (the dock's appointmentSourceHref). */
export function sourceHref(sourceRef: string | null): string | null {
  const mail = /^gmail:([^:\s]+@[^:\s]+):([0-9a-f]+)$/i.exec(sourceRef ?? '');
  return mail ? `https://mail.google.com/mail/u/${encodeURIComponent(mail[1]!)}/#all/${mail[2]}` : null;
}

/** The join link (the dock's appointmentLink): the location's first web address, else HOW TO JOIN's, its host for the button, the location's
 * other text. The host by pattern: React Native's URL has no `hostname`. */
export function appointmentLink(item: Pick<Appointment, 'location' | 'notes'>): { href: string; host: string; rest: string } | null {
  const href = appointmentJoinUrl(item);
  return href ? { href, host: /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(href)?.[1] ?? href, rest: (item.location ?? '').replace(href, '').trim() } : null;
}

// Typed days in the Settings date pattern (SpaceApp ae9d2c7e13, nous_msg:cfce1783); values stay "YYYY-MM-DD".
/** A day key in the Settings date pattern: "2027-01-31" as "31/01/2027", "31/01/27", "01/31/2027" or itself. */
export function dayText(day: string, format?: string): string {
  const [yyyy = '', mm, dd] = day.split('-');
  return format === 'DD/MM/YY' ? `${dd}/${mm}/${yyyy.slice(2)}` : format === 'MM/DD/YYYY' ? `${mm}/${dd}/${yyyy}` : format === 'YYYY-MM-DD' ? day : `${dd}/${mm}/${yyyy}`;
}
/** A month ("2026-11") in the pattern's month/year order and year length (the dock's appointmentMonthLabel). */
export function monthText(month: string, format?: string): string {
  const [yyyy = '', mm] = month.split('-');
  return format === 'YYYY-MM-DD' ? month : `${mm}/${format === 'DD/MM/YY' ? yyyy.slice(2) : yyyy}`;
}
/** Typed text in the Settings date pattern as a day key; null when it is not a real date in that order (the dock's appointmentDayFromText). */
export function dayFromText(text: string, format?: string): string | null {
  const parts = text.trim().split(/[/.\-\s]+/);
  if (parts.length !== 3 || parts.some((part) => !/^\d{1,4}$/.test(part))) return null;
  const [a, b, c] = parts.map(Number) as [number, number, number];
  const [year, month, day] = format === 'YYYY-MM-DD' ? [a, b, c] : format === 'MM/DD/YYYY' ? [c, a, b] : [c, b, a];
  const full = year < 100 ? 2000 + year : year;
  const date = new Date(Date.UTC(full, month - 1, day));
  return full >= 1000 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}

/** "Weekdays until 24/11/2026" for a recurring one; null for a one-off (the dock's appointmentRecurrenceLabel). */
export function recurrenceLabel(item: Pick<Appointment, 'recurrence'>, format: string | undefined, t: Translate): string | null {
  const rule = item.recurrence;
  return rule ? t(rule.every === 'WEEKDAY' ? 'Weekdays until {day}' : 'Every day until {day}', { day: dayText(rule.until, format) }) : null;
}

function wall(ms: number, zone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
    minute: '2-digit', hourCycle: 'h23' }).formatToParts(ms).map((part) => [part.type, part.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
/** "2026-11-09T21:30" read in `zone`, as an ISO instant (the dock's zonedInputToIso). */
export function zonedToIso(value: string, zone: string): string {
  const [date = '', time = '00:00'] = value.split('T');
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const offset = (ms: number) => { const local = wall(ms, zone); return Date.parse(`${local.date}T${local.time}:00Z`) - (ms - (ms % 60_000)); };
  // Twice: the offset at the guess, then at the instant it gives (a DST change between them).
  return new Date(guess - offset(guess - offset(guess))).toISOString();
}

// Post-call notes and Set recontact on the record (SpaceApp ffbd6a520d, ae9d2c7e13; the dock's appointments-view.ts).
const HEADINGS: Partial<Record<AppointmentSectionKey, string>> = { after: 'ΣΗΜΕΙΩΣΕΙΣ ΜΕΤΑ ΤΗΝ ΚΛΗΣΗ', recontact: 'ΕΠΑΝΕΠΙΚΟΙΝΩΝΙΑ', recontactOf: 'ΣΥΝΕΧΕΙΑ ΤΟΥ' };
export const afterCall = (notes: string | null) => appointmentSections(notes).find((section) => section.key === 'after')?.text ?? '';
/** The notes with their `key` section replaced by `text` (dropped when empty), at the end. */
function notesWith(notes: string | null, key: AppointmentSectionKey, text: string): string {
  const kept = appointmentSections(notes).filter((section) => section.key !== key).map((section) => (section.heading ? `${section.heading}: ${section.text}` : section.text));
  return [...kept, ...(text.trim() ? [`${HEADINGS[key]}: ${text.trim()}`] : [])].join('\n');
}
export const notesWithAfterCall = (notes: string | null, text: string) => notesWith(notes, 'after', text);

/**
 * Set recontact (the dock's appointmentRecontact): a copy of the whole record as a FLEXIBLE call on `day` within the appointment hours, one per
 * original (`followup:<id>`, so a second date moves it), naming the old one; `closed` gives the old one's notes naming the new one.
 */
export function recontact(item: Appointment, day: string, hours: AppointmentHours, after: string, format?: string) {
  const own = appointmentSections(item.notes);
  const has = (key: AppointmentSectionKey) => own.some((section) => section.key === key && section.text);
  // An older record without a required section still gets one, so the server takes the copy.
  const missing = ([['what', `ΤΙ ΕΙΝΑΙ: Επανεπικοινωνία μετά το «${item.title}».`], ['join', 'ΕΙΣΟΔΟΣ: Mail ή κλήση στην ίδια επαφή· no sign-in.'],
    ['why', `ΓΙΑΤΙ ΑΞΙΖΕΙ: Συνέχεια του «${item.title}».`], ['prepare', `ΤΙ ΧΡΕΙΑΖΕΣΑΙ: Τις σημειώσεις μετά την κλήση στο ${item.id}.`],
    ['source', `ΠΗΓΗ: ${item.id}${item.sourceRef ? ` (${item.sourceRef})` : ''}`]] as const).filter(([key]) => !has(key)).map(([, line]) => line);
  const notes = notesWith(item.notes, 'after', after);
  const previous = `«${item.title}» ${dayText(wall(Date.parse(item.startsAt), item.timeZone).date, format)} (${item.id})`;
  const input: AppointmentInput = {
    title: item.title, kind: item.kind, format: item.format ?? 'OTHER', timing: 'FLEXIBLE', location: item.location, timeZone: hours.timeZone,
    startsAt: zonedToIso(`${day}T${hours.start}`, hours.timeZone), deadlineAt: zonedToIso(`${day}T${hours.end}`, hours.timeZone),
    sourceRef: `followup:${item.id}`, notes: notesWith([notesWith(notes, 'recontact', ''), ...missing].join('\n'), 'recontactOf', previous),
  };
  return { input, closed: (created: Pick<Appointment, 'id'>) => notesWith(notes, 'recontact', `${dayText(day, format)} (${created.id})`) };
}

// Add and Edit (operator nous_msg:919141ec: list, add, edit in the app; the dock's AppointmentsPane form).
export type Timing = NonNullable<Appointment['timing']>;
/** The form as typed: days in the Settings date pattern, times HH:MM, all read in the list's zone; the end is on the start's day. */
export interface AppointmentDraft {
  title: string; day: string; start: string; end: string; kind: Kind; format: Format; timing: Timing;
  deadlineDay: string; deadline: string; location: string; notes: string;
}
// The sections the server requires of an upcoming one (contracts appointment-content.ts), to fill in (the dock's NOTES_TEMPLATE).
export const NOTES_TEMPLATE = 'WHAT IT IS: \nTIME: \nHOW TO JOIN: \nWHY IT MATTERS: \nWHAT YOU NEED: \nSOURCE: ';

/** A blank form, or `item`'s fields in `zone` and the date pattern. */
export function appointmentDraft(item: Appointment | null, zone: string, format?: string): AppointmentDraft {
  const at = (iso: string | null) => (iso ? wall(Date.parse(iso), zone) : null);
  const start = at(item?.startsAt ?? null);
  const deadline = at(item?.deadlineAt ?? null);
  return {
    title: item?.title ?? '', day: start ? dayText(start.date, format) : '', start: start?.time ?? '', end: at(item?.endsAt ?? null)?.time ?? '',
    kind: item?.kind ?? 'CALL', format: item?.format ?? 'LIVE_HUMAN_VIDEO', timing: item?.timing ?? 'FIXED',
    deadlineDay: deadline ? dayText(deadline.date, format) : '', deadline: deadline?.time ?? '', location: item?.location ?? '', notes: item ? item.notes ?? '' : NOTES_TEMPLATE,
  };
}

const hhmm = (value: string) => { const m = /^(\d{1,2})[:.](\d{2})$/.exec(value.trim()); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${m[1]!.padStart(2, '0')}:${m[2]}` : null; };
/** The form as the server's fields, or the first problem (an English key for t()). */
export function draftFields(draft: AppointmentDraft, zone: string, format?: string): { fields: AppointmentInput } | { problem: string } {
  if (!draft.title.trim()) return { problem: 'Add a title.' };
  const day = dayFromText(draft.day, format);
  if (!day) return { problem: 'Use {pattern}.' };
  const start = hhmm(draft.start);
  if (!start) return { problem: 'Use HH:MM for the time.' };
  const end = draft.end.trim() ? hhmm(draft.end) : null;
  if (draft.end.trim() && !end) return { problem: 'Use HH:MM for the time.' };
  if (end && end <= start) return { problem: 'The end is before the start.' };
  const flexible = draft.timing === 'FLEXIBLE';
  const deadlineDay = flexible ? dayFromText(draft.deadlineDay, format) : null;
  const deadline = flexible ? hhmm(draft.deadline) : null;
  if (flexible && (!deadlineDay || !deadline)) return { problem: 'A flexible one needs its deadline day and time.' };
  return { fields: {
    title: draft.title.trim(), kind: draft.kind, format: draft.format, timing: draft.timing,
    startsAt: zonedToIso(`${day}T${start}`, zone), endsAt: end ? zonedToIso(`${day}T${end}`, zone) : null,
    deadlineAt: deadlineDay && deadline ? zonedToIso(`${deadlineDay}T${deadline}`, zone) : null,
    location: draft.location.trim() || null, notes: draft.notes.trim() || null,
  } };
}

/** Edit sends only what changed from the form as opened (a PATCH never resets a field it does not name; an unchanged start keeps its sent reminders). */
export function changedFields(before: AppointmentInput, after: AppointmentInput): Partial<AppointmentInput> {
  return Object.fromEntries(Object.entries(after).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof AppointmentInput])));
}
