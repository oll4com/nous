import type { NousLiveVoiceOptions } from '@space/contracts/nous-live';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { attempt, messageOf } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { changes } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import { Card, Notice, text } from '@/ui/kit';
import { LiveVoicePicker } from '@/ui/live-voice-picker';
import { NotSaved } from '@/ui/not-saved';
import { SettingsPage } from '@/ui/settings-cards';

/** Settings › Live voice (nous_msg:7f739948): the provider, model, voice and language Nous Live talks with; the same choice as the Live sheet's. */
export default function LiveScreen() {
  const { conn, client } = useSession();
  const { state, queueWrite } = useNous();
  const t = useT();
  const [options, setOptions] = useState<NousLiveVoiceOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    if (!conn) return;
    void attempt(() => client.liveVoice(conn)).then((done) => { if (done.ok) setOptions(done.value); else setError(messageOf(done.error, t('The voices could not be read.'))); });
  }, [conn, client, t]));
  const choice = state?.settings.liveVoice ?? options?.choice;
  return (
    <SettingsPage title="Live voice">
      {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
      <Card title={t('Live voice')}>
        <Text style={text.muted}>{t('The voice Nous Live talks with. A realtime voice hears you and answers with its own voice, and you can talk over it; Nous still does the work. Device voice uses the phone\'s own speech.')}</Text>
        {options && choice ? <LiveVoicePicker providers={options.providers} choice={choice} disabled={!conn}
          onChange={(liveVoice) => queueWrite(changes.nousSettings({ liveVoice }))} /> : <Text style={text.muted}>{t('Reading the voices…')}</Text>}
        <NotSaved match={(key) => key === 'nous-settings:liveVoice'} />
      </Card>
    </SettingsPage>
  );
}
