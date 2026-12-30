/** What is asked before location is used in the background, starting by hand with "While using the app", and what naming a trip tells the map service. */
import { m as metres } from '../../core/__tests__/helpers';
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.9' } } }));
jest.setTimeout(60_000);
const g = globalThis as any;
let asked: string[] = [], online = true;
g.fetch = jest.fn(async (url: string) => {
  if (!online) throw new Error('network');
  if (url.includes('nominatim')) { asked.push(url); return { ok: true, status: 200, json: async () => ({ address: { suburb: 'Hahndorf', state: 'South Australia' } }) }; }
  if (/overpass|interpreter/.test(url)) return { ok: true, status: 200, json: async () => ({ elements: [] }) };
  return { ok: false, status: 404, json: async () => ({}) };
});
function load(os: 'android' | 'ios' = 'android') {
  jest.resetModules();
  require('react-native').Platform.OS = os;
  return {
    tracking: require('../tracking') as typeof import('../tracking'),
    auto: require('../autoTrack') as typeof import('../autoTrack'),
    processing: require('../processing') as typeof import('../processing'),
    store: (require('../../state/store') as typeof import('../../state/store')).store,
    db: require('../../data/db') as typeof import('../../data/db'),
  };
}
let m: ReturnType<typeof load>, L: any, order: string[];
function phone(os: 'android' | 'ios' = 'android') {
  require('expo-sqlite').__resetAll();
  m = load(os);
  L = require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false, background: true });
  order = [];
  const bg = L.requestBackgroundPermissionsAsync, al = require('react-native').Alert, show = al.alert;
  L.requestBackgroundPermissionsAsync = async () => { order.push('system'); return bg(); };
  al.alert = (...a: any[]) => { order.push('disclosure'); return show(...a); };
  g.__alerts.length = 0; g.__answer = undefined; asked = []; online = true;
}
beforeEach(() => phone());
afterEach(() => new Promise((r) => setTimeout(r, 50)));
afterAll(() => { g.__loc.background = true; g.__answer = undefined; return new Promise((r) => setTimeout(r, 1500)); });

describe('automatic recording explains background location first', () => {
  test.each(['drives', 'walks'] as const)('%s: what, when and why, before the phone’s own question', async (which) => {
    g.__loc.background = false; g.__answer = 'Continue';
    await m.auto.enableAutoTrack(which);
    expect(order).toEqual(['disclosure', 'system']);
    expect(g.__alerts[0].text).toMatch(/collects location data/);
    expect(g.__alerts[0].text).toMatch(/even when the app is closed or not in use/);
    expect(g.__alerts[0].text).toMatch(/record your drives and walks/);
  });
  test('“Not now”, or closing it: the phone is not asked and it stays off', async () => {
    g.__loc.background = false;
    for (const a of ['Not now', undefined]) {
      g.__answer = a;
      expect((await m.auto.enableAutoTrack()).ok).toBe(false);
    }
    expect(order).toEqual(['disclosure', 'disclosure']);
    expect(m.store.get().autoTrack.enabled).toBe(false);
  });
  test('already allowed: nothing to ask', async () => {
    expect((await m.auto.enableAutoTrack()).ok).toBe(true);
    expect(order).toEqual([]);
  });
});

describe('starting by hand with “While using the app”', () => {
  test.each(['android', 'ios'] as const)('%s: it records, says what could stop it, and never opens the “all the time” question', async (os) => {
    phone(os);
    g.__loc.background = false;
    expect(await m.tracking.startJourney('driver')).toEqual({ ok: true });
    expect(order).toEqual([]);
    // what lets it carry on with the screen locked: Android's visible notification, iPhone's indicator
    expect(g.__loc.options.foregroundService.notificationTitle).toBe('Recording your drive');
    expect(g.__loc.options.showsBackgroundLocationIndicator).toBe(true);
    expect(m.store.get().toast?.text).toMatch(/if the phone closes the app/);
    const c = (await (require('../preflight') as typeof import('../preflight')).preflight()).find((x) => x.key === 'background');
    expect(c).toMatchObject({ state: 'warn', fix: 'permissions' });
  });
  test('with “all the time” nothing extra is said', async () => {
    await m.tracking.startJourney('driver');
    expect(m.store.get().toast?.text ?? '').not.toMatch(/closes the app/);
  });
  test('no location permission at all is still refused', async () => {
    L.getForegroundPermissionsAsync = L.requestForegroundPermissionsAsync = async () => ({ granted: false });
    g.__loc.background = false;
    expect(await m.tracking.startJourney('driver')).toMatchObject({ ok: false });
  });
});

describe('naming a trip', () => {
  const trip = async () => {
    const t0 = Date.now() - 20 * 60_000, id = 'trip';
    await (await m.db.getDb()).runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, updated_at) VALUES (?, ?, ?, ?, 'processing', 0)", id, m.store.get().me.id, t0, t0 + 900_000);
    for (let i = 0; i < 300; i++) { const [lon, lat] = metres(137 + i * 42, 211); await (await m.db.getDb()).runAsync('INSERT INTO points VALUES (?, 0, ?, ?, ?, 6, 14, 90)', id, t0 + i * 3000, lat, lon); }
    await m.processing.processJourney(id, { quiet: true });
    return (await m.db.getDb()).getFirstAsync<any>('SELECT title, places, status FROM journeys WHERE id = ?', id);
  };
  test('asks about the area only: never where the trip began or ended, and each area once', async () => {
    const j = await trip();
    expect(j.title).toMatch(/drive around Hahndorf$/);
    expect(asked.length).toBeGreaterThan(1);
    const spots = asked.map((u) => { const q = new URL(u).searchParams; return [q.get('lat')!, q.get('lon')!]; });
    for (const s of spots.flat()) expect(s).toMatch(/^-?\d+\.\d{2}$/); // two decimals: about a kilometre
    expect(new Set(spots.map(String)).size).toBe(spots.length);
  });
  test('without reception for names: a plain title, and the trip is still complete', async () => {
    const f = g.fetch;
    g.fetch = jest.fn(async (url: string) => { if (url.includes('nominatim')) throw new Error('network'); return f(url); });
    const j = await trip();
    g.fetch = f;
    expect(j).toMatchObject({ status: 'complete', places: '[]' });
    expect(j.title).toMatch(/^(Morning|Afternoon|Evening|Night) drive$/);
  });
});
