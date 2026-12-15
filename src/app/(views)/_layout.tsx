import { Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/lib/theme';
import { RAIL, readableInset, WIDE } from '@/lib/wide';
import { useAlarmSync } from '@/lib/alarms';
import { useAnswerPlay } from '@/lib/answer-play';
import { NousHeader } from '@/ui/nous-header';
import { LiveOpen, LiveSheet } from '@/ui/live-sheet';
import { NeedsYouPeek } from '@/ui/needs-peek';

/** The dock's views in its order; the header is the dock's hero and its row of view tabs. A new Needs you card peeks over them (never a screen change). */
export default function ViewsLayout() {
  // A tablet (operator 9/11): the tabs in a side rail with their names, the view in a readable column; a phone keeps the top row.
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  // On a phone the header row above holds the status bar's inset; beside the side rail each view must keep it itself.
  const { top } = useSafeAreaInsets();
  const paddingTop = wide ? top : 0;
  // A video Nous put on (space_media_play) starts in the YouTube tab as its answer arrives.
  useAnswerPlay();
  // An alarm Nous set by chat reaches the phone's schedule within a refresh while the app is open.
  useAlarmSync();
  const [live, setLive] = useState(false);
  return (
    <LiveOpen.Provider value={() => setLive(true)}>
    <View style={{ flex: 1 }}>
      {/* While Live is open the screen reader stays in its sheet, as it did in the Modal. */}
      <View style={{ flex: 1 }} importantForAccessibility={live ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={live}>
      <Tabs tabBar={(props) => <NousHeader {...props} />} screenOptions={{ headerShown: false, tabBarPosition: wide ? 'left' : 'top', sceneStyle: { backgroundColor: colors.bg, paddingTop, paddingHorizontal: readableInset(wide ? width - RAIL : width) } }}>
        <Tabs.Screen name="index" options={{ title: 'Conversation' }} />
        {/* The flow and a Θέμα side by side use the whole width on a tablet (mockup 06), not the readable column. */}
        <Tabs.Screen name="inbox" options={{ title: 'Inbox', sceneStyle: { backgroundColor: colors.bg, paddingTop } }} />
        {/* needs, done, updates, requests and decisions are only redirects into the Inbox now (old pushes and the saved tab). */}
        <Tabs.Screen name="shared" options={{ title: 'Files' }} />
        <Tabs.Screen name="signature" options={{ title: 'Signature' }} />
        <Tabs.Screen name="overview" options={{ title: 'Overview' }} />
        <Tabs.Screen name="appointments" options={{ title: 'Appointments' }} />
        <Tabs.Screen name="alarms" options={{ title: 'Alarms' }} />
        <Tabs.Screen name="panes" options={{ title: 'Panes' }} />
        <Tabs.Screen name="plans" options={{ title: 'Plans' }} />
        <Tabs.Screen name="goals" options={{ title: 'Goals' }} />
        <Tabs.Screen name="startup" options={{ title: 'Startup programs' }} />
        <Tabs.Screen name="affiliate" options={{ title: 'Affiliate' }} />
        <Tabs.Screen name="jobs" options={{ title: 'Job applications' }} />
        <Tabs.Screen name="crypto" options={{ title: 'Crypto' }} />
        <Tabs.Screen name="marketing" options={{ title: 'Marketing' }} />
        <Tabs.Screen name="quotas" options={{ title: 'Quotas' }} />
        <Tabs.Screen name="load" options={{ title: 'Load' }} />
        <Tabs.Screen name="resources" options={{ title: 'Resources' }} />
        <Tabs.Screen name="media" options={{ title: 'Media' }} />
        <Tabs.Screen name="youtube" options={{ title: 'YouTube' }} />
        <Tabs.Screen name="score" options={{ title: 'Score' }} />
        <Tabs.Screen name="task-runs" options={{ title: 'Task runs' }} />
      </Tabs>
      <NeedsYouPeek />
      </View>
      {live ? <LiveSheet onClose={() => setLive(false)} /> : null}
    </View>
    </LiveOpen.Provider>
  );
}
