/** One press for drives turns walks on too, and a "no" to walks is kept. Android and iPhone, the store version and the family's. */
import * as fs from 'fs';
import * as path from 'path';
jest.setTimeout(60_000);
const g = globalThis as any;
g.fetch = jest.fn(async () => { throw new TypeError('Network request failed'); });
const mockMay = { motion: true };
jest.mock('../../../modules/rlt-motion', () => ({
  motionAvailable: () => true, motionPermission: () => mockMay.motion, motionOn: () => true, startMotion: async () => 'ok', stopMotion: async () => {}, mayTell: () => true, endNotice: () => true,
  motionEventsRaw: () => '[]', appExitsRaw: () => '[]', asleepFor: () => {}, stepWatch: () => {}, quickLooks: () => 'ok', watchFor: () => {},
}));
const was = process.env.EXPO_PUBLIC_STORE;
afterAll(async () => { if (was === undefined) delete process.env.EXPO_PUBLIC_STORE; else process.env.EXPO_PUBLIC_STORE = was; g.__answer = undefined; g.__loc.background = true; await new Promise((r) => setTimeout(r, 1500)); });

describe.each([['android', false], ['android', true], ['ios', false], ['ios', true]] as const)('%s, store version: %s', (os, store) => {
  let auto: typeof import('../autoTrack'), app: typeof import('../../state/store'), db: typeof import('../../data/db'), RN: any, phoneAsked: string[];
  const now = () => app.store.get().autoTrack, said = () => g.__alerts.map((a: any) => a.title), steps = () => db.kvGet('walk:steps', false);
  /** the app opened again, with what the phone kept */
  const open = () => {
    jest.resetModules(); RN = require('react-native'); RN.Platform.OS = os;
    RN.PermissionsAndroid.request = async (p: string) => { phoneAsked.push(p); mockMay.motion = true; return RN.PermissionsAndroid.RESULTS?.GRANTED ?? 'granted'; };
    RN.PermissionsAndroid.RESULTS ??= { GRANTED: 'granted' };
    auto = require('../autoTrack'); app = require('../../state/store'); db = require('../../data/db');
  };
  beforeEach(() => {
    if (store) process.env.EXPO_PUBLIC_STORE = '1'; else delete process.env.EXPO_PUBLIC_STORE;
    require('expo-sqlite').__resetAll(); require('expo-location'); require('react-native'); Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false, background: true });
    g.__alerts.length = 0; g.__answer = undefined; mockMay.motion = true; phoneAsked = []; open();
  });

  test('drives on: walks on with them, and steps are not counted by it', async () => {
    expect((await auto.enableAutoTrack('drives', true)).ok).toBe(true);
    expect(now()).toMatchObject({ enabled: true, walks: true }); expect(await steps()).toBe(false); expect(phoneAsked).toEqual([]);
  });
  test('walks switched off stays off: after closing the app, and when drives go off and on again', async () => {
    await auto.enableAutoTrack('drives', true); await auto.disableAutoTrack('walks');
    open(); await auto.loadAutoTrack(); expect(now()).toMatchObject({ enabled: true, walks: false });
    expect(await auto.walksForEarlier()).toBe(false);
    await auto.disableAutoTrack('drives'); await auto.enableAutoTrack('drives', true);
    expect(now()).toMatchObject({ enabled: true, walks: false });
  });
  test('drives off: walks that only came along go too, and nothing is left watching; walks chosen by their own switch stay', async () => {
    await auto.enableAutoTrack('drives', true); await auto.disableAutoTrack('drives');
    expect(auto.watchingOn(now())).toBe(false); expect(g.__loc.geofence).toBeNull();
    await auto.enableAutoTrack('drives', true); expect(now().walks).toBe(true); // that was no "no" to walks
    await auto.enableAutoTrack('walks', true); await auto.disableAutoTrack('drives'); expect(now()).toMatchObject({ enabled: false, walks: true });
  });
  test('no location all the time: neither goes on', async () => {
    g.__loc.background = false; g.__answer = 'Not now';
    expect((await auto.enableAutoTrack('drives', true)).ok).toBe(false); expect(auto.watchingOn(now())).toBe(false);
  });
  test('the phone’s question about movement: only Android has one here, in plain words first, and a no still records', async () => {
    mockMay.motion = false; g.__answer = 'Not now';
    await auto.enableAutoTrack('drives', true);
    expect(said()).toEqual(os === 'android' ? ['Notice when you set off'] : []); expect(phoneAsked).toEqual([]); expect(now()).toMatchObject({ enabled: true, walks: true });
    if (os === 'ios') return;
    expect(g.__alerts[0].text).toMatch(/physical activity/); g.__answer = 'Continue';
    await auto.enableAutoTrack('drives', true); expect(phoneAsked).toEqual(['android.permission.ACTIVITY_RECOGNITION']);
  });
  test('somebody with drives on already: walks join when the phone allows it, said once, nothing asked', async () => {
    await auto.enableAutoTrack('drives'); expect(now().walks).toBeUndefined();
    open(); await auto.loadAutoTrack();
    RN.AppState.currentState = 'background'; expect(await auto.walksForEarlier()).toBe(false); RN.AppState.currentState = 'active';
    expect(await auto.walksForEarlier()).toBe(true);
    expect(now()).toMatchObject({ enabled: true, walks: true }); expect(app.store.get().toast?.text).toMatch(/Your walks record by themselves now too/);
    expect((await auto.autoLog()).filter((x) => x.e === 'walks-too')).toHaveLength(1);
    expect(said()).toEqual([]); expect(phoneAsked).toEqual([]); expect(await steps()).toBe(false);
    if (os === 'android' && store) expect(g.__loc.geofence.regions[0].radius).toBe(150); // asleep, the smaller zone for walks is set now, not after the next trip
    open(); await auto.loadAutoTrack(); expect(await auto.walksForEarlier()).toBe(false); expect(app.store.get().toast).toBeNull();
  });
  test('…but not where the phone doesn’t allow it, where walks were switched off, or where drives are off', async () => {
    await auto.enableAutoTrack('drives');
    if (os === 'android') { mockMay.motion = false; expect(await auto.walksForEarlier()).toBe(false); mockMay.motion = true; }
    g.__loc.background = false; expect(await auto.walksForEarlier()).toBe(false); g.__loc.background = true;
    await auto.disableAutoTrack('walks'); expect(await auto.walksForEarlier()).toBe(false); expect(now().walks).toBe(false);
    await auto.disableAutoTrack('drives'); expect(await auto.walksForEarlier()).toBe(false);
    expect(said()).toEqual([]); expect(app.store.get().toast).toBeNull();
  });
  test('“Delete everything” leaves it as on a new phone', async () => {
    await auto.enableAutoTrack('drives', true); await auto.disableAutoTrack('walks'); await auto.forgetAutoTrack();
    expect(now()).toEqual({ enabled: false, pausedUntil: null }); await auto.enableAutoTrack('drives', true); expect(now().walks).toBe(true);
  });
});

test('the page: the press for drives brings walks, and steps are only ever offered', () => {
  const page = fs.readFileSync(path.join(__dirname, '../../app/auto-recording.tsx'), 'utf8');
  expect(page).toMatch(/enableAutoTrack\(which, true\)/); expect(page.match(/enableSteps\(\)/g)).toHaveLength(1); expect(page).toMatch(/Count my steps', onPress: \(\) => \{ enableSteps/);
});
