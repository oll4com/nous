import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';

import { attempt, messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { Sensitive } from '@/ui/sensitive';

const READ_MS = 3_000;
const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

/**
 * Go to pane opens the pane (operator 15/11 nous_msg:8f6f7226): its screen's text live, read every 3 s while this screen is in front and the
 * app active, as SpaceApp Android's pane screen does; it follows the bottom unless he scrolled up.
 */
export function PaneScreen({ roomId, paneId, onSession }: { roomId: string; paneId: string; onSession?(sessionId: string | null): void }) {
  const t = useT();
  const { conn, client } = useSession();
  const { height } = useWindowDimensions();
  const [screen, setScreen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  useEffect(() => { const sub = AppState.addEventListener('change', (next) => setActive(next === 'active')); return () => sub.remove(); }, []);
  useEffect(() => {
    if (!conn || !focused || !active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      const read = await attempt(() => client.paneScreen(conn, roomId, paneId));
      if (stopped) return;
      if (read.ok) {
        const pane = read.value.find((entry) => entry.paneId === paneId);
        onSession?.(pane?.sessionId ?? null);
        setScreen(pane?.closed ? t('This pane is closed.') : pane?.supported === false ? pane.reason ?? t('This pane has no screen to show.') : pane?.text ?? '');
        setError(null);
      } else setError(messageOf(read.error, t('The pane could not be read.')));
      timer = setTimeout(() => void tick(), READ_MS);
    };
    void tick();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
  }, [conn, client, roomId, paneId, focused, active, t, onSession]);

  const scroller = useRef<ScrollViewInstance>(null);
  const following = useRef(true);
  return (
    <View style={[styles.frame, { height: Math.round(height * 0.55) }]} accessibilityLabel={t('The pane\'s screen')}>
      {screen === null && !error ? <ActivityIndicator color={colors.accent} style={styles.wait} /> : (
        <ScrollView ref={scroller} nestedScrollEnabled contentContainerStyle={styles.inner}
          onScroll={({ nativeEvent: { contentSize, layoutMeasurement, contentOffset } }) => { following.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 24; }}
          scrollEventThrottle={100} onContentSizeChange={() => { if (following.current) scroller.current?.scrollToEnd({ animated: false }); }}>
          <Sensitive><Text selectable style={styles.text}>{screen ?? ''}</Text></Sensitive>
        </ScrollView>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: '#0b0f14', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  inner: { padding: space.sm },
  wait: { flex: 1 },
  text: { color: '#d7dde5', fontFamily: MONO, fontSize: 11, lineHeight: 15 },
  error: { color: colors.danger, padding: space.sm, fontSize: 13 },
});
