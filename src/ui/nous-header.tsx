import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useForeground } from '@/lib/foreground';
import { superiorOf, type NousSuperior } from '@/lib/linked-load';
import { STATUS_LABELS, executionLabel, planHref } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { changes } from '@/lib/outbox';
import { leastRoom, lowQuotaText, quotaPools, roomTone } from '@/lib/quota-logic';
import { useSession } from '@/lib/session';
import { uiState } from '@/lib/ui-state';
import { colors, radius, space } from '@/lib/theme';
import { clock, dateClock } from '@/lib/when';
import { RAIL, useWide } from '@/lib/wide';
import { useConfirm } from '@/ui/confirm';
import { IconButton, Notice, text } from '@/ui/kit';
import { NousEmblem } from '@/ui/nous-emblem';
import { UpdateBanner } from '@/ui/update-banner';
import { useT } from '@/lib/i18n';
import { nousSettingsSchema } from '@space/contracts/nous';

type ViewName = 'index' | 'inbox' | 'shared' | 'signature' | 'overview' | 'appointments' | 'alarms' | 'panes' | 'plans' | 'goals' | 'startup' | 'affiliate' | 'jobs' | 'crypto' | 'marketing' | 'quotas' | 'load' | 'resources' | 'media' | 'youtube' | 'score' | 'task-runs';
const feather = (name: React.ComponentProps<typeof Feather>['name']) => (color: string) => <Feather name={name} size={18} color={color} />;
// The dock's tabs, order and words (NousDock.tsx views); the gavel, done, shared file, gauge and chart are Material icons here.
export const VIEWS: Array<{ name: ViewName; label: string; icon(color: string): ReactNode }> = [
  { name: 'index', label: 'Conversation', icon: feather('message-square') },
  // One «Εισερχόμενα» for Needs you, Done, Updates, Requests, Decisions and the queue (spec v2 §8, plan clipboard:aE7U1J_gU9OV G): the bell, as on the web.
  { name: 'inbox', label: 'Inbox', icon: feather('bell') },
  { name: 'shared', label: 'Files', icon: (color) => <MaterialCommunityIcons name="folder-outline" size={18} color={color} /> },
  // Operator 4/11 18:38 BKK (plan clipboard:2qSLIT_csvPm): documents to sign with his finger; no printer needed.
  { name: 'signature', label: 'Signature', icon: (color) => <MaterialCommunityIcons name="draw-pen" size={18} color={color} /> },
  { name: 'overview', label: 'Overview', icon: feather('activity') },
  // Operator 9/11 (nous_msg:b4fb6958, app 0.2.34), lost from 0.2.35 to 0.6.1 when the build started from GitHub's 0.2.33; back in 0.6.2.
  { name: 'appointments', label: 'Appointments', icon: feather('calendar') },
  // Operator 29/11 (plan clipboard:oqnxOPjB5ppG): alarms the phone rings.
  { name: 'alarms', label: 'Alarms', icon: (color) => <MaterialCommunityIcons name="alarm" size={18} color={color} /> },
  { name: 'panes', label: 'Panes', icon: feather('grid') },
  { name: 'plans', label: 'Plans', icon: feather('clipboard') },
  { name: 'goals', label: 'Goals', icon: feather('target') },
  // Operator 3/11 20:09 BKK (plan clipboard:17yLAnH5ZpyF): every startup program (oll4.com funding left the dock 7/11, nous_msg:e9c06cd8).
  { name: 'startup', label: 'Startup programs', icon: (color) => <MaterialCommunityIcons name="rocket-launch-outline" size={18} color={color} /> },
  // Operator 14/11 00:07 BKK (dock e0b08136ff), in the app 15/11 (nous_msg:26d7e059): every affiliate application and what each approval gives.
  { name: 'affiliate', label: 'Affiliate', icon: (color) => <MaterialCommunityIcons name="handshake-outline" size={18} color={color} /> },
  // Operator 3/11 22:33 BKK (dock d2ea450350): every job application and its funnel.
  { name: 'jobs', label: 'Job applications', icon: feather('briefcase') },
  { name: 'crypto', label: 'Crypto', icon: feather('trending-up') },
  // Operator 5/11 10:42 BKK (dock 43711d39df): every Marketing Copilot post with its numbers and score.
  { name: 'marketing', label: 'Marketing', icon: feather('bar-chart-2') },
  { name: 'quotas', label: 'Quotas', icon: (color) => <MaterialCommunityIcons name="gauge" size={18} color={color} /> },
  { name: 'load', label: 'Load', icon: (color) => <MaterialCommunityIcons name="chart-bell-curve-cumulative" size={18} color={color} /> },
  { name: 'resources', label: 'Resources', icon: feather('cpu') },
  { name: 'media', label: 'Media', icon: feather('music') },
  // Operator 5/12 (nous_msg:c9a15e7f, plan clipboard:-BGLgilwL9Eh): YouTube out of Media › Music, in its own tab.
  { name: 'youtube', label: 'YouTube', icon: feather('youtube') },
  // Operator 3/11 23:11 BKK, compact since 5/11 (dock 96fe0c6f5c): Nous's performance as points.
  { name: 'score', label: 'Score', icon: feather('star') },
  // ADMIN only, as its route (plan clipboard:GA__W4qBxSPR).
  { name: 'task-runs', label: 'Task runs', icon: (color) => <MaterialCommunityIcons name="calendar-check" size={18} color={color} /> },
];

// The tabs SpaceApp stores (Settings › Nous › Dock tabs), read from the contract so no key is invented here.
export const DOCK_KEYS = new Set(Object.keys(nousSettingsSchema.shape.dockTabs.unwrap().shape));
export const dockKey = (name: string) => (name === 'task-runs' ? 'taskRuns' : name);
// Tabs SpaceApp stores no key for that switch on this phone (Nous Cloud ee8f03a); Resources always shows.
export const PHONE_TABS: ReadonlySet<string> = new Set(['inbox', 'media', 'youtube', 'alarms']);
/** Whether a view's tab is on (Conversation always); `tabs` from useTabs. */
export const viewOn = (name: string, tabs: Partial<Record<string, boolean>>) => name === 'index' || tabs[dockKey(name)] !== false;

const phoneTabs = { value: {} as Record<string, boolean>, read: false, listeners: new Set<() => void>() };
/** Every tab's switch: SpaceApp's `dockTabs` where it has the key, else this phone's; `set` writes to the same place. */
export function useTabs() {
  const { state, queueWrite } = useNous();
  const [, render] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    phoneTabs.listeners.add(render);
    if (!phoneTabs.read) void uiState.ready.then(() => { phoneTabs.read = true; phoneTabs.value = (uiState.get('phoneTabs') as Record<string, boolean> | undefined) ?? {}; phoneTabs.listeners.forEach((listener) => listener()); });
    return () => { phoneTabs.listeners.delete(render); };
  }, []);
  const dockTabs: Partial<Record<string, boolean>> = state?.settings?.dockTabs ?? {};
  const set = (name: string, on: boolean) => {
    if (DOCK_KEYS.has(dockKey(name))) return queueWrite(changes.nousSettings({ dockTabs: { ...dockTabs, [dockKey(name)]: on } }));
    phoneTabs.value = { ...phoneTabs.value, [name]: on };
    uiState.set('phoneTabs', phoneTabs.value);
    phoneTabs.listeners.forEach((listener) => listener());
  };
  return { tabs: { ...phoneTabs.value, ...dockTabs }, set };
}

let planRestored = false;

interface TabBarProps { state: { index: number; routes: Array<{ key: string; name: string }> }; navigateToTab(routeKey: string): void }

/**
 * The narrow dock's hero (Nous, model, status, the view's actions) and its view tabs on one sideways-scrolling row; "Work on my behalf" is in Settings.
 * On a tablet (operator 9/11) the same hero and tabs stand in a side rail, each tab with its name.
 */
export function NousHeader({ state: nav, navigateToTab }: TabBarProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { conn, client } = useSession();
  const { state, messages, inbox, overview, shared, signatures, admin, quotas, error, setError, act, cleared } = useNous();
  const { confirm, dialog } = useConfirm();
  const t = useT();
  const wide = useWide();
  // The largest system font (operator 29/11 18:36 BKK: «Nou/s», «Think/ing…»): a smaller emblem and the buttons on their own row.
  const big = useWindowDimensions().fontScale >= 1.5;
  const { tabs } = useTabs();
  const current = nav.routes[nav.index]?.name as ViewName | undefined;
  // The tab the operator was on comes back when the app starts on the conversation (a link or a notification opens its own view);
  // it is saved only after that, so the start itself never overwrites it.
  const restoring = useRef(true);
  const strip = useRef<ScrollViewInstance>(null);
  // Each tab's size along the strip: a count, quota % or icon arriving widens a tab before the chosen one and pushed its name out of sight
  // (SpaceApp 8ee875d32c: the open view is always named). The strip follows the chosen tab until the operator swipes it (nous_msg:3c5f2e0d).
  const sizes = useRef<Record<string, number>>({});
  const swiped = useRef(false);
  const followChosen = useRef(() => {});
  // The saved tab waits for Nous's settings, so it never reopens on a tab that is off (Nous Cloud lab 29/11).
  const restoreStarted = useRef(false);
  useEffect(() => {
    if (!state || restoreStarted.current) return;
    restoreStarted.current = true;
    if (current !== 'index') { restoring.current = false; return; }
    void uiState.ready.then(() => {
      const tab = uiState.get('tab');
      const on = typeof tab === 'string' && viewOn(tab, { ...(uiState.get('phoneTabs') as Record<string, boolean> | undefined), ...state.settings?.dockTabs });
      const route = on && tab !== 'index' ? nav.routes.find((entry) => entry.name === tab) : undefined;
      if (route) navigateToTab(route.key);
      const plan = uiState.get('plan');
      // Once per start: the header can mount twice while the app opens, and two pushes stacked the plan twice (APK on the emulator).
      if (typeof plan === 'string' && !planRestored) { planRestored = true; router.push(planHref(plan)); }
      restoring.current = false;
    });
  }, [state]);
  useEffect(() => { if (current && !restoring.current) uiState.set('tab', current); }, [current]);
  // A newly chosen tab (or the phone turned into the rail) is followed again, even after a swipe.
  useEffect(() => { swiped.current = false; followChosen.current(); }, [current, wide]);
  // The dock's "Under Nous" mark (Space b51bcd352b, nuHo1D4ia1UA): read like the dock, every 30 s, here only while the app is in front.
  const front = useForeground();
  const [superior, setSuperior] = useState<NousSuperior | null>(null);
  useEffect(() => {
    if (!conn || !front) return;
    const load = () => void client.linkStatus(conn).then((body) => setSuperior(superiorOf(body)), () => undefined);
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [conn, client, front]);

  if (!conn) return <View style={{ height: insets.top, backgroundColor: colors.bg }} />;

  const thinking = state?.status === 'THINKING';
  const clear = async () => {
    if (!(await confirm({ title: t('Clear the conversation?'), message: t('Nous keeps its notes and decisions; the messages and decisions leave the conversation (decisions stay in the Inbox) and "Load earlier messages" still shows them.'), confirmLabel: t('Clear') }))) return;
    await act(async () => { await client.clearMessages(conn); cleared(); }, t('The conversation could not be cleared.'));
  };
  const overdue = overview?.panes?.filter((pane) => pane.overdue).length ?? 0;
  const counts: Partial<Record<ViewName, number>> = { inbox: inbox.badge, signature: signatures ?? 0, shared: shared?.length ?? 0, panes: overdue, goals: state?.goals?.active ?? 0 };
  // Under 5% left on any subscription window: the Quotas icon turns red, as SpaceApp's quota icons (web quota-low.ts); API budgets never do.
  const lowQuota = quotas ? lowQuotaText(quotas, quotas.at, t) : null;
  // The rail's AI quota tile (web 6dc3e9577d): the tag and % left of the subscription pool with the least room.
  const pools = quotas ? quotaPools(quotas, quotas.at, t) : [];
  const room = leastRoom(pools);
  const roomPercent = room ? Math.round(room.percent!) : null;
  const roomColor = lowQuota ? colors.danger : ROOM_COLOR[roomTone(roomPercent)];
  // A tab the server's Dock tabs (or this phone, for Inbox, Media, Alarms) switch off is hidden, as in the dock (a self-hosted install starts without Startup, funding and Crypto, b9a5a876a4).
  const views = VIEWS.filter((view) => (admin || view.name !== 'task-runs') && viewOn(view.name, tabs));
  // Two tabs stay in sight left of the chosen one; its offset is the sizes before it, as viewsRow/railList lay them out.
  const follow = () => {
    const at = views.findIndex((view) => view.name === current);
    if (swiped.current || at < 0) return;
    const offset = views.slice(0, at).reduce<number>((sum, view) => sum + (sizes.current[view.name] ?? 44) + (wide ? space.xs : space.sm), space.sm);
    strip.current?.scrollTo(wide ? { y: Math.max(0, offset - 88), animated: true } : { x: Math.max(0, offset - 88), animated: true });
  };
  followChosen.current = follow;
  // Why it cannot run takes the last problem's place.
  const lastError = state?.unavailable ? state.unavailable : state?.lastError ? t('Last problem: {text}', { text: state.lastError }) : null;

  const superiorInfo = superior ? [t('This Nous answers to Nous {label}:', { label: superior.label }), superior.host,
    t('Since {time}', { time: dateClock(superior.since) }), t('May {scopes}', { scopes: superior.scopes.join(', ') })].join('\n') : '';

  const actions = (
    <View style={styles.actions}>
      {current === 'index' ? <IconButton label={t('Clear the conversation')} icon="trash-2" disabled={thinking || !messages?.length} onPress={() => void clear()} /> : null}
      <IconButton label={t('Help')} icon="help-circle" onPress={() => router.push('/settings/help')} />
      <IconButton label={t('Settings')} icon="settings" onPress={() => router.push('/settings')} />
    </View>
  );

  return (
    <View style={[styles.wrap, wide ? [styles.rail, { paddingBottom: insets.bottom }] : { paddingRight: insets.right }, { paddingTop: insets.top + space.sm, paddingLeft: insets.left }]}>
      <View style={styles.hero}>
        <NousEmblem width={wide ? 48 : big ? 36 : 64} thinking={thinking} />
        <View style={styles.heroText}>
          <Text accessibilityRole="header" style={styles.name}>Nous</Text>
          <Text style={text.muted}>{state ? executionLabel(state, t) : t('Connecting to SpaceApp…')}</Text>
          {state ? (
            <View style={styles.statusRow}>
              <View style={[styles.dot, { backgroundColor: DOT[state.status] }]} />
              <Text accessibilityRole="text" accessibilityLiveRegion="polite" style={[styles.status, thinking && styles.statusThinking]}>
                {t(STATUS_LABELS[state.status])}{state.away ? ` · ${t('Away since {time}', { time: clock(state.away.startedAt) })}` : ''}
              </Text>
            </View>
          ) : null}
          {superior ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${t('Under Nous {label}', { label: superior.label })}. ${superiorInfo}`} hitSlop={12}
              style={({ pressed }) => [styles.inbox, pressed && styles.pressed]} onPress={() => Alert.alert(t('Under Nous {label}', { label: superior.label }), superiorInfo)}>
              <Text style={[styles.status, styles.statusThinking]}>{t('Under Nous {label}', { label: superior.label })}</Text>
            </Pressable>
          ) : null}
        </View>
        {wide || big ? null : actions}
      </View>
      {wide || big ? <View style={styles.railActions}>{actions}</View> : null}
      {lastError ? <Text style={[text.muted, styles.lastError]} numberOfLines={2}>{lastError}</Text> : null}
      {/* Every tab on ONE row (operator 5/11, brief asevt:uSmuQNed-Sfw): it scrolls sideways with the chosen tab kept in view, each tab a 44 pt target. */}
      <ScrollView ref={strip} horizontal={!wide} showsHorizontalScrollIndicator={false} style={wide ? styles.flex : styles.views} contentContainerStyle={wide ? styles.railList : styles.viewsRow}
        onScrollBeginDrag={() => { swiped.current = true; }}
        accessibilityRole="tablist" accessibilityLabel={t('Nous views')}>
        {views.map((view) => {
          const selected = view.name === current;
          const count = counts[view.name] ?? 0;
          const low = view.name === 'quotas' && lowQuota;
          // On Quotas itself the tile below shows the same, and the tab keeps room for its name.
          const quota = view.name === 'quotas' && !selected && room;
          const color = low ? colors.danger : selected ? colors.text : colors.muted;
          const roomText = quota ? t('AI quota left: {label} {percent}% ({window}), the least of {count} providers', { label: room.label, percent: roomPercent!, window: t(room.window), count: pools.filter((pool) => pool.percent != null).length }) : '';
          return (
            <Pressable key={view.name} accessibilityRole="tab" aria-selected={selected} accessibilityLabel={`${t(view.name === 'inbox' ? 'Open the Inbox' : view.label)}${count ? `, ${count}` : ''}${quota ? `, ${roomText}` : ''}${low ? `, ${t('under 5% left: {what}', { what: lowQuota })}` : ''}`}
              onPress={() => { const route = nav.routes.find((entry) => entry.name === view.name); if (route) navigateToTab(route.key); }}
              onLayout={(event) => { sizes.current[view.name] = wide ? event.nativeEvent.layout.height : event.nativeEvent.layout.width; follow(); }}
              style={({ pressed }) => [styles.tab, selected && styles.tabSelected, wide && styles.railTab, pressed && styles.pressed]}>
              {view.icon(color)}
              {/* Every tab shows its name, the chosen one bright (plan clipboard:SBll2Q0UViFo). */}
              <Text style={[styles.tabLabel, wide && styles.flex, !selected && styles.railIdle, low && styles.tabLow]} numberOfLines={1}>{t(view.label)}</Text>
              {count ? <Text style={[styles.count, (view.name === 'inbox' ? inbox.attention : view.name !== 'panes' && view.name !== 'goals') && styles.countAttention]}>{count}</Text> : null}
              {quota ? <Text style={[styles.count, { color: roomColor }]} numberOfLines={1}>{`${roomPercent}%`}</Text> : null}
            </Pressable>
          );
        })}
      </ScrollView>
      <UpdateBanner />
      {error ? <View style={styles.notice}><Notice text={error} onDismiss={() => setError(null)} /></View> : null}
      {dialog}
    </View>
  );
}

const DOT: Record<NonNullable<ReturnType<typeof useNous>['state']>['status'], string> = {
  OFF: colors.muted, IDLE: colors.success, THINKING: colors.accent, PAUSED_MODEL: colors.warning, WAITING_QUOTA: colors.warning, UNAVAILABLE: colors.danger,
};

const ROOM_COLOR = { unknown: colors.muted, critical: colors.danger, warning: colors.warning, healthy: colors.success } as const;

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rail: { width: RAIL, borderBottomWidth: 0, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.border },
  railActions: { paddingHorizontal: space.sm, paddingTop: space.xs },
  railList: { gap: space.xs, padding: space.sm },
  railTab: { justifyContent: 'flex-start', gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.sm },
  railIdle: { color: colors.muted, fontWeight: '600' },
  flex: { flex: 1 },
  // SpaceApp 4e9a1cbb97: the hero wraps; the text keeps 120 pt (7.5rem) and grows first, so on a narrow screen the buttons move under it
  // instead of squeezing it to a word per line ('Nou|s', 'Unavai|lable'). Model and status wrap between words, never an ellipsis (f6d9f97a19).
  hero: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm, paddingLeft: space.md, paddingRight: space.sm },
  heroText: { flexGrow: 999, flexShrink: 1, flexBasis: 120, minWidth: 0 },
  name: { color: colors.text, fontSize: 20, fontWeight: '700', letterSpacing: 0.2 },
  statusRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 5.5 },
  status: { flexShrink: 1, color: colors.muted, fontSize: 13, lineHeight: 18 },
  statusThinking: { color: colors.accent },
  // The superior's name wraps between words inside the column (beside the tablet rail it ran past the edge).
  inbox: { alignSelf: 'flex-start', maxWidth: '100%' },
  actions: { flexGrow: 1, flexDirection: 'row', justifyContent: 'flex-end' },
  lastError: { paddingHorizontal: space.lg, paddingTop: space.xs },
  views: { flexGrow: 0 },
  // The tab pills keep a visible gap (nous_msg:ee0a6f31 «Κολλάνε τα πλαίσια μεταξύ τους»).
  viewsRow: { gap: space.sm, paddingHorizontal: space.sm, paddingVertical: space.sm },
  tab: {
    minWidth: 44, minHeight: 44, paddingHorizontal: space.sm, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs,
  },
  tabSelected: { backgroundColor: colors.accentSoft },
  pressed: { opacity: 0.75 },
  tabLabel: { color: colors.text, fontSize: 14, fontWeight: '700' },
  tabLow: { color: colors.danger },
  count: { flexShrink: 0, color: colors.text, backgroundColor: colors.soft, fontSize: 11, fontWeight: '700', borderRadius: 9, minWidth: 18, paddingHorizontal: 5, textAlign: 'center', overflow: 'hidden' },
  countAttention: { backgroundColor: colors.warning, color: colors.bg },
  notice: { paddingHorizontal: space.lg, paddingBottom: space.sm },
});
