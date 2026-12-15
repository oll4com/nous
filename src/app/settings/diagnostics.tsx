import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput } from 'react-native';

import { messageOf } from '@/lib/busy';
import { clearDiagLog, hasPendingReport, readDiagLog, sendDiagReport, shareDiagLog } from '@/lib/diag-log';
import { REPORT_COMMENT_MAX } from '@/lib/diag-log-logic';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/session';
import { colors, radius, space } from '@/lib/theme';
import { useConfirm } from '@/ui/confirm';
import { Button, Card, Notice, text } from '@/ui/kit';
import { SettingsPage } from '@/ui/settings-cards';

/**
 * Settings › Diagnostics (operator 13/12, engproj:Kuz22BfEgXOC): the app's diagnostic log (connections, errors, WireGuard in detail, never
 * a key, token, password or cookie), sent to support on the person's own SpaceApp, or shared through Android when SpaceApp is out of reach.
 */
export default function DiagnosticsScreen() {
  const t = useT();
  const { conn } = useSession();
  const { confirm, dialog } = useConfirm();
  const [log, setLog] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; tone: 'danger' | 'muted' } | null>(null);
  const [waiting, setWaiting] = useState(false);
  const reload = useCallback(() => {
    void readDiagLog().then(setLog, () => setLog(''));
    void hasPendingReport().then(setWaiting, () => undefined);
  }, []);
  useFocusEffect(reload);

  const send = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const result = await sendDiagReport(conn, comment);
      if (result.state === 'sent') { setStatus({ text: t('Sent to support. Report {id}', { id: result.reportId }), tone: 'muted' }); setComment(''); }
      else if (result.state === 'queued') setStatus({ text: t('SpaceApp could not be reached. The report waits on this phone and goes on its own once SpaceApp answers; Share the log file sends it now another way.'), tone: 'muted' });
      else setStatus({ text: messageOf(result.error, t('SpaceApp did not take the report.')), tone: 'danger' });
    } finally { setBusy(false); reload(); }
  };
  const share = () => void shareDiagLog().then(reload, (error: unknown) => setStatus({ text: messageOf(error, t('The log could not be shared.')), tone: 'danger' }));
  const clear = async () => {
    if (!(await confirm({ title: t('Clear the diagnostic log?'), message: t('Its events leave this phone. A report already sent stays with support.'), confirmLabel: t('Clear') }))) return;
    clearDiagLog();
    reload();
  };

  return (
    <SettingsPage title="Diagnostics">
      <Card title={t('Send to support')}>
        <Text style={text.body}>{t('The log keeps what happens in the app: connections, errors, crashes and the WireGuard tunnel in detail. Keys, tokens, passwords and cookies are never written to it.')}</Text>
        <TextInput value={comment} onChangeText={setComment} multiline maxLength={REPORT_COMMENT_MAX} textAlignVertical="top" style={styles.input}
          placeholder={t('What went wrong? (optional)')} placeholderTextColor={colors.muted} accessibilityLabel={t('What went wrong? (optional)')} />
        {waiting ? <Text style={text.muted}>{t('A report waits to be sent to SpaceApp.')}</Text> : null}
        {status ? <Notice text={status.text} tone={status.tone} onDismiss={() => setStatus(null)} /> : null}
        <Button label={t('Send to support')} icon="send" tone="primary" busy={busy} disabled={busy} onPress={() => void send()} />
        <Button label={t('Share the log file')} icon="share-2" onPress={share} />
      </Card>
      <Card title={t('Diagnostic log')}>
        <ScrollView style={styles.log} nestedScrollEnabled>
          <Text style={styles.mono} selectable>{log || t('No events yet.')}</Text>
        </ScrollView>
        <Button label={t('Clear the log')} icon="trash-2" onPress={() => void clear()} />
      </Card>
      {dialog}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 96, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, padding: space.md, fontSize: 15 },
  log: { maxHeight: 420, borderRadius: radius.sm, backgroundColor: colors.raised, padding: space.sm },
  mono: { color: colors.text, fontFamily: 'monospace', fontSize: 11, lineHeight: 15 },
});
