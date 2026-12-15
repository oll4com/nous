import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { planShownStatus } from '@space/contracts/plan-map';
import { statusText } from '@/lib/nous-types';
import { caps, useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { useRemembered } from '@/lib/ui-state';
import { colors, space } from '@/lib/theme';
import { Appointments } from '@/ui/appointments';
import { Card, text } from '@/ui/kit';
import { LiveStats } from '@/ui/live-stats';
import { Markdown } from '@/ui/markdown';
import { Progress } from '@/ui/plan-card';
import { PLAN_TONE, PlanChip, planCardStyle, usePlanReports, usePlanState } from '@/ui/plan-state';
import { planSections } from '@/lib/plan-logic';
import { installedVersionName } from '@/lib/release-check';
import { SignedOut } from '@/ui/signed-out';

const signed = (value: number) => `${value >= 0 ? '+' : ''}${value}`;

/** The dock's Overview: Live stats (open by default), open plans, what needs your hands and the plan map; Nous's score as well. */
export default function OverviewScreen() {
  const t = useT();
  const { conn } = useSession();
  const { overview, progress, completion } = useNous();
  const stateOf = usePlanState();
  const reportOf = usePlanReports();
  const [live, setLive] = useRemembered('overview.live', true);
  if (!conn) return <SignedOut />;
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Operator 31/10 15:57: the installed version where he looks first. */}
        <Text style={styles.version} accessibilityRole="header">Nous {installedVersionName()}</Text>
        {!overview ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading the overview')} /> : (
          <>
            {/* The dock's fullscreen view keeps Appointments above Live. */}
            <Appointments />
            <Card>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: live }} onPress={() => setLive(!live)} style={styles.summary}>
                <Text style={styles.chevron}>{live ? '▾' : '▸'}</Text>
                <Text accessibilityRole="header" style={styles.h}>{t('Live stats')}</Text>
              </Pressable>
              {live ? <LiveStats overview={overview} completion={completion} /> : null}
            </Card>
            {progress ? (
              <Card title={t('How Nous is doing')}>
                <Text style={text.body}>{t('Score {score} against {baseline} on {date}: {percent}% ({points} points), {turns} turns.', {
                  score: progress.overall, baseline: progress.baselineOverall, date: progress.baselineDate, percent: signed(progress.changePercent),
                  points: signed(progress.changePoints), turns: progress.window.turns })}</Text>
                {progress.enoughData ? null : <Text style={text.muted}>{t('Not enough turns yet for a fair score.')}</Text>}
              </Card>
            ) : null}
            <Card title={t('Open plans')}>
              {overview.plans.length === 0 ? <Text style={text.muted}>{t('No open plans.')}</Text> : null}
              {(() => {
                // Running plans first, then those waiting on him, then the rest (as on the Plans tab).
                const sections = planSections(overview.plans, reportOf, Date.now());
                return ([['Running now', sections.running, PLAN_TONE.running.color], ['Waits on you', sections.you, PLAN_TONE.you.color],
                  ['Everything else', sections.rest, colors.muted]] as const).filter(([, list]) => list.length).map(([title, list, color]) => (
                  <View key={title} style={styles.group}>
                    <Text accessibilityRole="header" style={[styles.groupTitle, { color }]}>{caps(t(title))} · {list.length}</Text>
                    {list.map((plan) => {
                const { tone, label } = stateOf(plan);
                return (
                <View key={plan.id} style={[styles.plan, planCardStyle(tone)]}>
                  <View style={styles.planHead}><Text style={[text.body, styles.flex]}>{plan.title}</Text><Text style={text.body}>{plan.progress}%</Text></View>
                  <PlanChip tone={tone} label={t(label)} />
                  <Progress percent={plan.progress} label={t('{title} progress', { title: plan.title })} color={PLAN_TONE[tone].color} />
                  <Text style={text.muted}>{t(statusText(planShownStatus(plan).status))} · {plan.pane || t('no pane yet')}{plan.room ? ` ${t('in {room}', { room: plan.room })}` : ''}{plan.nextStep ? ` · ${t('next: {step}', { step: plan.nextStep })}` : ''}</Text>
                </View>
              ); })}
                  </View>
                ));
              })()}
            </Card>
            <Card title={t('Needs your hands')}>
              {overview.needsHands.length === 0 ? <Text style={text.muted}>{t('Nothing: no sign-in, CAPTCHA or handoff waits for you.')}</Text>
                : overview.needsHands.map((item) => <Text key={item.id} style={text.body}>{item.title}{item.room ? ` · ${item.room}` : ''}</Text>)}
            </Card>
            <Card title={t('Plan map')}>
              {overview.planMap ? <Markdown content={overview.planMap} /> : <Text style={text.muted}>{t('Nous writes here which plans depend on or collide with which.')}</Text>}
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.lg },
  flex: { flex: 1 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  chevron: { color: colors.muted, width: 14 },
  h: { color: colors.text, fontSize: 17, fontWeight: '700' },
  plan: { gap: space.xs, padding: space.sm, borderRadius: 8 },
  group: { gap: space.sm },
  groupTitle: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  version: { color: colors.text, fontSize: 20, fontWeight: '700' },
  planHead: { flexDirection: 'row', gap: space.sm },
});
