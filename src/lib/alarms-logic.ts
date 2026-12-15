// Alarms (plan clipboard:oqnxOPjB5ppG): the words the Alarms screen shows and the rings this phone missed. No React, no native code.
type Translate = (text: string, vars?: Record<string, string | number>) => string;

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
/** Monday first, as a phone's alarm clock shows them. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const SNOOZE_CHOICES = [5, 10, 15, 20, 30] as const;
export const SOUNDS = [['alarm', 'Alarm'], ['ringtone', 'Ringtone'], ['notification', 'Notification sound'], ['vibrate', 'Vibrate only']] as const;

/** "Once", "Every day", "Weekdays", "Weekends" or the days in week order. */
export function repeatText(days: readonly number[], t: Translate): string {
  const set = new Set(days);
  if (!set.size) return t('Once');
  if (set.size === 7) return t('Every day');
  if (set.size === 5 && [1, 2, 3, 4, 5].every((day) => set.has(day))) return t('Weekdays');
  if (set.size === 2 && set.has(0) && set.has(6)) return t('Weekends');
  return WEEK_ORDER.filter((day) => set.has(day)).map((day) => t(DAY_NAMES[day])).join(' ');
}

/** "Rings in 3 h 20 min" (under a minute: "Rings in less than a minute"). */
export function ringsIn(nextAt: string, nowMs: number, t: Translate): string {
  const minutes = Math.ceil((Date.parse(nextAt) - nowMs) / 60_000);
  if (minutes <= 1) return t('Rings in less than a minute');
  const days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), rest = minutes % 60;
  const parts = [days ? t('{n} d', { n: days }) : '', hours ? t('{n} h', { n: hours }) : '', !days && rest ? t('{n} min', { n: rest }) : ''].filter(Boolean);
  return t('Rings in {time}', { time: parts.join(' ') });
}

export const MISSED_MS = 10 * 60_000;
/** The ALARM notifications SpaceApp raised in the last ten minutes: rings to ring now when this phone never scheduled them. */
export function missedRings(cards: ReadonlyArray<{ kind: string; payload?: Record<string, unknown> | null }>, nowMs: number): Array<{ alarmId: string; ringsAt: number }> {
  return cards.flatMap((card) => {
    if (card.kind !== 'ALARM') return [];
    const alarmId = card.payload?.alarmId, ringsAt = Date.parse(String(card.payload?.ringsAt ?? ''));
    return typeof alarmId === 'string' && ringsAt <= nowMs && nowMs - ringsAt < MISSED_MS ? [{ alarmId, ringsAt }] : [];
  });
}
