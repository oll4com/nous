import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { withoutAccountFacts } from '@space/contracts/nous';
import { messageOf, whileBusy } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import type { NousDecision, NousOverview, NousPaneBoardPane, NousPaneTarget, NousPaneWaitsOn } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { engineerCounts, isEngineerLead } from '@/lib/panes-logic';
import { useSession } from '@/lib/session';
import { paneRoute } from '@/lib/teleport-logic';
import { colors, radius, space } from '@/lib/theme';
import { clock } from '@/lib/when';
import { Chips } from '@/ui/chips';
import { useClosePane } from '@/ui/close-pane';
import { DecisionCard } from '@/ui/decision-card';
import { Button, IconButton, text } from '@/ui/kit';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
// One icon per pane type, as the web's modeIcons (features/pane-card/pane-mode-icons.ts).
const MODE_ICONS: Record<string, IconName> = {
  CHAT: 'message-outline', CODE: 'code-tags', BROWSER: 'web', REVIEW: 'compare-horizontal', SWARM: 'cube-outline', DESIGN: 'pen',
  TERMINAL: 'console', YOUTUBE: 'youtube', VNC: 'monitor', HARNESS: 'lan', LIVE: 'microphone', FILES: 'folder-open-outline',
  DATABASES: 'database', DEMOS: 'presentation', T3CODE: 'code-braces-box', JOB_APPLY: 'briefcase-outline', MAIL_COPILOT: 'email-outline',
  MARKETING_COPILOT: 'bullhorn-outline', FREELANCE_COPILOT: 'handshake-outline', APP_STUDIO: 'tablet-cellphone', VIDEO: 'filmstrip', ENGINEER_COPILOT: 'hammer-wrench',
};
export const WAITS_LABELS: Record<NousPaneWaitsOn, string> = { OPERATOR: 'You', DATE: 'Date', PROMOTE: 'Promote', THIRD_PARTY: 'Third party', NOUS: 'Nous', NONE: 'Nothing' };
const STATE_LABELS: Record<string, string> = { working: 'Working', waiting: 'Waiting', done: 'Done', idle: 'Idle', closed: 'Closed' };
const STATE_COLORS: Record<string, string> = { working: colors.success, waiting: colors.warning, done: colors.accent, idle: colors.muted, closed: colors.muted };
const VERDICTS: Record<string, string> = {
  OK_WORKING: 'Working fine', WAITING_OPERATOR: 'Waits for you', WAITING_DATE: 'Waits for a date', NEEDS_ACTION: 'Needs action',
  BLOCKED: 'Blocked', OPERATOR_TEST: 'Your test pane', KEEP_OPEN: 'Kept open',
};
export const needsMe = (pane: NousPaneBoardPane) => pane.summary.needsOperator || pane.summary.waitsOn === 'OPERATOR';

export function PaneIcon({ mode, size = 20 }: { mode: string; size?: number }) {
  return <MaterialCommunityIcons name={MODE_ICONS[mode] ?? 'console'} size={size} color={colors.text} accessibilityElementsHidden importantForAccessibility="no" />;
}

type PaneCheck = NonNullable<NousOverview['panes']>[number];

/** The Engineer lead's line (SpaceApp 44c3ae3b16), read again with each board read; a failed read keeps the last counts. Tapping it opens the lead. */
function EngineerLine({ paneId, refreshKey, onPress }: { paneId: string; refreshKey: unknown; onPress?: () => void }) {
  const t = useT();
  const { conn, client } = useSession();
  const [counts, setCounts] = useState<ReturnType<typeof engineerCounts> | null>(null);
  useEffect(() => {
    if (!conn) return;
    let live = true;
    client.engineerState(conn, paneId).then((state) => { if (live) setCounts(engineerCounts(state.projects)); }, () => undefined);
    return () => { live = false; };
  }, [conn, client, paneId, refreshKey]);
  if (!counts) return null;
  const line = counts.total ? t('Engineer: {running} running · {waiting} waiting · {blocked} blocked', counts) : t('Engineer: no projects yet');
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={onPress ? t('{line}. Open the Engineer lead', { line }) : line} onPress={onPress} style={styles.engineer}>
      <MaterialCommunityIcons name="hammer-wrench" size={16} color={counts.blocked ? colors.warning : colors.accent} accessibilityElementsHidden importantForAccessibility="no" />
      <Text style={[styles.engineerText, counts.blocked > 0 && { color: colors.warning }]}>{line}</Text>
      {onPress ? <MaterialCommunityIcons name="chevron-right" size={18} color={colors.muted} accessibilityElementsHidden importantForAccessibility="no" /> : null}
    </Pressable>
  );
}

/** One pane of the board: its line, what waits for the operator under it, and a reply box. `details` is the pane's own screen. */
export function PaneRow({ pane, roomName, check, decisions, details = false }: {
  pane: NousPaneBoardPane; roomName: string; check: PaneCheck | null; decisions: NousDecision[]; details?: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const { conn, client } = useSession();
  const { refresh, refreshBoard } = useNous();
  const questions = pane.copilotItems.filter((item) => item.kind === 'QUESTION');
  const targets: Array<{ id: string; label: string; target: NousPaneTarget }> = [
    ...(pane.prompt ? [{ id: 'PROMPT', label: t('Prompt'), target: { kind: 'PROMPT' } as NousPaneTarget }] : []),
    ...questions.map((item, index) => ({ id: `Q:${item.id}`, label: questions.length > 1 ? t('Question {n}', { n: index + 1 }) : t('Question'),
      target: { kind: 'COPILOT_QUESTION', copilot: item.copilot, questionId: item.id } as NousPaneTarget })),
    { id: 'NOUS', label: 'Nous', target: { kind: 'NOUS' } },
  ];
  const [targetId, setTargetId] = useState(targets[0]!.id);
  const target = targets.find((entry) => entry.id === targetId) ?? targets[0]!;
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const resultTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (resultTimer.current) clearTimeout(resultTimer.current); }, []);
  const goTo = () => router.push(paneRoute(pane.paneId, pane.mode));
  const closer = useClosePane(pane.paneId);

  const send = async (value: string, chosen: NousPaneTarget) => {
    if (!conn || !value.trim() || busy) return;
    setResult(null);
    const sent = await whileBusy(setBusy, () => client.answerPane(conn, pane.paneId, value.trim(), chosen));
    if (!sent.ok) { setResult({ ok: false, text: messageOf(sent.error, t('Your reply could not be sent.')) }); return; }
    setDraft('');
    setResult({ ok: true, text: sent.value.display });
    if (resultTimer.current) clearTimeout(resultTimer.current);
    resultTimer.current = setTimeout(() => setResult(null), 8_000);
    void refreshBoard().catch(() => undefined);
    void refresh().catch(() => undefined);
  };
  const summary = pane.summary;
  const cards = [...pane.notifications].sort((a, b) => Number(b.card) - Number(a.card));
  const stateColor = STATE_COLORS[pane.state] ?? colors.muted;

  return (
    <View style={[styles.row, needsMe(pane) && styles.needsMe]} accessibilityLabel={t('{pane} in {room}', { pane: pane.name, room: roomName })}>
      <View style={styles.head}>
        <PaneIcon mode={pane.mode} />
        <Text style={styles.name} numberOfLines={2}>{pane.name}</Text>
        <Text style={[styles.state, { color: stateColor, borderColor: stateColor }]}>{STATE_LABELS[pane.state] ? t(STATE_LABELS[pane.state]) : pane.state}</Text>
      </View>
      {pane.model || pane.plan || pane.keptOpenForTask ? (
        <Text style={text.muted}>
          {[pane.model, pane.plan ? `${pane.plan.title} · ${pane.plan.progress}%` : null, pane.keptOpenForTask ? t('Task: {title}', { title: pane.keptOpenForTask.title }) : null].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
      {isEngineerLead(pane) ? <EngineerLine paneId={pane.paneId} refreshKey={pane} onPress={details ? undefined : goTo} /> : null}
      {pane.plan ? <View style={styles.progress}><View style={[styles.progressFill, { width: `${pane.plan.progress}%` }]} /></View> : null}
      <Text style={text.body}>
        <Text style={[styles.waits, summary.waitsOn === 'OPERATOR' && styles.waitsMe]}>{t(WAITS_LABELS[summary.waitsOn])}{summary.until ? ` · ${clock(summary.until)}` : ''}</Text>
        {'  '}{summary.line}
      </Text>
      <Text style={text.muted}>{clock(summary.generatedAt)}{summary.source === 'FALLBACK' ? ' · Space' : ''}</Text>
      {summary.detail ? <Text style={text.muted}>{summary.detail}</Text> : null}
      {details && pane.report ? <Text style={text.muted}>{t('Its last report ({status}, {at}): {summary}', { status: pane.report.status.toLowerCase(), at: clock(pane.report.at), summary: pane.report.summary })}</Text> : null}
      {check ? (
        <Text style={[text.muted, check.overdue && { color: colors.warning }]}>
          {check.checkedAt ? t('Nous checked {at}', { at: clock(check.checkedAt) }) : t('Nous never checked it')}{check.verdict ? ` · ${VERDICTS[check.verdict] ? t(VERDICTS[check.verdict]) : check.verdict}` : ''}{check.note ? `: ${check.note}` : ''}
          {' · '}{check.overdue ? t('Due now') : t('Next {at}', { at: clock(check.nextCheckAt ?? check.dueAt) })}
        </Text>
      ) : null}
      {cards.map((item) => (
        <Pressable key={item.id} accessibilityRole="button" onPress={details ? undefined : goTo} style={[styles.item, item.card && styles.card]}>
          <Text style={styles.itemHead}>{item.card ? t('For you') : item.source.toLowerCase().replace(/_/g, ' ')} · <Text style={text.body}>{item.title}</Text></Text>
          {item.body ? <Text style={text.muted}>{withoutAccountFacts(item.body)}</Text> : null}
        </Pressable>
      ))}
      {pane.copilotItems.map((item) => (
        <View key={`${item.copilot}:${item.id}`} style={styles.item}>
          <Text style={styles.itemHead}>{item.kind === 'QUESTION' ? t('Question') : item.kind.toLowerCase().replace(/_/g, ' ')} · <Text style={text.body}>{item.title}</Text></Text>
          {item.detail ? <Text style={text.muted}>{item.detail}</Text> : null}
          {item.kind === 'QUESTION' ? <Button label={t('Answer')} onPress={() => setTargetId(`Q:${item.id}`)} />
            : details ? null : <Button label={t('Review in the pane')} onPress={goTo} />}
        </View>
      ))}
      {decisions.map((decision) => <DecisionCard key={decision.id} decision={decision} inline />)}
      {pane.prompt ? (
        <View style={styles.prompt} accessibilityLabel={t('{name} asks', { name: pane.name })}>
          <Text style={text.body}>{pane.prompt.question}</Text>
          {pane.prompt.options.map((option) => (
            <Button key={option.key} label={`${option.key}. ${option.label}`} disabled={busy} onPress={() => void send(option.key, { kind: 'PROMPT' })} />
          ))}
        </View>
      ) : null}
      {pane.state === 'closed' ? null : (
        <View style={styles.reply}>
          {targets.length > 1 ? <Chips label={t('Reply to {name} as', { name: pane.name })} value={target.id} onChange={setTargetId} options={targets.map(({ id, label }) => ({ id, label }))} /> : null}
          <View style={styles.replyRow}>
            <TextInput value={draft} onChangeText={setDraft} maxLength={2_000} style={styles.input} placeholderTextColor={colors.muted} accessibilityLabel={t('Reply about {name}', { name: pane.name })}
              placeholder={t(target.target.kind === 'PROMPT' ? 'Answer the prompt' : target.target.kind === 'COPILOT_QUESTION' ? 'Answer the question' : 'Tell Nous what to do here')} />
            <IconButton label={t('Send reply')} icon="send" busy={busy} disabled={!draft.trim() || busy} onPress={() => void send(draft, target.target)} />
          </View>
        </View>
      )}
      {result ? <Text accessibilityRole={result.ok ? undefined : 'alert'} style={[text.muted, { color: result.ok ? colors.success : colors.danger }]}>{result.text}</Text> : null}
      {details ? null : (
        <View style={styles.actions}>
          <Button label={t('Go to pane')} icon="chevron-right" onPress={goTo} />
          <Button label={t('Close pane')} icon="x-square" tone="danger" busy={closer.closing} onPress={() => void closer.close()} />
        </View>
      )}
      {closer.error ? <Text accessibilityRole="alert" style={[text.muted, { color: colors.danger }]}>{closer.error}</Text> : null}
      {closer.dialog}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  row: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  needsMe: { borderColor: colors.warning },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '700' },
  state: { fontSize: 12, fontWeight: '700', borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2 },
  engineer: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 44, paddingHorizontal: space.sm, borderRadius: radius.sm, backgroundColor: colors.raised },
  engineerText: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '600' },
  progress: { height: 4, borderRadius: 2, backgroundColor: colors.soft, overflow: 'hidden' },
  progressFill: { height: 4, backgroundColor: colors.accent },
  waits: { fontWeight: '700', color: colors.accent },
  waitsMe: { color: colors.warning },
  item: { gap: space.xs, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.raised },
  card: { borderWidth: 1, borderColor: colors.warning },
  itemHead: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  prompt: { gap: space.sm, padding: space.sm, borderRadius: radius.sm, backgroundColor: colors.raised },
  reply: { gap: space.xs },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: {
    flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised,
    color: colors.text, paddingHorizontal: space.md, fontSize: 15,
  },
});
