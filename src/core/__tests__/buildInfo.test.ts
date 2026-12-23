import { buildLabel, versionFor } from '../buildInfo';
const config = require('../../../app.config.js');

test('the visible version matches the release file name', () => {
  process.env.RLT_BUILD_NUMBER = '47';
  const c = config({ config: { version: '1.0.0', android: { versionCode: 1 }, ios: {}, extra: {} } });
  delete process.env.RLT_BUILD_NUMBER;
  expect(c.version).toBe(versionFor(47));
  expect(c.android.versionCode).toBe(47);
  expect(c.ios.buildNumber).toBe('47');
});

test('local builds keep the app.json version', () => {
  const c = config({ config: { version: '1.0.0', android: { versionCode: 1 }, ios: {}, extra: {} } });
  expect(c.version).toBe('1.0.0');
});

test('build label', () => {
  expect(buildLabel({ version: '1.0.47', build: 47, commit: 'abcdef0123' })).toBe('Version 1.0.47 · abcdef0');
  expect(buildLabel({ version: '1.0.0', build: null, commit: null })).toBe('Version 1.0.0');
});
