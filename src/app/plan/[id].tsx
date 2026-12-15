import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { messageOf, whileBusy } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { planSig } from '@/lib/mobile-link';
import { useSession } from '@/lib/session';
import { useConfirm } from '@/ui/confirm';
import { noticePlans } from '@/lib/needs-logic';
import { isAsked, planIdOf, statusText, type ClipboardItem } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { colors, radius, space } from '@/lib/theme';
import { uiState } from '@/lib/ui-state';
import { NeedsYouCard } from '@/app/(views)/needs';
import { DecisionCard } from '@/ui/decision-card';
import { Button, Notice, text } from '@/ui/kit';
import { Markdown } from '@/ui/markdown';
import { VIEWS } from '@/ui/nous-header';
import { PlanCard } from '@/ui/plan-card';

const STEP_COLORS: Record<string, string> = { COMPLETED: colors.success, IN_PROGRESS: colors.accent, BLOCKED: colors.danger, FAILED: colors.danger };

/**
 * The dock's plan view, filling the phone (web c6e7dd9c5e): "Back to <view>" and Android's back close it; what it needs from the operator
 * comes first, then its steps, its full text and the decisions Nous asked about it.
 */
export default function PlanScreen() {
  const t = useT();
  const router = useRouter();
  const { id: param } = useLocalSearchParams<{ id: string }>();
  const id = param ? planIdOf(param) : null;
  const { plans, loadPlans, decisions, error, setError, refreshBoard } = useNous();
  const { conn, client } = useSession();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const plan = id ? plans[id] : null;
  // Opened from a row of the Plans view or the overview: read it even when no card named it.
  useEffect(() => { if (id && !(id in plans)) void loadPlans([id]); }, [id, plans, loadPlans]);
  // An open plan opens again after a restart (the dock's "plan"); closing it forgets it.
  useEffect(() => {
    if (!id) return;
    uiState.set('plan', id);
    return () => uiState.set('plan', null);
  }, [id]);
  // The view it was opened from is the tab the header remembers.
  const from = VIEWS.find((view) => view.name === uiState.get('tab')) ?? VIEWS[0]!;
  const back = () => (router.canGoBack() ? router.back() : router.navigate(from.name === 'index' ? '/' : `/${from.name}`));
  // Operator nous_msg:fc0a97db: delete a plan from the Plans tab, after the confirm (and, on a paired phone, the fingerprint).
  const remove = async () => {
    if (!plan || !conn || !(await confirm({ title: t('Delete this plan?'), message: t('The plan and its steps are removed. This cannot be undone.'), confirmLabel: t('Delete') }))) return;
    setError(null);
    const done = await whileBusy(setBusy, async () => client.deletePlan(conn, plan.id, await planSig(conn, plan, plan.title ?? t('Plan'), t)));
    if (!done.ok) { setError(messageOf(done.error, t('The plan could not be deleted.'))); return; }
    // The Plans tab lists overview, which only refreshBoard reads: refresh() left the deleted plan there until the next board poll.
    void refreshBoard().catch(() => undefined);
    back();
  };
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.head}>
        <Button label={t('Back to {where}', { where: t(from.label) })} icon="arrow-left" onPress={back} />
        <Text accessibilityRole="header" style={[text.title, styles.title]}>{t('Plan')}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
        {id ? <PlanCard id={id} open /> : null}
        {plan ? <PlanNeedsYou plan={plan} /> : null}
        {plan?.steps.length ? (
          <View style={styles.steps} accessibilityLabel={t('Steps')}>
            {[...plan.steps].sort((a, b) => a.order - b.order).map((step) => (
              <View key={step.id} style={styles.step}>
                <Text style={[styles.order, { color: STEP_COLORS[step.status] ?? colors.muted }]}>{step.order}.</Text>
                <Text style={[text.body, styles.flex, step.status === 'COMPLETED' && styles.done]}>{step.title}</Text>
                <Text style={[styles.stepStatus, { color: STEP_COLORS[step.status] ?? colors.muted }]}>{t(statusText(step.status))}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {plan ? <View style={styles.text}><Markdown content={plan.text} /></View> : null}
        {/* Its open decisions are under "What it needs from you"; the answered ones stay here. */}
        {decisions.filter((decision) => decision.refs.planId === id && !isAsked(decision)).map((decision) => <DecisionCard key={decision.id} decision={decision} inline />)}
        {plan ? <Button label={t('Delete plan')} icon="trash-2" tone="danger" disabled={busy} onPress={() => void remove()} /> : null}
      </ScrollView>
      {dialog}
    </SafeAreaView>
  );
}

/**
 * The web's PlanNeedsYou (plan clipboard:PHmjUTRmWM6C): a plan held on the operator, or asked about, says what it needs from them: its open
 * needs-you cards and Nous's decisions, answered here as in Needs you. Held on them with none, the answer goes to Nous with the plan's id.
 */
function PlanNeedsYou({ plan }: { plan: ClipboardItem }) {
  const t = useT();
  const { needs, decisions, overview, board } = useNous();
  const hold = overview?.plans.find((row) => row.id === plan.id)?.hold ?? null;
  const what = hold?.kind === 'OPERATOR' ? hold.what : plan.waitsOn?.kind === 'OPERATOR' ? plan.waitsOn.what : null;
  // What ties an ask to the plan: it names the plan, what the plan waits on names it (needs-logic noticePlans, Needs you's Unblocks), or it sits
  // on the plan's pane (the plan page's own tie, as the web's asksPlan; Unblocks leaves it out, 4b41b93412).
  const tie = [{ id: plan.id, paneId: plan.paneId, hold: { what: [plan.waitsOn?.what, hold?.what].filter(Boolean).join('\n') } }];
  const cards = (needs ?? []).filter((item) => noticePlans(item, tie).length > 0 || Boolean(plan.paneId && item.paneId === plan.paneId));
  const asked = decisions.filter((decision) => isAsked(decision) && (decision.refs.planId === plan.id || Boolean(plan.paneId && decision.refs.paneId === plan.paneId)
    || tie[0]!.hold.what.includes(decision.id)));
  if (!what && !cards.length && !asked.length) return null;
  const panes = new Map((board?.rooms ?? []).flatMap((room) => room.panes.map((pane) => [pane.paneId, { ...pane, roomName: room.name, lineLanguage: board?.settings?.language }] as const)));
  return (
    <View style={styles.needs} accessibilityLabel={t('What it needs from you')}>
      <Text accessibilityRole="header" style={styles.needsTitle}>{t('What it needs from you')}</Text>
      {what ? <Text style={text.body}>{what}</Text> : null}
      {cards.map((item) => <NeedsYouCard key={item.id} item={item} pane={item.paneId ? panes.get(item.paneId) : undefined} />)}
      {asked.map((decision) => <DecisionCard key={decision.id} decision={decision} inline />)}
      {!cards.length && !asked.length && needs !== null ? <PlanReply plan={plan} /> : null}
    </View>
  );
}

/** Like the pane board's "[Room · Pane]" reply: the label names the plan by its id, so Nous knows which plan the answer is for. */
function PlanReply({ plan }: { plan: ClipboardItem }) {
  const t = useT();
  const { queue } = useNous();
  const [answer, setAnswer] = useState('');
  const [sent, setSent] = useState(false);
  // Through the phone's outbox like the conversation's Send (nous_msg:acccb43f): taken at once, sent when SpaceApp is reachable.
  const send = () => {
    queue(`[Plan ${plan.title ?? plan.id} · ${plan.id}] ${answer.trim()}`, []);
    setAnswer('');
    setSent(true);
  };
  return (
    <View style={styles.reply}>
      <TextInput value={answer} onChangeText={(next) => { setAnswer(next); setSent(false); }} maxLength={4_000} multiline style={styles.input}
        placeholder={t('Answer Nous about this plan')} placeholderTextColor={colors.muted} accessibilityLabel={t('Your answer about this plan')} />
      <Button label={t('Send to Nous')} icon="send" tone="primary" disabled={!answer.trim()} onPress={send} />
      {sent ? <Text style={styles.sent} accessibilityLiveRegion="polite">{t("Sent to Nous with the plan's id.")}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, paddingTop: space.md },
  title: { flex: 1, textAlign: 'right', paddingRight: space.md },
  content: { padding: space.lg, gap: space.md },
  needs: { gap: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.warning, backgroundColor: colors.surface, padding: space.md },
  needsTitle: { color: colors.warning, fontSize: 16, fontWeight: '700' },
  reply: { gap: space.sm },
  input: {
    minHeight: 64, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text,
    paddingHorizontal: space.md, paddingVertical: space.sm, fontSize: 15, textAlignVertical: 'top',
  },
  sent: { color: colors.success, fontSize: 14 },
  error: { color: colors.danger, fontSize: 13 },
  steps: { gap: space.xs, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
  step: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', minHeight: 28 },
  order: { fontSize: 15, fontWeight: '700', minWidth: 22, lineHeight: 21 },
  done: { color: colors.muted },
  stepStatus: { fontSize: 12, fontWeight: '600', lineHeight: 21 },
  text: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
});
