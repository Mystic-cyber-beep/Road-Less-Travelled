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

describe('with directions in the app (test builds)', () => {
  const was = process.env.EXPO_PUBLIC_NAVIGATION;
  let nav: typeof import('../navigation'), pushed: any[], waze = false;
  beforeEach(() => {
    process.env.EXPO_PUBLIC_NAVIGATION = '1'; jest.resetModules(); pushed = []; waze = false;
    const RN = require('react-native'); RN.Linking.openURL = async () => {}; RN.Linking.canOpenURL = async () => waze;
    jest.doMock('expo-router', () => ({ router: { push: (x: any) => { pushed.push(x); } } }));
    nav = require('../navigation');
  });
  afterAll(() => { if (was == null) delete process.env.EXPO_PUBLIC_NAVIGATION; else process.env.EXPO_PUBLIC_NAVIGATION = was; });
  test('our own come first, with nothing asked; another app once chosen is kept to; and back again', async () => {
    await nav.setNavApp(null);
    await nav.openDirections(to, { names: ['The jetty'] }); expect(nav.navAsk()).toBeNull(); expect(pushed).toHaveLength(1); expect(pushed[0]).toMatchObject({ pathname: '/nav/preview', params: { name: 'The jetty' } });
    await nav.setNavApp('google'); await nav.openDirections(to); expect(pushed).toHaveLength(1);
    await nav.setNavApp(null); await nav.openDirections(to); expect(pushed).toHaveLength(2);
    // stops go along: those with a name are said, those that only keep to a road aren't
    await nav.openDirections(to, { waypoints: [[138.5, -35], [138.55, -35.1]], names: ['The lookout', 'Along the road 1', 'The jetty'] }); expect(pushed).toHaveLength(3);
    expect(pushed[2].params.name).toBe('The jetty'); expect(nav.viaFromParam(pushed[2].params.via)).toEqual([{ at: [138.5, -35], name: 'The lookout' }, { at: [138.55, -35.1] }]);
    expect(nav.viaFromParam('nonsense')).toEqual([]); expect(nav.viaFromParam('[{"at":[999,1]}]')).toEqual([]);
    // only a trip planned from somewhere else is another app's job
    await nav.openDirections(to, { origin: [138.4, -35] }); expect(pushed).toHaveLength(3);
    nav.closeNav();
  });
  test('the page says once that it is new, looks for the way at once, and has the other maps on it all along', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../app/nav/preview.tsx'), 'utf8') as string;
    expect(src).toMatch(/don’t know about traffic or closed roads\. Follow the signs and the road first/);
    expect(src).toMatch(/if \(!shut && by\?\.onPhone && ready && !begun\.current\) \{ begun\.current = true; way\.find\(\)/); expect(src).toMatch(/shut \|\| instead \? null : \([\s\S]{0,2500}mapsAppsFor\(trip\.to, walk, via\)/);
  });
  test('an app chosen after Waze turned out to be missing is remembered: nobody is asked again', async () => {
    await nav.setNavApp(null);
    await nav.openDirections(to, { ask: true }); expect(nav.navAsk()!.own).toBe(true);
    await nav.chooseNav('waze', true); expect(nav.navAsk()).toMatchObject({ missing: 'waze', own: true });
    await nav.chooseNav('google', true); expect(nav.navAsk()).toBeNull();
    await nav.openDirections(to); expect(nav.navAsk()).toBeNull();
    await nav.setNavApp(null);
  });
  test('a person inside a closed park can be reached, by name; nothing about closures stands in the way', async () => {
    const inside: LonLat = [138.2108, -35.6276];
    await nav.openDirections(inside, { told: true, person: true, names: ['Ella'], walk: false });
    expect(pushed[0].params).toMatchObject({ person: '1', name: 'Ella' });
    const src = (f: string) => require('fs').readFileSync(require('path').join(__dirname, '../../app', f), 'utf8') as string;
    expect(src('nav/preview.tsx')).toMatch(/const closed = useMemo\(\(\) => \{\s*if \(q\.person\) return null;/);
    expect(src('nav/guide.tsx')).toMatch(/now: '1', \.\.\.\(trip\.person \? \{ person: '1' \}/);
  });
});
