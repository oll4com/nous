// Nous Pro's subscription (plan clipboard:kTV3y2lwO-99 phase 2b): Google Play Billing (modules/nous-billing) in real builds; test builds made
// with EXPO_PUBLIC_FAKE_BILLING=1 use a fake that charges nothing and hands out "fake-…" purchase tokens, which only a lab licence service
// (tools/oll4-lab.mjs) entitles. Either way the purchase token goes to the licence service, never anything else.
import * as Crypto from 'expo-crypto';

import { NousBilling, type PlayProduct, type PlayPurchase } from '../../modules/nous-billing';
import { obtainLicense } from './license';
import { PRO_PRODUCTS, type LicensePayload } from './license-logic';
import { secure } from './secure';

export const FAKE_BILLING = process.env.EXPO_PUBLIC_FAKE_BILLING === '1';
const FAKE_KEY = 'nous.billing.fake';

interface Billing {
  products(): Promise<PlayProduct[]>;
  buy(product: PlayProduct): Promise<PlayPurchase | null>;
  acknowledge(purchaseToken: string): Promise<void>;
  owned(): Promise<PlayPurchase[]>;
}

const fake: Billing = {
  products: async () => [{ id: PRO_PRODUCTS[0], title: 'Nous Pro (test billing)', price: '$6.00', period: 'P1M', trialPeriod: 'P14D', offerToken: 'fake' }],
  buy: async (product) => {
    const purchase = { purchaseToken: `fake-${Crypto.randomUUID()}`, productId: product.id, acknowledged: false, purchased: true };
    await secure.set(FAKE_KEY, JSON.stringify(purchase));
    return purchase;
  },
  acknowledge: async () => undefined,
  owned: async () => { try { const raw = await secure.get(FAKE_KEY); return raw ? [{ ...(JSON.parse(raw) as PlayPurchase), acknowledged: true }] : []; } catch { return []; } },
};

const playOf = (module: NonNullable<typeof NousBilling>): Billing => ({
  products: () => module.products([...PRO_PRODUCTS]),
  buy: (product) => module.buy(product.id, product.offerToken),
  acknowledge: (purchaseToken) => module.acknowledge(purchaseToken),
  owned: () => module.owned(),
});
const play = NousBilling ? playOf(NousBilling) : null;

/** Null where nothing can be bought (the web preview). */
export const billing: Billing | null = FAKE_BILLING ? fake : play;

/**
 * A bought (or restored) subscription becomes a licence: acknowledged first (the licence service takes only acknowledged purchases, and
 * Play refunds one left unacknowledged for 3 days), then the token. A pending purchase (slow card) waits for Restore.
 */
export async function licenseFor(purchase: PlayPurchase): Promise<LicensePayload> {
  if (!billing) throw new Error('Nothing can be bought here.');
  if (!purchase.purchased) throw new Error('Google Play has not finished this purchase yet. Restore it once it has.');
  if (!purchase.acknowledged) await billing.acknowledge(purchase.purchaseToken);
  return obtainLicense(purchase.purchaseToken, purchase.productId);
}

/** Restore: the newest Pro subscription Play holds for this account, as a licence; null when there is none. */
export async function restorePro(): Promise<LicensePayload | null> {
  if (!billing) return null;
  const owned = (await billing.owned()).filter((purchase) => (PRO_PRODUCTS as readonly string[]).includes(purchase.productId));
  return owned.length ? licenseFor(owned[owned.length - 1]!) : null;
}
