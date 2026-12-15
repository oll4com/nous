import { Text } from 'react-native';

import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { changes } from '@/lib/outbox';
import { Card, text } from '@/ui/kit';
import { SettingsPage, SettingsRow, SwitchRow } from '@/ui/settings-cards';
import { useTabs, VIEWS, viewOn } from '@/ui/nous-header';

// One plain line per tab (Nous Cloud's Help, operator 27/11); only the tabs that are on show.
const TAB_HELP: Partial<Record<string, string>> = {
  index: 'Write to Nous and read its answers.',
  inbox: 'What waits for you: questions, decisions and news.',
  shared: 'Files you and Nous share.',
  signature: 'Documents to sign with your finger.',
  overview: 'What Nous is working on right now.',
  appointments: 'Your appointments and reminders.',
  alarms: 'Alarms that ring on this phone; Nous sets them too when you ask.',
  panes: 'The assistants working for you and what each one does.',
  plans: 'The plans Nous follows, step by step.',
  goals: 'Your goals and how far they have come.',
  startup: 'Startup programs your copilot applies to.',
  affiliate: 'Affiliate programs and their progress.',
  jobs: 'Job applications and their answers.',
  crypto: 'Your crypto copilot and its decisions.',
  marketing: 'Your marketing copilot and its campaigns.',
  quotas: 'How much is left on your AI accounts.',
  load: "Your SpaceApp server's load.",
  resources: "Your SpaceApp server's CPU, memory and disks.",
  media: 'Photos you send to agents and the ones they make, to view, edit and send again; the Code Radio.',
  youtube: 'Search YouTube, play a link, your presets and your Music library.',
  score: "Nous's performance as points.",
  'task-runs': 'Scheduled tasks and how they ran.',
};

/** Help (Nous Cloud's Help, adapted to a self-hosted SpaceApp): what Nous and SpaceApp are, how to connect, the tabs that are on. */
export default function HelpScreen() {
  const { state, admin, queueWrite } = useNous();
  const t = useT();
  const { tabs } = useTabs();
  return (
    <SettingsPage title="Help">
      <Card title={t('What Nous does')}>
        <Text style={text.body}>{t('Nous is your personal AI assistant. Write to it in the Conversation tab: it answers, remembers, plans and does the work for you.')}</Text>
      </Card>
      <Card title={t('What SpaceApp is')}>
        <Text style={text.body}>{t('SpaceApp is the workspace Nous lives in: your own server that keeps your conversations, files, plans, assistants and AI accounts. This app is Nous on your phone.')}</Text>
      </Card>
      <Card title={t('How to connect')}>
        <Text style={text.body}>{t("Sign in to your SpaceApp's address in Settings, through its WireGuard tunnel if it is private, or pair this phone with a code from SpaceApp.")}</Text>
      </Card>
      <Card title={t('The tabs')}>
        {VIEWS.filter((view) => TAB_HELP[view.name] && (admin || view.name !== 'task-runs') && viewOn(view.name, tabs)).map((view) => (
          <Text key={view.name} style={text.body}><Text style={{ fontWeight: '700' }}>{t(view.label)}</Text>{`: ${t(TAB_HELP[view.name]!)}`}</Text>
        ))}
      </Card>
      <Card title={t('Work on my behalf')}>
        <SwitchRow label={t('Work on my behalf')} value={Boolean(state?.settings.enabled)} disabled={!state}
          detail={t('Nous answers panes and copilots in every room, moves the plans on and holds your notifications. Releases, irreversible actions and anything to third parties still come to you.')}
          onChange={(enabled) => queueWrite(changes.nousSettings({ enabled }))} />
      </Card>
      <SettingsRow title={t('Language')} value={t('The app and Nous, each in English, Thai or Greek')} href="/settings/language" />
      <SettingsRow title={t('Report a problem')} value={t('Write what went wrong and add photos')} href="/settings/report" />
    </SettingsPage>
  );
}
