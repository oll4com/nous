import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Connection } from '@/lib/api';
import { answerCards, parseCapabilities, type Capability, type CardKind } from '@/lib/card-logic';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { attempt, messageOf } from '@/lib/busy';
import { useRemembered } from '@/lib/ui-state';
import { Button, text, type IconName } from '@/ui/kit';
import { openLivePreview } from '@/ui/live-preview';

const ICON: Record<CardKind, IconName> = { result: 'check-circle', progress: 'activity', decision: 'help-circle', live: 'monitor', form: 'edit-3', list: 'list' };

// One read per box while the app runs: the list changes only with a box update. A failed read (an older box) is tried again next time.
const loaded = new Map<string, Promise<Capability[]>>();
function useCapabilities(conn: Connection | null, read: (c: Connection) => Promise<unknown>): Capability[] {
  const [list, setList] = useState<Capability[]>([]);
  useEffect(() => {
    if (!conn) return;
    let live = true;
    let pending = loaded.get(conn.server);
    if (!pending) {
      pending = read(conn).then(parseCapabilities, () => { loaded.delete(conn.server); return []; });
      loaded.set(conn.server, pending);
    }
    void pending.then((items) => { if (live) setList(items); });
    return () => { live = false; };
  }, [conn, read]);
  return list;
}

/** The answer's generic cards (plan clipboard:lIJvTm_bz0ck step Β3): one per thing a box tool did, so a new tool needs no new APK. */
export function NousCards({ id, meta, onDraft, onError }: { id: string; meta: Record<string, unknown>; onDraft?(text: string): void; onError(message: string): void }) {
  const cards = answerCards(meta);
  const { conn, client } = useSession();
  const capabilities = useCapabilities(cards.length ? conn : null, client.capabilities);
  const router = useRouter();
  const t = useT();
  if (!cards.length) return null;
  return cards.map((card, index) => {
    // Live box 4/12 (nous_msg:26ca27e6): a page Nous looked at asks whether to open its live preview (top right, over the chat).
    if (card.preview && card.paneId) return <PreviewAsk key={index} id={id} paneId={card.paneId} />;
    const decide = card.kind === 'decision' || capabilities.find((item) => item.tool === card.tool)?.approval === 'decide';
    const body = (
      <>
        <Feather name={ICON[card.kind]} size={18} color={decide ? colors.warning : colors.accent} />
        <View style={styles.text}>
          <Text style={text.body}>{card.title}</Text>
          {decide ? <Text style={[text.muted, { color: colors.warning }]}>{t('Waits for your decision')}</Text> : null}
          {card.skill ? <SkillActions id={id} skill={card.skill} onDraft={onDraft} onError={onError} /> : null}
        </View>
      </>
    );
    // A decision is answered in the Inbox, where the box's ask already waits; a live card opens its pane (a browser one offers the teleport there).
    const open = decide ? () => router.push('/inbox') : card.paneId ? () => router.push(`/pane/${encodeURIComponent(card.paneId!)}`) : null;
    return open ? (
      <Pressable key={index} accessibilityRole="button" accessibilityLabel={`${card.title}. ${t(decide ? 'Waits for your decision' : 'Go to pane')}`} onPress={open}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}>{body}</Pressable>
    ) : <View key={index} style={styles.card} accessible accessibilityLabel={card.title}>{body}</View>;
  });
}

function PreviewAsk({ id, paneId }: { id: string; paneId: string }) {
  const t = useT();
  const [answered, setAnswered] = useRemembered<boolean>(`preview:${id}:${paneId}`, false);
  return (
    <View style={styles.card}>
      <Feather name="monitor" size={18} color={colors.accent} />
      <View style={styles.text}>
        <Text style={text.body}>{t('Open the live preview?')}</Text>
        <View style={styles.actions}>
          <Button label={t('Open the preview')} icon="play" tone="primary" onPress={() => { setAnswered(true); openLivePreview(paneId); }} />
          {answered ? null : <Button label={t('Not now')} onPress={() => setAnswered(true)} />}
        </View>
      </View>
    </View>
  );
}

/** Δ6 "I learned something": Keep closes the question, Edit asks Nous in the chat (it saves the skill again), Delete removes the note. */
function SkillActions({ id, skill, onDraft, onError }: { id: string; skill: string; onDraft?(text: string): void; onError(message: string): void }) {
  const { conn, client } = useSession();
  const t = useT();
  const [done, setDone] = useRemembered<'kept' | 'deleted' | null>(`skill:${id}:${skill}`, null);
  const [busy, setBusy] = useState(false);
  if (done) return done === 'deleted' ? <Text style={[text.muted, styles.struck]}>{skill}</Text> : null;
  const remove = async () => {
    if (!conn) return;
    setBusy(true);
    const result = await attempt(() => client.deleteSkill(conn, skill));
    setBusy(false);
    if (result.ok) setDone('deleted'); else onError(messageOf(result.error, t('It could not be deleted. Try again.')));
  };
  return (
    <View style={styles.actions}>
      <Button label={t('Keep')} icon="check" onPress={() => setDone('kept')} disabled={busy} />
      {onDraft ? <Button label={t('Edit')} icon="edit-3" onPress={() => onDraft(t('Change the skill {name}: ', { name: skill }))} disabled={busy} /> : null}
      <Button label={t('Delete')} icon="trash-2" tone="danger" onPress={() => void remove()} busy={busy} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, padding: space.sm, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  text: { flex: 1, gap: 2 },
  pressed: { opacity: 0.7 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  struck: { textDecorationLine: 'line-through' },
});
