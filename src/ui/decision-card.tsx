import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/lib/api';
import { base64url, mailedStepUpToken, REDIRECT_URI, stepUpDone } from '@/lib/app-signin';
import { messageOf, whileBusy } from '@/lib/busy';
import { splitChecked } from '@/lib/needs-logic';
import { CATEGORY_LABELS, decisionKind, describeAction, isAsked, runsWhenOf, type NousDecision, type NousDecisionAnswer, type NousDecisionFile } from '@/lib/nous-types';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { paneRoute } from '@/lib/teleport-logic';
import { useRemembered } from '@/lib/ui-state';
import { colors, radius, space } from '@/lib/theme';
import { dateClock } from '@/lib/when';
import { Button, IconButton, text } from '@/ui/kit';
import { Markdown } from '@/ui/markdown';
import { PlanCard } from '@/ui/plan-card';
import { decisionSig, isChannel } from '@/lib/mobile-link';
import { useT } from '@/lib/i18n';
import { decisionMarkdown } from '@/lib/ui-language';

const CATEGORY_COLORS: Record<NousDecision['category'], string> = { RELEASE: colors.accent, DESTRUCTIVE: colors.danger, EXTERNAL: colors.warning, DIRECTION: colors.muted };

export function CategoryTag({ category }: { category: NousDecision['category'] }) {
  const t = useT();
  return <Text style={[styles.tag, { color: CATEGORY_COLORS[category], borderColor: CATEGORY_COLORS[category] }]}>{t(CATEGORY_LABELS[category])}</Text>;
}

/** The dock's decision card; inline (in the conversation) it says "Not now" instead of "Decline"; `withPlan` adds its plan's card. */
export function DecisionCard({ decision, inline = false, withPlan = false, linked, demoStepUp = false }: { decision: NousDecision; inline?: boolean; withPlan?: boolean;
  /** Web preview only (?state=step-up): opens the password row as after an Approve that answered STEP_UP_REQUIRED. */
  demoStepUp?: boolean;
  /** A linked SpaceApp's decision (dock's LinkedNousDecisions): no Always approve or Show everything here; its files stay there. */
  linked?: { id: string; label: string; onAnswered(): void } }) {
  const router = useRouter();
  const { conn, client } = useSession();
  const { act, uiLanguage, agentLanguage, board } = useNous();
  const t = useT();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [everything, setEverything] = useRemembered(`decision-all:${decision.id}`, false);
  const open = isAsked(decision);
  const runsWhen = runsWhenOf(decision);
  // No "Always" from a paired phone (contract §5: SpaceApp refuses an answer with `always` from the channel).
  const kind = open && !isChannel(conn) && !linked ? decisionKind(decision) : null;
  // As on a Needs you card, what Nous checked before asking folds away under the question (dock d045fa4df1); Show everything keeps it in place.
  const [checkedOpen, setCheckedOpen] = useRemembered(`decision-checked:${decision.id}`, false);
  const { own, checked } = splitChecked(decision.body);
  // A linked decision's Approve or answer waiting for the operator's step-up (STEP_UP_REQUIRED, Space 7d72e55c49), as the dock's StepUpConfirm (22b7c3c6c5):
  // Google or a link by mail first, the password only behind a link; the mail button only where the server can mail, the link only with a password.
  const [pending, setPending] = useState<NousDecisionAnswer | null>(demoStepUp ? { answer: 'APPROVE' } : null);
  const [mode, setMode] = useState<'choose' | 'mailed' | 'password'>('choose');
  const [password, setPassword] = useState('');
  const [link, setLink] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [canMail, setCanMail] = useState(true);
  const [hasPassword, setHasPassword] = useState(true);
  useEffect(() => {
    if (!pending || !conn || demoStepUp) return;
    // An older server without the read keeps both offers; the routes themselves still refuse what they cannot do.
    client.passwordStatus(conn).then((status) => { setCanMail(status.canMail !== false); setHasPassword(status.hasPassword !== false); }, () => undefined);
  }, [Boolean(pending), conn, client, demoStepUp]);
  const closeStepUp = () => { setPending(null); setMode('choose'); setPassword(''); setLink(''); };

  const answer = async (input: NousDecisionAnswer) => {
    if (!conn) return;
    setBusy(true);
    let stepUp = false;
    const send = async () => {
      const sig = await decisionSig(conn, decision, input, t);
      if (!linked) return client.answerDecision(conn, decision.id, input, sig);
      try { return await client.answerLinkedDecision(conn, linked.id, decision.id, input, sig); }
      catch (err) { if (err instanceof ApiError && err.code === 'STEP_UP_REQUIRED') stepUp = true; else throw err; }
    };
    if (await act(send, t('Your answer could not be saved.')) && !stepUp) { setNote(''); setEverything(false); }
    setPending(stepUp ? input : null);
    if (!stepUp) linked?.onAnswered();
    setBusy(false);
  };
  const confirm = async () => {
    if (!conn || !pending) return;
    setBusy(true);
    const ok = await act(async () => {
      if (mode !== 'mailed') return client.stepUpPassword(conn, password);
      const token = mailedStepUpToken(link);
      if (!token) throw new Error(t('Paste the whole link from the mail.'));
      return client.stepUpMail(conn, token);
    }, t('That did not work.'));
    setPassword('');
    setBusy(false);
    if (ok) { const input = pending; closeStepUp(); await answer(input); }
  };
  const mail = async () => {
    if (!conn || !pending) return;
    setBusy(true);
    const ok = await act(async () => { setSentTo((await client.stepUpMailRequest(conn)).sentTo ?? ''); }, t('That did not work.'));
    setBusy(false);
    if (ok) { setLink(''); setMode('mailed'); }
  };
  const confirmGoogle = async () => {
    if (!conn || !pending) return;
    setBusy(true);
    const state = base64url(Crypto.getRandomBytes(16));
    const ok = await act(async () => {
      const { url } = await client.stepUpGoogle(conn, state);
      const result = await WebBrowser.openAuthSessionAsync(`${conn.server}${url}`, REDIRECT_URI);
      if (!stepUpDone(result.type === 'success' ? result.url : undefined, state)) throw new Error(t('Google did not confirm it is you. Try again, or type your password.'));
    }, t('That did not work.'));
    setBusy(false);
    if (ok) { const input = pending; closeStepUp(); await answer(input); }
  };
  const typed = note.trim();
  // With an action, Approve runs it; an option button would only answer in words and leave the action unrun (web dock, 2026-10-17).
  const answers = (
    <View style={styles.answers}>
      {decision.refs.paneId ? <View style={styles.full}><Button label={t('Take me there')} icon="arrow-right" onPress={() => { setEverything(false); router.push(paneRoute(decision.refs.paneId!, board?.rooms.flatMap((room) => room.panes).find((pane) => pane.paneId === decision.refs.paneId)?.mode)); }} /></View> : null}
      {(decision.action ? [] : decision.options).map((option) => (
        <View key={option} style={styles.grow}><Button label={t(option)} disabled={busy} onPress={() => void answer({ answer: 'ANSWER', text: option })} /></View>
      ))}
      <View style={styles.grow}><Button label={t('Approve')} icon="check" tone="primary" busy={busy} onPress={() => void answer({ answer: 'APPROVE', ...(typed ? { text: typed } : {}) })} /></View>
      <View style={styles.grow}><Button label={t(inline ? 'Not now' : 'Decline')} icon="x" disabled={busy} onPress={() => void answer({ answer: 'DECLINE' })} /></View>
      {kind ? <View style={styles.full}><Button label={t('Always approve')} disabled={busy} onPress={() => void answer({ answer: 'APPROVE', always: true })} /></View> : null}
      {kind ? <Text style={[text.muted, styles.full]}>{t('Always approve: every time Nous asks to {kind}.', { kind: kind.label })}</Text> : null}
      {pending ? (
        <View style={[styles.stepUp, styles.full]}>
          <Text style={text.body} accessibilityRole="alert">{t('Confirm it is you; then your answer is sent.')}</Text>
          {mode === 'choose' ? <>
            <Button label={t('Confirm with Google')} tone="primary" busy={busy} onPress={() => void confirmGoogle()} />
            {canMail ? <Button label={t('Email me a link')} disabled={busy} onPress={() => void mail()} /> : null}
          </> : mode === 'mailed' ? <>
            <Text style={text.muted}>{sentTo ? t('A link is on its way to {address}. Copy it from the mail within 15 minutes and paste it here.', { address: sentTo })
              : t('A link is on its way to your address. Copy it from the mail within 15 minutes and paste it here.')}</Text>
            <TextInput value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} autoComplete="off" importantForAutofill="no" maxLength={2_000}
              style={styles.input} placeholderTextColor={colors.muted} placeholder={t('Link from the mail')} accessibilityLabel={t('Link from the mail')} onSubmitEditing={() => void confirm()} />
          </> : (
            <TextInput value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" autoFocus
              autoCapitalize="none" autoCorrect={false} maxLength={1_024} style={styles.input} placeholderTextColor={colors.muted} onSubmitEditing={() => void confirm()}
              placeholder={t('Your SpaceApp password')} accessibilityLabel={t('Your SpaceApp password')} />
          )}
          <View style={styles.answerRow}>
            {mode !== 'choose' ? <View style={styles.flex}><Button label={t('Confirm')} tone="primary" busy={busy} disabled={mode === 'mailed' ? !link.trim() : !password} onPress={() => void confirm()} /></View> : null}
            {mode === 'mailed' ? <View style={styles.flex}><Button label={t('Send a new link')} disabled={busy} onPress={() => void mail()} /></View>
              : mode === 'password' ? <View style={styles.flex}><Button label={t('Back')} disabled={busy} onPress={() => { setPassword(''); setMode('choose'); }} /></View> : null}
            <View style={styles.flex}><Button label={t('Cancel')} disabled={busy} onPress={closeStepUp} /></View>
          </View>
          {mode !== 'password' && hasPassword ? (
            <Pressable accessibilityRole="link" disabled={busy} onPress={() => setMode('password')} style={styles.details}>
              <Text style={styles.detailsHead}>{t('Use my password instead')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={[styles.answerRow, styles.full]}>
        <TextInput value={note} onChangeText={setNote} maxLength={2_000} style={styles.input} placeholderTextColor={colors.muted}
          placeholder={t(decision.action ? 'A note for Approve, or answer in your words' : 'Or answer in your words')} accessibilityLabel={t('Your answer')} />
        <IconButton label={t('Send answer')} icon="send" disabled={busy || !typed} onPress={() => void answer({ answer: 'ANSWER', text: typed })} />
      </View>
    </View>
  );

  return (
    <View style={[styles.card, inline && styles.inline, !open && styles.closed]} accessibilityLabel={decision.title}>
      <CategoryTag category={decision.category} />
      {linked ? <Text style={text.muted}>{t('From {label}', { label: linked.label })}</Text> : null}
      <Text style={styles.title}>{decision.title}</Text>
      {/* Space's account and mail facts one item each, in the operator's language (dock 78a190f367). */}
      {own ? <Markdown content={inline && open ? decisionMarkdown(agentLanguage, own.slice(0, 600)) + (own.length > 600 ? '…' : '') : decisionMarkdown(agentLanguage, own)} /> : null}
      {checked ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: checkedOpen }} onPress={() => setCheckedOpen(!checkedOpen)} style={styles.details}>
          <Text style={styles.detailsHead}>{checkedOpen ? '▾' : '▸'} {t('What Nous checked')}</Text>
          {checkedOpen ? <Markdown content={checked.replace(/^\s*•\s*/gm, '- ')} /> : null}
        </Pressable>
      ) : null}
      {withPlan && decision.refs.planId ? <PlanCard id={decision.refs.planId} /> : null}
      {decision.recommendation ? <Text style={text.body}><Text style={styles.bold}>{t('Nous recommends:')}</Text> {decision.recommendation}</Text> : null}
      {decision.action ? <Text style={text.muted}>{t(runsWhen ? 'Then Space runs' : 'On approval Space runs')}: {describeAction(decision.action, t)}</Text> : null}
      {runsWhen ? <Text style={text.muted} accessibilityRole="text">{t('Runs by itself when this clears: {what}', { what: runsWhen })}</Text> : open ? (
        <>
          {linked ? null : <Button label={t('Show everything')} icon="maximize-2" onPress={() => setEverything(true)} />}
          {answers}
          {everything ? <Everything decision={decision} answers={answers} onClose={() => setEverything(false)} /> : null}
        </>
      ) : (
        <>
          <Text style={text.muted}>
            {t(decision.status === 'APPROVED' ? 'Approved' : decision.status === 'DECLINED' ? 'Declined' : decision.status === 'ANSWERED' ? 'Answered' : 'Cancelled')}
            {decision.answeredAt ? ` ${dateClock(decision.answeredAt)}` : ''}
            {decision.status === 'ANSWERED' || (decision.status === 'APPROVED' && decision.answer) ? `: ${decision.answer ?? ''}` : ''}
            {decision.outcome ? ` · ${decision.outcome}` : ''}
          </Text>
          {decision.status !== 'CANCELLED' ? <Feedback decision={decision} /> : null}
        </>
      )}
    </View>
  );
}

/** "Show everything" (operator request 2026-10-21): the whole body, the whole action and every file it sends, then the answers. */
function Everything({ decision, answers, onClose }: { decision: NousDecision; answers: React.ReactNode; onClose(): void }) {
  const { conn, client } = useSession();
  const t = useT();
  const { uiLanguage, agentLanguage } = useNous();
  const named = decision.refs.files ?? [];
  const [files, setFiles] = useState<NousDecisionFile[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!conn || !named.length) return;
    client.decisionFiles(conn, decision.id).then((result) => setFiles(result.files), (err: unknown) => setFailed(messageOf(err, t('The files could not be read.'))));
  }, [conn, client, decision.id, named.length, t]);
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.modalHead}>
          <View style={styles.flex}><CategoryTag category={decision.category} /><Text style={styles.title}>{decision.title}</Text></View>
          <IconButton label={t('Close')} icon="x" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={styles.modalBody}>
          {decision.body ? <Markdown content={decisionMarkdown(agentLanguage, decision.body)} /> : null}
          {decision.recommendation ? <Text style={text.body}><Text style={styles.bold}>{t('Nous recommends:')}</Text> {decision.recommendation}</Text> : null}
          {decision.action ? <><Text style={styles.h}>{t('On approval Space runs')}</Text><Text style={styles.mono} selectable>{describeAction(decision.action, t, Infinity)}</Text></> : null}
          <Text style={styles.h}>{t('What it sends')}</Text>
          {named.length === 0 ? <Text style={text.muted}>{t('Nous named no files with the texts this sends. Ask it in the conversation to attach them before you approve.')}</Text> : null}
          {failed ? <Text style={[text.body, { color: colors.danger }]}>{failed}</Text> : named.length > 0 && files === null ? <ActivityIndicator color={colors.accent} /> : null}
          {files?.map((file) => (
            <View key={file.ref} style={styles.file}>
              <Text style={styles.bold}>{file.ref}{file.truncated ? ` · ${t('the first {count} of {total} characters', { count: file.text?.length.toLocaleString() ?? '', total: file.total?.toLocaleString() ?? '' })}` : ''}</Text>
              {file.text === null ? <Text style={[text.body, { color: colors.danger }]}>{file.error ?? t('The file could not be read.')}</Text> : <Text style={styles.mono} selectable>{file.text}</Text>}
            </View>
          ))}
          {answers}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** The operator tells Nous it could have decided this itself; it counts in Nous's escalation score. */
function Feedback({ decision }: { decision: NousDecision }) {
  const { conn, client } = useSession();
  const [could, setCould] = useState(Boolean(decision.couldHaveDecided));
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setCould(Boolean(decision.couldHaveDecided)), [decision.couldHaveDecided]);
  const toggle = async () => {
    if (!conn) return;
    setFailed(false);
    // Shown at once, saved in the background (nous_msg:acccb43f); a refusal puts it back.
    const next = !could;
    setCould(next);
    const saved = await whileBusy(setBusy, () => client.decisionFeedback(conn, decision.id, next));
    if (saved.ok) setCould(Boolean(saved.value.decision.couldHaveDecided)); else { setCould(!next); setFailed(true); }
  };
  return (
    <View style={styles.feedback}>
      <Button label={could ? `${t('You could have decided this')} ✓` : t('You could have decided this')} disabled={busy} onPress={() => void toggle()} />
      {failed ? <Text style={[text.muted, { color: colors.danger }]}>{t('Your feedback could not be saved.')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.warning, padding: space.lg, gap: space.sm },
  inline: { borderColor: colors.warning, alignSelf: 'stretch' },
  closed: { borderColor: colors.border },
  tag: { alignSelf: 'flex-start', fontSize: 12, fontWeight: '700', borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 2, overflow: 'hidden' },
  title: { color: colors.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  bold: { fontWeight: '700', color: colors.text },
  details: { minHeight: 44, justifyContent: 'center', gap: space.xs },
  detailsHead: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  answers: { gap: space.sm, flexDirection: 'row', flexWrap: 'wrap' },
  grow: { flexGrow: 1, flexBasis: 140 },
  full: { flexBasis: '100%' },
  feedback: { gap: space.sm },
  answerRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepUp: { gap: space.sm, padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.warning },
  input: {
    flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised,
    color: colors.text, paddingHorizontal: space.md, fontSize: 15,
  },
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1, gap: space.xs },
  modalHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, padding: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  modalBody: { padding: space.lg, gap: space.md },
  h: { color: colors.text, fontSize: 15, fontWeight: '700' },
  mono: { fontFamily: Platform.select({ android: 'monospace', default: 'monospace' }), fontSize: 12, lineHeight: 17, color: colors.text },
  file: { gap: space.xs, padding: space.md, borderRadius: radius.sm, backgroundColor: colors.raised },
});
