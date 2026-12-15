import { useRouter } from 'expo-router';
import { planShownStatus } from '@space/contracts/plan-map';
import { StyleSheet, Text, View } from 'react-native';

import { planHref, statusText, type ClipboardItem } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { PLAN_TONE, PlanChip, planCardStyle, usePlanState } from '@/ui/plan-state';
import { colors, radius, space } from '@/lib/theme';
import { Button, text } from '@/ui/kit';
import { useT } from '@/lib/i18n';

// The two fallbacks are English keys; callers show them through t().
export const planTitle = (plan: ClipboardItem | null | undefined) =>
  plan ? plan.title ?? plan.text.split('\n')[0]!.replace(/^#+\s*/, '').slice(0, 120) : plan === null ? 'Plan not found' : 'Loading the plan…';

export function Progress({ percent, label, color }: { percent: number; label?: string; color?: string }) {
  return (
    <View style={styles.progress} accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: percent }}
      accessibilityElementsHidden={!label} importantForAccessibility={label ? 'auto' : 'no-hide-descendants'}>
      <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, percent))}%` }, color ? { backgroundColor: color } : null]} />
    </View>
  );
}

/** The dock's plan card: a plan Nous names or asks about; its button opens the plan. */
export function PlanCard({ id, open = false }: { id: string; open?: boolean }) {
  const router = useRouter();
  const { plans, overview } = useNous();
  const stateOf = usePlanState();
  const t = useT();
  const plan = plans[id];
  const row = overview?.plans.find((entry) => entry.id === id);
  const status = plan?.isCompleted ? 'COMPLETED' : row?.status ?? plan?.executionStatus ?? 'PLANNED';
  const state = plan ? stateOf({ id, status, active: row?.active, hold: row?.hold, progress: plan.progressPercentage, steps: plan.steps, parked: plan.parked }) : null;
  // Parking closes a plan: a parked one, or one closed with steps left, reads Parked with why and what it waits on (SpaceApp c541f14156).
  const shown = plan ? planShownStatus({ status, progress: plan.progressPercentage, steps: plan.steps, parked: plan.parked }) : null;
  const title = plan ? planTitle(plan) : t(planTitle(plan));
  const next = plan ? [...plan.steps].sort((a, b) => a.order - b.order).find((step) => step.status !== 'COMPLETED') : undefined;
  return (
    <View style={[styles.card, state ? planCardStyle(state.tone) : null]} accessibilityLabel={t('Plan: {title}', { title })}>
      <View style={styles.head}>
        <Text style={styles.title}>{title}</Text>
        {plan ? <Text style={styles.percent}>{plan.progressPercentage}%</Text> : null}
      </View>
      {plan ? (
        <>
          {state ? <PlanChip tone={state.tone} label={state.label} /> : null}
          <Progress percent={plan.progressPercentage} label={t('{title} progress', { title })} color={state ? PLAN_TONE[state.tone].color : undefined} />
          {shown?.status === 'PARKED' ? (shown.waitsOn || shown.reason ? (
            <Text style={text.muted}>
              {[shown.waitsOn ? t('waits on: {what}', { what: shown.waitsOn }) : null, shown.reason ? t('Why: {reason}', { reason: shown.reason }) : null].filter(Boolean).join(' · ')}
            </Text>
          ) : null) : <Text style={text.muted}>{t(shown?.status === 'COMPLETED' ? 'completed' : statusText(plan.executionStatus))}{next ? ` · ${t('next: {step}', { step: `${next.order}. ${next.title}` })}` : ''}</Text>}
        </>
      ) : null}
      {/* Open, the screen's "Back to …" leaves the plan: a second close button read as closing the plan itself (SpaceApp c541f14156). */}
      {open ? null : <Button label={t('Open the plan')} icon="maximize-2" disabled={plan === null} onPress={() => router.push(planHref(id))} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.raised, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  head: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  title: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  percent: { color: colors.text, fontSize: 15, fontWeight: '700' },
  progress: { height: 6, borderRadius: 3, backgroundColor: colors.soft, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: colors.accent },
});
