import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import type { CliAccountProfile, PaneCliModelSettings } from '@space/contracts/schemas';

import { attempt, messageOf, whileBusy } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { cliShortcuts, PANE_KEYS } from '@/lib/rooms-panes-logic';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { Button, IconButton, text } from '@/ui/kit';
import { Select } from '@/ui/select';

const AUTO = 'AUTO';

/**
 * A CLI pane's controls as SpaceApp's (operator 5/12 nous_msg:2a248577): the key row, the CLI shortcuts, the model and account picker, and the
 * prompt field, which takes focus so the keyboard comes up. Prompts and shortcuts go through /cli/prompt, keys through /cli/keys.
 */
export function PaneComposer({ paneId, runtimeId, sessionId }: { paneId: string; runtimeId: string | null; sessionId: string | null }) {
  const t = useT();
  const { conn, client } = useSession();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [picker, setPicker] = useState(false);
  const [models, setModels] = useState<PaneCliModelSettings | null>(null);
  const [profiles, setProfiles] = useState<CliAccountProfile[]>([]);
  const input = useRef<TextInputInstance>(null);
  // Focus after the screen settles, so Android raises the keyboard (autoFocus on mount can be dropped mid-transition).
  useEffect(() => { const timer = setTimeout(() => input.current?.focus(), 400); return () => clearTimeout(timer); }, []);

  const run = async (work: () => Promise<unknown>, done: string, failed: string) => {
    if (!conn || busy) return false;
    setNote(null);
    const result = await whileBusy(setBusy, work);
    setNote(result.ok ? { ok: true, text: done } : { ok: false, text: messageOf(result.error, failed) });
    return result.ok;
  };
  const send = async (value: string) => {
    if (!value.trim() || !conn) return;
    if (await run(() => client.sendPrompt(conn, paneId, value.trim()), t('Sent to the pane.'), t('The prompt could not be sent.'))) setDraft('');
  };
  const press = (key: string) => {
    if (!conn || !sessionId) return;
    void run(() => client.paneKeys(conn, paneId, sessionId, [key]), t('Pressed.'), t('The key could not be pressed.'));
  };
  const openPicker = async () => {
    setPicker(!picker);
    if (picker || !conn) return;
    const [read, accounts] = await Promise.all([attempt(() => client.modelSettings(conn, paneId)),
      runtimeId ? attempt(() => client.accountProfiles(conn, runtimeId)) : Promise.resolve(null)]);
    if (read.ok) setModels(read.value); else setNote({ ok: false, text: messageOf(read.error, t('The models could not be read.')) });
    if (accounts?.ok) setProfiles(accounts.value.profiles);
  };
  const chooseModel = (modelId: string) => {
    const model = models?.models.find((entry) => entry.id === modelId);
    if (!conn || !models || !model) return;
    const effort = models.current && model.supportedReasoningEfforts.includes(models.current.reasoningEffort) ? models.current.reasoningEffort : model.defaultReasoningEffort;
    void run(async () => { await client.setModel(conn, paneId, models.sessionId, model.id, effort); setModels({ ...models, current: { modelId: model.id, reasoningEffort: effort } }); },
      t('Model set to {model}.', { model: model.displayName }), t('The model could not be changed.'));
  };
  // The web's account switch: the same CLI restarts on the chosen account and resumes its task.
  const chooseAccount = (account: string) => {
    if (!conn || !runtimeId) return;
    void run(() => client.startCli(conn, paneId, { runtimeId, ...(account === AUTO ? { accountMode: 'AUTO' as const } : { accountProfileId: account }), forceRestart: true, resume: true }),
      t('The pane restarts on that account.'), t('The account could not be changed.'));
  };

  return (
    <View style={styles.composer}>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityLabel={t('Keys and CLI shortcuts')}>
        {PANE_KEYS.map((key) => (
          <Pressable key={key.key} accessibilityRole="button" accessibilityLabel={t('Press {key}', { key: key.label })} disabled={!sessionId || busy} onPress={() => press(key.key)}
            style={({ pressed }) => [styles.key, (!sessionId || busy) && styles.off, pressed && styles.pressed]}>
            <Text style={styles.keyText}>{key.label}</Text>
          </Pressable>
        ))}
        <View style={styles.divider} />
        {cliShortcuts(runtimeId).map((shortcut) => (
          <Pressable key={shortcut.id} accessibilityRole="button" accessibilityLabel={t(shortcut.label)} disabled={busy} onPress={() => void send(shortcut.text)}
            style={({ pressed }) => [styles.key, styles.shortcut, busy && styles.off, pressed && styles.pressed]}>
            <Text style={styles.keyText}>{t(shortcut.label)}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Button label={t('Model & account')} icon={picker ? 'chevron-down' : 'chevron-right'} onPress={() => void openPicker()} />
      {picker ? (
        <View style={styles.picker}>
          {models ? <Select label={t('Model')} value={models.current?.modelId ?? ''} onChange={chooseModel}
            options={[...(models.current ? [] : [{ id: '', label: t('Choose a model') }]), ...models.models.map((model) => ({ id: model.id, label: model.displayName, detail: model.description }))]} /> : null}
          {runtimeId ? <Select<string> label={t('Account')} value="" onChange={chooseAccount}
            options={[{ id: '', label: t('Switch account…') }, { id: AUTO, label: t('Auto') }, ...profiles.map((profile) => ({ id: profile.profileId, label: profile.displayName }))]} /> : null}
        </View>
      ) : null}
      {note ? <Text accessibilityRole={note.ok ? undefined : 'alert'} style={[text.muted, { color: note.ok ? colors.success : colors.danger }]}>{note.text}</Text> : null}
      <View style={styles.row}>
        <TextInput ref={input} value={draft} onChangeText={setDraft} multiline maxLength={20_000} style={styles.input} placeholderTextColor={colors.muted}
          placeholder={t('Type a prompt for this pane')} accessibilityLabel={t('Prompt for this pane')} />
        <IconButton label={t('Send prompt')} icon="send" tone="primary" busy={busy} disabled={!draft.trim() || busy} onPress={() => void send(draft)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  composer: { gap: space.xs, paddingHorizontal: space.sm, paddingVertical: space.xs, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg },
  chips: { gap: space.xs, alignItems: 'center', paddingVertical: 2 },
  key: { minHeight: 36, minWidth: 40, paddingHorizontal: space.sm, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, alignItems: 'center', justifyContent: 'center' },
  shortcut: { backgroundColor: colors.surface },
  keyText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  off: { opacity: 0.45 },
  pressed: { opacity: 0.7 },
  divider: { width: 1, height: 28, backgroundColor: colors.border, marginHorizontal: space.xs },
  picker: { gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, paddingVertical: space.sm, fontSize: 15 },
});
