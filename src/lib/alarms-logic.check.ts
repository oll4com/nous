// Self-check: node src/lib/alarms-logic.check.ts. The Alarms screen's words and the missed rings the background check rings.
import assert from 'node:assert/strict';
// @ts-ignore: Node needs the extension.
import { missedRings, repeatText, ringsIn } from './alarms-logic.ts';

const t = (text: string, vars: Record<string, string | number> = {}) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key]));
assert.equal(repeatText([], t), 'Once');
assert.equal(repeatText([0, 1, 2, 3, 4, 5, 6], t), 'Every day');
assert.equal(repeatText([5, 4, 3, 2, 1], t), 'Weekdays');
assert.equal(repeatText([6, 0], t), 'Weekends');
assert.equal(repeatText([0, 3, 1], t), 'Mon Wed Sun');

const now = Date.parse('2026-11-29T05:29:00Z');
assert.equal(ringsIn('2026-11-29T06:00:00Z', now, t), 'Rings in 31 min');
assert.equal(ringsIn('2026-11-29T08:59:30Z', now, t), 'Rings in 3 h 31 min');
assert.equal(ringsIn('2026-12-01T06:00:00Z', now, t), 'Rings in 2 d');
assert.equal(ringsIn('2026-11-29T05:29:30Z', now, t), 'Rings in less than a minute');

const card = (ringsAt: string, kind = 'ALARM') => ({ kind, payload: { alarmId: 'alarm:a', ringsAt } });
assert.deepEqual(missedRings([card('2026-11-29T05:25:00Z'), card('2026-11-29T05:10:00Z'), card('2026-11-29T05:40:00Z'), card('2026-11-29T05:28:00Z', 'APPOINTMENT_REMINDER')], now),
  [{ alarmId: 'alarm:a', ringsAt: Date.parse('2026-11-29T05:25:00Z') }]);

// The background check syncs alarms before its other reads, so one failing read cannot keep a new alarm off the phone (nous_msg:d0f2137f).
const notify = (await import('node:fs')).readFileSync(new URL('./notify.ts', import.meta.url), 'utf8');
const check = notify.slice(notify.indexOf('async function checkNow('));
assert.ok(check.indexOf('await syncAlarms(') > 0 && check.indexOf('await syncAlarms(') < check.indexOf('Promise.all('), 'checkNow syncs alarms before its other reads');
const tab = (await import('node:fs')).readFileSync(new URL('../ui/alarms.tsx', import.meta.url), 'utf8');
assert.ok(tab.includes('useForegroundPoll(reload,') && !tab.includes('useEffect(reload'), 'the Alarms tab reads the list on each visit and return to the front, not once on mount');
console.log('alarms-logic ok');
