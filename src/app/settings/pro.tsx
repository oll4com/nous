import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';

import { billing, FAKE_BILLING, licenseFor, restorePro } from '@/lib/billing';
import { messageOf, whileBusy } from '@/lib/busy';
import { useT } from '@/lib/i18n';
import { proState, RELAY_URL, renewLicense, type ProState } from '@/lib/license';
import { proOfferText } from '@/lib/license-logic';
import { dateClock } from '@/lib/when';
import { Button, Card, Notice, text } from '@/ui/kit';
import { SettingsPage } from '@/ui/settings-cards';
import type { PlayProduct } from '../../../modules/nous-billing';

/**
 * Nous Pro (plan clipboard:kTV3y2lwO-99 phase 2b): Free or Pro until a date, the subscription through Google Play (a fake in test builds),
 * Restore. Pro opens the SpaceApp relay; when it ends the phone is Free again and nothing it holds is lost.
 */
export default function ProScreen() {
  const t = useT();
  const [state, setState] = useState<ProState | null>(null);
  const [products, setProducts] = useState<PlayProduct[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    await renewLicense();
    setState(await proState());
    if (billing) await billing.products().then(setProducts, (failure: unknown) => setError(messageOf(failure, t('Google Play could not list Nous Pro.'))));
  }, [t]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const run = async (work: () => Promise<unknown>, failed: string) => {
    setError(null);
    const done = await whileBusy(setBusy, work);
    if (!done.ok) setError(t(messageOf(done.error, failed)));
    await load();
  };
  const buy = (product: PlayProduct) => run(async () => { const purchase = await billing!.buy(product); if (purchase) await licenseFor(purchase); }, t('The purchase did not go through.'));
  const restore = () => run(async () => { if (!(await restorePro())) throw new Error(t('This Google account holds no Nous Pro subscription.')); }, t('Nothing could be restored.'));
  const pro = state?.payload;

  return (
    <SettingsPage title="Nous Pro">
      {error ? <Notice text={error} onDismiss={() => setError(null)} /> : null}
      <Card title={pro ? t('Nous Pro until {date}', { date: dateClock(new Date(pro.exp * 1000).toISOString()) }) : t('Free')}>
        <Text style={text.body}>{t(pro
          ? 'This phone reaches a paired SpaceApp through the SpaceApp relay when SpaceApp\'s own address cannot be reached, or has none.'
          : 'Pairing over SpaceApp\'s own address works on Free. Pro adds the SpaceApp relay, for a SpaceApp behind NAT or away from your network.')}</Text>
        <Text style={text.muted}>{t('When Pro ends the phone is Free again: pairings, conversations and settings stay.')}</Text>
        {pro ? <Text style={text.muted}>{t('The licence renews by itself when less than 4 days are left.')}</Text> : null}
        {pro ? <Text style={text.muted} numberOfLines={1}>{t('Relay: {url}', { url: RELAY_URL })}</Text> : null}
      </Card>
      {billing && !pro ? (
        <Card title={t('Get Nous Pro')}>
          {products.map((product) => (
            <Button key={product.id} label={proOfferText(product, t)} icon="star" tone="primary" busy={busy} onPress={() => void buy(product)} />
          ))}
          <Button label={t('Restore a purchase')} icon="rotate-ccw" disabled={busy} onPress={() => void restore()} />
          {FAKE_BILLING ? <Text style={text.muted}>{t('Test billing: nothing is charged, and only a lab licence service accepts it.')}</Text> : null}
        </Card>
      ) : null}
    </SettingsPage>
  );
}
