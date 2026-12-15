import { DarkTheme, Stack, ThemeProvider, useRouter, usePathname } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Dimensions, KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { clearInstalledApk } from '@/lib/apk-install';
import { logDiag, resendDiagReport, startDiagnostics } from '@/lib/diag-log';
import { setClientView } from '@/lib/client-context';
import { LockGate } from '@/lib/lock';
import { appVersion, clearFetched } from '@/lib/mobile-link';
import { notificationsEnabled, setupNotifications } from '@/lib/notify';
import { NousProvider, useNous } from '@/lib/nous-store';
import { followPushToken, registerPush } from '@/lib/push';
import { startSentry } from '@/lib/sentry';
import { SessionProvider, useSession } from '@/lib/session';
import { ShareProvider } from '@/lib/share';
import { colors } from '@/lib/theme';
import { autoConnectTunnel, onTunnelUp } from '@/lib/tunnel';
import { UploadsProvider } from '@/lib/uploads-store';
import { READABLE, WIDE } from '@/lib/wide';
import { AgentFilesProvider } from '@/ui/agent-files';
import { LivePreview } from '@/ui/live-preview';
import { KeyAlert } from '@/ui/key-alert';
import { MediaPlayerProvider } from '@/ui/media-player';
import { UpdateRequired } from '@/ui/update-required';
import { NousDecideKey } from '../../modules/nous-decide-key';

SplashScreen.preventAutoHideAsync();
startDiagnostics();
// The notification channel, the decision buttons and the background tasks (this module also loads for headless tasks).
void setupNotifications().catch(() => undefined);
void autoConnectTunnel().catch(() => undefined);
// The app's files keep what it fetched (Android's cache was emptied mid-download): last run's go now, before anything fetches again.
// Native only: expo-file-system has no app files on web, so these threw at startup and broke every web preview since 0.3.3.
if (Platform.OS !== 'web') {
  clearFetched();
  clearInstalledApk(appVersion());
}

const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.bg, card: colors.surface, border: colors.border, primary: colors.accent, text: colors.text } };

/** The dock's views under one header; Settings, a pane's details and a plan open over them. */
function Shell() {
  const router = useRouter();
  const { ready, conn } = useSession();
  const first = useRef(true);
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  // X-Space-Client's view: the screen a request (a message, an answer) was sent from.
  useEffect(() => { setClientView(pathname); logDiag('screen', pathname); }, [pathname]);
  // Tablets turn both ways (operator 9/11, Galaxy Tab S10 FE+); phones stay portrait as app.json says.
  useEffect(() => { const screen = Dimensions.get('screen'); if (Math.min(screen.width, screen.height) >= WIDE) void ScreenOrientation.unlockAsync().catch(() => undefined); }, []);
  // Screenshots and screen recording are allowed (operator 5/11, brief asevt:bmguzEKw12SW, over MASVS-PLATFORM-3): FLAG_SECURE, no
  // screenshots, recordings or Recents thumbnail, only while signed in and Settings' «Hide the screen from screenshots» is on (off by default).
  const { hideScreen } = useNous();
  const secureScreen = Boolean(conn) && hideScreen;
  useEffect(() => { void NousDecideKey?.secureScreen(secureScreen).catch(() => undefined); }, [secureScreen]);
  useEffect(() => {
    if (!ready || !first.current) return;
    first.current = false;
    void SplashScreen.hideAsync();
    // First run (no session yet) opens Settings: server, tunnel and sign-in come before the conversation.
    if (!conn && pathname === '/') router.navigate('/settings');
  }, [ready, conn, pathname]);
  // Push: this phone's token reaches SpaceApp on each start while notifications are on, and again when FCM rotates it.
  // Crash reports start once the server is known, only if it gives a DSN.
  useEffect(() => {
    logDiag('connection', conn ? 'connected to SpaceApp' : 'no SpaceApp session', { server: conn?.server.replace(/^(https?:\/\/[^/]+).*/, '$1') });
    if (!conn) return;
    void startSentry(conn).catch(() => undefined);
    void notificationsEnabled().then((on) => (on ? registerPush(conn) : null)).catch(() => undefined);
    // A support report that waited (no connection, WireGuard down) goes now, and again once the tunnel comes up.
    void resendDiagReport(conn);
    const stopTunnel = onTunnelUp(() => void resendDiagReport(conn));
    const stopPush = followPushToken(conn, notificationsEnabled);
    return () => { stopTunnel(); stopPush(); };
  }, [conn]);
  // One keyboard avoider for every screen, at the window's top where its sum holds: inside a view it falls short by the header's
  // height (Android draws edge to edge and no longer resizes the window), so the keyboard hid the message field. Each screen's own
  // bottom inset fills the rest, so the field sits right on the keyboard.
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={-insets.bottom}>
      {/* On a tablet the pages keep a readable column; the views lay out their own (rail and column). */}
      {/* Wide screens: every page but the tabs (they have the rail) reads in one centred column; a phone is narrower than it. */}
      {/* The Media tab's radio and YouTube player live here, above every tab and page, so switching tabs never stops the sound. */}
      <MediaPlayerProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
        screenLayout={({ route, children }) => (route.name === '(views)' ? children : <View style={{ flex: 1, width: '100%', maxWidth: READABLE, alignSelf: 'center' }}>{children}</View>)}>
        <Stack.Screen name="(views)" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="pane/[id]" />
        <Stack.Screen name="teleport/[id]" />
        <Stack.Screen name="plan/[id]" />
        <Stack.Screen name="provider/[id]" />
      </Stack>
      </MediaPlayerProvider>
      <LivePreview />
      <KeyAlert />
      <UpdateRequired />
    </KeyboardAvoidingView>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider value={theme}>
        <ShareProvider>
          <SessionProvider>
            <NousProvider>
              <UploadsProvider>
              <AgentFilesProvider>
                <LockGate>
                  <StatusBar style="light" />
                  <Shell />
                </LockGate>
              </AgentFilesProvider>
              </UploadsProvider>
            </NousProvider>
          </SessionProvider>
        </ShareProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
