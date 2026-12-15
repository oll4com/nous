// Secure-store keys and app-private file names, shared by the app and its background tasks.
export const SERVER_KEY = 'nous.server';
export const SESSION_KEY = 'nous.session';
export const NOTIFY_ON_KEY = 'nous.notify.on';
/** The background check (notify.ts); alarms.ts keeps it registered while an alarm is on. */
export const CHECK_TASK = 'nous-check';
export const LOCK_KEY = 'nous.lock';
/** The paired SpaceApp in use (mobile-link.ts); ui-state.ts reads it at start to open that SpaceApp's file first. */
export const ACTIVE_KEY = 'mobile.active';
export const OFFLINE_FILE = 'nous-offline.json';
/** Messages Send took that SpaceApp has not yet (outbox.ts). */
export const OUTBOX_FILE = 'nous-outbox.json';
export const SEEN_FILE = 'nous-seen.json';
/** What the operator opened or closed in the views (ui-state.ts). */
export const UI_STATE_FILE = 'nous-ui-state.json';
export const PUSH_TOKEN_KEY = 'nous.push.token';
/** The versionCode of the newest release already announced by a notification (one per version). */
export const UPDATE_NOTIFIED_KEY = 'nous.update.notified';
/** Files Upload took for Agent Files that SpaceApp does not have whole yet (uploads.ts). */
export const UPLOADS_FILE = 'nous-uploads.json';
