// Messenger-style message actions (operator nous_msg:b1e70172): hold a message for the reaction bar, Reply and Copy; swipe it right to
// Reply; the reaction shows as a chip under the answer.
import Feather from '@expo/vector-icons/Feather';
import { useRef, type ReactNode } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { nextReaction, REACTIONS, swipeOffset, SWIPE_REPLY_PX } from '@/lib/reactions';
import { colors, radius, space } from '@/lib/theme';

/** The sheet a held message opens: the six reactions (answers only; the one there is marked, tapping it again takes it away), Reply, Copy. */
export function MessageSheet({ reaction, canReact, onReact, onReply, onCopy, onClose }: {
  reaction: string | null; canReact: boolean; onReact(emoji: string | null): void; onReply(): void; onCopy(): void; onClose(): void;
}) {
  const t = useT();
  const then = (work: () => void) => () => { onClose(); work(); };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('Close')}>
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.grabber} />
          {canReact ? (
            <View style={styles.bar}>
              {REACTIONS.map((emoji) => (
                <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={t('React with {emoji}', { emoji })} accessibilityState={{ selected: reaction === emoji }}
                  onPress={then(() => onReact(nextReaction(reaction, emoji)))} style={({ pressed }) => [styles.emojiButton, reaction === emoji && styles.chosen, pressed && styles.pressed]}>
                  <Text style={styles.emoji}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Pressable accessibilityRole="button" onPress={then(onReply)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <View style={styles.icon}><Feather name="corner-up-left" size={20} color={colors.text} /></View>
            <Text style={styles.rowText}>{t('Reply')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={then(onCopy)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <View style={styles.icon}><Feather name="copy" size={20} color={colors.text} /></View>
            <Text style={styles.rowText}>{t('Copy')}</Text>
          </Pressable>
        </SafeAreaView>
      </Pressable>
    </Modal>
  );
}

/** The operator's reaction under an answer; a tap opens the sheet to change or remove it. */
export function ReactionChip({ emoji, onPress }: { emoji: string; onPress(): void }) {
  const t = useT();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Your reaction {emoji}. Tap to change or remove it', { emoji })} onPress={onPress} hitSlop={6}
      style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
      <Text style={styles.chipEmoji}>{emoji}</Text>
    </Pressable>
  );
}

/** A message swiped right past SWIPE_REPLY_PX goes to Reply; vertical moves stay the list's scroll. */
export function SwipeToReply({ onReply, children }: { onReply(): void; children: ReactNode }) {
  const dx = useRef(new Animated.Value(0)).current;
  const last = useRef(0);
  const pan = usePanGesture({
    runOnJS: true, activeOffsetX: 16, failOffsetY: [-12, 12],
    onUpdate: (event) => { last.current = swipeOffset(event.translationX); dx.setValue(last.current); },
    onDeactivate: () => {
      if (last.current >= SWIPE_REPLY_PX) onReply();
      last.current = 0;
      Animated.spring(dx, { toValue: 0, useNativeDriver: true }).start();
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <View>
        <Animated.View pointerEvents="none" style={[styles.swipeIcon, { opacity: dx.interpolate({ inputRange: [0, SWIPE_REPLY_PX], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
          <Feather name="corner-up-left" size={18} color={colors.accent} />
        </Animated.View>
        <Animated.View style={{ transform: [{ translateX: dx }] }}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.55)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: space.md, paddingBottom: space.md },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, marginVertical: space.md },
  // Wraps on a large font instead of running off the screen.
  bar: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', gap: space.xs, paddingVertical: space.sm, marginBottom: space.sm, borderRadius: 28, backgroundColor: colors.raised },
  emojiButton: { minWidth: 48, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  chosen: { backgroundColor: colors.accentSoft },
  emoji: { fontSize: 28 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingHorizontal: space.sm, borderRadius: radius.md },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  rowText: { color: colors.text, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  chip: { alignSelf: 'flex-start', minHeight: 32, minWidth: 40, paddingHorizontal: space.sm, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  chipEmoji: { fontSize: 16 },
  swipeIcon: { position: 'absolute', left: 0, top: 0, bottom: 0, justifyContent: 'center' },
  pressed: { opacity: 0.7 },
});
