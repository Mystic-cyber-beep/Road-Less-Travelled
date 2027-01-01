/** What leaves the phone when a drive is shared, from the database up, and who it is kept for. Made-up trips and spots only. */
import { LonLat, encodePolyline, haversine, projectToSegment } from '../../core/geo';
import { driveLength, openDrive } from '../../core/sharedDrive';
import { HIDE_M } from '../../core/tripCard';

jest.mock('../sync', () => ({ photoUrl: async () => null, requestBackup: () => {} }));
const T = 1_710_000_000_000, at = (x: number, y: number): LonLat => [139.5 + x / 93_360, -33 + y / 111_320];
const near = (ls: LonLat[][], p: LonLat) => Math.min(Infinity, ...ls.flatMap((l) => l.slice(1).map((b, i) => projectToSegment(p, l[i], b).dist)));
const road = (...pts: [number, number][]): LonLat[] => [at(...pts[0]), ...pts.slice(1).flatMap(([x, y], i) => { const [a, b] = pts[i], n = Math.max(1, Math.round(Math.hypot(x - a, y - b) / 60)); return Array.from({ length: n }, (_, k) => at(a + ((x - a) * (k + 1)) / n, b + ((y - b) * (k + 1)) / n)); })];
const realFetch = global.fetch, fetched = jest.fn(async () => { throw new TypeError('Network request failed'); });
beforeAll(() => { global.fetch = fetched as any; }); afterAll(() => { global.fetch = realFetch; });
let db: any, drives: typeof import('../sharedDrives'), kv: typeof import('../../data/db');
beforeEach(async () => {
  require('expo-sqlite').__resetAll(); jest.resetModules(); fetched.mockClear(); drives = require('../sharedDrives'); kv = require('../../data/db');
  const { store } = require('../../state/store'); store.set({ me: { ...store.get().me, id: 'u1', name: 'Secretname' } }); db = await kv.getDb();
});
async function trip(id: string, pts: LonLat[], o: { activity?: string; purpose?: string; stop?: number; roads?: boolean } = {}) {
  const t = (i: number) => T + i * 4000 + (o.stop != null && i > o.stop ? 3_600_000 : 0), end = t(pts.length - 1);
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, activity, purpose, route, places, photos, title, updated_at) VALUES (?, 'u1', ?, ?, 'complete', 'driver', ?, 0, ?, ?, ?, '[\"Homeville\",\"Midway\",\"Farend\"]', '[]', 'To the dentist', 0)", id, T, end, pts.slice(1).reduce((m, p, i) => m + haversine(pts[i], p), 0), o.activity ?? 'drive', o.purpose ?? null, JSON.stringify([encodePolyline(pts)]));
  await db.execAsync(`BEGIN;${pts.map((p, i) => `INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES ('${id}', 0, ${t(i)}, ${p[1]}, ${p[0]}, 6, 15);`).join('')}COMMIT;`);
}
const made = async (id: string) => { const r = await drives.driveFromTrip(id); if (!r || 'why' in r) throw new Error(r ? r.why : 'nothing'); return r; };

test('a loop from home: only the middle goes, and nothing says when, how fast, who, or where it began', async () => {
  const pts = road([0, 0], [9000, 0], [9000, 9000], [0, 9000], [0, 0]);
  await trip('loop', pts);
  const r = await made('loop'), back = openDrive(r.code); expect(back.ok).toBe(true);
  const parts = (back as any).drive.parts as LonLat[][];
  expect(driveLength({ parts })).toBeGreaterThan(20_000); expect(near(parts, at(0, 0))).toBeGreaterThan(HIDE_M - 5); expect(r.leftOut).toBeGreaterThan(2000);
  const message = drives.messageFor(r), bytes = Buffer.from(r.code, 'base64url').toString('latin1');
  for (const s of ['Secretname', 'dentist', 'Homeville', 'Farend', String(T), new Date(T).getFullYear().toString()]) { expect(message).not.toContain(s); expect(bytes).not.toContain(s); }
  for (const p of parts.flat()) expect(near([pts], p)).toBeLessThan(12); // the exact way, not another
  expect(fetched).not.toHaveBeenCalled();
});
test('both sides of a long stop are left out, and so are home and a usual spot passed on the way', async () => {
  const pts = road([0, 0], [70_000, 0]), stop = pts.findIndex((p) => haversine(p, at(40_000, 0)) < 40);
  await trip('stopped', pts, { stop });
  await kv.kvSet('own:places', { home: { lonlat: at(20_000, 300), at: 1 } });
  const r = await made('stopped');
  expect(r.drive.parts).toHaveLength(3);
  for (const p of [at(0, 0), at(70_000, 0), at(20_000, 300), pts[stop]]) expect(near(r.drive.parts, p)).toBeGreaterThan(HIDE_M - 5);
});
test('the line sent is never nearer to what is hidden than the postcard’s own', async () => {
  const pts = road([0, 0], [6000, 500], [9000, 7000], [2000, 12_000], [-4000, 5000], [0, 0]); await trip('odd', pts);
  const r = await made('odd'), w = await require('../tripCard').wayToShare('odd');
  for (const h of w.hidden) expect(near(r.drive.parts, h.c)).toBeGreaterThan(h.r - 10); // the squares of them too, by the same cut
  expect(w.hidden.length).toBeGreaterThan(0);
});
test('a work trip, a walk, one that is too short, and one that is gone: a kind reason, and nothing made', async () => {
  await trip('work', road([0, 0], [30_000, 0]), { purpose: 'work' }); await trip('walk', road([0, 0], [30_000, 0]), { activity: 'walk' }); await trip('short', road([0, 0], [2600, 0]));
  for (const [id, re] of [['work', /private/], ['walk', /Only drives/], ['short', /isn’t enough/], ['none', /no longer/]] as const) { const r = await drives.driveFromTrip(id); expect(r).toEqual({ why: expect.stringMatching(re) }); }
});
test('from one phone to another: in the message, by pasting it, and from a file; kept only when saved, and only once', async () => {
  await trip('a', road([0, 0], [20_000, 0], [20_000, 8000])); const r = drives.named(await made('a'), 'Big\nSky');
  expect(r.drive.name).toBe('Big Sky');
  const got = drives.takeIn(drives.messageFor(r)) as { id: string }; expect((await drives.findDrive(got.id))!).toMatchObject({ kept: false, mine: false, drive: r.drive });
  expect(await drives.keptDrives()).toEqual([]);
  await drives.keepDrive(r.code); await drives.keepDrive(r.code); expect(await drives.keptDrives()).toHaveLength(1);
  expect(drives.takeIn(drives.fileText(r.code, null))).toEqual(got);
  await drives.dropDrive(got.id); expect(await drives.keptDrives()).toEqual([]);
});
test('hostile text and files: a reason, never an error; a “photo” that isn’t one is dropped', async () => {
  await trip('a', road([0, 0], [20_000, 0])); const code = (await made('a')).code;
  for (const s of ['', 'hello', '{"type":"road-less-travelled-drive","d":5}', '{"type":"x"}', '{', 'x'.repeat(1_000_000), `https://x/rlt/drive#d=${code.slice(0, -3)}`]) expect(drives.takeIn(s)).toHaveProperty('why');
  for (const photo of ['https://evil.test/a.jpg', 'data:image/svg+xml,<svg/>', 'AAAA', 'x'.repeat(700_000)]) { const r = drives.takeIn(drives.fileText(code, photo)) as { id: string }; expect((await drives.findDrive(r.id))!.photo).toBeNull(); }
  expect(fetched).not.toHaveBeenCalled();
});
test('a link tapped goes to the drive, or to the page that says why not, and never on through the router', async () => {
  await trip('a', road([0, 0], [20_000, 0])); const r = await made('a'), { driveHref } = require('../driveLinks');
  expect(driveHref(r.link)).toMatch(/^\/cool-drive\?id=[0-9a-f]{20}$/); expect(driveHref(`${r.link}zz`)).toBe('/cool-drive?why=broken'); expect(driveHref('https://x.test/rlt/drive')).toBe('/cool-drive?why=broken');
  for (const s of ['/rlt/join#code=AB', '/discoveries', 'roadlesstravelled://add-link?text=hi']) expect(driveHref(s)).toBeNull();
});
jest.mock('expo-router', () => ({ router: {} }));
jest.mock('expo-linking', () => ({ unwrapDevLaunchURL: (u: string) => u }));
test('a message shared into the app arrives whole, through the real router: a drive opens, and a place keeps what is after its # and &', async () => {
  await trip('a', road([0, 0], [20_000, 0])); const r = await made('a'), { redirectSystemPath } = require('../../app/+native-intent');
  const { extractExpoPathFromURL } = require('expo-router/build/fork/extractPathFromURL'), { getStateFromPath } = require('expo-router/build/fork/getStateFromPath');
  const into = (text: string) => `roadlesstravelled://add-link?text=${encodeURIComponent(text)}`;
  const arrives = (url: string) => getStateFromPath(extractExpoPathFromURL([], url), { screens: { 'add-link': 'add-link', 'cool-drive': 'cool-drive' } }).routes[0];
  const said = `Long way: 31 km to follow on your own map.\n\n${r.link}\n\nTap it & see`, place = 'The jetty\nhttps://maps.test/?q=-35.1,138.5&z=17#here 100% + more';
  for (const initial of [true, false]) {
    expect(redirectSystemPath({ path: into(said), initial })).toMatch(/^\/cool-drive\?id=[0-9a-f]{20}$/);
    expect(redirectSystemPath({ path: into(said.replace(r.link!, `${r.link}zz`)), initial })).toBe('/cool-drive?why=broken');
    expect(arrives(redirectSystemPath({ path: into(place), initial }))).toMatchObject({ name: 'add-link', params: { text: place } });
  }
  expect(arrives(into(place)).params.text).not.toBe(place); // the router alone does cut it: once it doesn't, this can go
});
test('two people on one phone: the other never sees it, and it is there again when they come back', async () => {
  await trip('a', road([0, 0], [20_000, 0])); const code = (await made('a')).code, id = await drives.keepDrive(code);
  const { changeHands } = require('../../data/accountThings'), { store } = require('../../state/store'), me = (u: string) => store.set({ me: { ...store.get().me, id: u } });
  await changeHands(db, 'u1', 'u2'); me('u2'); expect(await drives.keptDrives()).toEqual([]); expect((await drives.driveFromTrip('a'))).toEqual({ why: expect.stringMatching(/no longer/) });
  await changeHands(db, 'u2', 'u1'); me('u1'); expect((await drives.keptDrives()).map((x) => x.id)).toEqual([id]);
});
