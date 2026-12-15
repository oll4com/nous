import { requireOptionalNativeModule } from 'expo';

export interface AlarmPermissions { exact: boolean; notifications: boolean; fullScreen: boolean }

interface NousAlarmModule {
  /** Stores {alarms, labels} (JSON) and schedules each alarm's next ring with AlarmManager; the scheduled rings (epoch ms) by id. */
  sync(json: string): Record<string, number>;
  /** What Android allows now: exact alarms, notifications, the full-screen ring screen. */
  status(): AlarmPermissions;
  openSettings(which: 'exact' | 'fullScreen' | 'notifications'): void;
  /** True when this phone scheduled or already rang this alarm at this time. */
  handled(id: string, ringsAt: number): boolean;
  /** Rings an alarm this phone never scheduled for that time; false when it did. */
  ringNow(id: string, ringsAt: number): boolean;
}

/** Null where there is no native module (the web preview). */
export const NousAlarm = requireOptionalNativeModule<NousAlarmModule>('NousAlarm');
