import { Text } from 'react-native';

import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { useSession } from '@/lib/session';
import { Card, text } from '@/ui/kit';
import { NotSaved } from '@/ui/not-saved';
import { DOCK_KEYS, dockKey, PHONE_TABS, useTabs, VIEWS, viewOn } from '@/ui/nous-header';
import { SettingsPage, SwitchRow } from '@/ui/settings-cards';

/**
 * Settings › Tabs (operator 9/11 14:10 BKK): one switch per tab of the top row, the same `dockTabs` SpaceApp's web Settings saves.
 * Conversation and Resources always show; Inbox, Media, YouTube and Alarms have no stored key and switch on this phone.
 */
export default function TabsScreen() {
  const { conn } = useSession();
  const { state, admin } = useNous();
  const t = useT();
  // The switch moves on the tap; the whole set goes, so the last of fast taps on different tabs keeps the earlier ones (nous_msg:b6803eac).
  const { tabs: current, set } = useTabs();
  const tabs = VIEWS.filter((view) => (admin || view.name !== 'task-runs') && (DOCK_KEYS.has(dockKey(view.name)) || PHONE_TABS.has(view.name)));
  return (
    <SettingsPage title="Tabs">
      <Card title={t('Tabs at the top')}>
        <Text style={text.muted}>{t('Choose which tabs show in the top row. Conversation and Resources always show. Inbox, Media, YouTube and Alarms switch on this phone; the others are the same setting as in SpaceApp.')}</Text>
        {state ? tabs.map((view) => {
          const key = dockKey(view.name);
          return <SwitchRow key={key} label={t(view.label)} value={viewOn(view.name, current)} disabled={!conn && !PHONE_TABS.has(view.name)} onChange={(on) => set(view.name, on)} />;
        }) : <Text style={text.muted}>{t('Reading Nous…')}</Text>}
        <NotSaved match={(key) => key === 'nous-settings:dockTabs'} />
      </Card>
    </SettingsPage>
  );
}
