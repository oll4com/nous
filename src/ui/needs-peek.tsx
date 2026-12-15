import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThreadCard } from '@/app/(views)/inbox';
import { useT } from '@/lib/i18n';
import { groupOf } from '@/lib/inbox-logic';
import { peekHidden } from '@/lib/needs-logic';
import { useNous } from '@/lib/nous-store';
import { DEMO } from '@/lib/session';
import { colors, space } from '@/lib/theme';

/** How long the window stays before it folds into the «Εισερχόμενα» badge (design §3.1, dock PEEK_MS). */
const PEEK_MS = 20_000;
// App Studio preview: `?state=peek` shows the window with the Θέματα already there (a fresh start records them as seen).
const DEMO_PEEK = DEMO && /[?&]state=peek\b/.test(globalThis.location?.search ?? '');

/**
 * The small window a Θέμα that starts waiting for you arrives in while the app is open (spec v2 §8: the first Θέμα waiting for you, from
 * the «Εισερχόμενα» data): above the message field, one window for many (the newest, then "N more wait for you"), never focused and never
 * moving the screen. It steps aside while the keyboard is up for another field, stays 20 s, then folds into the badge; never while its card
 * is open or answered in, and a newer Θέμα never replaces that card (nous_msg:2cc85408: it closed as the keyboard opened, text lost). × only closes the window:
 * the Θέμα keeps waiting in the «Εισερχόμενα». Not shown on the «Εισερχόμενα» itself, where the Θέμα already is.
 */
export function NeedsYouPeek() {
  const { inbox } = useNous();
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const t = useT();
  const seen = useRef<Set<string> | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [answering, setAnswering] = useState(false);
  const pinned = cardOpen || answering;
  const showing = useRef<string | null>(null);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  const waiting = (inbox.page?.threads ?? []).filter((thread) => groupOf(thread) === 'you');
  useEffect(() => {
    if (!inbox.page) return;
    // The first read only records what already waits; a Θέμα peeks again on a new event (its lastEventAt), as its push.
    const key = (thread: { id: string; lastEventAt: string }) => `${thread.id}@${thread.lastEventAt}`;
    if (!seen.current) { seen.current = new Set(DEMO_PEEK ? [] : waiting.map(key)); if (!DEMO_PEEK) return; }
    const fresh = waiting.filter((thread) => !seen.current!.has(key(thread))).map((thread) => { seen.current!.add(key(thread)); return thread.id; });
    if (fresh.length) setQueue((old) => [...fresh, ...old.filter((id) => !fresh.includes(id))]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `waiting` is derived from the page.
  }, [inbox.page]);
  // Answered or closed anywhere, a Θέμα stops waiting and leaves the window.
  const threads = queue.map((id) => waiting.find((thread) => thread.id === id)).filter((thread) => thread !== undefined);
  const first = (pinned ? threads.find((thread) => thread.id === showing.current) : undefined) ?? threads[0];
  showing.current = first?.id ?? null;
  const firstId = first?.id ?? null;
  const hidden = peekHidden({ onNeeds: pathname === '/inbox', typing, pinned });
  useEffect(() => { setError(null); setCardOpen(false); setAnswering(false); }, [firstId]);
  useEffect(() => {
    // The preview's state keeps it for the capture (ten phones take longer than 20 s).
    if (!firstId || pinned || hidden || DEMO_PEEK) return;
    const timer = setTimeout(() => setQueue([]), PEEK_MS);
    return () => clearTimeout(timer);
  }, [firstId, pinned, hidden]);
  if (!first || hidden) return null;
  const open = (id?: string) => { setQueue([]); router.navigate(id ? `/inbox?thread=${encodeURIComponent(id)}` : '/inbox'); };
  const more = threads.length - 1;
  return (
    <View pointerEvents="box-none" style={[styles.dock, { top: insets.top + space.sm, bottom: insets.bottom + 124 }]} accessibilityLiveRegion="polite" accessibilityLabel={t('Threads waiting for you')}>
      <ScrollView style={[styles.box, { maxHeight: height * 0.7 }]} keyboardShouldPersistTaps="handled">
        <ThreadCard key={first.id} thread={first} selected={false} onOpen={open} onError={setError} onClose={() => setQueue([])}
          open={cardOpen} onOpenChange={setCardOpen} onAnswering={setAnswering} />
        {error ? <Text style={styles.error} accessibilityLiveRegion="assertive">{error}</Text> : null}
        {more > 0 ? (
          <View style={styles.more}>
            <Text style={styles.moreText}>{t('{count} more wait for you', { count: more })}</Text>
            <Pressable accessibilityRole="button" onPress={() => open()} hitSlop={4} style={styles.link}><Text style={styles.linkText}>{t('Open the Inbox')}</Text></Pressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // Above the message field (about 116 pt with its toolbar), so the field and the keyboard stay as they are; never under the status bar,
  // where the keyboard pushed it and its × half answered (emulator 5/12, nous_msg:2cc85408). At most 70% of the screen, as before.
  dock: { position: 'absolute', left: space.md, right: space.md, justifyContent: 'flex-end' },
  box: { flexGrow: 0, flexShrink: 1, borderRadius: 14, backgroundColor: colors.surface },
  error: { color: colors.danger, fontSize: 13, paddingHorizontal: space.md, paddingTop: space.xs },
  more: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: space.md, paddingHorizontal: space.md },
  moreText: { color: colors.muted, fontSize: 13 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
});
