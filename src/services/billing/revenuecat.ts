import type { CustomerInfo, PurchasesPackage, PurchasesStoreProduct } from 'react-native-purchases';
import { Platform } from 'react-native';
import { BILLING, RC_KEYS } from '../../config/billing';
import { BuyResult, Entitlement, NO_WANDERER, Plan, PlanId } from '../../core/entitlement';
import type { Seller } from './types';

/**
 * Google Play and the App Store, through RevenueCat (it checks receipts and carries a purchase between
 * iPhone and Android for one app account). It is given the app account's random id and nothing else: no
 * name, email, location or advertising id. Loaded only when a build carries a key.
 */
const rc = () => (require('react-native-purchases') as typeof import('react-native-purchases')).default;

export const planOf = (productId: string | null | undefined): PlanId | null =>
  !productId ? null : productId.split(':')[0] === BILLING.products.annual ? 'annual' : productId.split(':')[0] === BILLING.products.monthly ? 'monthly' : null;

export function readCustomer(info: Pick<CustomerInfo, 'entitlements'>, account: string | null, now: number): Entitlement {
  const e = info.entitlements.active[BILLING.entitlement];
  if (!e) return { ...NO_WANDERER, checkedAt: now };
  return {
    active: true, plan: planOf(e.productIdentifier), expiresAt: e.expirationDateMillis, willRenew: e.willRenew,
    trial: e.periodType === 'TRIAL', paymentProblem: !!e.billingIssueDetectedAtMillis, owner: account,
    test: e.isSandbox, gift: e.store === 'PROMOTIONAL', checkedAt: now,
  };
}

const DAYS: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };
/** free days this product offers this person: Google already leaves out offers they've used; Apple is asked separately */
export function trialOf(p: Pick<PurchasesStoreProduct, 'defaultOption' | 'introPrice'>, os: string, eligible: boolean): number | null {
  if (os === 'android') {
    const f = p.defaultOption?.freePhase;
    return f ? (DAYS[f.billingPeriod.unit] ?? 0) * f.billingPeriod.value || null : null;
  }
  const i = p.introPrice;
  return i && i.price === 0 && eligible ? (DAYS[i.periodUnit] ?? 0) * i.periodNumberOfUnits * Math.max(1, i.cycles) || null : null;
}

export function readFailure(e: any): BuyResult {
  const code = String(e?.code ?? '');
  if (e?.userCancelled || code === '1') return { kind: 'cancelled' };
  if (code === '20') return { kind: 'pending' };
  if (code === '10' || code === '35') return { kind: 'failed', reason: 'No connection. You haven’t been charged. Try again when you’re online.' };
  if (code === '3') return { kind: 'failed', reason: 'Purchases are switched off on this phone.' };
  if (code === '6') return { kind: 'failed', reason: 'You already have this. Tap Restore purchases.' };
  if (code === '7') return { kind: 'failed', reason: 'This subscription belongs to another account in the app. Sign in to that account, or tap Restore purchases.' };
  return { kind: 'failed', reason: 'The store couldn’t complete the purchase. If you were charged, tap Restore purchases.' };
}

let account: string | null = null;
let packages: Partial<Record<PlanId, PurchasesPackage>> = {};
const read = (i: CustomerInfo) => readCustomer(i, account, Date.now());

export const revenuecat: Seller = {
  async start(a, changed) {
    account = a;
    const P = rc();
    P.configure({ apiKey: (Platform.OS === 'ios' ? RC_KEYS.ios : RC_KEYS.android)!, appUserID: a });
    P.addCustomerInfoUpdateListener((i) => changed(read(i)));
    changed(read(await P.getCustomerInfo()));
  },
  async setAccount(a) {
    if (a === account) return this.refresh();
    const P = rc();
    // logOut fails when nobody is logged in; that is already the state wanted
    const info = a ? (await P.logIn(a)).customerInfo : await P.logOut().catch(() => P.getCustomerInfo());
    account = a;
    return read(info);
  },
  async plans(): Promise<Plan[]> {
    const P = rc();
    const o = (await P.getOfferings()).current;
    packages = { ...(o?.annual ? { annual: o.annual } : {}), ...(o?.monthly ? { monthly: o.monthly } : {}) };
    const list = Object.entries(packages) as [PlanId, PurchasesPackage][];
    const ok = Platform.OS === 'ios' && list.length ? await P.checkTrialOrIntroductoryPriceEligibility(list.map(([, p]) => p.product.identifier)).catch(() => ({} as any)) : {};
    return list.map(([id, p]) => ({
      id, price: p.product.priceString, amount: p.product.price, currency: p.product.currencyCode,
      trialDays: trialOf(p.product, Platform.OS, ok[p.product.identifier]?.status === 2),
    }));
  },
  async buy(plan, from) {
    const p = packages[plan];
    if (!p) return { kind: 'failed', reason: 'The store didn’t offer this plan. Try again in a moment.' };
    try {
      const { customerInfo } = await rc().purchasePackage(p, null,
        // Google needs telling which subscription is being replaced, or it would sell a second one; Apple knows
        Platform.OS === 'android' && from && from !== plan ? { oldProductIdentifier: BILLING.products[from] } : null);
      const entitlement = read(customerInfo);
      return entitlement.active ? { kind: 'bought', entitlement } : { kind: 'pending' };
    } catch (e) { return readFailure(e); }
  },
  restore: async () => read(await rc().restorePurchases()),
  async refresh() { await rc().invalidateCustomerInfoCache().catch(() => {}); return read(await rc().getCustomerInfo()); },
};
