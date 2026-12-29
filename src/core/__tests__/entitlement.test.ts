import { Entitlement, NO_WANDERER, OFFLINE_GRACE_MS, Plan, hasWanderer, statusLine, termsLine, yearlySaving } from '../entitlement';

const now = Date.UTC(2027, 0, 10), H = 3600_000;
const e = (p: Partial<Entitlement> = {}): Entitlement => ({ ...NO_WANDERER, active: true, plan: 'monthly', expiresAt: now + 48 * H, willRenew: true, owner: 'kim', checkedAt: now, ...p });

describe('who has Wanderer', () => {
  it('nobody without a subscription; the subscriber while it runs; never a different account', () => {
    expect(hasWanderer(null, now, 'kim')).toBe(false);
    expect(hasWanderer(NO_WANDERER, now, 'kim')).toBe(false);
    expect(hasWanderer(e(), now, 'kim')).toBe(true);
    expect(hasWanderer(e(), now, 'lee')).toBe(false);
    expect(hasWanderer(e(), now, null)).toBe(false);
  });
  it('bought without signing in: works on this phone, signed in or not', () => {
    expect(hasWanderer(e({ owner: null }), now, null)).toBe(true);
    expect(hasWanderer(e({ owner: null }), now, 'kim')).toBe(true);
  });
  it('cancelled: until the paid time is up, to the moment', () => {
    const c = e({ willRenew: false });
    expect(hasWanderer(c, c.expiresAt! - 1, 'kim')).toBe(true);
    expect(hasWanderer(c, c.expiresAt!, 'kim')).toBe(false);
  });
  it('out of reception at renewal time: three days of patience, then no more', () => {
    const r = e();
    expect(hasWanderer(r, r.expiresAt! + H, 'kim')).toBe(true);
    expect(hasWanderer(r, r.expiresAt! + OFFLINE_GRACE_MS, 'kim')).toBe(false);
    // the store has been asked since and still says it ended
    expect(hasWanderer(e({ checkedAt: r.expiresAt! + 1 }), r.expiresAt! + H, 'kim')).toBe(false);
  });
  it('complimentary access has no end', () => expect(hasWanderer(e({ expiresAt: null, gift: true }), now * 2, 'kim')).toBe(true));
});

describe('what the buyer is told', () => {
  const y: Plan = { id: 'annual', price: 'A$39.99', amount: 39.99, currency: 'AUD', trialDays: 7 };
  const m: Plan = { id: 'monthly', price: 'A$4.99', amount: 4.99, currency: 'AUD', trialDays: null };
  it('price, length, renewal and how to stop, before buying', () => {
    expect(termsLine(y, 'Google Play')).toBe('Free for 7 days, then A$39.99 a year. Renews automatically each year until you cancel. Cancel any time in Google Play, at least 24 hours before it renews or the trial ends. Payment is taken by Google Play.');
    expect(termsLine(m, 'the App Store')).not.toMatch(/free|trial/i);
  });
  it('the saving is rounded down, and never claimed across currencies', () => {
    expect(yearlySaving([y, m])).toBe(33);
    expect(yearlySaving([{ ...y, currency: 'USD' }, m])).toBeNull();
    expect(yearlySaving([y])).toBeNull();
  });
  it('says plainly when it is cancelled, in trial, or not paid', () => {
    expect(statusLine(e({ willRenew: false }), now)).toMatch(/Cancelled.*won’t be charged again/);
    expect(statusLine(e({ trial: true }), now)).toMatch(/Free trial until 12 Jan 2027/);
    expect(statusLine(e({ paymentProblem: true }), now)).toMatch(/couldn’t take your last payment/);
  });
});
