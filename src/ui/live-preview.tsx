import { Image } from 'expo-image';
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { TeleportFrame } from '@/lib/api';
import { messageOf } from '@/lib/busy';
import { useForeground } from '@/lib/foreground';
import { ApiError } from '@/lib/http';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { pollFrames } from '@/lib/teleport-logic';
import { colors, radius, space } from '@/lib/theme';
import { Button, IconButton } from '@/ui/kit';

// The one pane whose live preview floats over the app (null: none), opened by an answer's preview card.
let shown: string | null = null;
const listeners = new Set<() => void>();
const set = (paneId: string | null) => { shown = paneId; listeners.forEach((listener) => listener()); };
export const openLivePreview = (paneId: string) => set(paneId);
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/**
 * Live preview (live box 4/12, nous_msg:26ca27e6): a small window top right, over the chat, showing exactly what the agent does in the browser
 * pane (view only). Take control opens the full Teleport (all fps, real touch, the agent waits); closing it gives control back and returns here.
 * Hidden, not closed, while that Teleport is open: its teleport stays on, so the page keeps its phone shape.
 */
export function LivePreview() {
  const paneId = useSyncExternalStore(subscribe, () => shown, () => null); // the web export renders without a preview
  const pathname = usePathname();
  if (!paneId || pathname.startsWith('/teleport/')) return null;
  return <PreviewWindow key={paneId} paneId={paneId} />;
}

function PreviewWindow({ paneId }: { paneId: string }) {
  const t = useT();
  const router = useRouter();
  const { conn, client } = useSession();
  const active = useForeground();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const [frame, setFrame] = useState<TeleportFrame | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The page takes the full Teleport's shape (the screen less its bar), so Take control never resizes it.
  const page = useRef({ width: Math.round(screen.width), height: Math.round(screen.height - insets.top - insets.bottom - 52) }).current;

  useEffect(() => {
    if (!conn || !active) return;
    let live = true;
    const open = () => client.teleport(conn, paneId, true, { dimensions: page }).then(() => setError(null),
      (cause: unknown) => setError(cause instanceof ApiError && cause.status === 404 ? t('This browser is closed. Take control starts it again.') : messageOf(cause, t('The teleport failed.'))));
    void open().then(() => pollFrames<TeleportFrame>(async (after) => {
      try {
        return (await client.teleportFrame(conn, paneId, after)).frame;
      } catch (cause) {
        if (!live) return null;
        if (cause instanceof ApiError && cause.status === 409) { await open(); return 'restart'; }
        await new Promise((resolve) => setTimeout(resolve, 2000));
        return null;
      }
    }, setFrame, () => live));
    return () => {
      live = false;
      // Closed here (not hidden for Take control): the pane is a desktop again.
      if (shown !== paneId) void client.teleport(conn, paneId, false).catch(() => undefined);
    };
  }, [conn, client, paneId, active, page, t]);

  const width = Math.round(Math.min(screen.width * 0.42, 220));
  const height = Math.round(width * (frame ? frame.height / frame.width : page.height / page.width));
  const take = () => router.push(`/teleport/${encodeURIComponent(paneId)}?full=1`);
  return (
    <View style={[styles.window, { top: insets.top + 56, width }]} accessibilityViewIsModal={false}>
      <Pressable onPress={take} accessibilityRole="button" accessibilityLabel={t('Take control')} style={{ width, height }}>
        {frame ? <Image source={{ uri: `data:${frame.mimeType};base64,${frame.data}` }} style={StyleSheet.absoluteFill} contentFit="fill" transition={0} cachePolicy="none" />
          : error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.accent} style={styles.wait} />}
      </Pressable>
      {/* The window is narrow (lab 4/12: an X beside Take control fell off the screen), so the X sits on the frame. */}
      <View style={styles.close}><IconButton label={t('Close the preview')} icon="x" onPress={() => set(null)} /></View>
      <View style={styles.bar}><Button label={t('Take control')} icon="maximize-2" tone="primary" onPress={take} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  window: { position: 'absolute', right: space.sm, zIndex: 50, elevation: 12, backgroundColor: colors.bg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  bar: { padding: space.xs },
  close: { position: 'absolute', top: 0, right: 0, backgroundColor: colors.bg, borderBottomLeftRadius: radius.md, opacity: 0.9 },
  error: { color: colors.danger, fontSize: 12, padding: space.sm },
  wait: { flex: 1 },
});
