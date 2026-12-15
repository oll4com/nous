import { requireOptionalNativeModule } from 'expo';

/** price and period (ISO 8601, P1M / P1Y) are the recurring phase's; trialPeriod (P14D) when the offer starts free. */
export interface PlayProduct { id: string; title: string; price: string; offerToken: string; period?: string; trialPeriod?: string | null }
export interface PlayPurchase { purchaseToken: string; productId: string; acknowledged: boolean; purchased: boolean }

interface NousBillingModule {
  /** The subscriptions Play offers for these ids: the free-trial offer when this account may take one, else the first offer. */
  products(ids: string[]): Promise<PlayProduct[]>;
  /** Play's purchase sheet for one subscription offer; null when the operator cancels it. */
  buy(productId: string, offerToken: string): Promise<PlayPurchase | null>;
  acknowledge(purchaseToken: string): Promise<void>;
  /** The subscriptions this Google account holds for the app (Restore). */
  owned(): Promise<PlayPurchase[]>;
}

/** Null where there is no native module (the web preview). */
export const NousBilling = requireOptionalNativeModule<NousBillingModule>('NousBilling');
