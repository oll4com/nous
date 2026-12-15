// The web's formatUserTime: "23:29 GMT+7", with the date "27 Oct 23:29 GMT+7", in the phone's time zone.
// Month and weekday names follow the app's language (Settings > Language), not the phone's: a Greek UI on an English phone read "Nov".
let dateLocale: string | undefined;
export const setDateLanguage = (language: 'en' | 'el' | 'th') => { dateLocale = language === 'el' ? 'el-GR' : language === 'th' ? 'th-TH' : undefined; };
export const localDate = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString(dateLocale, options);
const time = (date: Date) => date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false, timeZoneName: 'short' });

export function clock(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? time(date) : '--';
}

/** Just "09:12", for a timeline whose day the header already gives. */
export const shortClock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

export function dateClock(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '--';
  return `${localDate(date, { day: 'numeric', month: 'short' })} ${time(date)}`;
}

/** How long since `since`, as the dock counts a running turn: "42s", "3m 05s". */
export function elapsed(since: string, now: number): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(since)) / 1_000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
}

/** Settings' Date & time (UserSettings.dateTime); the fields it leaves out read as SpaceApp's defaults. */
export interface DateTimePrefs { timeZone?: string; timeFormat?: string; dateFormat?: string }

// The Settings zone when it is a real one; otherwise none, so the phone's shows.
function zoneOf(prefs: DateTimePrefs): { timeZone?: string } {
  try { if (prefs.timeZone && prefs.timeZone !== 'system') { new Intl.DateTimeFormat('en-GB', { timeZone: prefs.timeZone }); return { timeZone: prefs.timeZone }; } } catch { /* unknown zone */ }
  return {};
}

/** The clock alone ("12:00", "12:00 PM") in Settings' zone and 12/24 h. */
export const settingsClock = (iso: string, prefs: DateTimePrefs = {}) =>
  new Date(iso).toLocaleTimeString([], { ...zoneOf(prefs), hour: '2-digit', minute: '2-digit', hour12: prefs.timeFormat === '12h' });

/** The dock's appointment day and clock (appointments-view.ts, operator 3/11 nous_msg:33855799): "Wed, 04/11/2026 12:00" in the
 * zone, 12/24 h and date pattern set in SpaceApp's Settings, not the phone's. An unknown zone shows the phone's. */
export function settingsDateClock(iso: string, prefs: DateTimePrefs = {}): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--';
  const zone = zoneOf(prefs);
  const [dd, mm, yyyy] = date.toLocaleDateString('en-GB', { ...zone, day: '2-digit', month: '2-digit', year: 'numeric' }).split('/');
  const day = prefs.dateFormat === 'DD/MM/YY' ? `${dd}/${mm}/${yyyy!.slice(2)}` : prefs.dateFormat === 'MM/DD/YYYY' ? `${mm}/${dd}/${yyyy}`
    : prefs.dateFormat === 'YYYY-MM-DD' ? `${yyyy}-${mm}-${dd}` : `${dd}/${mm}/${yyyy}`;
  return `${localDate(date, { ...zone, weekday: 'short' })}, ${day} ${settingsClock(iso, prefs)}`;
}

// Calendar day keys (YYYY-MM-DD, in the shown zone) for the Appointments week and month, Monday first (the dock's task-dock/calendar-days.ts).
/** The day `iso` falls on in `zone`. */
export function dayOf(iso: string, zone: string): string {
  const [dd, mm, yyyy] = new Date(iso).toLocaleDateString('en-GB', { timeZone: zone, day: '2-digit', month: '2-digit', year: 'numeric' }).split('/');
  return `${yyyy}-${mm}-${dd}`;
}
export function shiftDay(day: string, by: number): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + by)).toISOString().slice(0, 10);
}
export function shiftMonth(month: string, by: number): string {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, monthNumber - 1 + by, 1)).toISOString().slice(0, 7);
}
const mondayLead = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
/** The Monday-first week holding `day`. */
export const weekDays = (day: string) => Array.from({ length: 7 }, (_, index) => shiftDay(day, index - mondayLead(day)));
/** The weeks that hold the month's days (four to six), Monday first. */
export function monthDays(month: string): string[] {
  const lead = mondayLead(`${month}-01`);
  const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  return Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, index) => shiftDay(`${month}-01`, index - lead));
}
/** A day key as words in the app's language; the key is already in the shown zone, so it is read as UTC. */
export const dayLabel = (day: string, options: Intl.DateTimeFormatOptions) => localDate(new Date(`${day}T00:00:00Z`), { ...options, timeZone: 'UTC' });
