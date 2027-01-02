/** What the app says it does between trips has to be what that version does: the store version on Android runs nothing (config/release.ts, WATCH_ASLEEP). */
import { readFileSync } from 'fs';
import { join } from 'path';

const words = (os: string, store: boolean) => {
  let said = '';
  const was = process.env.EXPO_PUBLIC_STORE;
  if (store) process.env.EXPO_PUBLIC_STORE = '1'; else delete process.env.EXPO_PUBLIC_STORE;
  jest.isolateModules(() => { (require('react-native') as typeof import('react-native')).Platform.OS = os as 'android'; said = (require('../autoTrack') as typeof import('../autoTrack')).between(); });
  if (was === undefined) delete process.env.EXPO_PUBLIC_STORE; else process.env.EXPO_PUBLIC_STORE = was;
  return said;
};

test('each version says what it does between trips', () => {
  expect(words('android', true)).toMatch(/^nothing of the app runs between trips/);
  expect(words('android', true)).not.toMatch(/rough positions/);
  expect(words('android', false)).toMatch(/rough positions/);
  for (const store of [true, false]) expect(words('ios', store)).not.toMatch(/nothing of the app|mobile network/);
});

test('every page that explains it uses those words, and none has its own', () => {
  for (const page of ['auto-recording', 'privacy', 'tracking-help']) {
    const s = readFileSync(join(__dirname, '../../app', `${page}.tsx`), 'utf8');
    expect(s).toContain('on, {between()}');
    expect(s).not.toMatch(/rough, low-power positions|checks where you are between trips/);
  }
});
