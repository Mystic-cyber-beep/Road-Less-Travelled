import type { BuyResult, Entitlement, Plan, PlanId } from '../../core/entitlement';

/** What the app needs from whoever sells Wanderer. `account` is the app account's id, or null. */
export interface Seller {
  start(account: string | null, changed: (e: Entitlement) => void): Promise<void>;
  setAccount(account: string | null): Promise<Entitlement>;
  plans(): Promise<Plan[]>;
  /** `from`: the plan they have now, when changing plans */
  buy(plan: PlanId, from?: PlanId | null): Promise<BuyResult>;
  restore(): Promise<Entitlement>;
  refresh(): Promise<Entitlement>;
}
