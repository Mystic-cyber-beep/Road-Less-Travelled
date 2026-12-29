import * as fs from 'fs';
import * as path from 'path';
import { BILLING, RC_KEYS, providerFor } from '../config/billing';

const root = path.join(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
function files(dir: string): string[] {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : /\.(ts|tsx|js|mjs|json|yml|sh)$/.test(e.name) ? [`${dir}/${e.name}`] : []));
}

describe('nobody can be charged until the owner says so', () => {
  it('live payments are off and no key is built in', () => {
    expect(BILLING.live).toBe(false);
    expect(RC_KEYS).toEqual({ ios: null, android: null });
  });

  it('without a key the test build uses the practice store, and a store build sells nothing', () => {
    const none = { ios: null, android: null };
    for (const os of ['ios', 'android']) {
      expect(providerFor(os, false, none)).toBe('practice');
      expect(providerFor(os, true, none)).toBe('none');
    }
    expect(providerFor('ios', true, { ios: 'x', android: null })).toBe('revenuecat');
    expect(providerFor('android', true, { ios: 'x', android: null })).toBe('none');
  });

  it('the practice store has no way to reach a shop or the network', () => {
    expect(read('src/services/billing/practice.ts')).not.toMatch(/fetch\(|react-native-purchases|https?:/);
  });

  it('the real store code is loaded in one place only, and only when a key is there', () => {
    const users = files('src').filter((f) => !f.includes('__tests__') && /require\(['"]react-native-purchases|from ['"]react-native-purchases/.test(read(f)));
    expect(users).toEqual(['src/services/billing/revenuecat.ts']);
    expect(read('src/services/billing/revenuecat.ts')).not.toMatch(/^import (?!type)[^\n]*react-native-purchases/m);
  });

  it('no store key or private key is in the repository', () => {
    for (const f of [...files('src'), ...files('scripts'), ...files('.github'), ...files('plugins'), 'app.json', 'app.config.js']) {
      const s = read(f);
      if (/\b(appl|goog|amzn|sk|test|rcb)_[A-Za-z0-9]{16,}/.test(s) || /PRIVATE KEY-----\s*[A-Za-z0-9+/]{40}/.test(s)) throw new Error(`key-like text in ${f}`);
    }
  });
});

test('the iPhone purchase library is the version the app asks for', () => {
  const spec = require('node:fs').readFileSync('node_modules/react-native-purchases/RNPurchases.podspec', 'utf8');
  expect(/PurchasesHybridCommon", '([\d.]+)'/.exec(spec)?.[1]).toBe(require('../../plugins/withPurchasesPods').HYBRID);
});
