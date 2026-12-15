import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Alarm, AlarmInput, AlarmList } from '@space/contracts/alarms';

import { NousAlarm, type AlarmPermissions } from '../../modules/nous-alarm';
import { syncAlarms } from '@/lib/alarms';
import { DAY_NAMES, repeatText, ringsIn, SNOOZE_CHOICES, SOUNDS, WEEK_ORDER } from '@/lib/alarms-logic';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { useForegroundPoll } from '@/lib/foreground';
import { enableNotifications } from '@/lib/notify';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { Chips } from '@/ui/chips';
import { useConfirm } from '@/ui/confirm';
import { Button, Card, text } from '@/ui/kit';
import { Select } from '@/ui/select';
import { SignedOut } from '@/ui/signed-out';

const ALARMS_POLL_MS = 30_000;
type Draft = { id?: string; hour: string; minute: string; label: string; days: number[]; sound: Alarm['sound']; snoozeMinutes: number };
const fresh = (): Draft => ({ hour: '07', minute: '00', label: '', days: [], sound: 'alarm', snoozeMinutes: 10 });
const draftOf = (alarm: Alarm): Draft => ({ id: alarm.id, hour: alarm.time.slice(0, 2), minute: alarm.time.slice(3), label: alarm.label, days: alarm.days, sound: alarm.sound, snoozeMinutes: alarm.snoozeMinutes });
const two = (value: string, max: number) => { const n = Number(value); return value !== '' && Number.isInteger(n) && n >= 0 && n <= max ? String(n).padStart(2, '0') : null; };

/** The Alarms tab (operator 29/11, plan clipboard:oqnxOPjB5ppG): the alarms this phone rings, each on or off, and one to add or change. Nous sets the same ones by chat. */
export function Alarms() {
  const t = useT();
  const { conn } = useSession();
  const { uiLanguage } = useNous();
  const router = useRouter();
  const [list, setList] = useState<AlarmList | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [allowed, setAllowed] = useState<AlarmPermissions | null>(null);
  const { confirm, dialog } = useConfirm();
  const fail = (cause: unknown) => setFailure(cause instanceof Error && cause.message ? cause.message : t('That did not work.'));
  const reload = useCallback(() => {
    if (conn) syncAlarms(conn, uiLanguage).then((next) => { setList(next ?? { alarms: [], timeZone: '' }); setFailure(next ? null : t('This SpaceApp has no alarms yet; it gets them with its next update.')); }, fail);
    setAllowed(NousAlarm?.status() ?? null);
  }, [conn, uiLanguage]);
  // Each visit, each return to the front (also back from Android's settings) and every 30 s: a kept-mounted tab showed its first read, never an alarm Nous set later (nous_msg:00cae830).
  useForegroundPoll(reload, ALARMS_POLL_MS);

  const write = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try { await work(); setDraft(null); reload(); } catch (cause) { fail(cause); } finally { setBusy(false); }
  };
  const save = (value: Draft) => {
    const hour = two(value.hour, 23), minute = two(value.minute, 59);
    if (!hour || !minute) return setFailure(t('Enter a time from 00:00 to 23:59.'));
    const input: AlarmInput = { time: `${hour}:${minute}`, label: value.label.trim(), days: value.days, sound: value.sound, snoozeMinutes: value.snoozeMinutes, enabled: true };
    void write(() => conn ? (value.id ? api.updateAlarm(conn, value.id, { ...input, days: value.days }) : api.addAlarm(conn, input)) : Promise.resolve());
  };
  const remove = async (value: Draft) => {
    if (!conn || !value.id || !await confirm({ title: t('Delete this alarm?'), message: t('It will not ring again.'), confirmLabel: t('Delete') })) return;
    void write(() => api.deleteAlarm(conn, value.id!));
  };

  if (!conn) return <SignedOut />;
  const missing = allowed && [!allowed.notifications && 'notifications', !allowed.exact && 'exact', !allowed.fullScreen && 'fullScreen'].filter(Boolean) as Array<'notifications' | 'exact' | 'fullScreen'>;
  const permissionLabel = { notifications: t('Allow notifications'), exact: t('Allow alarms on time'), fullScreen: t('Allow the ring screen') };
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {failure ? <Text style={styles.warning} accessibilityRole="alert">{failure}</Text> : null}
        {missing?.length ? (
          <Card title={t('Alarms need your permission to ring')}>
            <Text style={text.muted}>{t('Without it an alarm may ring late or only as a silent notification.')}</Text>
            {missing.map((which) => <Button key={which} label={permissionLabel[which]} icon="unlock"
              onPress={() => which === 'notifications' ? void enableNotifications().then(reload) : NousAlarm?.openSettings(which)} />)}
          </Card>
        ) : null}
        {draft ? <Editor draft={draft} busy={busy} onChange={setDraft} onSave={save} onCancel={() => setDraft(null)} onDelete={remove} /> : !list ? <ActivityIndicator color={colors.accent} /> : (
          <>
            {list.alarms.map((alarm) => (
              <Pressable key={alarm.id} onPress={() => setDraft(draftOf(alarm))} accessibilityRole="button" accessibilityHint={t('Opens the alarm to change it')}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                <View style={styles.flex}>
                  <Text style={[styles.time, !alarm.enabled && styles.off]}>{alarm.time}</Text>
                  <Text style={text.body} numberOfLines={1}>{[alarm.label, repeatText(alarm.days, t)].filter(Boolean).join(' · ')}</Text>
                  {alarm.enabled && alarm.nextAt ? <Text style={styles.next}>{ringsIn(alarm.nextAt, Date.now(), t)}</Text> : null}
                </View>
                <Switch value={alarm.enabled} accessibilityLabel={t('Alarm {time} on', { time: alarm.time })} trackColor={{ true: colors.accent, false: colors.soft }} thumbColor={colors.text}
                  onValueChange={(enabled) => void write(() => api.updateAlarm(conn, alarm.id, { enabled }))} />
              </Pressable>
            ))}
            {!list.alarms.length ? <Text style={[text.muted, styles.empty]}>{t('No alarms yet. Add one here, or ask Nous: “Set an alarm for 7:00”.')}</Text> : null}
            <Button label={t('Add alarm')} icon="plus" tone="primary" onPress={() => setDraft(fresh())} />
            {/* Plan clipboard:lIJvTm_bz0ck Ε10: a summary is a Nous routine; the ask goes to the chat box to change its time before Send. */}
            <Card title={t('Summaries from Nous')}>
              <Button label={t('Morning summary')} icon="sunrise" onPress={() => router.navigate({ pathname: '/', params: { draft: t('Every day at 07:30, give me my morning summary.') } })} />
              <Button label={t('Evening summary')} icon="sunset" onPress={() => router.navigate({ pathname: '/', params: { draft: t('Every day at 21:00, give me my evening summary.') } })} />
            </Card>
          </>
        )}
      </ScrollView>
      {dialog}
    </SafeAreaView>
  );
}

function Editor({ draft, busy, onChange, onSave, onCancel, onDelete }: {
  draft: Draft; busy: boolean; onChange(next: Draft): void; onSave(value: Draft): void; onCancel(): void; onDelete(value: Draft): void;
}) {
  const t = useT();
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  const toggle = (day: number) => set({ days: draft.days.includes(day) ? draft.days.filter((other) => other !== day) : [...draft.days, day] });
  return (
    <Card title={draft.id ? t('Change alarm') : t('New alarm')}>
      <View style={styles.clock}>
        <TextInput value={draft.hour} onChangeText={(hour) => set({ hour: hour.replace(/\D/g, '').slice(0, 2) })} keyboardType="number-pad" maxLength={2} selectTextOnFocus
          style={styles.clockInput} accessibilityLabel={t('Hour')} />
        <Text style={styles.colon}>:</Text>
        <TextInput value={draft.minute} onChangeText={(minute) => set({ minute: minute.replace(/\D/g, '').slice(0, 2) })} keyboardType="number-pad" maxLength={2} selectTextOnFocus
          style={styles.clockInput} accessibilityLabel={t('Minute')} />
      </View>
      <TextInput value={draft.label} onChangeText={(label) => set({ label })} placeholder={t('Label (e.g. Cook)')} placeholderTextColor={colors.muted} maxLength={120}
        style={styles.input} accessibilityLabel={t('Label')} />
      <Text style={text.muted}>{t('Repeat')}: {repeatText(draft.days, t)}</Text>
      <View style={styles.days}>
        {WEEK_ORDER.map((day) => {
          const on = draft.days.includes(day);
          return (
            <Pressable key={day} onPress={() => toggle(day)} accessibilityRole="togglebutton" accessibilityState={{ checked: on }} accessibilityLabel={t(DAY_NAMES[day])}
              style={[styles.day, on && styles.dayOn]}>
              <Text style={[styles.dayText, on && styles.dayTextOn]}>{t(DAY_NAMES[day]).slice(0, 2)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Select label={t('Sound')} value={draft.sound} options={SOUNDS.map(([id, label]) => ({ id, label: t(label) }))} onChange={(sound) => set({ sound })} />
      <Text style={text.muted}>{t('Snooze')}</Text>
      <Chips label={t('Snooze')} value={String(draft.snoozeMinutes)} wrap options={SNOOZE_CHOICES.map((minutes) => ({ id: String(minutes), label: t('{n} min', { n: minutes }) }))}
        onChange={(minutes) => set({ snoozeMinutes: Number(minutes) })} />
      <View style={styles.actions}>
        <Button label={t('Save')} icon="check" tone="primary" busy={busy} onPress={() => onSave(draft)} />
        <Button label={t('Cancel')} onPress={onCancel} disabled={busy} />
        {draft.id ? <Button label={t('Delete')} icon="trash-2" tone="danger" onPress={() => onDelete(draft)} disabled={busy} /> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, gap: space.md },
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  pressed: { opacity: 0.75 },
  time: { color: colors.text, fontSize: 40, fontWeight: '300', fontVariant: ['tabular-nums'] },
  off: { color: colors.muted },
  next: { color: colors.accent, fontSize: 13 },
  empty: { textAlign: 'center', paddingVertical: space.xl },
  warning: { color: colors.warning, fontSize: 14 },
  clock: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  clockInput: { color: colors.text, fontSize: 56, fontWeight: '300', fontVariant: ['tabular-nums'], minWidth: 96, textAlign: 'center', borderRadius: radius.md, backgroundColor: colors.raised, paddingVertical: space.sm },
  colon: { color: colors.text, fontSize: 48, fontWeight: '300' },
  input: { minHeight: 44, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: space.md, backgroundColor: colors.raised, fontSize: 15 },
  days: { flexDirection: 'row', justifyContent: 'space-between', gap: space.xs },
  day: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised },
  dayOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  dayTextOn: { color: colors.bg },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
