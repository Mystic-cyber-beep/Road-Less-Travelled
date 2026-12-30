/** "Take me there" in the maps app each person likes: links, asking once, a missing app, walking. */
import { NavTrip, appleUrl, navChoices, navLegs, navUrl, wazeUrl } from '../../core/navApps';
import type { LonLat } from '../../core/geo';

const to: LonLat = [138.5, -34.9], a: LonLat = [138.6, -34.95], b: LonLat = [138.7, -35];
const android = { os: 'android', version: 36 }, iphone = { os: 'ios', version: 26.1 }, older = { os: 'ios', version: 17 };

describe('links', () => {
  test('coordinates only, in each app’s official form', () => {
    expect(wazeUrl(to)).toBe('https://waze.com/ul?ll=-34.900000%2C138.500000&navigate=yes');
    expect(navUrl('google', { to }, android)).toBe('https://www.google.com/maps/dir/?api=1&destination=-34.900000%2C138.500000&travelmode=driving&dir_action=navigate');
    expect(appleUrl({ to, waypoints: [a, b] }, 26.1)).toBe('https://maps.apple.com/directions?waypoint=-34.950000%2C138.600000&waypoint=-35.000000%2C138.700000&destination=-34.900000%2C138.500000&mode=driving');
    expect(appleUrl({ to, walk: true }, 17)).toBe('https://maps.apple.com/?daddr=-34.900000%2C138.500000&dirflg=w');
    for (const app of ['google', 'apple'] as const) expect(navUrl(app, { to, waypoints: [a], names: ['Nan’s house', 'End'] }, iphone)).not.toMatch(/Nan/);
  });
  test('only what each app can really do', () => {
    expect(navChoices({ to }, android)).toEqual(['waze', 'google']); // Apple Maps on an iPhone only
    expect(navChoices({ to }, iphone)).toEqual(['waze', 'google', 'apple']);
    expect(navChoices({ to, walk: true }, android)).toEqual(['google']); // never a walker to a driving app
    expect(navChoices({ to, walk: true }, iphone)).toEqual(['google', 'apple']);
    expect(navChoices({ to, waypoints: [a] }, older)).toEqual(['waze', 'google']); // the older Apple link has one destination
    expect(navUrl('waze', { to, waypoints: [a] }, android)).toBeNull(); // no pretending Waze takes a route
    expect(navUrl('google', { to, walk: true }, android)).toMatch(/travelmode=walking/);
  });
  test('stop by stop, in the planned order', () => {
    expect(navLegs({ to, origin: b, waypoints: [a], names: ['Lookout', 'Back home'] })).toEqual([{ to: b, name: 'The start' }, { to: a, name: 'Lookout' }, { to, name: 'Back home' }]);
    expect(navLegs({ to, waypoints: [a] }).map((l) => l.name)).toEqual(['Stop 1', 'The end']);
  });
});

describe('the choice', () => {
  let nav: typeof import('../navigation'), opened: string[], waze: boolean;
  const start = () => {
    jest.resetModules();
    const RN = require('react-native');
    RN.Linking.openURL = async (u: string) => { opened.push(u); };
    RN.Linking.canOpenURL = async () => waze;
    nav = require('../navigation');
  };
  const go = (t: Partial<NavTrip> & { ask?: boolean } = {}) => nav.openDirections(to, t);
  beforeEach(() => { (globalThis as any).__sqliteDbs = new Map(); opened = []; waze = true; start(); });

  test('asks once, then one tap, even after the app was closed', async () => {
    await go();
    expect(opened).toEqual([]); // nothing opens by itself
    expect(nav.navAsk()).toMatchObject({ choices: ['waze', 'google'] });
    await nav.chooseNav('waze', true);
    expect(opened).toEqual([wazeUrl(to)]);
    start(); await go();
    expect(nav.navAsk()).toBeNull();
    expect(opened).toHaveLength(2);
    await go({ ask: true }); expect(nav.navAsk()).not.toBeNull(); // "Use another maps app"
    nav.closeNav();
    await nav.setNavApp(null); await go(); expect(nav.navAsk()).not.toBeNull(); // "Ask me", in Profile
  });
  test('not remembered unless they say so', async () => {
    await go(); await nav.chooseNav('google', false);
    await go(); expect(nav.navAsk()).not.toBeNull();
  });
  test('a Waze person on foot gets walking directions', async () => {
    await nav.setNavApp('waze');
    await go({ walk: true });
    expect(opened).toEqual([expect.stringMatching(/google.*travelmode=walking/)]);
  });
  test('Waze missing: said plainly, with a way on, and never remembered', async () => {
    waze = false;
    await go(); await nav.chooseNav('waze', true);
    expect(opened).toEqual([]);
    expect(nav.navAsk()).toMatchObject({ missing: 'waze', choices: ['google'] });
    await nav.chooseNav('google', false);
    expect(opened[0]).toMatch(/google/);
    start(); await go(); expect(nav.navAsk()).toMatchObject({ missing: null });
    await nav.chooseNav('waze', false); await nav.openAnyway('waze'); // the phone may be wrong about it
    expect(opened[1]).toBe(wazeUrl(to));
  });
  test('a longer outing in Waze keeps its order, one place per tap', async () => {
    await nav.setNavApp('waze');
    await go({ waypoints: [a, b] });
    expect(opened).toEqual([]);
    expect(nav.navAsk()).toMatchObject({ legs: 0 });
    await nav.openLeg(a, 0);
    expect(opened).toEqual([wazeUrl(a)]);
    expect(nav.navAsk()).toMatchObject({ legs: 1 });
    await nav.chooseNav('google', false);
    expect(opened[1]).toMatch(/waypoints=/);
    await go({ waypoints: [a] }); expect(nav.navAsk()).toMatchObject({ legs: 0 }); // Waze is still their app
  });
  test('a place without a position opens nothing', async () => {
    await nav.openDirections([NaN, 1]); expect(opened).toEqual([]); expect(nav.navAsk()).toBeNull();
  });
  test('no screen opens a maps app behind the chooser’s back', () => {
    const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../..');
    const bad = fs.readdirSync(root, { recursive: true }).map(String).filter((f: string) => /\.tsx?$/.test(f) && !/__tests__/.test(f) && !/navApps|core.router/.test(f))
      .filter((f: string) => /googleMapsUrl\(|maps\.apple\.com\/|waze\.com/.test(fs.readFileSync(path.join(root, f), 'utf8')));
    expect(bad).toEqual([]);
  });
});
