import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useNous } from '@/lib/nous-store';
import { DEMO, useSession } from '@/lib/session';
import { colors, space } from '@/lib/theme';
import { useT } from '@/lib/i18n';
import { DecisionCard } from '@/ui/decision-card';

/** The linked SpaceApps' open decisions at the Inbox's end, as the dock's LinkedNousDecisions under its Inbox (lost with the old Decisions tab in 0.5.0). */
export function LinkedDecisions() {
  const { conn, client } = useSession();
  const { decisions } = useNous();
  const t = useT();
  const { state: demoState } = useLocalSearchParams<{ state?: string }>();
  const [items, setItems] = useState<Awaited<ReturnType<typeof client.linkedDecisions>>['decisions']>([]);
  const load = useCallback(() => { if (conn) client.linkedDecisions(conn).then((answer) => setItems(answer.decisions ?? []), () => setItems([])); }, [conn, client]);
  // Read again whenever the own decisions refresh (the store's poll), as the dock reads on each open.
  useEffect(load, [load, decisions]);
  if (!items.length) return null;
  return (
    <View style={styles.linked}>
      <Text style={styles.heading} accessibilityRole="header">{t('From linked SpaceApps')}</Text>
      {items.map(({ linkId, label, decision }) => <DecisionCard key={`${linkId} ${decision.id}`} decision={decision} linked={{ id: linkId, label, onAnswered: load }} demoStepUp={DEMO && demoState === 'step-up'} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  linked: { gap: space.md },
  heading: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: space.sm },
});
