/**
 * In-app purchase: switched OFF. This is only the shape the billing code will use, so the plan in
 * docs/BILLING_PLAN.md can be reviewed against real names. There is no billing SDK in the app, no
 * store keys and nothing can be charged. Turning it on needs the owner's approval, store accounts,
 * sandbox testing and a new build; it can't be switched on remotely.
 *
 * Never put keys here. When the time comes, the public SDK key is read from build-time config
 * (EXPO_PUBLIC_*) set in CI, and only the sandbox key until live payments are approved.
 */
export type BillingProvider = 'none' | 'revenuecat' | 'native';

export const BILLING = {
  /** master switch: false in every build until the owner approves live payments */
  enabled: false,
  provider: 'none' as BillingProvider,
  /** purchases may only ever go to the stores' sandbox / test environments while this is true */
  sandboxOnly: true,
  entitlement: 'wanderer',
  products: {
    monthly: 'wanderer_monthly',
    annual: 'wanderer_annual',
  },
  trialDays: 7,
} as const;

/** Whether a purchase screen may be shown at all. Always false in this build. */
export function billingAvailable(): boolean {
  return BILLING.enabled && BILLING.provider !== 'none';
}
