import { liveTestServer } from '../config/liveTest';
import { BUILT_IN_SERVER } from '../config/server';

/** The private live-test build: refuses a wrong server, and leaves every other build exactly as it was. */
const appJson = require('../../app.json').expo, appConfig = require('../../app.config.js');
const REF = 'abcdefghijklmnopqrst', URL_ = `https://${REF}.supabase.co`;
const jwt = (c: object) => `x.${Buffer.from(JSON.stringify(c)).toString('base64url')}.y`;
const good = jwt({ role: 'anon', ref: REF });
const NAMES = ['RLT_LIVE_TEST', 'EXPO_PUBLIC_LIVE_TEST_URL', 'EXPO_PUBLIC_LIVE_TEST_KEY', 'EXPO_PUBLIC_SAMPLE_DATA', 'EXPO_PUBLIC_STORE', 'RLT_BUILD_NUMBER', 'GITHUB_SHA'];
const was = Object.fromEntries(NAMES.map((n) => [n, process.env[n]]));
const build = (env: Record<string, string>) => {
  for (const n of NAMES) delete process.env[n];
  Object.assign(process.env, env);
  return appConfig({ config: JSON.parse(JSON.stringify(appJson)) });
};
afterEach(() => { for (const n of NAMES) if (was[n] === undefined) delete process.env[n]; else process.env[n] = was[n]; });

test('a normal or store build is byte for byte what it was before this existed', () => {
  // the config as it was written before the live test
  const before = (n: number, sha: string | null) => JSON.stringify({ ...appJson, version: n ? `1.0.${n}` : appJson.version, android: { ...appJson.android, versionCode: n || appJson.android.versionCode },
    ios: { ...appJson.ios, buildNumber: n ? String(n) : appJson.ios?.buildNumber }, extra: { ...appJson.extra, buildNumber: n || null, commit: sha } });
  expect(JSON.stringify(build({}))).toBe(before(0, null));
  expect(JSON.stringify(build({ RLT_BUILD_NUMBER: '131', GITHUB_SHA: 'abc', EXPO_PUBLIC_STORE: '1' }))).toBe(before(131, 'abc'));
});

test('the live-test build is the same app, marked as a test', () => {
  const c = build({ RLT_LIVE_TEST: '1', EXPO_PUBLIC_LIVE_TEST_URL: URL_, EXPO_PUBLIC_LIVE_TEST_KEY: good });
  expect(c.extra.liveTest).toBe(REF);
  expect([c.android.package, c.ios.bundleIdentifier, c.scheme]).toEqual([appJson.android.package, appJson.ios.bundleIdentifier, appJson.scheme]);
});

const family = BUILT_IN_SERVER!.url, familyRef = /\/\/(\w+)\./.exec(family)![1];
test.each([
  ['the family’s own server', family, jwt({ role: 'anon', ref: familyRef })],
  ['the family’s server with a slash', `${family}/`, 'sb_publishable_abc'],
  ['some other site', 'https://example.com', good],
  ['no encryption', URL_.replace('https', 'http'), good],
  ['a look-alike address', `https://${REF}.supabase.co.example.com`, good],
  ['a secret key', URL_, jwt({ role: 'service_role', ref: REF })],
  ['a new-style secret key', URL_, 'sb_secret_abc'],
  ['the family’s key on the test address', URL_, BUILT_IN_SERVER!.anonKey],
  ['nonsense', URL_, 'hello'],
])('refused both when building and in the app: %s', (_, url, key) => {
  expect(() => build({ RLT_LIVE_TEST: '1', EXPO_PUBLIC_LIVE_TEST_URL: url, EXPO_PUBLIC_LIVE_TEST_KEY: key })).toThrow(/Live test build stopped/);
  expect(liveTestServer(url, key, family)).toBeNull();
});
test('half a configuration is refused too', () => {
  expect(() => build({ RLT_LIVE_TEST: '1' })).toThrow(/stopped/);
  expect(() => build({ EXPO_PUBLIC_LIVE_TEST_URL: URL_, EXPO_PUBLIC_LIVE_TEST_KEY: good })).toThrow(/stopped/);
  expect(() => build({ RLT_LIVE_TEST: '1', EXPO_PUBLIC_LIVE_TEST_URL: URL_, EXPO_PUBLIC_LIVE_TEST_KEY: good, EXPO_PUBLIC_SAMPLE_DATA: '1' })).toThrow(/sample/);
  expect(liveTestServer(URL_, 'sb_publishable_abc', family)).toEqual({ url: URL_, key: 'sb_publishable_abc' });
  expect(liveTestServer(undefined, undefined, family)).toBeNull();
});
