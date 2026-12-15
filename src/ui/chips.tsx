import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '@/lib/theme';

/** One choice of a few, like the dock's DockChips; scrolls sideways on narrow phones (`wrap`: breaks into lines instead).
 * With `onRemove` each chip carries its own ✕. */
export function Chips<T extends string>({ label, value, options, onChange, onRemove, removeLabel, wrap }: {
  label: string; value: T; options: Array<{ id: NoInfer<T>; label: string; count?: number }>; onChange(next: NoInfer<T>): void;
  onRemove?(id: NoInfer<T>): void; removeLabel?(chip: string): string; wrap?: boolean;
}) {
  const chips = options.map((option) => {
    const selected = option.id === value;
    const chip = (
      <Pressable key={option.id} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onChange(option.id)}
        style={[styles.chip, selected && styles.selected, onRemove && styles.inner]}>
        <Text style={[styles.text, selected && styles.selectedText]}>{option.label}{option.count !== undefined ? ` ${option.count}` : ''}</Text>
      </Pressable>
    );
    // The ✕ is its own control beside the chip's label (a screen reader would not reach a press inside a press).
    return !onRemove ? chip : (
      <View key={option.id} style={[styles.chip, styles.removable, selected && styles.selected]}>
        {chip}
        <Pressable onPress={() => onRemove(option.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={removeLabel?.(option.label) ?? option.label} style={styles.removeTap}>
          <Text style={styles.remove}>✕</Text>
        </Pressable>
      </View>
    );
  });
  return wrap ? <View style={[styles.row, styles.wrap]} accessibilityLabel={label}>{chips}</View> : (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityLabel={label}>{chips}</ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.sm, paddingVertical: space.xs },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', backgroundColor: colors.raised },
  removable: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 0 },
  inner: { borderWidth: 0, backgroundColor: 'transparent' },
  removeTap: { minHeight: 36, justifyContent: 'center', paddingRight: space.md },
  selected: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  text: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  selectedText: { color: colors.text },
  remove: { color: colors.muted, fontSize: 14, fontWeight: '700' },
});
