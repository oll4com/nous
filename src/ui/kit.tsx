import Feather from '@expo/vector-icons/Feather';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, space } from '@/lib/theme';
import { messageOf } from '@/lib/busy';
import { caps, useT } from '@/lib/i18n';

export type IconName = ComponentProps<typeof Feather>['name'];

/** `stacked`: the icon above a one-line label that shrinks to fit, for several buttons side by side (no «Επεξεργ/ασία», plan clipboard:-BGLgilwL9Eh). */
export function Button({ label, onPress, icon, tone = 'default', disabled, busy, stacked }: {
  label: string; onPress(): void; icon?: IconName; tone?: 'default' | 'primary' | 'danger'; disabled?: boolean; busy?: boolean; stacked?: boolean;
}) {
  const fg = tone === 'primary' ? colors.bg : tone === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled || !!busy }}
      disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [styles.button, stacked && styles.stacked, tone === 'primary' && styles.primary, (disabled || busy) && styles.disabled, pressed && styles.pressed]}>
      {busy ? <ActivityIndicator size="small" color={fg} /> : icon ? <Feather name={icon} size={stacked ? 18 : 16} color={fg} /> : null}
      <Text style={[styles.buttonText, stacked && styles.stackedText, { color: fg }]} numberOfLines={stacked ? 1 : undefined} adjustsFontSizeToFit={stacked} minimumFontScale={0.7}>{label}</Text>
    </Pressable>
  );
}

/** An icon-only control: 44 x 44 touch target, labelled for screen readers. */
export function IconButton({ label, icon, onPress, disabled, tone = 'default', busy }: {
  label: string; icon: IconName; onPress(): void; disabled?: boolean; tone?: 'default' | 'primary'; busy?: boolean;
}) {
  const fg = tone === 'primary' ? colors.bg : colors.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled || !!busy }}
      disabled={disabled || busy} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.icon, tone === 'primary' && styles.primary, (disabled || busy) && styles.disabled, pressed && styles.pressed]}>
      {busy ? <ActivityIndicator size="small" color={fg} /> : <Feather name={icon} size={20} color={fg} />}
    </Pressable>
  );
}

export function Card({ title, children, style }: { title?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.card, style]}>
      {title ? <Text accessibilityRole="header" style={styles.cardTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

export function Field({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{caps(label)}</Text>
      <Text style={styles.fieldValue} selectable>{value}</Text>
    </View>
  );
}

export function Notice({ text, tone = 'danger', onDismiss }: { text: string; tone?: 'danger' | 'muted'; onDismiss?(): void }) {
  const t = useT();
  return (
    <View style={styles.notice} accessibilityRole="alert">
      <Text style={[styles.noticeText, tone === 'muted' && { color: colors.muted }]}>{text}</Text>
      {onDismiss ? <IconButton label={t('Dismiss')} icon="x" onPress={onDismiss} /> : null}
    </View>
  );
}

/** A file that could not come to the phone (useMediaLoad): why, and Try again. */
export function MediaFailed({ failed, onRetry }: { failed: unknown; onRetry(): void }) {
  const t = useT();
  return (
    <View style={styles.failed}>
      <Notice text={messageOf(failed, t('The file could not be read.'))} />
      <Button label={t('Try again')} icon="refresh-cw" onPress={onRetry} />
    </View>
  );
}

export const text = StyleSheet.create({
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  title: { color: colors.text, fontSize: 22, fontWeight: '700' },
});

const styles = StyleSheet.create({
  failed: { gap: space.sm, padding: space.lg, alignSelf: 'stretch' },
  button: {
    minHeight: 44, paddingHorizontal: space.lg, paddingVertical: space.xs, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.raised, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm,
  },
  stacked: { flexDirection: 'column', gap: 2, paddingHorizontal: space.sm, paddingVertical: space.sm, minHeight: 56 },
  stackedText: { fontSize: 13, flexShrink: 0 },
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.75 },
  // Wraps at the largest system font instead of running past the button (operator 29/11 18:36 BKK).
  buttonText: { fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  icon: { width: 44, height: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: space.md },
  cardTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  field: { gap: 2 },
  fieldLabel: { color: colors.muted, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.5 },
  fieldValue: { color: colors.text, fontSize: 15 },
  notice: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, borderRadius: radius.sm,
    backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.border,
  },
  noticeText: { flex: 1, color: colors.danger, fontSize: 14, paddingVertical: space.sm },
});
