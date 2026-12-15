import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { needsYou } from '@space/contracts/notifications';
import type { InboxThreadView } from '@space/contracts/inbox';

import { api, type Connection } from './api';
import { clearAlarms, ringMissed, syncAlarms } from './alarms';
import { logDiag } from './diag-log';
import { ApiError } from './http';
import { CHECK_TASK, NOTIFY_ON_KEY, OFFLINE_FILE, OUTBOX_FILE, SEEN_FILE, SERVER_KEY, SESSION_KEY, UPDATE_NOTIFIED_KEY } from './keys';
import { instanceSpace, localFiles } from './local-files';
import { proState } from './license';
import { activePairing, channelConn, sendPushHandle } from './mobile-link';
import { registerPush, unregisterPush } from './push';
import {
  ACTION_APPROVE, ACTION_DECLINE, ACTION_JOIN, ACTION_OPTION, APPOINTMENT_CATEGORY, APPOINTMENT_CHANNEL, appointmentUrl, ACTION_PROBLEM, ACTION_REPLY, DECISION_CATEGORY, RISKY_DECISION_CATEGORY, closedPosts, handleAction, newPosts, notificationData, postId, readSeen, type ActionResult,
  type CardActions,
} from './notify-logic';
import { uiText } from './i18n';
import { isUiLanguage } from './ui-language';
import type { NousDecision, NousMessage, SpaceNotification } from './nous-types';
import { snapshotOf } from './offline-cache';
import type { ApkRelease } from './app-update';
import { newerRelease } from './release-check';
import { secure } from './secure';
import { uiState } from './ui-state';

const storedLanguage = () => { const language = uiState.get('uiLanguage'); return isUiLanguage(language) ? language : 'en'; };
const CHANNEL = 'nous';
const ACTION_TASK = 'nous-notification-action';
const native = Platform.OS !== 'web';
/** One answer per tap, though Android may hand the same response to the task and the listener. */
const handled = new Set<string>();

export async function storedConnection(): Promise<Connection | null> {
  const [server, session] = await Promise.all([secure.get(SERVER_KEY), secure.get(SESSION_KEY)]);
  try { const token = session ? (JSON.parse(session) as { token?: string }).token : undefined; return token ? { server: server ?? 'https://space.oll4.com:4911', token } : null; } catch { return null; }
}

/**
 * Records what is new and, unless the operator is looking at the app (`quiet`), posts it; answers how many it posted. `space`: whose seen list.
 * With `conn` it first closes the shown posts answered elsewhere (step 5), also while the operator is looking.
 */
type Lists = { messages: NousMessage[]; decisions: NousDecision[]; cards: SpaceNotification[]; threads?: InboxThreadView[] };
export async function notifyNew(input: Lists, quiet: boolean, space?: string, conn?: Connection): Promise<number> {
  if (!native) return 0;
  const where = space ?? localFiles.current();
  if (conn) await dismissClosed(conn, where, input).catch(() => undefined);
  const result = newPosts(readSeen(await localFiles.read(SEEN_FILE, space)), input);
  await localFiles.write(SEEN_FILE, JSON.stringify(result.seen), space);
  if (quiet || (await secure.get(NOTIFY_ON_KEY)) !== 'true') return 0;
  // Decline and Reply from the shade answer over the Google sign-in (respond): a paired SpaceApp's decision gets no buttons, a tap opens Nous.
  // A risky decision gets no Reply: words to it go through the app's lock (MASVS AUTH-3).
  const buttons = where === '';
  for (const post of result.posts) {
    const category = !buttons ? null : post.data.kind === 'decision' || post.decision ? (post.risky ? RISKY_DECISION_CATEGORY : DECISION_CATEGORY) : post.actions ? await cardCategory(post.actions) : null;
    await Notifications.scheduleNotificationAsync({
      identifier: postId(where, post.data),
      content: { title: post.title, body: post.body, data: post.data, ...(category ? { categoryIdentifier: category } : {}) },
      trigger: { channelId: CHANNEL },
    });
  }
  return result.posts.length;
}

async function dismissClosed(conn: Connection, space: string, input: Lists): Promise<void> {
  const shown = (await Notifications.getPresentedNotificationsAsync()).map(({ request }) => ({ identifier: request.identifier, data: notificationData(request.content) }));
  const closed = await closedPosts(shown, space, input, (id) => api.notification(conn, id).then((answer) => answer.notification, () => null),
    (id) => api.inboxThread(conn, id).then((answer) => answer.thread, () => null));
  await Promise.all(closed.map((id) => Notifications.dismissNotificationAsync(id)));
}

/**
 * A needs-you card's buttons in his language (design §3.6). One category per set of buttons (an id per recommended answer), so a notification
 * posted right after another never takes its buttons.
 */
async function cardCategory(actions: CardActions): Promise<string | null> {
  await uiState.ready;
  const t = (text: string) => uiText(storedLanguage(), text);
  const words = (title: string, placeholder: string) => ({ buttonTitle: t(title), textInput: { submitButtonTitle: t('Send'), placeholder: t(placeholder) }, options: { opensAppToForeground: false } });
  const buttons = [
    ...(actions.option ? [{ identifier: ACTION_OPTION, buttonTitle: t(actions.option), options: { opensAppToForeground: false } }] : []),
    ...(actions.problem ? [{ identifier: ACTION_PROBLEM, ...words('There is a problem', 'What went wrong?') }] : []),
    ...(actions.reply ? [{ identifier: ACTION_REPLY, ...words('Answer', 'Your answer') }] : []),
  ];
  if (!buttons.length) return null;
  const titles = buttons.map((button) => button.buttonTitle).join('|');
  const id = `needs-${[...titles].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 7).toString(36)}`;
  await Notifications.setNotificationCategoryAsync(id, buttons);
  return id;
}

/** One notification per newer release (operator 31/10 10:38), while notifications are on; the tap opens Settings to update. */
export async function notifyRelease(release: ApkRelease): Promise<void> {
  if (!native || (await secure.get(NOTIFY_ON_KEY)) !== 'true') return;
  if (Number(await secure.get(UPDATE_NOTIFIED_KEY)) >= release.versionCode) return;
  await secure.set(UPDATE_NOTIFIED_KEY, String(release.versionCode));
  await uiState.ready;
  const language = storedLanguage();
  await Notifications.scheduleNotificationAsync({
    content: { title: uiText(language, 'Nous {version} is ready', { version: release.version }), body: uiText(language, 'Tap to update the app.'), data: { kind: 'update', version: release.version } },
    trigger: { channelId: CHANNEL },
  });
}

/** The background check (about every 15 minutes, Android's minimum): new answers, decisions and cards, and a fresh offline copy, all the
 * Google sign-in's (its files, ''). `woken` (a push): the paired SpaceApp in use is read too, over the channel (Nous Pro wake, design §8.1).
 * `pushed`: the card SpaceApp pushed about; another pane's needs-you card is posted too, with its buttons. */
async function checkNow(woken = false, pushed: string | null = null): Promise<number> {
  const pairing = woken ? await activePairing().catch(() => null) : null;
  const paired = pairing ? await checkPaired(channelConn(pairing), instanceSpace(pairing.deviceId)) : 0;
  const conn = await storedConnection();
  if (!conn) return paired;
  // Alarms first (plan clipboard:oqnxOPjB5ppG): a failed read below must not keep an alarm set while the app is closed off the phone (nous_msg:d0f2137f).
  await uiState.ready;
  await syncAlarms(conn, storedLanguage()).catch(() => null);
  // A newer release reaches the phone even when the app stays closed, and even when the reads below fail (operator 19/11: 0.6.1 heard nothing of 0.6.2).
  const release = await newerRelease(conn).catch(() => null);
  if (release) await notifyRelease(release).catch(() => undefined);
  const [list, open, cards, threads] = await Promise.all([api.messages(conn), api.decisions(conn), api.cards(conn), threadsOf(conn)]);
  if (pushed && !cards.notifications.some((card) => card.id === pushed)) {
    const card = await api.notification(conn, pushed).then((answer) => answer.notification, () => null);
    if (card && needsYou(card)) cards.notifications.push(card);
  }
  await localFiles.write(OFFLINE_FILE, JSON.stringify(snapshotOf(list.messages, list.attachments ?? {})), '');
  // A ring this phone never scheduled (set after its last sync) rings now, not as a post.
  ringMissed(cards.notifications);
  const posted = cards.notifications.filter((card) => card.kind !== 'ALARM');
  return paired + await notifyNew({ messages: list.messages, decisions: open.decisions, cards: posted, threads }, false, '', conn);
}

/** The Θέματα that ring as one post each (§7); none on a SpaceApp before the «Εισερχόμενα» (404), which keeps a post per decision and card. */
const threadsOf = (conn: Connection) => api.inbox(conn).then((page) => page.threads, (error) => {
  if (error instanceof ApiError && error.status === 404) return undefined;
  throw error;
});

/** A paired SpaceApp woke the phone: what is new there, or, when it cannot be reached now, that something is (never what). */
async function checkPaired(conn: Connection, space: string): Promise<number> {
  try {
    const [list, open, cards, threads] = await Promise.all([api.messages(conn), api.decisions(conn), api.cards(conn), threadsOf(conn)]);
    return await notifyNew({ messages: list.messages, decisions: open.decisions, cards: cards.notifications, threads }, false, space, conn);
  } catch {
    // Only a Pro phone is woken by its SpaceApp; a Google sign-in's push with an unreachable Free pairing says nothing more.
    if ((await secure.get(NOTIFY_ON_KEY)) !== 'true' || !(await proState()).payload) return 0;
    await Notifications.scheduleNotificationAsync({ content: { title: 'SpaceApp has something new', body: 'Open Nous to see it.', data: {} }, trigger: { channelId: CHANNEL } });
    return 1;
  }
}

/**
 * An FCM message from SpaceApp (data-only: notificationId, title, body) with the app in the background. Expo has already shown its
 * title; the check posts the app's own notifications (the text, Approve, Decline and Reply on a decision, a needs-you card's buttons by place,
 * also another pane's card the push is about) and, when it posted any, Expo's bare copy goes. Anything else keeps Expo's copy.
 */
async function onPush(messageId: string | null, notificationId: string | null, cleared: string | null): Promise<void> {
  if (cleared) {
    // §7 closed everywhere: SpaceApp's silent {threadId, clear:"1"} takes the Θέμα's post from the shade, whichever SpaceApp posted it.
    const shown = await Notifications.getPresentedNotificationsAsync();
    const ids = shown.map(({ request }) => request.identifier).filter((id) => id.endsWith(`|thread:${cleared}`) || id === cleared || id === messageId);
    await Promise.all(ids.map((id) => Notifications.dismissNotificationAsync(id)));
    return;
  }
  const posted = await checkNow(true, notificationId).catch(() => 0);
  if (posted > 0 && messageId) await Notifications.dismissNotificationAsync(messageId).catch(() => undefined);
}

/** A notification tap or button; Decline and Reply answer here, from the shade, also with the app closed. */
export async function respond(response: Notifications.NotificationResponse): Promise<ActionResult> {
  const key = `${response.notification.request.identifier}:${response.actionIdentifier}`;
  if (handled.has(key)) return { kind: 'ignored' };
  handled.add(key);
  const conn = await storedConnection();
  const data = notificationData(response.notification.request.content);
  if (!conn) { const url = appointmentUrl(data, response.actionIdentifier); return url ? { kind: 'url', url } : { kind: 'open', route: '/settings' }; }
  try {
    const result = await handleAction({ actionIdentifier: response.actionIdentifier, userText: response.userText, data },
      { answerDecision: (id, input) => api.answerDecision(conn, id, input), markRead: (id) => api.markRead(conn, id),
        answerNotification: (id, input) => api.answerNotification(conn, id, input), act: (id, input) => api.inboxAct(conn, id, input) });
    if (result.kind === 'done') await Notifications.dismissNotificationAsync(response.notification.request.identifier);
    return result;
  } catch (error) {
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Nous did not get your answer', body: `${error instanceof Error ? error.message : 'SpaceApp could not be reached.'} Open Nous to answer.`, data: data ?? {} },
      trigger: { channelId: CHANNEL },
    });
    return { kind: 'ignored' };
  }
}

// Tasks are defined when the bundle loads, so Android can run them with the app closed (expo-task-manager loads this file headless).
if (native) {
  TaskManager.defineTask(CHECK_TASK, async () => {
    try { await checkNow(); return BackgroundTask.BackgroundTaskResult.Success; } catch { return BackgroundTask.BackgroundTaskResult.Failed; }
  });
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(ACTION_TASK, async ({ data }) => {
    if (!data) return;
    logDiag('notifications', 'actionIdentifier' in data ? 'notification action' : 'push received', { kind: String(('actionIdentifier' in data ? notificationData(data.notification.request.content)?.kind : (data as { data?: { kind?: unknown } }).data?.kind) ?? 'message') });
    // An appointment's tap and Join open the app, whose router opens the link (a headless task cannot start the browser).
    if ('actionIdentifier' in data) { if (notificationData(data.notification.request.content)?.kind !== 'APPOINTMENT_REMINDER') await respond(data); return; }
    const { messageId, data: push } = data as { messageId?: unknown; data?: { notificationId?: unknown; threadId?: unknown; tag?: unknown; clear?: unknown; kind?: unknown } };
    // Expo already shows the reminder on the «Ραντεβού» channel; the check would replace it with a plain Nous post.
    if (push?.kind === 'APPOINTMENT_REMINDER') return;
    // An alarm's ring from SpaceApp (a phone with FCM): rung here only when this phone's own schedule did not ring it.
    if (push?.kind === 'ALARM') { const ring = push as { alarmId?: unknown; ringsAt?: unknown }; ringMissed([{ kind: 'ALARM', payload: { alarmId: ring.alarmId, ringsAt: ring.ringsAt } }]); return; }
    // Expo shows its copy under the push's tag (a Θέμα's id, §7), else the message id: the post the app's own one replaces.
    const shown = typeof push?.tag === 'string' ? push.tag : typeof messageId === 'string' ? messageId : null;
    await onPush(shown, typeof push?.notificationId === 'string' ? push.notificationId : null,
      push?.clear === '1' && typeof push.threadId === 'string' ? push.threadId : null);
  });
}

/** Channel, the decision buttons and the shade-action task; called once when the app starts. */
export async function setupNotifications(): Promise<void> {
  if (!native) return;
  // A push while the app is open shows nothing: the open views read it at once (the event stream), as the web dock's toasts do.
  Notifications.setNotificationHandler({ handleNotification: async (notification) => {
    // An appointment reminder rings even then, like a calendar alert.
    const show = (notification.request.trigger as { type?: string } | null)?.type !== 'push' || notificationData(notification.request.content)?.kind === 'APPOINTMENT_REMINDER';
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  } });
  // PRIVATE: the lock screen shows that Nous wrote, not what.
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Nous', importance: Notifications.AndroidImportance.HIGH, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE });
  const approve = { identifier: ACTION_APPROVE, buttonTitle: 'Approve', options: { opensAppToForeground: true, isAuthenticationRequired: true } };
  const decline = { identifier: ACTION_DECLINE, buttonTitle: 'Decline', options: { opensAppToForeground: false } };
  await Notifications.setNotificationCategoryAsync(DECISION_CATEGORY, [
    approve, decline,
    { identifier: ACTION_REPLY, buttonTitle: 'Reply', textInput: { submitButtonTitle: 'Send', placeholder: 'Your answer' }, options: { opensAppToForeground: false } },
  ]);
  await Notifications.setNotificationCategoryAsync(RISKY_DECISION_CATEGORY, [approve, decline]);
  // Appointment reminders (operator 17/11, nous_msg:e58363a2): a calendar alert, heads-up with sound and vibration, shown on the lock screen.
  await uiState.ready;
  const t = (text: string) => uiText(storedLanguage(), text);
  await Notifications.setNotificationChannelAsync(APPOINTMENT_CHANNEL, {
    name: t('Appointments'), importance: Notifications.AndroidImportance.HIGH, sound: 'default', enableVibrate: true, vibrationPattern: [0, 400, 200, 400],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
  await Notifications.setNotificationCategoryAsync(APPOINTMENT_CATEGORY, [{ identifier: ACTION_JOIN, buttonTitle: t('Join'), options: { opensAppToForeground: true } }]);
  await Notifications.registerTaskAsync(ACTION_TASK);
}

export async function notificationsEnabled(): Promise<boolean> {
  return native && (await secure.get(NOTIFY_ON_KEY)) === 'true' && (await Notifications.getPermissionsAsync()).granted;
}

/** Asks Android for the permission, then checks in the background about every 15 minutes. */
export async function enableNotifications(): Promise<boolean> {
  if (!native) return false;
  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) return false;
  await secure.set(NOTIFY_ON_KEY, 'true');
  await BackgroundTask.registerTaskAsync(CHECK_TASK, { minimumInterval: 15 });
  const conn = await storedConnection();
  if (conn) await registerPush(conn).catch(() => null);
  return true;
}

export async function disableNotifications(): Promise<void> {
  await secure.set(NOTIFY_ON_KEY, 'false');
  const pairing = await activePairing().catch(() => null);
  if (pairing) await sendPushHandle(channelConn(pairing), null).catch(() => undefined);
  await unregisterPush(await storedConnection());
  if (native && (await TaskManager.isTaskRegisteredAsync(CHECK_TASK))) await BackgroundTask.unregisterTaskAsync(CHECK_TASK);
}

/** Sign-out: the offline copy, the unsent messages (never to another server), what was notified, what was opened or closed and every shown notification go. */
/** Sign-out and a server change: the Google sign-in's files go (a paired SpaceApp's stay in its own space). */
export async function clearLocalData(): Promise<void> {
  await Promise.all([localFiles.remove(OFFLINE_FILE, ''), localFiles.remove(OUTBOX_FILE, ''), localFiles.remove(SEEN_FILE, ''), uiState.clear('')]);
  if (native) { await Notifications.dismissAllNotificationsAsync(); clearAlarms(); }
}
