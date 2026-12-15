import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useNous } from '@/lib/nous-store';
import { DEMO } from '@/lib/session';
import { colors, radius } from '@/lib/theme';

/** Hide sensitive data is on (Settings > This phone); App Studio's demo build also takes ?state=…masked… for the preview. */
export function useMasked(): boolean {
  const { masked } = useNous();
  const { state } = useLocalSearchParams<{ state?: string }>();
  return masked || (DEMO && /masked/.test(state ?? ''));
}

/**
 * The words of a request or a goal, as SpaceApp's data-sensitive-masked (web b7bd840143, q-20261101-123356-ff19): while Hide sensitive data
 * is on, a cover hides them in a screenshot; Space's own labels and buttons stay readable. Taps and screen readers pass through.
 */
export function Sensitive({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const masked = useMasked();
  return (
    <View style={style}>
      {children}
      {masked ? <View pointerEvents="none" style={styles.cover} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.border, borderRadius: radius.sm } });
