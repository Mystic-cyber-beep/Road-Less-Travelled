/** The first minute: what the phone is asked for, and when; what is kept; and pages that never say "nothing here". */
jest.mock('expo-router', () => ({ router: { dismissTo: jest.fn(), push: jest.fn() } }));
import * as Location from 'expo-location';
import { PermissionsAndroid } from 'react-native';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { EMPTY, FIRST_STEPS, NO_WHEELS, stepAfter, stepBefore, wheelsLook, wheelsOf, willAsk } from '../../core/firstRun';
import { DEFAULT_LOOK, MARKERS } from '../../core/vehicleMarkers';
import { BIG } from '../../data/bigArt';
import { mapState } from '../../state/mapState';
import { store } from '../../state/store';
import { getHere } from '../exploreActions';
import { WAIT_MS, findStart, openMapToStart } from '../firstRun';
import { closeStart, startState } from '../startTrip';
import { askToShowRecording, willAskToShow } from '../tracking';

const fix = (lon: number, lat: number) => ({ coords: { longitude: lon, latitude: lat }, timestamp: Date.now() }) as any;
let ask: jest.SpyInstance, always: jest.SpyInstance;
const phone = (before: boolean, answer: boolean) => {
  let ok = before;
  jest.spyOn(Location, 'getForegroundPermissionsAsync').mockImplementation(async () => ({ granted: ok }) as any);
  ask = jest.spyOn(Location, 'requestForegroundPermissionsAsync').mockImplementation(async () => { ok = answer; return { granted: answer } as any; });
  always = jest.spyOn(Location, 'requestBackgroundPermissionsAsync');
  jest.spyOn(Location, 'getLastKnownPositionAsync').mockResolvedValue(fix(138.6, -34.9));
};
beforeEach(() => { mapState.userPos = null; Object.assign(mapState, { center: [0, 0], zoom: 2 }); });
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); closeStart(); });

test('a page that is only opening never raises the phone’s own question', async () => {
  phone(false, true);
  expect(await getHere({ ask: false })).toBeNull();
  expect(ask).not.toHaveBeenCalled();
  expect(await getHere()).toEqual([138.6, -34.9]); // something was pressed that needs it
  expect(ask).toHaveBeenCalledTimes(1);
});

test('no screen asks for location just by opening', () => {
  const root = join(__dirname, '../..'), found: string[] = [];
  const walk = (d: string): void => { for (const e of readdirSync(join(root, d), { withFileTypes: true })) e.isDirectory() ? walk(join(d, e.name)) : /\.tsx$/.test(e.name) && /getHere\(\)\.then/.test(readFileSync(join(root, d, e.name), 'utf8')) && found.push(join(d, e.name)); };
  walk('app'); walk('components');
  // "Find somewhere nearby" is opened to use where you are; Feed's is its Allow button
  expect(found.sort()).toEqual(['app/(tabs)/feed.tsx', 'app/gem-nearby.tsx']);
});

describe('“Just start from here”', () => {
  test('asks for location once, never “all the time”, and puts the map on you with Start open and nothing recording', async () => {
    phone(false, true);
    expect(await findStart()).toEqual([138.6, -34.9]);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(always).not.toHaveBeenCalled();
    expect(mapState).toMatchObject({ center: [138.6, -34.9], zoom: 15.5 });
    openMapToStart();
    expect(startState()).toMatchObject({ open: true, choice: null });
    expect(store.get().mapRequest).toBeTruthy();
    expect(store.get().recording).toBeNull();
  });
  test('“Don’t allow”: carries on without it, and the map stays where it was', async () => {
    phone(false, false);
    expect(await findStart()).toBeNull();
    expect(mapState.zoom).toBe(2);
  });
  test('a phone that can’t find itself doesn’t hold the door shut', async () => {
    phone(true, true);
    jest.spyOn(Location, 'getLastKnownPositionAsync').mockImplementation(() => new Promise(() => {}));
    jest.spyOn(Location, 'getCurrentPositionAsync').mockImplementation(() => new Promise(() => {}));
    jest.useFakeTimers();
    const p = findStart();
    await jest.advanceTimersByTimeAsync(WAIT_MS + 100);
    expect(await p).toBeNull();
    await jest.advanceTimersByTimeAsync(60_000);
  });
});

test('Start says what the phone is about to ask for, only when it is', () => {
  expect(willAsk({ foreground: false, notifications: false }, 'android')).toMatch(/location, to draw .*notifications, so/);
  expect(willAsk({ foreground: false, notifications: false }, 'ios')).toBe('Your phone will ask for your location, to draw the road you take.');
  expect(willAsk({ foreground: true, notifications: false }, 'android')).toBeNull();
  expect(willAsk({ foreground: true, notifications: false }, 'android', true)).toBe('Your phone will ask about notifications, so you can see it’s recording.');
});

test('notifications are asked about once, at the first Start by hand, and never again whatever the answer', async () => {
  phone(true, true);
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  const req = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('denied' as any);
  expect(await willAskToShow()).toBe(true);
  await askToShowRecording();
  expect(await willAskToShow()).toBe(false);
  await askToShowRecording();
  expect(req.mock.calls).toEqual([['android.permission.POST_NOTIFICATIONS']]);
});

test('one step at a time, and back again', () => {
  expect(FIRST_STEPS.map(stepAfter)).toEqual(['person', 'wheels', 'food', 'start', 'start']);
  expect(FIRST_STEPS.map(stepBefore)).toEqual([null, 'welcome', 'person', 'wheels', 'food']);
});

test('“On foot” always shows you walking; a vehicle goes back to automatic; the choice reads back the same', () => {
  const foot = { ...DEFAULT_LOOK, ...wheelsLook(NO_WHEELS) };
  expect(foot).toMatchObject({ rest: 'walk', drive: 'car' });
  expect(wheelsOf(foot)).toBe(NO_WHEELS);
  const van = { ...foot, ...wheelsLook('campervan') };
  expect(van).toMatchObject({ rest: 'auto', drive: 'campervan' });
  expect(wheelsOf(van)).toBe('campervan');
});

test('every person and vehicle has its big picture; people have two steps as well', () => {
  for (const m of MARKERS) if (m !== 'dot') expect(BIG[m]).toHaveLength(/^walk/.test(m) ? 3 : 1);
});

test('empty pages invite, and never say there is nothing', () => {
  for (const e of Object.values(EMPTY)) {
    expect(`${e.title} ${e.text}`).not.toMatch(/\b(nothing|empty|no \w+ yet|not yet|none)\b/i);
    expect(e.title.length).toBeLessThanOrEqual(34);
    expect(e.text.length).toBeLessThanOrEqual(110);
  }
});
