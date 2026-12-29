import { STORE } from './release';

/**
 * In-app purchase (docs/BILLING_PLAN.md). There are three ways a build can be made:
 *
 *  - 'revenuecat': only when a public RevenueCat key is given at build time (EXPO_PUBLIC_RC_KEY_*).
 *                  No key exists yet. Real charges are only possible once the products are on sale in
 *                  the stores AND a build carries a key; both need the owner's approval.
 *  - 'practice':   the founder's test build. The whole buying flow against a pretend store on this
 *                  phone. No store is contacted and no money can move.
 *  - 'none':       a store build without a key. Wanderer isn't sold, and its features are open to
 *                  everyone, rather than locked behind something nobody can buy.
 *
 * Never put a key in this file.
 */
export type BillingProvider = 'none' | 'revenuecat' | 'practice';

export const RC_KEYS = {
  ios: process.env.EXPO_PUBLIC_RC_KEY_IOS || null,
  android: process.env.EXPO_PUBLIC_RC_KEY_ANDROID || null,
};

export function providerFor(os: string, store: boolean = STORE, keys: { ios: string | null; android: string | null } = RC_KEYS): BillingProvider {
  const key = os === 'ios' ? keys.ios : os === 'android' ? keys.android : null;
  if (key) return 'revenuecat';
  return store ? 'none' : 'practice';
}

export const BILLING = {
  /** live payments: false until the owner approves them. Nothing in the app reads a remote switch. */
  live: false,
  entitlement: 'wanderer',
  products: { monthly: 'wanderer_monthly', annual: 'wanderer_annual' },
  /** proposed; the real price and trial shown to a buyer always come from the store */
  proposed: { monthly: 4.99, annual: 39.99, currency: 'AUD', trialDays: 7 },
} as const;

export const MANAGE_URL = {
  ios: 'https://apps.apple.com/account/subscriptions',
  android: 'https://play.google.com/store/account/subscriptions?package=app.roadlesstravelled',
} as const;
