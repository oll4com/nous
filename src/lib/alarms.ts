import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { useEffect } from 'react';
import type { AlarmList } from '@space/contracts/alarms';

import { NousAlarm } from '../../modules/nous-alarm';
import { api, type Connection } from './api';
import { missedRings } from './alarms-logic';
import { logDiag } from './diag-log';
import { ApiError } from './http';
import { uiText } from './i18n';
import { CHECK_TASK } from './keys';
import { useNous } from './nous-store';
import { useSession } from './session';
import type { UiLanguage } from './ui-language';

/**
 * Hands SpaceApp's alarms to the phone's AlarmManager (plan clipboard:oqnxOPjB5ppG), with the ring screen's words in his language. `list`: one just
 * read; without it the list is read here. A SpaceApp without alarms (404) leaves the phone's schedule as it is.
 */
export async function syncAlarms(conn: Connection, language: UiLanguage, list?: AlarmList): Promise<AlarmList | null> {
  const fresh = list ?? await api.alarms(conn).catch((error: unknown) => { if (error instanceof ApiError && error.status === 404) return null; throw error; });
  if (!fresh || !NousAlarm) return fresh;
  const t = (text: string) => uiText(language, text);
  logDiag('alarms', 'synced to the phone', { count: fresh.alarms.length });
  NousAlarm.sync(JSON.stringify({ alarms: fresh.alarms, labels: { alarm: t('Alarm'), dismiss: t('Dismiss'), snooze: t('Snooze {minutes} min'), channel: t('Alarms') } }));
  return fresh;
}

/** Sign-out and a server change: the phone rings nobody's alarms any more. */
export function clearAlarms(): void { NousAlarm?.sync(JSON.stringify({ alarms: [] })); }

/** SpaceApp's ALARM notifications of the last ten minutes that this phone never scheduled (set after its last sync) ring now, once. */
export function ringMissed(cards: ReadonlyArray<{ kind: string; payload?: Record<string, unknown> | null }>): void {
  if (!NousAlarm) return;
  for (const ring of missedRings(cards, Date.now())) NousAlarm.ringNow(ring.alarmId, ring.ringsAt);
}

/** While the app is open: the alarms follow SpaceApp's list each time the overview refreshes (every 30 s and on its events). */
export function useAlarmSync(): void {
  const { conn } = useSession();
  const { overview, uiLanguage, messages } = useNous();
  // Nous's latest answer too: an alarm set in the chat is on the phone at once, not at the next refresh (operator 29/11 18:36 BKK).
  const answered = messages?.findLast((message) => message.kind === 'ANSWER')?.id;
  useEffect(() => { if (conn) void syncAlarms(conn, uiLanguage).then(askToRing).catch(() => undefined); }, [conn, overview, uiLanguage, answered]);
}

let askedToRing = false;
/** An alarm Nous set in the chat never passed the Alarms tab's permission card: without notifications it fires silently (lab 29/11), so Android asks once per launch. */
async function askToRing(list: AlarmList | null): Promise<void> {
  if (!NousAlarm || !list?.alarms.some((alarm) => alarm.enabled)) return;
  // An alarm set while the app is closed reaches the phone only through the background check, which had run only with notifications on (lab 30/11).
  // Checked on every sync, not once per launch: turning notifications off unregisters the check (notify.ts disableNotifications).
  if (!(await TaskManager.isTaskRegisteredAsync(CHECK_TASK))) await BackgroundTask.registerTaskAsync(CHECK_TASK, { minimumInterval: 15 });
  if (askedToRing || NousAlarm.status().notifications) return;
  askedToRing = true;
  await Notifications.requestPermissionsAsync();
}
