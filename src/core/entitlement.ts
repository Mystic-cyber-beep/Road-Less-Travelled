/**
 * Who has Wanderer, worked out the same way whatever sold it. Pure: no storage, no network.
 * Only the extra features depend on this. Journeys, roads, places, photos and exports never do.
 */
export type PlanId = 'monthly' | 'annual';

export interface Plan {
  id: PlanId;
  /** as the store writes it, in the buyer's own currency */
  price: string;
  amount: number;
  currency: string;
  /** days free before the first charge, when this person can have them */
  trialDays: number | null;
}

export interface Entitlement {
  active: boolean;
  plan: PlanId | null;
  /** when the paid (or free) period ends; null = no end date (complimentary access) */
  expiresAt: number | null;
  willRenew: boolean;
  trial: boolean;
  /** the store couldn't take the last payment and is trying again */
  paymentProblem: boolean;
  /** the app account it belongs to; null = bought without signing in */
  owner: string | null;
  /** a test purchase: no money moved */
  test: boolean;
  gift: boolean;
  /** when the store was last asked */
  checkedAt: number;
}

export const NO_WANDERER: Entitlement = { active: false, plan: null, expiresAt: null, willRenew: false, trial: false, paymentProblem: false, owner: null, test: false, gift: false, checkedAt: 0 };

/** Out of reception when a renewal falls due: carry on this long before asking to be online. */
export const OFFLINE_GRACE_MS = 3 * 24 * 3600_000;

/** `account` = who is signed in to the app now (null: nobody). */
export function hasWanderer(e: Entitlement | null | undefined, now: number, account: string | null): boolean {
  if (!e?.active) return false;
  // bought by one app account, and a different one is signed in: not theirs
  if (e.owner && e.owner !== account) return false;
  if (e.expiresAt == null) return true;
  if (now < e.expiresAt) return true;
  // past its end: only a renewal nobody could check yet counts, and not for long
  return e.willRenew && e.checkedAt < e.expiresAt && now < e.expiresAt + OFFLINE_GRACE_MS;
}

export type BuyResult =
  | { kind: 'bought'; entitlement: Entitlement }
  | { kind: 'cancelled' }
  /** waiting for a parent, a bank or a cash payment */
  | { kind: 'pending' }
  | { kind: 'failed'; reason: string };

/** "12 Jan 2027" */
const day = (ms: number) => new Date(ms).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

/** One plain line about the person's own subscription. */
export function statusLine(e: Entitlement, now: number): string {
  if (e.gift) return e.expiresAt ? `Complimentary access until ${day(e.expiresAt)}.` : 'Complimentary access.';
  if (e.expiresAt == null) return 'Active.';
  if (e.paymentProblem) return `The store couldn’t take your last payment. Update your payment details by ${day(e.expiresAt)} to keep Wanderer.`;
  if (now >= e.expiresAt) return 'We couldn’t check your renewal yet. Connect to the internet to keep Wanderer.';
  if (!e.willRenew) return `Cancelled. You have Wanderer until ${day(e.expiresAt)}, and won’t be charged again.`;
  return e.trial ? `Free trial until ${day(e.expiresAt)}, then your plan starts and you’re charged.` : `Renews on ${day(e.expiresAt)}.`;
}

/** What someone agrees to when they press the button: written out in full beside it. */
export function termsLine(p: Plan, storeName: string): string {
  const every = p.id === 'annual' ? 'year' : 'month';
  const start = p.trialDays ? `Free for ${p.trialDays} days, then ${p.price} a ${every}.` : `${p.price} a ${every}.`;
  return `${start} Renews automatically each ${every} until you cancel. Cancel any time in ${storeName}, at least 24 hours before it renews${p.trialDays ? ' or the trial ends' : ''}. Payment is taken by ${storeName}.`;
}

/** Whole percent saved by paying yearly, or null when the plans can't be compared fairly. */
export function yearlySaving(plans: Plan[]): number | null {
  const m = plans.find((p) => p.id === 'monthly'), y = plans.find((p) => p.id === 'annual');
  if (!m || !y || m.currency !== y.currency || m.amount <= 0) return null;
  const pct = Math.floor((1 - y.amount / (m.amount * 12)) * 100);
  return pct > 0 ? pct : null;
}
