import { store } from '../../state/store';
import { kvGet } from '../../data/db';
import { practice, PRACTICE_PERIOD_MS } from '../billing/practice';
import { planOf, readCustomer, readFailure, trialOf } from '../billing/revenuecat';
import { buyWanderer, loadEntitlement, plans, refreshWanderer, restoreWanderer, setWandererPreview, startWanderer, wandererOn } from '../wanderer';

const on = () => wandererOn(store.get());
const settle = () => new Promise((r) => setTimeout(r, 30));
const signIn = async (id: string | null) => {
  store.set({ me: { ...store.get().me, id: id ?? store.get().me.id }, cloud: { ...store.get().cloud, signedIn: !!id } });
  await settle();
};
let clock: jest.SpyInstance | null = null;
const later = (ms: number) => { const t = Date.now() + ms; clock?.mockRestore(); clock = jest.spyOn(Date, 'now').mockReturnValue(t); };

beforeEach(async () => { clock?.mockRestore(); clock = null; await signIn(null); await startWanderer(); await practice.reset(); await setWandererPreview(false); });
afterAll(() => clock?.mockRestore());

describe('buying Wanderer in the practice store', () => {
  it('starts locked; a trial opens it and is remembered after a restart', async () => {
    expect(on()).toBe(false);
    expect((await plans()).map((p) => [p.id, p.price, p.trialDays])).toEqual([['annual', 'A$39.99', 7], ['monthly', 'A$4.99', 7]]);
    const r = await buyWanderer('monthly');
    expect(r).toMatchObject({ kind: 'bought', entitlement: { trial: true, test: true, willRenew: true } });
    expect(on()).toBe(true);
    await settle();
    store.set({ entitlement: null });
    await loadEntitlement(); // what opening the app does, with no store
    expect(on()).toBe(true);
  });

  it.each([['cancel', 'cancelled'], ['declined', 'failed'], ['pending', 'pending']] as const)('%s: nothing is unlocked, and the next try works', async (next, kind) => {
    await practice.next(next);
    expect((await buyWanderer('annual')).kind).toBe(kind);
    expect(on()).toBe(false);
    expect((await buyWanderer('annual')).kind).toBe('bought');
  });

  it('two quick presses buy once', async () => {
    const [a, b] = await Promise.all([buyWanderer('monthly'), buyWanderer('monthly')]);
    expect([a.kind, b.kind].sort()).toEqual(['bought', 'cancelled']);
  });

  it('renews, then after cancelling runs to the end and stops', async () => {
    await buyWanderer('monthly');
    later(PRACTICE_PERIOD_MS + 1000);
    await refreshWanderer();
    expect(store.get().entitlement).toMatchObject({ active: true, trial: false });
    await practice.cancelRenewal();
    expect(on()).toBe(true);
    later(PRACTICE_PERIOD_MS + 1000);
    await refreshWanderer();
    expect(on()).toBe(false);
  });

  it('a failed payment keeps it until the paid time ends', async () => {
    await buyWanderer('monthly');
    await practice.failPayment();
    expect(on()).toBe(true);
    expect(store.get().entitlement!.paymentProblem).toBe(true);
    later(PRACTICE_PERIOD_MS + 1000);
    await refreshWanderer();
    expect(on()).toBe(false);
  });

  it('one trial each', async () => {
    await buyWanderer('monthly');
    await practice.expireNow();
    expect((await plans())[0].trialDays).toBeNull();
    expect(await buyWanderer('monthly')).toMatchObject({ entitlement: { trial: false } });
  });

  it('belongs to the account that bought it; Restore moves it to the one asking', async () => {
    await signIn('kim');
    await buyWanderer('annual');
    expect(on()).toBe(true);
    await signIn('lee');
    expect(on()).toBe(false);
    await signIn('kim');
    expect(on()).toBe(true);
    await signIn('lee');
    expect(await restoreWanderer()).toBe(true);
    expect(on()).toBe(true);
    await signIn('kim');
    expect(on()).toBe(false);
  });

  it('restoring with nothing bought says so', async () => { expect(await restoreWanderer()).toBe(false); });

  it('a store that stops answering takes nothing away', async () => {
    await buyWanderer('annual');
    const broken = jest.spyOn(practice, 'refresh').mockRejectedValue(new Error('offline'));
    await refreshWanderer();
    broken.mockRestore();
    expect(on()).toBe(true);
    expect((await kvGet<any>('wanderer:entitlement', null)).active).toBe(true);
  });

  it('a store build with nothing to sell locks nothing', () => {
    expect(wandererOn(store.get(), Date.now(), 'none')).toBe(true);
    expect(wandererOn(store.get(), Date.now(), 'revenuecat')).toBe(false);
  });
});

describe('reading the real stores (through RevenueCat)', () => {
  const now = 1_800_000_000_000;
  const ent = (p: object) => ({ entitlements: { active: { wanderer: { productIdentifier: 'wanderer_annual:yearly', expirationDateMillis: now + 1000, willRenew: true, periodType: 'TRIAL', billingIssueDetectedAtMillis: null, isSandbox: true, store: 'PLAY_STORE', ...p } } } }) as any;
  it('a subscriber, a gift, and nobody', () => {
    expect(readCustomer(ent({}), 'kim', now)).toMatchObject({ active: true, plan: 'annual', trial: true, test: true, gift: false, owner: 'kim' });
    expect(readCustomer(ent({ store: 'PROMOTIONAL', productIdentifier: 'rc_promo_wanderer', expirationDateMillis: null }), null, now)).toMatchObject({ gift: true, plan: null, expiresAt: null });
    expect(readCustomer({ entitlements: { active: {} } } as any, 'kim', now).active).toBe(false);
  });
  it('plan names on both stores', () => { expect([planOf('wanderer_monthly'), planOf('wanderer_annual:yearly'), planOf('other')]).toEqual(['monthly', 'annual', null]); });
  it('a trial is only promised to someone who can have it', () => {
    const ios = { introPrice: { price: 0, cycles: 1, periodUnit: 'WEEK', periodNumberOfUnits: 1 }, defaultOption: null } as any;
    expect(trialOf(ios, 'ios', true)).toBe(7);
    expect(trialOf(ios, 'ios', false)).toBeNull();
    expect(trialOf({ introPrice: null, defaultOption: { freePhase: { billingPeriod: { unit: 'DAY', value: 7 } } } } as any, 'android', false)).toBe(7);
    expect(trialOf({ introPrice: null, defaultOption: { freePhase: null } } as any, 'android', true)).toBeNull();
  });
  it('backing out isn’t an error, waiting isn’t a purchase, and no failure claims a charge', () => {
    expect(readFailure({ userCancelled: true }).kind).toBe('cancelled');
    expect(readFailure({ code: '20' }).kind).toBe('pending');
    expect(readFailure({ code: '10' })).toMatchObject({ kind: 'failed', reason: expect.stringMatching(/haven’t been charged/) });
    expect(readFailure({ code: '2' })).toMatchObject({ kind: 'failed', reason: expect.stringMatching(/Restore purchases/) });
  });
});
