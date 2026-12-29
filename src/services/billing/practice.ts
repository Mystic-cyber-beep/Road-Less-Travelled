import { BILLING } from '../../config/billing';
import { BuyResult, Entitlement, NO_WANDERER, Plan, PlanId } from '../../core/entitlement';
import { kvGet, kvSet } from '../../data/db';
import type { Seller } from './types';

/**
 * A pretend store on this phone, for the founder's test build and the automatic checks. It follows the
 * real stores' rules (trial, renewal, cancel, failed payment, restore, one app account per purchase)
 * with days squeezed into minutes. It has no network code, so no money can move.
 */
export type Outcome = 'ok' | 'cancel' | 'declined' | 'pending';
interface Sub { owner: string | null; plan: PlanId; until: number; willRenew: boolean; trial: boolean; problem: boolean }
interface Till { sub: Sub | null; hadTrial: boolean; next: Outcome }

const KEY = 'billing:practice';
/** one practice "month" or trial lasts this long, a "year" twelve times as long */
export const PRACTICE_PERIOD_MS = 5 * 60_000;
const periodOf = (p: PlanId, trial: boolean) => (trial || p === 'monthly' ? PRACTICE_PERIOD_MS : PRACTICE_PERIOD_MS * 12);

let account: string | null = null;
let tell: (e: Entitlement) => void = () => {};
const till = () => kvGet<Till>(KEY, { sub: null, hadTrial: false, next: 'ok' });

/** renewals that fell due since the last look */
function settle(t: Till, now: number): Till {
  const s = t.sub;
  if (!s || now < s.until || !s.willRenew || s.problem) return t;
  const step = periodOf(s.plan, false);
  return { ...t, sub: { ...s, trial: false, until: s.until + Math.ceil((now - s.until + 1) / step) * step } };
}

function view(t: Till, now: number): Entitlement {
  const s = t.sub;
  if (!s || now >= s.until || (s.owner && s.owner !== account)) return { ...NO_WANDERER, test: true, checkedAt: now };
  return { active: true, plan: s.plan, expiresAt: s.until, willRenew: s.willRenew, trial: s.trial, paymentProblem: s.problem, owner: s.owner, test: true, gift: false, checkedAt: now };
}

async function look(change?: (t: Till, now: number) => Till): Promise<Entitlement> {
  const now = Date.now();
  let t = settle(await till(), now);
  if (change) t = change(t, now);
  await kvSet(KEY, t);
  const e = view(t, now);
  tell(e);
  return e;
}

export const practice: Seller & {
  /** what the next purchase does */
  next(o: Outcome): Promise<void>;
  cancelRenewal(): Promise<Entitlement>;
  failPayment(): Promise<Entitlement>;
  expireNow(): Promise<Entitlement>;
  reset(): Promise<Entitlement>;
} = {
  async start(a, changed) { account = a; tell = changed; await look(); },
  async setAccount(a) { account = a; return look(); },
  async plans(): Promise<Plan[]> {
    const { hadTrial } = await till();
    const { monthly, annual, currency, trialDays } = BILLING.proposed;
    const t = hadTrial ? null : trialDays;
    return [
      { id: 'annual', price: `A$${annual}`, amount: annual, currency, trialDays: t },
      { id: 'monthly', price: `A$${monthly}`, amount: monthly, currency, trialDays: t },
    ];
  },
  async buy(plan): Promise<BuyResult> {
    const t = await till();
    if (t.next !== 'ok') {
      await kvSet(KEY, { ...t, next: 'ok' });
      if (t.next === 'cancel') return { kind: 'cancelled' };
      if (t.next === 'pending') return { kind: 'pending' };
      return { kind: 'failed', reason: 'The payment was declined. You haven’t been charged.' };
    }
    const entitlement = await look((x, now) => {
      const trial = !x.hadTrial;
      return { ...x, hadTrial: true, sub: { owner: account, plan, until: now + periodOf(plan, trial), willRenew: true, trial, problem: false } };
    });
    return { kind: 'bought', entitlement };
  },
  /** as the real stores do: the purchase moves to the app account that asks for it */
  restore: () => look((t) => (t.sub ? { ...t, sub: { ...t.sub, owner: account } } : t)),
  refresh: () => look(),
  async next(o) { await kvSet(KEY, { ...(await till()), next: o }); },
  cancelRenewal: () => look((t) => (t.sub ? { ...t, sub: { ...t.sub, willRenew: false } } : t)),
  failPayment: () => look((t) => (t.sub ? { ...t, sub: { ...t.sub, problem: true } } : t)),
  expireNow: () => look((t, now) => (t.sub ? { ...t, sub: { ...t.sub, willRenew: false, until: now - 1 } } : t)),
  reset: () => look(() => ({ sub: null, hadTrial: false, next: 'ok' })),
};
