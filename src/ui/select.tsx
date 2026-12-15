import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '@/lib/theme';
import { useT } from '@/lib/i18n';

/** The dock's dropdown (dock-kit-select): the chosen option on a button; a tap lists every option. A disabled one shows why in `detail`. */
export function Select<T extends string>({ label, value, options, onChange, defaultOpen = false }: {
  label: string; value: T; options: Array<{ id: NoInfer<T>; label: string; detail?: string; disabled?: boolean }>; onChange(next: NoInfer<T>): void; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const t = useT();
  const chosen = options.find((option) => option.id === value) ?? options[0];
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${chosen?.label ?? ''}`} accessibilityHint={t('Lists the choices')} onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
        <Text style={styles.value} numberOfLines={1}>{chosen?.label}</Text>
        <Feather name="chevron-down" size={16} color={colors.muted} />
      </Pressable>
      {open ? (
        <Modal transparent visible animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel={t('Close the list')}>
            <View style={styles.sheet} accessibilityLabel={label}>
              <Text accessibilityRole="header" style={styles.title}>{label}</Text>
              <ScrollView>
                {options.map((option) => {
                  const selected = option.id === value;
                  return (
                    <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: !!option.disabled }} disabled={option.disabled}
                      accessibilityHint={option.detail} onPress={() => { onChange(option.id); setOpen(false); }}
                      style={({ pressed }) => [styles.option, selected && styles.selected, pressed && styles.pressed]}>
                      <View style={styles.optionBody}>
                        <Text style={[styles.optionText, selected && styles.selectedText, option.disabled && styles.disabled]}>{option.label}</Text>
                        {option.detail ? <Text style={styles.detail}>{option.detail}</Text> : null}
                      </View>
                      {selected ? <Feather name="check" size={18} color={colors.accent} /> : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    flexShrink: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md,
    borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised,
  },
  pressed: { opacity: 0.75 },
  value: { flexShrink: 1, color: colors.text, fontSize: 14, fontWeight: '600' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.6)', justifyContent: 'center', padding: space.xl },
  sheet: { maxHeight: '80%', backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingVertical: space.sm },
  title: { color: colors.muted, fontSize: 13, fontWeight: '700', paddingHorizontal: space.lg, paddingVertical: space.sm },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, gap: space.sm },
  selected: { backgroundColor: colors.accentSoft },
  optionBody: { flex: 1, paddingVertical: space.xs },
  optionText: { color: colors.text, fontSize: 15 },
  disabled: { color: colors.muted },
  detail: { color: colors.muted, fontSize: 13, marginTop: 2 },
  selectedText: { fontWeight: '700' },
});
