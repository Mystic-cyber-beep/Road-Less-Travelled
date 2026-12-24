import * as fs from 'fs';
import * as path from 'path';
import { BILLING, billingAvailable } from '../config/billing';

describe('billing stays switched off', () => {
  it('is disabled, sandbox-only and has no provider', () => {
    expect(BILLING.enabled).toBe(false);
    expect(BILLING.sandboxOnly).toBe(true);
    expect(BILLING.provider).toBe('none');
    expect(billingAvailable()).toBe(false);
  });

  it('no billing SDK is installed and no store keys are in the source', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8'));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(deps.filter((d) => /purchases|revenuecat|react-native-iap|expo-iap|billing/i.test(d))).toEqual([]);
    // RevenueCat public keys start appl_/goog_/amzn_; Google Play service-account keys are JSON with a private key
    const src = fs.readFileSync(path.join(__dirname, '../config/billing.ts'), 'utf8');
    expect(src).not.toMatch(/\b(appl|goog|amzn|sk)_[A-Za-z0-9]{10,}/);
    expect(src).not.toMatch(/PRIVATE KEY/);
  });
});
