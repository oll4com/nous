// Self-check: node src/lib/appointments-logic.check.ts. The fullscreen dock's Appointments rules (NousAppointments.tsx, appointments-view.ts).
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { afterCall, appointmentDraft, appointmentLink, changedFields, countdown, draftFields, dayFromText, dayText, monthText, monthWeeks, notesWithAfterCall, recontact, recurrenceLabel, searchAppointments, sourceHref, swipeStep, zonedToIso } from './appointments-logic.ts';
// @ts-ignore: Node needs the extension.
import { monthDays } from './when.ts';

const t = (text: string, vars: Record<string, string | number> = {}) =>
  ({ Interview: 'Συνέντευξη', 'AI interview': 'Συνέντευξη με AI' } as Record<string, string>)[text] ?? text.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key]));
const base = { id: 'a', title: 'Acme screening', kind: 'INTERVIEW', status: 'UPCOMING', startsAt: '2026-11-20T09:00:00Z', endsAt: null, timeZone: 'UTC',
  location: null, notes: 'WHAT IT IS: Ελληνική συνέντευξη της Acme', sourceRef: null, format: 'AI_INTERVIEW', timing: 'FIXED', deadlineAt: null } as const;
const item = (fields: Record<string, unknown>) => ({ ...base, ...fields }) as never;
const items = [item({}), item({ id: 'b', title: 'Dentist', kind: 'OTHER', format: null, notes: null })];
const ids = (query: string) => searchAppointments(items, query, t).map((found: { id: string }) => found.id);

// Every word, case- and accent-free, final sigma folded; kind and format by their English and translated names.
assert.deepEqual(ids(''), ['a', 'b']);
assert.deepEqual(ids('ACME'), ['a']);
assert.deepEqual(ids('ελληνικη συνεντευξη'), ['a']);
assert.deepEqual(ids('ΤΗΣ'), ['a']);
assert.deepEqual(ids('ai interview'), ['a']);
assert.deepEqual(ids('acme dentist'), []);

const now = Date.parse('2026-11-18T00:00:00Z');
assert.equal(countdown('2026-11-20T04:00:00Z', now, t), 'in 2 d 4 h');
assert.equal(countdown('2026-11-18T03:05:00Z', now, t), 'in 3 h 5 min');
assert.equal(countdown('2026-11-18T00:12:00Z', now, t), 'in 12 min');
assert.equal(countdown('2026-11-18T00:00:20Z', now, t), 'now');
assert.equal(countdown('2026-11-17T23:20:00Z', now, t), '40 min ago');
assert.equal(countdown('2026-11-17T00:00:00Z', now, t), '1 d ago');

// A finger to the left is the next period, to the right the previous; short or mostly vertical moves keep the scroll.
assert.equal(swipeStep(-80, 10), 1);
assert.equal(swipeStep(80, 10), -1);
assert.equal(swipeStep(-40, 0), 0);
assert.equal(swipeStep(-80, 50), 0);

// November 2026 starts on a Sunday and ends on a Monday: six weeks; February 2027 fills four.
assert.equal(monthWeeks(monthDays('2026-11'), '2026-11').length, 42);
assert.equal(monthWeeks(monthDays('2027-02'), '2027-02').length, 28);
// March 2027 (Mon 1st, Wed 31st) needs five.
assert.equal(monthWeeks(monthDays('2027-03'), '2027-03').length, 35);

assert.deepEqual(appointmentLink({ location: 'Teams https://teams.microsoft.com/l/meetup-join/abc ID 123', notes: null }),
  { href: 'https://teams.microsoft.com/l/meetup-join/abc', host: 'teams.microsoft.com', rest: 'Teams  ID 123' });
assert.equal(appointmentLink({ location: 'Office', notes: 'HOW TO JOIN: https://meet.google.com/x-y-z' })?.host, 'meet.google.com');
assert.equal(appointmentLink({ location: 'Office', notes: null }), null);

assert.equal(sourceHref('gmail:me@example.invalid:19a2b3'), 'https://mail.google.com/mail/u/me%40example.invalid/#all/19a2b3');
assert.equal(sourceHref('job:42'), null);

console.log('Appointments tab rules: passed');

// Settings-format days (SpaceApp ae9d2c7e13): shown and typed in the chosen order, a wrong or impossible date is null.
assert.equal(dayText('2027-01-31'), '31/01/2027');
assert.equal(dayText('2027-01-31', 'MM/DD/YYYY'), '01/31/2027');
assert.equal(dayText('2027-01-31', 'DD/MM/YY'), '31/01/27');
assert.equal(dayText('2027-01-31', 'YYYY-MM-DD'), '2027-01-31');
assert.equal(monthText('2026-11', 'DD/MM/YYYY'), '11/2026');
assert.equal(monthText('2026-11', 'DD/MM/YY'), '11/26');
assert.equal(monthText('2026-11', 'YYYY-MM-DD'), '2026-11');
assert.equal(dayFromText('31/01/2027', 'DD/MM/YYYY'), '2027-01-31');
assert.equal(dayFromText('1.2.27'), '2027-02-01');
assert.equal(dayFromText('01/31/2027', 'MM/DD/YYYY'), '2027-01-31');
assert.equal(dayFromText('2027-01-31', 'YYYY-MM-DD'), '2027-01-31');
assert.equal(dayFromText('01/31/2027', 'DD/MM/YYYY'), null);
assert.equal(dayFromText('30/02/2027'), null);
assert.equal(dayFromText('soon'), null);
assert.equal(recurrenceLabel(item({ recurrence: { every: 'WEEKDAY', until: '2026-11-24' } }), 'DD/MM/YYYY', t), 'Weekdays until 24/11/2026');
assert.equal(recurrenceLabel(item({ recurrence: { every: 'DAY', until: '2026-11-24' } }), 'YYYY-MM-DD', t), 'Every day until 2026-11-24');
assert.equal(recurrenceLabel(item({}), undefined, t), null);
assert.equal(zonedToIso('2026-11-09T21:30', 'Asia/Bangkok'), '2026-11-09T14:30:00.000Z');
assert.equal(zonedToIso('2026-07-01T09:00', 'Europe/Athens'), '2026-07-01T06:00:00.000Z');

// Post-call notes replace their own section; empty drops it (SpaceApp ffbd6a520d).
assert.equal(afterCall('WHAT IT IS: x\nΣΗΜΕΙΩΣΕΙΣ ΜΕΤΑ ΤΗΝ ΚΛΗΣΗ: went well'), 'went well');
assert.equal(afterCall(null), '');
assert.equal(notesWithAfterCall('WHAT IT IS: x\nAFTER THE CALL: old', ' new '), 'WHAT IT IS: x\nΣΗΜΕΙΩΣΕΙΣ ΜΕΤΑ ΤΗΝ ΚΛΗΣΗ: new');
assert.equal(notesWithAfterCall('WHAT IT IS: x\nAFTER THE CALL: old', ''), 'WHAT IT IS: x');

// Set recontact copies the record to the day within the hours, fills missing sections, and links both ways (SpaceApp ae9d2c7e13).
const hours = { start: '09:00', end: '18:00', timeZone: 'Asia/Bangkok' } as never;
const { input, closed } = recontact(item({ location: 'https://zoom.us/j/1' }), '2026-12-01', hours, 'call back', 'DD/MM/YYYY');
assert.equal(input.title, 'Acme screening');
assert.equal(input.kind, 'INTERVIEW');
assert.equal(input.format, 'AI_INTERVIEW');
assert.equal(input.timing, 'FLEXIBLE');
assert.equal(input.location, 'https://zoom.us/j/1');
assert.equal(input.sourceRef, 'followup:a');
assert.equal(input.startsAt, '2026-12-01T02:00:00.000Z');
assert.equal(input.deadlineAt, '2026-12-01T11:00:00.000Z');
const lines = input.notes!.split('\n');
assert.equal(lines[0], 'WHAT IT IS: Ελληνική συνέντευξη της Acme');
assert.ok(lines.includes('ΣΗΜΕΙΩΣΕΙΣ ΜΕΤΑ ΤΗΝ ΚΛΗΣΗ: call back'));
assert.ok(lines.some((line: string) => line.startsWith('ΕΙΣΟΔΟΣ:')) && lines.some((line: string) => line.startsWith('ΠΗΓΗ: a')));
assert.ok(!lines.some((line: string) => line.startsWith('ΤΙ ΕΙΝΑΙ:')));
assert.equal(lines.at(-1), 'ΣΥΝΕΧΕΙΑ ΤΟΥ: «Acme screening» 20/11/2026 (a)');
assert.equal(closed({ id: 'b' }), 'WHAT IT IS: Ελληνική συνέντευξη της Acme\nΣΗΜΕΙΩΣΕΙΣ ΜΕΤΑ ΤΗΝ ΚΛΗΣΗ: call back\nΕΠΑΝΕΠΙΚΟΙΝΩΝΙΑ: 01/12/2026 (b)');

// Add and Edit: the form from a record and back, in the list's zone and the date pattern; Edit sends only what changed.
{
  const form = appointmentDraft(item({ startsAt: '2026-12-10T07:30:00.000Z', endsAt: '2026-12-10T08:15:00.000Z', location: 'https://meet.example/x' }), 'Asia/Bangkok', 'DD/MM/YYYY');
  assert.deepEqual([form.day, form.start, form.end, form.kind, form.format, form.timing], ['10/12/2026', '14:30', '15:15', 'INTERVIEW', 'AI_INTERVIEW', 'FIXED']);
  const read = draftFields(form, 'Asia/Bangkok', 'DD/MM/YYYY') as { fields: Record<string, unknown> };
  assert.equal(read.fields.startsAt, '2026-12-10T07:30:00.000Z');
  assert.equal(read.fields.endsAt, '2026-12-10T08:15:00.000Z');
  assert.deepEqual(changedFields(read.fields as never, read.fields as never), {});
  const moved = draftFields({ ...form, start: '9:05', end: '', title: ' New title ' }, 'Asia/Bangkok', 'DD/MM/YYYY') as { fields: Record<string, unknown> };
  assert.deepEqual(changedFields(read.fields as never, moved.fields as never), { title: 'New title', startsAt: '2026-12-10T02:05:00.000Z', endsAt: null });
  const blank = appointmentDraft(null, 'UTC');
  assert.ok(blank.notes.startsWith('WHAT IT IS: ') && blank.title === '' && blank.timing === 'FIXED');
  const problem = (fields: Partial<typeof form>) => (draftFields({ ...form, ...fields }, 'UTC', 'DD/MM/YYYY') as { problem?: string }).problem;
  assert.equal(problem({ title: ' ' }), 'Add a title.');
  assert.equal(problem({ day: '31/02/2026' }), 'Use {pattern}.');
  assert.equal(problem({ start: '25:00' }), 'Use HH:MM for the time.');
  assert.equal(problem({ end: '14:00' }), 'The end is before the start.');
  assert.equal(problem({ timing: 'FLEXIBLE' }), 'A flexible one needs its deadline day and time.');
  const flexible = draftFields({ ...form, timing: 'FLEXIBLE', deadlineDay: '12/12/2026', deadline: '18:00' }, 'UTC', 'DD/MM/YYYY') as { fields: Record<string, unknown> };
  assert.equal(flexible.fields.deadlineAt, '2026-12-12T18:00:00.000Z');
}
