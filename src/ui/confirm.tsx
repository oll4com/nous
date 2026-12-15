import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '@/lib/theme';
import { Button, text } from '@/ui/kit';
import { useT } from '@/lib/i18n';

interface Ask { title: string; message: string; confirmLabel: string }

/** The dock's confirm dialog: `await confirm({...})` is true only on the confirm button; render `dialog` once. */
export function useConfirm(): { confirm(ask: Ask): Promise<boolean>; dialog: ReactNode } {
  const [ask, setAsk] = useState<Ask | null>(null);
  const t = useT();
  const resolver = useRef<((yes: boolean) => void) | null>(null);
  const confirm = useCallback((next: Ask) => new Promise<boolean>((resolve) => { resolver.current = resolve; setAsk(next); }), []);
  const close = (yes: boolean) => { resolver.current?.(yes); resolver.current = null; setAsk(null); };
  const dialog = ask ? (
    <Modal transparent visible animationType="fade" onRequestClose={() => close(false)}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal accessibilityLabel={ask.title}>
          {/* At the largest font a long question scrolls and the buttons stay in sight (operator 29/11 18:36 BKK). */}
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            <Text accessibilityRole="header" style={styles.title}>{ask.title}</Text>
            <Text style={text.body}>{ask.message}</Text>
          </ScrollView>
          <View style={styles.actions}>
            <View style={styles.grow}><Button label={t('Cancel')} onPress={() => close(false)} /></View>
            <View style={styles.grow}><Button label={ask.confirmLabel} tone="danger" onPress={() => close(true)} /></View>
          </View>
        </View>
      </View>
    </Modal>
  ) : null;
  return { confirm, dialog };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.6)', justifyContent: 'center', padding: space.xl },
  card: { maxHeight: '100%', backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: space.md },
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  body: { flexShrink: 1 },
  bodyContent: { gap: space.md },
  // Side by side while they fit, one under the other at a large font.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  grow: { flexGrow: 1, flexBasis: 120 },
});
