import assert from 'node:assert/strict';
// @ts-expect-error Node requires the source extension.
import { dateClock, dayLabel, dayOf, monthDays, setDateLanguage, settingsClock, settingsDateClock, shiftDay, shiftMonth, weekDays } from './when.ts';
const at = '2026-11-04T05:00:00Z'; // 12:00 in Bangkok
assert.match(settingsDateClock(at, { timeZone: 'Asia/Bangkok', timeFormat: '24h', dateFormat: 'DD/MM/YYYY' }), /^\S+, 04\/11\/2026 12:00$/);
assert.match(settingsDateClock(at, { timeZone: 'Europe/Athens', dateFormat: 'YYYY-MM-DD' }), /, 2026-11-04 07:00$/);
assert.match(settingsDateClock(at, { timeZone: 'Asia/Bangkok', timeFormat: '12h', dateFormat: 'MM/DD/YYYY' }), /, 11\/04\/2026 12:00\s?PM$/i);
assert.match(settingsDateClock('2026-11-04T18:30:00Z', { timeZone: 'Asia/Bangkok', dateFormat: 'DD/MM/YY' }), /, 05\/11\/26 01:30$/);
assert.match(settingsDateClock(at, { timeZone: 'Not/AZone' }), /, \d\d\/\d\d\/2026 \d\d:\d\d$/);
assert.equal(settingsDateClock('nope'), '--');
const bkk = 'Asia/Bangkok';
assert.equal(settingsClock(at, { timeZone: bkk }), '12:00');
assert.equal(dayOf('2026-11-04T18:30:00Z', bkk), '2026-11-05');
assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
assert.deepEqual(weekDays('2026-11-06'), ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']);
assert.equal(shiftMonth('2026-12', 1), '2027-01');
assert.equal(monthDays('2026-11').length, 42); // starts on a Sunday: six weeks
assert.equal(monthDays('2027-02').length, 28); // Monday 1st, 28 days: four weeks
assert.deepEqual([monthDays('2026-11')[0], monthDays('2026-11').at(-1)], ['2026-10-26', '2026-12-06']);
assert.match(dayLabel('2026-11-04', { weekday: 'short' }), /^Wed/);
// Month and weekday follow the app's language, whatever the phone's locale.
setDateLanguage('el');
assert.match(dateClock(at), /Νοε/);
assert.equal(dayLabel('2026-11-04', { weekday: 'short' }), 'Τετ');
assert.match(settingsDateClock(at, { timeZone: 'Asia/Bangkok' }), /^Τετ, 04\/11\/2026 12:00$/);
setDateLanguage('en');
assert.doesNotMatch(dateClock(at), /Νοε/);
console.log('Appointments in Settings date & time: passed');
