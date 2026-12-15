import Feather from '@expo/vector-icons/Feather';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { messageOf, whileBusy } from '@/lib/busy';
import { labelIds } from '@/lib/needs-ids';
import { answeredMail, askedAt, cardAnswers, cardReply, mailQuoteSplit, cardChoices, cardParts, choiceCaption, completedInput, dueToday, needsYouLayout, pickInput, sinceReport, soonestDue } from '@/lib/needs-logic';
import { NOTIFICATION_SOURCE_LABELS, needsYouAsk, type NotificationAnswerInput, type NotificationSource, type NousPaneBoardPane, type NousPlanRow, type SpaceNotification } from '@/lib/nous-types';
import { withoutAccountFacts } from '@space/contracts/nous';
import { needsYouGroup, needsYouPlace } from '@space/contracts/needs-you-place';
import { nousProgramGmailUrl } from '@space/contracts/nous-programs';
import { NEEDS_YOU_DONE_ANSWERS, NEEDS_YOU_GO_NOW, needsYouAnswerKind, needsYouCompletedAnswer, needsYouHasPlace, needsYouTranslation } from '@space/contracts/notifications';
import type { MailThread } from '@space/contracts/mail-copilot';
import type { InboxAskLive } from '@space/contracts/inbox';
import { useNous } from '@/lib/nous-store';
import { changes } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import { useRemembered } from '@/lib/ui-state';
import { colors, kindColors, radius, space } from '@/lib/theme';
import { clock, dateClock } from '@/lib/when';
import { NeedsYouChoices } from '@/ui/artifact-preview';
import { Button, IconButton, text, type IconName } from '@/ui/kit';
import { NotSaved } from '@/ui/not-saved';
import { Sensitive, useMasked } from '@/ui/sensitive';
import { askSig, isChannel } from '@/lib/mobile-link';
import { uiServerText, type UiLanguage } from '@/lib/ui-language';
import { caps, uiText, useT, type Translate } from '@/lib/i18n';
import { useOpenLink } from '@/ui/open-link';
import { useConfirm } from '@/ui/confirm';

import { BROWSER_MODES, paneRoute } from '@/lib/teleport-logic';

// lineLanguage: an older SpaceApp's board may have no settings; then the report's own words show.

// The server's "X needs you (pane)" titles in the chosen language; any other title goes through the table as written.
const cardTitle = (t: Translate, title: string) => {
  const match = /^(.+) needs you(?: \((.+)\))?$/.exec(title);
  return !match ? t(title) : match[2] ? t('{who} needs you ({where})', { who: match[1], where: match[2] }) : t('{who} needs you', { who: match[1] });
};
// A link as host and path, short enough for a phone row.
const linkLabel = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

// shortcut: report.planId (SpaceApp 033f903614) is added here until the vendored contracts come from a stable that has it; drop it on the next sync
export type BoardPane = Omit<NousPaneBoardPane, 'report'> & { report: (NonNullable<NousPaneBoardPane['report']> & { planId?: string | null }) | null; roomName: string; lineLanguage: UiLanguage | undefined };
/** The pane board's panes by id, with their room's name: where a card is (its place, its "room · pane"). */
export function useBoardPanes(): Map<string, BoardPane> {
  const { board } = useNous();
  return useMemo(() => new Map((board?.rooms ?? []).flatMap((room) => room.panes.map((pane) => [pane.paneId, { ...pane, roomName: room.name, lineLanguage: board?.settings?.language }] as const))), [board]);
}

/** The old Needs you tab: its links (a push, a saved tab) open the «Εισερχόμενα». */
export default function NeedsYouRedirect() {
  return <Redirect href="/inbox" />;
}

/** A card's source as the dock names it (uiSourceLabel, 9a03b1846b): the copilots carry their own Greek; the rest come from the table. */
const SOURCE_EL: Partial<Record<NotificationSource, string>> = {
  MAIL_COPILOT: 'Βοηθός αλληλογραφίας', JOB_COPILOT: 'Βοηθός αναζήτησης εργασίας', MARKETING_COPILOT: 'Βοηθός μάρκετινγκ',
  FREELANCE_COPILOT: 'Βοηθός freelance', APP_STUDIO: 'Στούντιο εφαρμογών', SECURITY_COPILOT: 'Βοηθός ασφάλειας',
  MONITORING_COPILOT: 'Βοηθός παρακολούθησης', ROOM_AGENT: 'Πράκτορας δωματίου', COUNCIL: 'Συμβούλιο',
};
export const cardSource = (language: UiLanguage, source: NotificationSource) => (language === 'el' ? SOURCE_EL[source] : undefined) ?? uiText(language, NOTIFICATION_SOURCE_LABELS[source]);

/** What a card is about, only from what the record names (dock 74c8f0018f): the mail its target names (read once it is open), the page, the site. */
function useAbout(item: SpaceNotification, enabled: boolean): { mail: MailThread | null; page: string | null; site: string | null; gmail: string | null } {
  const { conn, client } = useSession();
  const thread = /^thread:([^:]+):(.+)$/.exec(item.link?.target ?? '');
  const [mail, setMail] = useState<MailThread | null>(null);
  const account = thread?.[1];
  const threadId = thread?.[2];
  useEffect(() => {
    if (!enabled || !conn || !account || !threadId) return;
    let live = true;
    // A paired phone may not read the mailbox (not a channel route): the card then goes without the mail line.
    void client.mailThread(conn, item.paneId ?? null, account, threadId).then((result) => { if (live) setMail(result.thread); }, () => undefined);
    return () => { live = false; };
  }, [enabled, conn, item.paneId, account, threadId]);
  const page = /^url:(https?:\/\/\S+)$/.exec(item.link?.target ?? '')?.[1] ?? null;
  return { mail, page, site: typeof item.payload.site === 'string' ? item.payload.site : null, gmail: account && threadId ? nousProgramGmailUrl({ gmailAccount: account, threadId }) : null };
}

type Kind = 'off' | 'ask' | 'review' | 'pane';
const KIND_OF = { OFF_SPACE: 'off', QUESTIONS: 'ask', APPROVALS: 'review', PANE: 'pane' } as const;
const KIND_LABEL: Record<Kind, string> = { off: 'Off Space', ask: 'Question', review: 'Approval', pane: 'In a pane' };
const STEPS_SHOWN = 5;
const [DONE_OK, PROBLEM] = NEEDS_YOU_DONE_ANSWERS;

/**
 * One Needs you card everywhere (dock NeedsYouCard.tsx, the simple card SpaceApp 606715dd2a + b4f3134d85): closed it is a title, one line (kind ·
 * due · source · where · when), ONE answer, "{count} more answers" and Details; open it says what it needs, its facts, its answers numbered and
 * the words field, and folds the rest under More. A hands card leads with Go (or what its live state offers) and «I already did it»; Completed,
 * Always, Open and Go to pane wait in the ⋯ menu, which ends with Close without answering. Nothing here moves the screen by itself (operator
 * 3/11 19:25 BKK). `here`: on the pane it asks from, so its way there is gone. `peek`: the small window (its corner is Later). `live`: the hands
 * ask's state the Inbox read; `onDismiss`: the Inbox Θέμα's own close (its DISMISS confirms); `onHistory`: the Θέμα's history.
 */
export function NeedsYouCard({ item, pane, unblocks = [], here = false, peek = false, live, open: openProp, onOpenChange, onLater, onAnswering, onAnswered, onDismiss, onHistory }: {
  item: SpaceNotification; pane: BoardPane | undefined; unblocks?: NousPlanRow[]; here?: boolean; peek?: boolean; live?: InboxAskLive;
  open?: boolean; onOpenChange?(open: boolean): void; onLater?(): void; onAnswering?(answering: boolean): void; onAnswered?(): void; onDismiss?(): Promise<boolean>; onHistory?(): void;
}) {
  const router = useRouter();
  const { conn, client } = useSession();
  // Labels and buttons are the interface language; the card's own words are the agents' language (dock 59b426bc1e).
  const { refreshBoard, queueWrite, uiLanguage, agentLanguage } = useNous();
  const t = useT();
  const panes = useBoardPanes();
  const { confirm, dialog } = useConfirm();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (next: boolean) => (onOpenChange ? onOpenChange(next) : setOwnOpen(next));
  const ask = needsYouAsk(item);
  const about = useAbout(item, open);
  const link = useOpenLink();
  const masked = useMasked();
  const [answer, setAnswer] = useState('');
  const [allSteps, setAllSteps] = useState(false);
  const [wholeMail, setWholeMail] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkedOpen, setCheckedOpen] = useRemembered(`needs-checked:${item.id}`, false);
  const [original, setOriginal] = useState(false);
  // The card in the operator's language (operator 1/11 23:09 BKK): the server translates what agents and copilots wrote in English into
  // payload.translated, also for cards raised before the language was chosen (when Needs you is read); the original is one tap away.
  // Account facts (sign-ins, Google accounts, Vault logins) are Nous's, never the card's (dock 71805a8c56), also on cards stored before: the
  // translation then no longer matches and the clean original shows until SpaceApp translates it again. Signatures hash the server's own body.
  const body = withoutAccountFacts(item.body);
  const translation = needsYouTranslation({ ...item, body }, agentLanguage === 'el' ? 'el' : 'en'); // SpaceApp translates cards to Greek only
  const shown = translation && !original ? translation : null;
  // Space's ids read as what they name (dock 70c07280e6, «flq:…» → «ερώτηση freelance»), a pane on the board by its name (606715dd2a).
  const named = (text: string) => labelIds(text, agentLanguage, panes);
  // Said once, as the dock: question, why, what it unblocks and by when, links, steps; what Nous checked folds away.
  const parts = cardParts({ body: named(shown?.body ?? body), question: named(shown?.question ?? ask.question) }, { body, question: ask.question, options: ask.options });
  const heading = shown || parts.leads ? parts.heading : named(uiText(agentLanguage, ask.question));
  const optionLabel = (option: string) => shown?.options[(ask.options ?? []).indexOf(option)] || uiText(agentLanguage, option);
  const due = soonestDue(unblocks);
  // "• Step 2: …" reads as "2. …", as the dock's numbered list.
  const steps = parts.steps ? parts.steps.split('\n').map((line) => line.replace(/^\s*(?:•\s*)?(?:Step|Βήμα)\s+(\d+)\s*[:.)]\s*/i, '$1. ')) : [];
  const fact = (label: string, value: ReactNode) => (
    <View style={styles.fact}><Text style={styles.factLabel}>{caps(t(label))}</Text><Sensitive>{value}</Sensitive></View>
  );
  const place = needsYouPlace(item, pane?.mode);
  const group = needsYouGroup(item, pane?.mode);
  const kind = KIND_OF[group];
  // A review or rule takes Approve or Decline; words go with them as a note.
  const decision = ask.answer.kind === 'COPILOT_DECISION';
  const typed = ask.answerKind === 'text';
  // Go now is the pane's Go button, never one of the answers. Off Space with the default hands options (or none): "Done, all good" and
  // the words field for a problem (operator 3/11 19:30 BKK).
  const options = (ask.options ?? []).filter((option) => option !== NEEDS_YOU_GO_NOW);
  const offDefault = place === 'OFF_SPACE' && (!(ask.options ?? []).length || (ask.options ?? []).includes(NEEDS_YOU_GO_NOW));
  const answers: string[] = offDefault ? [...NEEDS_YOU_DONE_ANSWERS] : options;
  const recommended = offDefault ? DONE_OK : ask.recommended && ask.recommended !== NEEDS_YOU_GO_NOW ? ask.recommended : null;
  // S7: the recommended answer leads with its badge; off Space the hands answers keep their order.
  const starred = (option: string) => option === ask.recommended && !offDefault && place !== 'OFF_SPACE';
  // S4 (dock R23-3): the files the card names are tiles above its answers; a tile answers the option that names it, so that option leaves the list.
  const choices = cardChoices(ask.options ?? [], ask.code ? [] : answers, optionLabel, `${ask.question}\n${body}`);
  const tiled = new Set(choices.map((choice) => choice.option).filter((option): option is string => Boolean(option)));
  const target = item.link?.target ?? '';
  // A signature request (stable 41810db18e, link target sign:<id>) is signed here on the phone, never "Done, all good" (operator 4/11 21:25 BKK).
  const signId = /^sign:(.+)$/.exec(target)?.[1];
  // Completed is the card's own close (6b263a10fe): "Done, all good", or a Mail Copilot flag's «I handled it»; none on a code, review or typed value.
  const completedAnswer = signId ? null : needsYouCompletedAnswer(item);
  const shape = cardAnswers({ place, code: Boolean(ask.code), typed, decision, answers, tiled, starred, completed: Boolean(completedAnswer) });
  const { hands } = shape;
  const problemWords = answers.includes(PROBLEM);
  const send = async (input: NotificationAnswerInput) => {
    if (!conn) return;
    setError(null);
    const done = await whileBusy(setBusy, async () => client.answerNotification(conn, item.id, input, await askSig(conn, item, input, optionLabel)));
    if (!done.ok) { setError(messageOf(done.error, t('Your answer could not be sent.'))); return; }
    setSent(done.value.display);
    setAnswer('');
    onAnswered?.();
    void refreshBoard().catch(() => undefined);
  };
  // An answer the ask lists goes as its option; Space's off-Space words on a card that does not list them go as his words.
  const pick = (option: string, words?: string) => send(pickInput(ask.options ?? [], option, words));
  const choose = (option: string) => void pick(option, answer.trim() || undefined);
  // A typed note goes with Completed (6b263a10fe).
  const pickCompleted = () => void send(completedInput(completedAnswer, ask.options ?? [], answer));
  // Teleport (operator 13/11 nous_msg:6d87d2a6): a card whose place is a browser pane or one of its pages opens that page here, live, to touch.
  const teleports = Boolean(item.paneId && (BROWSER_MODES.has(pane?.mode ?? '') || item.payload.browserPage || /^(?:url|tab):/.test(target)));
  // R27-2 (dock 5cd8e02316): going to a card that offers Go now is that answer, sent once, only on his tap. A card whose page is gone (c0af802bc6:
  // the place route resolves it) opens its own pane instead, and Go now is not sent.
  const goToPane = async () => {
    if (!item.paneId) return;
    const found = teleports && conn ? await client.needsYouPlace(conn, item.id).catch(() => null) : null;
    const gone = Boolean(found?.page && !found.place);
    if (conn && !gone && ask.options?.includes(NEEDS_YOU_GO_NOW) && (item.payload.answer as { text?: unknown } | undefined)?.text !== NEEDS_YOU_GO_NOW) {
      const input = { option: NEEDS_YOU_GO_NOW };
      void askSig(conn, item, input, optionLabel).then((sig) => client.answerNotification(conn, item.id, input, sig)).catch(() => undefined);
    }
    router.push(gone ? paneRoute(item.paneId, pane?.mode) : `/${teleports ? 'teleport' : 'pane'}/${encodeURIComponent(item.paneId)}?card=${encodeURIComponent(item.id)}`);
  };
  // Close without answering (606715dd2a): in the Inbox its Θέμα's DISMISS; elsewhere Got it through the outbox (a phone has no unified-inbox
  // act scope). It leaves at once and the Got it waits in the outbox (nous_msg:b6803eac); a refusal brings it back with Not saved.
  const close = async () => {
    setMenu(false);
    if (onDismiss) { if (await onDismiss()) setSent(t('Closed without answering')); return; }
    if (!conn || !(await confirm({ title: t('Close without answering?'), message: t('What it asks is cancelled without an answer.'), confirmLabel: t('Close without answering') }))) return;
    queueWrite(changes.ack(item.id));
    setSent(t('Closed without answering'));
  };
  // §8.1: a question about a mail or a page links it from the menu; any other card answered here keeps its pane a tap away there.
  // S2: a card from a pane on the board names it ("Open Claude 2"); its name is his words, so Hide sensitive data covers it.
  const opens = place !== 'HERE' || here ? null : /^thread:/.test(target) ? t('Open the mail') : /^(?:url|tab):/.test(target) ? t('Open the page')
    : pane?.name && item.paneId ? t('Open {name}', { name: masked ? '••••' : pane.name })
    : needsYouHasPlace(item, pane?.mode) && item.paneId ? t('Go to pane') : null;
  const openIt = () => {
    const url = /^thread:/.test(target) ? about.gmail : about.page;
    // A page in a Space browser opens there (its sign-ins and state), teleported; Space's place picks the browser pane and tab.
    if (teleports && item.paneId && !/^thread:/.test(target)) router.push(`/teleport/${encodeURIComponent(item.paneId)}?card=${encodeURIComponent(item.id)}`);
    else if (url) void link.open(url);
    else if (item.paneId) router.push(`/pane/${encodeURIComponent(item.paneId)}`);
  };
  // R13-6 (dock 25dc80eb92): an answer that failed keeps the card waiting and says why.
  const failed = (item.payload.answerError as { text?: unknown } | undefined)?.text;
  const lastFailure = typeof failed === 'string' ? failed : null;
  // Operator 5/12 nous_msg:0b844c99: a Mail review shows the mail its reply answers and the whole reply Approve sends (payload.review).
  const reply = cardReply(item.payload);
  const last = about.mail ? (decision ? answeredMail(about.mail, reply?.inReplyTo) : undefined) ?? about.mail.messages.at(-1) : undefined;
  // "Always answer like this" (dock 83419e9bb1); SpaceApp refuses standing answers from a paired phone (dd95b55600), so it shows only on the sign-in.
  const always = Boolean(!offDefault && ask.recommended && needsYouAnswerKind(item)) && !isChannel(conn);
  const where = [pane?.roomName, pane?.name].filter(Boolean).join(' · ');
  const movedOn = sinceReport(item, pane?.report);
  // The pane's report is its own words (English); the pane board's line written since says it in the board's language (dock 70c07280e6).
  const since = movedOn && pane?.summary.source === 'MODEL' && pane.summary.generatedAt >= movedOn.at && pane.lineLanguage === agentLanguage ? pane.summary.line : movedOn?.summary ?? '';
  const icon: IconName = kind === 'off' ? 'smartphone' : kind === 'review' ? 'check-square' : kind === 'pane' ? 'mouse-pointer'
    : ask.code ? 'key' : /^thread:/.test(target) ? 'mail' : 'help-circle';
  const codeField = (
    <View style={styles.answerRow}>
      <Sensitive style={styles.flex}><TextInput value={answer} onChangeText={setAnswer} maxLength={2_000} style={styles.input} placeholderTextColor={colors.muted}
        accessibilityLabel={t('One-time code')} textContentType="oneTimeCode" autoComplete="sms-otp" inputMode="numeric" onFocus={() => onAnswering?.(true)} onBlur={() => onAnswering?.(Boolean(answer.trim()))}
        placeholder={t('Type the code')} /></Sensitive>
      <IconButton label={t('Send')} icon="send" tone="primary" disabled={busy || !answer.trim()} busy={busy} onPress={() => void send({ text: answer.trim() })} />
    </View>
  );
  // The words field on every card but a code: a note with a decision, the value a typed ask wants, a problem on a hands or off-Space card.
  const problem = problemWords || hands;
  const wordsField = (
    <View style={styles.answerRow}>
      <Sensitive style={styles.flex}><TextInput value={answer} onChangeText={setAnswer} maxLength={2_000} multiline={problem} style={[styles.input, problem && styles.multi]}
        placeholderTextColor={colors.muted} accessibilityLabel={problem ? t('What went wrong?') : t('Your answer')} onFocus={() => onAnswering?.(true)} onBlur={() => onAnswering?.(Boolean(answer.trim()))}
        placeholder={decision ? t('Note (optional)') : typed ? t('Type your answer') : hands ? t('Problem? write it to the agent') : problemWords ? t('Is there a problem? write it')
          : answers.length ? t('Or answer in your words') : t('Your answer')} /></Sensitive>
      {decision ? null : <IconButton label={t('Send')} icon="send" tone={typed ? 'primary' : 'default'} disabled={busy || !answer.trim()} busy={busy}
        onPress={() => void (problemWords ? pick(PROBLEM, answer.trim()) : send({ text: answer.trim() }))} />}
    </View>
  );
  // The answers, numbered (606715dd2a): a hands card's Go, or what its live state offers, then «I already did it»; then the card's own answers.
  type Answer = { key: string; label: string; icon?: IconName; badge?: boolean; primary?: boolean; run(): void };
  const goWord = /^(?:url|tab):/.test(target) ? t('Go to the page') : t('Go to pane');
  const go = () => void goToPane();
  const first: Answer | null = !hands ? null
    : live?.state === 'EXPIRED' ? { key: 'again', label: t('Go and ask for it again'), icon: 'arrow-up-right', primary: true, run: () => void send({ text: 'I am here now: offer the browser handoff again.' }).then(go) }
    : live?.state === 'PAGE_GONE' ? (about.page ? { key: 'reopen', label: t('Open it again'), icon: 'arrow-up-right', primary: true, run: go }
      : { key: 'tell', label: t('Tell the agent'), primary: true, run: () => void send({ text: 'The page is no longer open: open it again and tell me when it is ready.' }) })
    : live?.state === 'PANE_CLOSED' ? { key: 'close', label: t('Close without answering'), run: () => void close() }
    : live?.state === 'MOVED_ON' ? { key: 'close', label: t('It no longer needs me'), run: () => void close() }
    : here || !item.paneId ? null : { key: 'go', label: goWord, icon: 'arrow-up-right', badge: ask.recommended === NEEDS_YOU_GO_NOW, primary: true, run: go };
  const numbered: Answer[] = [
    ...(first ? [first] : []),
    ...(shape.alreadyDid ? [{ key: 'did', label: t('I already did it'), icon: 'check' as const, run: pickCompleted }] : []),
    ...shape.numbered.map((option) => ({ key: `option:${option}`, label: optionLabel(option), badge: starred(option), primary: option === recommended,
      icon: option === DONE_OK ? 'check' as const : undefined, run: () => choose(option) })),
  ];
  const answerButton = (entry: Answer, label: string, primary = entry.primary) => (
    <Sensitive key={entry.key}><Button label={label} icon={entry.icon} tone={primary ? 'primary' : 'default'} disabled={busy} onPress={entry.run} /></Sensitive>
  );
  // The closed card's one answer: a code or typed field, a decision's review, the recommended tile, else the first numbered answer.
  const tileLead = !hands && recommended && tiled.has(recommended) && answers.includes(recommended) ? recommended : null;
  const lead: Answer | undefined = tileLead ? { key: 'tile', label: choiceCaption(optionLabel(tileLead)) || optionLabel(tileLead), run: () => choose(tileLead) } : numbered[0];
  const moreAnswers = numbered.length + (tileLead ? choices.filter((choice) => choice.option).length : 0) - 1;
  const sign = signId ? <Button label={t('Open to sign')} icon="edit-3" tone="primary" onPress={() => router.push(`/signature?request=${encodeURIComponent(signId)}`)} /> : null;
  const closedField = sign ?? (ask.code ? codeField : typed ? wordsField : null);
  const primary = closedField ?? (decision ? <Button label={t('Review and approve')} tone="primary" onPress={() => setOpen(true)} />
    : lead ? answerButton(lead, lead.label, true) : <Button label={t('Answer')} tone="primary" onPress={() => setOpen(true)} />);
  // The ⋯ menu (606715dd2a): what is not an answer, Close without answering last.
  const menuItems = [
    shape.menuCompleted ? { label: t('Completed'), icon: 'check' as const, run: pickCompleted } : null,
    always ? { label: t('Always answer like this'), icon: 'repeat' as const, run: () => void send({ option: ask.recommended!, always: true }) } : null,
    opens ? { label: opens, icon: 'arrow-up-right' as const, run: openIt } : null,
    place === 'PANE' && !hands && !here && item.paneId && live?.state !== 'PANE_CLOSED' ? { label: goWord, icon: 'arrow-up-right' as const, run: go } : null,
  ].filter((entry) => entry !== null);
  // The hands ask's state now (the Inbox's read), said once under the title.
  const liveLine = !live || sent ? null : live.state === 'READY' && live.until ? t('The page is open and waits for you until {time}.', { time: clock(live.until) })
    : live.state === 'EXPIRED' && live.at ? t('The handoff ran out at {time}.', { time: clock(live.at) })
    : live.state === 'MOVED_ON' ? `${t('The agent moved on:')} ${named(live.line)}` : t(live.line);
  const links = parts.links.filter((url) => url !== about.page);
  const folded = Boolean(translation || steps.length || about.mail || reply || links.length || movedOn || parts.checked || shape.others.length || onHistory);
  const quiet = (label: string, onPress: () => void, extra?: { icon?: IconName; title?: string; expanded?: boolean }) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={extra?.title ?? label} accessibilityState={extra?.expanded === undefined ? undefined : { expanded: extra.expanded }}
      onPress={onPress} hitSlop={4} style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}>
      <Text style={styles.quietText}>{label}{extra?.icon ? ' ' : ''}</Text>{extra?.icon ? <Feather name={extra.icon} size={14} color={colors.accent} /> : null}
    </Pressable>
  );
  /** One mail: its header lines, its own words, and its quoted history under Show more. */
  const mailText = (key: string, head: string[], body: string) => {
    const own = mailQuoteSplit(body);
    const whole = Boolean(wholeMail[key]);
    return (
      <View>
        <Text style={text.muted} selectable>{head.filter(Boolean).join('\n')}</Text>
        {body ? <Text style={[text.body, styles.mailBody]} selectable>{whole ? body : own.text}</Text> : null}
        {own.quoted ? quiet(t(whole ? 'Show less' : 'Show more'), () => setWholeMail({ ...wholeMail, [key]: !whole }), { expanded: whole }) : null}
      </View>
    );
  };
  const menuItem = (label: string, itemIcon: IconName, run: () => void, danger = false) => (
    <Pressable key={label} accessibilityRole="menuitem" accessibilityLabel={label} disabled={busy} onPress={() => { setMenu(false); run(); }}
      style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}>
      <Feather name={itemIcon} size={16} color={danger ? colors.danger : colors.text} />
      <Text style={[styles.menuText, danger && styles.danger]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[styles.card, peek && styles.peek, open && styles.cardOpen]} testID={`needs-you-layout-${needsYouLayout(group, item.source, ask.options ?? [])}`} accessibilityLabel={shown?.title ?? cardTitle(t, item.title)}>
      <View style={styles.head}>
        <View style={[styles.tile, { borderColor: kindColors[kind] }]}><Feather name={icon} size={18} color={kindColors[kind]} /></View>
        <View style={styles.flex}>
          <Sensitive><Text accessibilityRole="header" style={styles.question} numberOfLines={open ? undefined : 2}>{heading}</Text></Sensitive>
          {/* One line that wraps as text; the room and pane are his words, so Hide sensitive data covers them. */}
          <Text style={styles.meta}>
            <Text style={{ color: kindColors[kind] }}>{t(KIND_LABEL[kind])}</Text>
            {due ? <Text style={(dueToday(due) || due.overdue) && styles.dueToday}> · {due.overdue ? t('Overdue') : dueToday(due) ? t('Due today {time}', { time: clock(due.dueAt!) }) : t('Due {when}', { when: dateClock(due.dueAt!) })}</Text> : null}
            {` · ${cardSource(uiLanguage, item.source)}`}{where ? ` · ${masked ? '••••' : where}` : ''}{` · ${clock(askedAt(item))}`}
          </Text>
        </View>
        {open && !sent ? <IconButton label={t('More actions')} icon="more-horizontal" onPress={() => setMenu(!menu)} /> : null}
        {peek ? <IconButton label={t('Later')} icon="x" onPress={() => onLater?.()} />
          : <IconButton label={t(open ? 'Less' : 'Details')} icon={open ? 'chevron-up' : 'chevron-down'} onPress={() => setOpen(!open)} />}
      </View>
      {/* Inline under the head and never wider than the card, so a narrow phone keeps it on screen. */}
      {menu && open && !sent ? (
        <View accessibilityRole="menu" accessibilityLabel={t('More actions')} style={styles.menu}>
          {menuItems.map((entry) => menuItem(entry.label, entry.icon, entry.run))}
          {menuItems.length ? <View style={styles.divider} /> : null}
          {menuItem(t('Close without answering'), 'x-circle', () => void close(), true)}
        </View>
      ) : null}
      {liveLine ? <Sensitive><Text style={styles.meta} accessibilityLiveRegion="polite">{liveLine}</Text></Sensitive> : null}
      {sent ? <Sensitive><Text style={styles.sent} accessibilityLiveRegion="polite">✓ {sent}</Text></Sensitive> : !open ? (
        <View style={[styles.actions, closedField && styles.codeActions]}>
          <View style={[styles.primary, closedField && styles.wide]}>{primary}</View>
          {!closedField && !decision && lead && moreAnswers > 0 ? quiet(moreAnswers === 1 ? t('1 more answer') : t('{count} more answers', { count: moreAnswers }), () => setOpen(true)) : null}
          {peek ? quiet(t('Details'), () => setOpen(true), { icon: 'chevron-down' }) : null}
        </View>
      ) : (
        <View style={styles.details}>
          {parts.why ? fact('What it needs', <Text style={text.body} selectable>{uiServerText(agentLanguage, parts.why)}</Text>) : null}
          {about.page ? fact('Page', <Pressable accessibilityRole="link" accessibilityLabel={about.page} onPress={() => void link.open(about.page!)} style={styles.link}>
            <Text style={styles.linkText} numberOfLines={2}>{linkLabel(about.page)}</Text>
          </Pressable>) : null}
          {about.site && !about.page ? fact('Site', <Text style={text.body}>{about.site}</Text>) : null}
          {unblocks.length ? fact('Unblocks', <Text style={text.body}>{unblocks.map((plan) => plan.title).join(' · ')}</Text>) : null}
          {due ? fact('Deadline', <Text style={text.body}>{dateClock(due.dueAt!)}{due.overdue ? `, ${t('overdue')}` : ''}{unblocks.length > 1 ? ` (${due.title})` : ''}</Text>) : null}
          {choices.length ? <NeedsYouChoices choices={choices} recommended={recommended} busy={busy} onChoose={choose} /> : null}
          {decision ? wordsField : null}
          {sign}
          {ask.code ? codeField : null}
          {numbered.length ? <View style={styles.answers}>{numbered.map((entry, index) => answerButton(entry, `${index + 1}. ${entry.label}${entry.badge ? ` · ${t('Recommended')}` : ''}`))}</View> : null}
          {!ask.code && !decision ? wordsField : null}
          {folded ? quiet(t('More'), () => setMore(!more), { icon: more ? 'chevron-up' : 'chevron-down', expanded: more }) : null}
          {folded && more ? (
            <View style={styles.details}>
              {/* S6: which language the card shows, the other one a tap away; only a card SpaceApp translated has the other one. */}
              {translation ? (
                <View style={styles.translated}>
                  <Text style={styles.meta}>{t(original ? 'Original' : 'Translated')} ·</Text>
                  {quiet(t(original ? 'Show translation' : 'Show original'), () => setOriginal(!original))}
                </View>
              ) : null}
              {steps.length ? (
                <View style={styles.fact}>
                  <Text style={styles.factLabel}>{caps(t('Steps'))}</Text>
                  <Sensitive><Text style={text.body} selectable>{uiServerText(agentLanguage, (allSteps ? steps : steps.slice(0, STEPS_SHOWN)).join('\n'))}</Text></Sensitive>
                  {steps.length > STEPS_SHOWN ? quiet(allSteps ? t('Fewer steps') : t('{count} more steps', { count: steps.length - STEPS_SHOWN }), () => setAllSteps(!allSteps)) : null}
                </View>
              ) : null}
              {about.mail ? fact('Mail', mailText('mail', [last ? `${last.from.name ? `${last.from.name} <${last.from.address}>` : last.from.address}${last.receivedAt ? ` · ${dateClock(last.receivedAt)}` : ''}` : '',
                `${last?.subject || about.mail.subject || t('(no subject)')} · ${about.mail.account}`], last?.text ?? '')) : null}
              {reply ? fact(about.mail ? 'Reply' : 'Mail', mailText('reply', [`${t('From')}: ${reply.from}`, `${t('To')}: ${reply.to.join(', ')}`, reply.cc.length ? `${t('Cc')}: ${reply.cc.join(', ')}` : '',
                `${t('Subject')}: ${reply.subject}`, reply.attachments.length ? `${t('Attachments')}: ${reply.attachments.join(' · ')}` : ''], reply.text)) : null}
              {links.length ? fact('Links', <View>{links.map((url) => (
                <Pressable key={url} accessibilityRole="link" accessibilityLabel={url} onPress={() => void link.open(url)} style={styles.link}>
                  <Text style={styles.linkText} numberOfLines={2}>{linkLabel(url)}</Text>
                </Pressable>
              ))}</View>) : null}
              {movedOn ? fact('Since then', <Text style={text.body}>{clock(movedOn.at)}: {named(original ? movedOn.summary : since)}</Text>) : null}
              {parts.checked ? (
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: checkedOpen }} onPress={() => setCheckedOpen(!checkedOpen)} style={styles.checked}>
                  <Text style={styles.checkedHead}>{checkedOpen ? '▾' : '▸'} {t(item.source === 'AGENT' ? 'What the agent checked' : 'What Nous checked')}</Text>
                  {checkedOpen ? <Sensitive><Text style={text.body} selectable>{parts.checked}</Text></Sensitive> : null}
                </Pressable>
              ) : null}
              {shape.others.length ? fact('Other answers', <View style={styles.answers}>{shape.others.map((option) => (
                <Button key={option} label={optionLabel(option)} disabled={busy} onPress={() => choose(option)} />
              ))}</View>) : null}
              {onHistory ? quiet(t('History'), onHistory) : null}
            </View>
          ) : null}
          {peek ? <View style={styles.footer}>{quiet(t('Less'), () => setOpen(false), { icon: 'chevron-up' })}</View> : null}
        </View>
      )}
      {lastFailure && !error && !sent ? <Sensitive><Text style={styles.error} accessibilityRole="alert">{t('Last try failed')}: {lastFailure}</Text></Sensitive> : null}
      {error ? <Sensitive><Text style={styles.error} accessibilityRole="alert">{t('Not sent: {reason}', { reason: error })}</Text></Sensitive> : null}
      <NotSaved match={(key) => key === `ack:${item.id}`} />
      {link.dialog}
      {dialog}
    </View>
  );
}

const styles = StyleSheet.create({
  mailBody: { marginTop: space.xs },
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  flex: { flex: 1 },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  centerText: { textAlign: 'center' },
  dueToday: { color: colors.danger, fontWeight: '700' },
  groupTitle: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: space.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, gap: space.sm },
  cardOpen: { backgroundColor: colors.raised },
  peek: { borderColor: colors.warning, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 12 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  tile: { width: 36, height: 36, borderRadius: radius.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  question: { color: colors.text, fontSize: 16, fontWeight: '700', lineHeight: 22 },
  meta: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm, paddingLeft: 44 },
  primary: { flexShrink: 1, minWidth: 120, maxWidth: '100%' },
  // A code field is the card's whole width (Send beside it, Details under it), never a "Typ…" stub (nous_msg:45826986).
  codeActions: { paddingLeft: 0 },
  wide: { flexBasis: '100%' },
  details: { gap: space.md },
  fact: { gap: 2 },
  factLabel: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: colors.accent, fontSize: 15, textDecorationLine: 'underline' },
  translated: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  checked: { minHeight: 44, justifyContent: 'center', gap: space.xs },
  checkedHead: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  sent: { color: colors.success, fontSize: 14, lineHeight: 20 },
  answers: { gap: space.sm },
  answerRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: {
    flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg,
    color: colors.text, paddingHorizontal: space.md, fontSize: 15,
  },
  multi: { minHeight: 88, paddingTop: space.sm, textAlignVertical: 'top' },
  footer: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, borderTopWidth: 1, borderTopColor: colors.border },
  quiet: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  quietText: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  menu: { alignSelf: 'flex-end', minWidth: 200, maxWidth: '100%', backgroundColor: colors.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, paddingVertical: space.xs },
  menuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md },
  menuText: { color: colors.text, fontSize: 15, flexShrink: 1 },
  danger: { color: colors.danger },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: space.xs },
  error: { color: colors.danger, fontSize: 13 },
});
