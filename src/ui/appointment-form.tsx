import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { APPOINTMENT_FORMATS, APPOINTMENT_KINDS } from '@space/contracts/appointments';
import { FORMAT, KIND, type AppointmentDraft } from '@/lib/appointments-logic';
import { useT } from '@/lib/i18n';
import { colors, radius, space } from '@/lib/theme';
import { Chips } from '@/ui/chips';
import { Button, Card, text } from '@/ui/kit';

/** Add or Edit an appointment (the dock's AppointmentsPane form): title, day and times in the list's zone, kind, format, timing with its
 * deadline, place or link, notes. `save` answers the problem to show, or null when it is saved. */
export function AppointmentForm({ initial, editing, pattern, zone, save, onCancel }: {
  initial: AppointmentDraft; editing: boolean; pattern: string; zone: string; save(draft: AppointmentDraft): Promise<string | null>; onCancel(): void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (fields: Partial<AppointmentDraft>) => setDraft({ ...draft, ...fields });
  const field = (label: string, key: keyof AppointmentDraft, extra: Partial<React.ComponentProps<typeof TextInput>> = {}) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={draft[key]} onChangeText={(value) => set({ [key]: value })} accessibilityLabel={label} placeholderTextColor={colors.muted} style={styles.input} {...extra} />
    </View>
  );
  const submit = async () => {
    setBusy(true);
    setProblem(null);
    try { setProblem(await save(draft)); }
    finally { setBusy(false); }
  };
  return (
    <Card title={t(editing ? 'Edit appointment' : 'Add appointment')}>
      {field(t('Title'), 'title')}
      <View style={styles.row}>
        {field(t('Day ({pattern})', { pattern }), 'day', { placeholder: pattern, keyboardType: 'numbers-and-punctuation' })}
        {field(t('Starts'), 'start', { placeholder: 'HH:MM', keyboardType: 'numbers-and-punctuation' })}
        {field(t('Ends (optional)'), 'end', { placeholder: 'HH:MM', keyboardType: 'numbers-and-punctuation' })}
      </View>
      <Text style={text.muted}>{t('Times in {zone}.', { zone })}</Text>
      <Text style={styles.label}>{t('Kind')}</Text>
      <Chips wrap label={t('Kind')} value={draft.kind} onChange={(kind) => set({ kind })} options={APPOINTMENT_KINDS.map((id) => ({ id, label: t(KIND[id]) }))} />
      <Text style={styles.label}>{t('Format')}</Text>
      <Chips wrap label={t('Format')} value={draft.format} onChange={(format) => set({ format })}
        options={APPOINTMENT_FORMATS.map((id) => ({ id, label: `${FORMAT[id][0]} ${t(FORMAT[id][1])}` }))} />
      <Text style={styles.label}>{t('Timing')}</Text>
      <Chips wrap label={t('Timing')} value={draft.timing} onChange={(timing) => set({ timing })}
        options={[{ id: 'FIXED', label: t('Strict time') }, { id: 'FLEXIBLE', label: t('Flexible') }]} />
      {draft.timing === 'FLEXIBLE' ? (
        <View style={styles.row}>
          {field(t('Deadline day'), 'deadlineDay', { placeholder: pattern, keyboardType: 'numbers-and-punctuation' })}
          {field(t('Deadline time'), 'deadline', { placeholder: 'HH:MM', keyboardType: 'numbers-and-punctuation' })}
        </View>
      ) : null}
      {field(t('Place or link'), 'location', { autoCapitalize: 'none' })}
      {field(t('Notes'), 'notes', { multiline: true, style: [styles.input, styles.notes] })}
      {problem ? <Text style={styles.warning} accessibilityRole="alert">{problem}</Text> : null}
      <View style={styles.row}>
        <Button label={t(editing ? 'Save' : 'Add')} icon={editing ? 'save' : 'plus'} tone="primary" busy={busy} onPress={() => void submit()} />
        <Button label={t('Cancel')} icon="x" disabled={busy} onPress={onCancel} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  field: { flexGrow: 1, flexBasis: 96, gap: 2 },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  input: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, paddingHorizontal: space.md, fontSize: 15 },
  notes: { minHeight: 132, paddingVertical: space.sm, textAlignVertical: 'top' },
  warning: { color: colors.warning },
});
