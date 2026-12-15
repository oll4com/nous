import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { api, type Connection } from './api';
import { PUSH_TOKEN_KEY } from './keys';
import { pushHandleFor } from './license';
import { isChannel, sendPushHandle } from './mobile-link';
import { secure } from './secure';

/**
 * FCM push (SpaceApp Android's flow): the phone's token goes to POST /api/notifications/push-devices while notifications are on, and
 * SpaceApp sends a data-only message for each notification it pushes. The app treats it as a wake-up (notify.ts): it reads what is
 * new and posts its own notifications. Only in a build that carries the Firebase config (app.config.js, extra.fcm).
 * A paired phone (Nous Pro, design §8.1) gives its token to oll4's push service instead and only the opaque handle to SpaceApp over the
 * channel; SpaceApp then wakes it with a random id and the phone reads what is new (notify.ts). A paired phone also registers its own
 * token over the channel (SpaceApp's own FCM push, as a signed-in phone's), Free or Pro.
 */
export const pushInBuild = Platform.OS === 'android' && Constants.expoConfig?.extra?.fcm === true;

export interface PushState { registered: boolean; serverCanPush: boolean }

/** Sends this phone's token (the one given, or FCM's current one); null when the build has no FCM or notifications are not allowed. */
export async function registerPush(conn: Connection, known?: string): Promise<PushState | null> {
  if (!pushInBuild || !(await Notifications.getPermissionsAsync()).granted) return null;
  const token = known ?? String((await Notifications.getDevicePushTokenAsync()).data);
  if (isChannel(conn)) {
    // Operator 17/11 (nous_msg:e58363a2): the paired SpaceApp gets the token itself, so a phone opened again (a reinstall, a new
    // token) is pushed to with no extra step; a SpaceApp before that route answers 403 and only the Pro handle stays.
    const direct = await api.registerPush(conn, { token, platform: 'ANDROID', appVersion: Constants.expoConfig?.version ?? '0.0.0' }).catch(() => null);
    const handle = await pushHandleFor(token);
    if (handle) await sendPushHandle(conn, handle);
    if (!direct && !handle) return null;
    await secure.set(PUSH_TOKEN_KEY, token);
    return { registered: true, serverCanPush: Boolean(handle) || Boolean(direct?.available) };
  }
  const result = await api.registerPush(conn, { token, platform: 'ANDROID', appVersion: Constants.expoConfig?.version ?? '0.0.0' });
  await secure.set(PUSH_TOKEN_KEY, token);
  return { registered: result.registered, serverCanPush: result.available };
}

/** Notifications off or signing out: SpaceApp stops pushing to this phone. */
export async function unregisterPush(conn: Connection | null): Promise<void> {
  const token = await secure.get(PUSH_TOKEN_KEY);
  if (!token) return;
  if (conn && isChannel(conn)) await sendPushHandle(conn, null).catch(() => undefined);
  if (conn) await api.unregisterPush(conn, token).catch(() => undefined);
  await secure.remove(PUSH_TOKEN_KEY);
}

/** FCM rotates tokens now and then: the new one replaces the old on the server. Returns the listener's removal. */
export function followPushToken(conn: Connection, registered: () => Promise<boolean>): () => void {
  if (!pushInBuild) return () => undefined;
  // getDevicePushTokenAsync fires this listener too (expo-notifications Android), so the token is passed on, never fetched again:
  // fetching it here looped on a paired phone (0.6.3 lab: ~85 POST push-devices a second).
  const subscription = Notifications.addPushTokenListener((next) => {
    void registered().then((on) => (on ? registerPush(conn, String(next.data)) : null)).catch(() => undefined);
  });
  return () => subscription.remove();
}
