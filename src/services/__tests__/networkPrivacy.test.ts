/**
 * Everything the app's own code sends while a made-up trip is recorded and finished, a place is saved,
 * nearby places and outings are opened, the app is reopened, and the network is missing, slow or refusing.
 * Every request is captured, listed by where it goes, and searched for the trip's own points, for the
 * place the person is standing, and for a search box centred on them (which gives the place away as
 * surely as writing it out). Map pictures are fetched by the map library itself, outside this test:
 * those are squares of the map being looked at.
 *
 * The points are public places: Elder Park and the Glenelg jetty, Adelaide.
 */
import { LonLat, haversine } from '../../core/geo';

jest.setTimeout(120_000);
jest.mock('@react-native-community/netinfo', () => ({ fetch: async () => ({ isConnected: true, isInternetReachable: true }), addEventListener: () => () => {} }));
const g = globalThis as any;
const START: LonLat = [138.597312, -34.919547], END: LonLat = [138.511268, -34.980334];

type Sent = { host: string; text: string };
let sent: Sent[] = [];
const quiet = [jest.spyOn(console, 'log').mockImplementation(() => {}), jest.spyOn(console, 'warn').mockImplementation(() => {})];
let answer: 'ok' | 'offline' | '429' | 'timeout' = 'ok';
g.fetch = jest.fn(async (url: string, init: any = {}) => {
  const body = typeof init.body === 'string' ? init.body : init.body ? JSON.stringify(init.body) : '';
  sent.push({ host: new URL(url).host, text: decodeURIComponent(`${url}\n${JSON.stringify(init.headers ?? {})}\n${body}`.replace(/\+/g, ' ')) });
  if (answer === 'offline') throw new TypeError('Network request failed');
  if (answer === 'timeout') throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
  if (answer === '429') return { ok: false, status: 429, json: async () => ({}) };
  const json = /nominatim/.test(url) ? { osm_type: 'node', address: { suburb: 'Testville', state: 'South Australia', country: 'Australia' } } : /photon/.test(url) ? { features: [{ properties: { name: 'A jetty', osm_id: 1, osm_type: 'N' }, geometry: { coordinates: END } }] } : { elements: [] };
  return { ok: true, status: 200, json: async () => json };
});

/** A drive along a straight made-up line between two public places. */
const N = 400, t0 = Date.now() - 1000 * 1000;
const TRACK: LonLat[] = Array.from({ length: N }, (_, i) => [START[0] + ((END[0] - START[0]) * i) / (N - 1), START[1] + ((END[1] - START[1]) * i) / (N - 1)]);
const locs = TRACK.map(([longitude, latitude], i) => ({ timestamp: t0 + i * 2000, coords: { latitude, longitude, accuracy: 5, speed: 13, heading: 200 } }));

const numbers = (s: string) => (s.match(/-?\d{1,3}\.\d+/g) ?? []).map(Number);
/** Every place a request names: written-out pairs either way round, and the middle of every box. */
function placesIn(text: string): LonLat[] {
  const n = numbers(text), out: LonLat[] = [];
  const add = (a: number, b: number) => { if (Math.abs(a) <= 90) out.push([b, a]); if (Math.abs(b) <= 90) out.push([a, b]); };
  for (let i = 0; i + 1 < n.length; i++) add(n[i], n[i + 1]);
  for (let i = 0; i + 3 < n.length; i++) add((n[i] + n[i + 2]) / 2, (n[i + 1] + n[i + 3]) / 2);
  return out;
}
/** Requests that say where the trip began or ended, or any point on it, to better than about 250 m. */
const GRID = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6; // a whole hundredth of a degree or coarser is a square, not a point
const tells = (who: LonLat[]) => sent.filter((r) => placesIn(r.text).some((p) => !(GRID(p[0] * 2) && GRID(p[1] * 2)) && who.some((q) => haversine(p, q) < 250)));
const precise = () => sent.filter((r) => numbers(r.text).some((v) => !GRID(v) && Math.abs(v) > 30));
const hosts = () => [...new Set(sent.map((r) => r.host))].sort();

/** one request in a few words, so a difference can be read */
const brief = (r: Sent) => `${r.host} ${r.host.includes('overpass') ? /\(-[\d.,-]+\)/.exec(r.text)?.[0] : r.text.split('\n')[0]}`;

const PUBLIC = ['nominatim.openstreetmap.org', 'overpass-api.de', 'overpass.private.coffee', 'photon.komoot.io'];

function load() {
  jest.resetModules();
  require('react-native').Platform.OS = 'android';
  const L = require('expo-location');
  jest.spyOn(L, 'getLastKnownPositionAsync').mockImplementation(async () => ({ timestamp: Date.now(), coords: { longitude: at[0], latitude: at[1], accuracy: 8, speed: 0 } }));
  return {
    tracking: require('../tracking') as typeof import('../tracking'), auto: require('../autoTrack') as typeof import('../autoTrack'),
    processing: require('../processing') as typeof import('../processing'), prefetch: require('../roadPrefetch') as typeof import('../roadPrefetch'),
    places: require('../places') as typeof import('../places'), outings: require('../outings') as typeof import('../outings'),
    explore: require('../exploreActions') as typeof import('../exploreActions'), geo: require('../geocode') as typeof import('../geocode'),
    db: require('../../data/db') as typeof import('../../data/db'),
  };
}
let at: LonLat = START;
let m: ReturnType<typeof load>;
const one = async (sql: string, ...a: any[]) => (await m.db.getDb()).getFirstAsync<any>(sql, ...a);
const settle = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const record = async () => {
  await m.tracking.startJourney('driver');
  for (let i = 0; i < N; i += 20) {
    await g.__tasks.get('rlt-location-recording')({ data: { locations: locs.slice(i, i + 20) }, error: null });
    m.prefetch.onDriveProgress(TRACK[i]); // the app open during the drive
  }
  await settle();
  return (await m.tracking.finishJourney())!;
};

beforeEach(() => {
  require('expo-sqlite').__resetAll();
  require('expo-location');
  Object.assign(g.__loc, { started: false, options: null, geofence: null, foreground: true, failStart: false });
  sent = []; answer = 'ok'; at = START;
  m = load();
});
afterAll(async () => { await settle(1500); quiet.forEach((q) => q.mockRestore()); });

test('record, finish, reopen: road squares and rough areas go out, never a point on the trip', async () => {
  const id = await record();
  expect(await m.processing.processJourney(id)).toBe('complete');
  m = load(); m.geo.forgetAnswers();
  await m.tracking.restoreRecording();
  await m.processing.processPending();
  m.prefetch.prefetchAround(at); // what opening the map does
  await settle(300);
  expect(tells(TRACK)).toEqual([]);
  expect(precise()).toEqual([]);
  expect(hosts()).toEqual(['nominatim.openstreetmap.org', 'overpass-api.de']);
  // nothing that says who: no trip id, account, name or time of the trip
  expect(sent.filter((r) => r.text.includes(id) || r.text.includes(String(t0)))).toEqual([]);
});

test('nearby places, outings, Surprise Me, a saved place, "where I am" and a search: never where you are standing', async () => {
  const none = () => {};
  await m.places.placesNear(at, 25, undefined, 16, true);
  await m.outings.planOutings({ interests: ['thrift', 'beach'], hours: 2 } as any, none).catch(none);
  await m.explore.surpriseMe(none).catch(none);
  await m.geo.nearbyPlace(at);
  await m.geo.areaAt(at, 14);
  await m.geo.searchPlaces('jetty', at, { pressed: true });
  await settle(300);
  expect(sent.length).toBeGreaterThan(5);
  expect(tells([at])).toEqual([]);
  expect(precise()).toEqual([]);
  expect(hosts().every((h) => PUBLIC.includes(h))).toBe(true);
  // the whole list, by service: what docs/store/DATA_SAFETY_DRAFT.md says leaves the phone
  const to = (h: RegExp) => sent.filter((r) => h.test(r.host));
  for (const r of to(/nominatim/)) expect(r.text).toMatch(/\/reverse\?lat=-?\d+\.\d\d&lon=-?\d+\.\d\d&/);
  for (const r of to(/photon/)) expect(r.text).toMatch(/\?q=[^&]+&limit=10&lang=en&lat=-?\d+\.\d&lon=-?\d+\.\d&/);
  // boxes in whole twentieths of a degree (roads) or tenths (places): never narrower
  for (const r of to(/overpass/)) for (const b of r.text.match(/\(-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+\)/g)!) expect(numbers(b).every((v) => GRID(v / 5))).toBe(true);
});

test('where you are can’t be worked out from which road squares are asked for, or in what order', async () => {
  // two people within the same rough kilometre must look the same
  const asks = async (p: LonLat) => {
    require('expo-sqlite').__resetAll(); m = load(); sent = []; at = p;
    m.prefetch.prefetchAround(p);
    await settle(300);
    await m.explore.surpriseMe(() => {}).catch(() => {});
    return sent.map(brief);
  };
  const a = await asks([138.5951, -34.9249]), b = await asks([138.6049, -34.9151]);
  expect(a.length).toBeGreaterThan(3);
  expect(b).toEqual(a);
});

test('a finished trip’s squares and town names are asked for in map order, so they don’t show where it began', async () => {
  const run = async (ls: typeof locs) => {
    require('expo-sqlite').__resetAll(); m = load(); m.geo.forgetAnswers(); sent = [];
    await m.tracking.startJourney('driver');
    await g.__tasks.get('rlt-location-recording')({ data: { locations: ls }, error: null });
    await m.processing.processJourney((await m.tracking.finishJourney())!);
    return sent.map(brief);
  };
  const there = await run(locs);
  const back = await run(locs.map((l, i) => ({ ...l, coords: locs[N - 1 - i].coords })));
  const roads = (l: string[]) => l.filter((x) => /\.\d{5}/.test(x)), names = (l: string[]) => l.flatMap((x) => (/lon=([\d.]+)/.exec(x) ? [Number(/lon=([\d.]+)/.exec(x)![1])] : []));
  expect(roads(there).length).toBeGreaterThan(0);
  expect(roads(back)).toEqual(roads(there));
  for (const l of [there, back]) { expect(names(l).length).toBe(3); expect(names(l)).toEqual([...names(l)].sort((a, b) => a - b)); }
});

test.each(['offline', '429', 'timeout'] as const)('%s: the trip is saved with every point, nothing more is said in trying again, and it is coloured later', async (how) => {
  answer = how;
  const id = await record();
  expect((await one('SELECT COUNT(*) AS n FROM points WHERE journey_id = ?', id)).n).toBe(N);
  expect(await m.processing.processJourney(id)).toBe('pending');
  await m.geo.nearbyPlace(at);
  await m.places.placesNear(at, 25);
  expect(tells(TRACK)).toEqual([]);
  expect(precise()).toEqual([]);
  answer = 'ok';
  m = load(); m.geo.forgetAnswers();
  // after a refusal the server's rest is kept too, reopened or not: half a minute later
  const clock = Date.now; if (how === '429') Date.now = () => clock() + 31_000;
  try { await m.processing.processPending(); } finally { Date.now = clock; }
  const j = await one('SELECT status, distance_m, title FROM journeys WHERE id = ?', id);
  expect(j.status).toBe('complete');
  expect(j.distance_m).toBeGreaterThan(9000);
  expect(tells(TRACK)).toEqual([]);
});

test('only these files can send anything: a new one has to be checked here first', () => {
  const { readFileSync, readdirSync } = require('fs') as typeof import('fs');
  const talks = (readdirSync('src', { recursive: true }) as string[]).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__')
    && /[^\w.]fetch\(|downloadAsync\(|uploadAsync\(|XMLHttpRequest|new WebSocket|createClient\(/.test(readFileSync(`src/${f}`, 'utf8'))).sort();
  // cloud: our own server, only with an account · liveServer: sharing tests, off · placePhotos: a place's public id, no
  // position · figures: the drawings that come with the app, from the developer's computer in development only (__DEV__)
  // photoMend: off (PHOTO_MEND). On, it fetches the person's own backed-up photo from our own server, by the server's signed link
  // sync: the person's own backed-up photos, from our own server by its signed link, before their account is deleted
  // driveCheck: the walkthrough's own computer, below
  // stamp: map squares some 30 km across or bigger, as the map itself asks for, and nothing else (src/__tests__/postcard.test.ts)
  // postcard (Let's go): a copy of a public place's credited photo, from its own web address, and nothing about who or where
  // a private place is asked for only as a region about 50 km wide
  // roadSquares: off, no host is chosen (config/roadSquares.ts); then only the names of map squares about 5 or 10 km across
  // findRoads: squares of the free map about 8 km across, worked out from the square the middle is in, never from the middle (findRoads.test)
  // mapTiles: once a day, the free map's own list of its pieces and whether the piece that shows the whole world is there: two addresses that are the same for everybody (mapComes.test)
  // routing: nobody unless a build names a server · geocode and roadData: everything above
  // keepOnline: a person's own walks, notes, trip photos and pins, to a place only they can read; off in every build until Kara has said yes again (keepOnline.test, below)
  expect(talks).toEqual(['services/cloud.ts', 'services/driveCheck.ts', 'services/figures.ts', 'services/findRoads.ts', 'services/geocode.ts', 'services/keepOnline.ts', 'services/liveServer.ts', 'services/mapTiles.ts', 'services/photoMend.ts', 'services/placePhotos.ts', 'services/postcard.ts', 'services/roadData.ts', 'services/roadSquares.ts', 'services/routing.ts', 'services/stamp.ts', 'services/sync.ts']);
});

test('what the drive in a walkthrough reports goes only to the computer it runs on, and never from a build people have', () => {
  const { readFileSync } = require('fs') as typeof import('fs'), code = readFileSync('src/services/driveCheck.ts', 'utf8');
  expect([...code.matchAll(/https?:\/\/[^'"`]+/g)].map((x) => x[0])).toEqual(['http://localhost:8788/nav-told']);
  expect([...code.matchAll(/fetch\((\w+)/g)].map((x) => x[1])).toEqual(['TO']);
  // only a walkthrough's build (EXPO_PUBLIC_SAMPLE_DATA) ever loads it
  for (const f of ['guidance', 'phoneRoutes', 'voice']) for (const line of readFileSync(`src/services/${f}.ts`, 'utf8').split('\n').filter((l) => l.includes('./driveCheck'))) expect(line.trim()).toMatch(/^if \(TRACING\) /);
  const { readdirSync } = require('fs') as typeof import('fs');
  expect((readdirSync('src', { recursive: true }) as string[]).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__') && readFileSync(`src/${f}`, 'utf8').includes('/driveCheck')).sort()).toEqual(['services/guidance.ts', 'services/phoneRoutes.ts', 'services/voice.ts']);
});

test('the copy online of walks, notes, photos and pins goes to its own table and store only, and what is promised to stay here isn’t in it', () => {
  const t = (require('fs') as typeof import('fs')).readFileSync('src/services/keepOnline.ts', 'utf8');
  expect([...t.matchAll(/\.(?:from|rpc)\(([^)]*)\)/g)].map((m) => m[1]).filter((x, i, l) => l.indexOf(x) === i).sort()).toEqual(["'journeys'", "'kept_forget', { ids, held, by }" /* drives by their number */, "'kept_ordinary', { among, mine }", "'kept_photos', { gone }", "'kept_roads'", "'kept_state'", 'STORE', 'TABLE']);
  expect([...t.matchAll(/from\('journeys'\)(.{0,40})/g)].map((m) => m[1].startsWith(".select('id').eq('user_id', uid)"))).toEqual([true]); // only asked which drives are there, never written
  expect(t).toContain("const TABLE = 'kept_things', STORE = 'kept';");
  expect(t).not.toMatch(/foodNeeds|food:needs|steps:days|stepDays|FROM points|latitude/);
  expect(process.env.EXPO_PUBLIC_KEEP_ONLINE).toBeUndefined(); expect((require('../../config/release') as typeof import('../../config/release')).KEEP_ONLINE).toBe(false);
  const { execSync } = require('child_process') as typeof import('child_process');
  expect(execSync('grep -rl EXPO_PUBLIC_KEEP_ONLINE .github eas.json app.json app.config.* 2>/dev/null || true').toString().trim()).toBe(''); // no build turns it on
});
