/** What leaves the phone hides the ends of all that is drawn, with a number that never leaves it. From the database up; made-up trips and spots. */
import * as fs from 'fs';
import * as path from 'path';
import { LonLat, encodePolyline, projectToSegment } from '../../core/geo';
import { HIDE_M } from '../../core/tripCard';

jest.mock('../sync', () => ({ photoUrl: async () => null, requestBackup: () => {} }));
const T = 1_710_000_000_000, at = (m: number): LonLat => [139.5, -33 - m / 111_320];
const near = (ls: LonLat[][], p: LonLat) => Math.min(Infinity, ...ls.flatMap((l) => l.slice(1).map((b, i) => projectToSegment(p, l[i], b).dist)));
let db: any, cards: typeof import('../tripCard'), secrets: typeof import('../hideSecret'), kv: typeof import('../../data/db');
const load = async () => {
  jest.resetModules(); cards = require('../tripCard'); secrets = require('../hideSecret'); kv = require('../../data/db');
  const { store } = require('../../state/store'); store.set({ me: { ...store.get().me, id: 'u1', name: 'Test' } }); db = await kv.getDb();
};
beforeEach(async () => { require('expo-sqlite').__resetAll(); await load(); });
async function trip(id: string, saved: LonLat[], pts: LonLat[], o: { from?: number; to?: number; walk?: boolean; steps?: number; every?: number; acc?: number } = {}) {
  const every = o.every ?? 2000;
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, activity, route, places, photos, title, steps, updated_at) VALUES (?, 'u1', ?, ?, 'complete', 'driver', 20000, 0, ?, ?, '[\"A\",\"B\",\"C\"]', '[]', 't', ?, 0)", id, o.from ?? T, o.to ?? T + pts.length * every, o.walk ? 'walk' : 'drive', JSON.stringify([encodePolyline(saved)]), o.steps ?? null);
  for (const [i, p] of pts.entries()) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, 0, ?, ?, ?, ?, ?)', id, T + i * every, p[1], p[0], o.acc ?? 5, o.walk ? 1.4 : 25);
}
const road = (from: number, to: number, step = 50) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => at(from + i * step));

test('after a trip’s times are mended, both of its real ends are hidden, not only the ends of the line saved before', async () => {
  // saved from 4 to 20 km; recorded from 0 to 24
  await trip('j', [at(4000), at(20_000)], road(0, 24_000), { from: T + 80 * 2000, to: T + 400 * 2000 });
  const all = () => cards.tripCard('j').then((c) => c!);
  expect((await all()).way.length).toBeGreaterThan(0);
  const fixed = await require('../tracking').repairJourneyTimes(), r = await db.getFirstAsync('SELECT started_at, ended_at FROM journeys');
  expect(fixed).toBeTruthy(); expect(r.ended_at).toBeGreaterThan(T + 470 * 2000);
  const c = await all();
  expect(c.way.length).toBeGreaterThan(0);
  for (const ls of [c.way, c.kept.way]) for (const m of [0, 4000, 20_000, 24_000]) expect(near(ls, at(m))).toBeGreaterThan(HIDE_M);
  // and with the start brought right back as well
  await db.runAsync('UPDATE journeys SET started_at = ?', T);
  for (const m of [0, 24_000]) expect(near((await all()).way, at(m))).toBeGreaterThan(HIDE_M);
});
test('a walk measured by its steps: its line goes from minute to minute, and its real ends are hidden all the same', async () => {
  const pts = road(0, 14_000, 5).map((p, i) => [p[0] + (i % 2 ? 0.00025 : -0.00025), p[1]] as LonLat); // jumping about: far more than the steps say
  await trip('w', [at(0), at(1)], pts, { walk: true, steps: 16_000, every: 3000, acc: 25 });
  await db.runAsync("UPDATE journeys SET status = 'pending', route = NULL WHERE id = 'w'");
  await require('../processing').processJourney('w', { quiet: true });
  const r = await db.getFirstAsync('SELECT route, distance_m, status FROM journeys'); expect(r.status).toBe('complete'); expect(r.distance_m).toBeLessThan(14_000); // by its steps
  const c = (await cards.tripCard('w'))!;
  expect(c.way.length).toBeGreaterThan(0);
  for (const ls of [c.way, c.kept.way]) for (const p of [pts[0], pts[pts.length - 1]]) expect(near(ls, p)).toBeGreaterThan(HIDE_M);
  // the line stopping two kilometres short of where they did, with long steps in it, so that the positions are drawn
  await db.runAsync("UPDATE journeys SET route = ?", JSON.stringify([encodePolyline([at(2000), at(12_000)])]));
  const d = (await cards.tripCard('w'))!;
  expect(d.way.length).toBeGreaterThan(0);
  for (const p of [pts[0], pts[pts.length - 1], at(2000), at(12_000)]) expect(near(d.way, p)).toBeGreaterThan(HIDE_M);
});
test('the number is made once, even when asked for twice at once, and is still there after an update', async () => {
  const [a, b] = await Promise.all([secrets.hideSecret(), secrets.hideSecret()]);
  expect(a).toMatch(/^[0-9a-f]{32}$/); expect(b).toBe(a);
  await load(); expect(await secrets.hideSecret()).toBe(a);
  const again = require('expo-crypto').getRandomBytes(16); expect(Buffer.from(again).toString('hex')).not.toBe(a);
});
test('it can’t be read: no map and no place on the card, nothing made in its place; bad luck from the random source is refused too', async () => {
  await trip('j', [at(0), at(20_000)], road(0, 20_000));
  await db.runAsync("INSERT INTO place_stops (user_id, place_id, kind, name, at, journey_id, lat, lon) VALUES ('u1', 'osm:x', 'beach', 'A Beach', 0, 'j', ?, 139.5)", at(10_000)[1]);
  expect((await cards.tripCard('j'))!.stops).toHaveLength(1);
  for (const bad of ['{"x', '"short"', 'null']) {
    await db.runAsync('UPDATE kv SET v = ? WHERE k = ?', bad, secrets.HIDE_KEY);
    await expect(secrets.hideSecret()).rejects.toThrow();
    const c = (await cards.tripCard('j'))!;
    expect([c.way, c.fresh, c.kept.way, c.kept.fresh, c.stops, c.towns, c.name]).toEqual([[], [], [], [], [], [], null]);
    expect((await db.getFirstAsync('SELECT v FROM kv WHERE k = ?', secrets.HIDE_KEY)).v).toBe(bad);
  }
  await db.runAsync('DELETE FROM kv WHERE k = ?', secrets.HIDE_KEY);
  const spy = jest.spyOn(require('expo-crypto'), 'getRandomBytes').mockReturnValue(new Uint8Array(16));
  await expect(secrets.hideSecret()).rejects.toThrow(); spy.mockRestore();
  expect(await db.getFirstAsync('SELECT v FROM kv WHERE k = ?', secrets.HIDE_KEY)).toBeNull();
});
test('it is in the person’s own export and comes back on a new phone, never over one that is there; “Delete everything” takes it', async () => {
  const mine = await secrets.hideSecret(), { exportData } = require('../dataExport'), text = JSON.stringify((await exportData()).data);
  expect(JSON.parse(text).hideNumber).toBe(mine);
  require('expo-sqlite').__resetAll(); await load();
  await secrets.restoreHideSecret('nonsense'); expect(await secrets.hideSecretForExport()).toBeNull();
  await require('../dataImport').importBackup(JSON.parse(text)); expect(await secrets.hideSecret()).toBe(mine);
  await secrets.restoreHideSecret('f'.repeat(32)); expect(await secrets.hideSecret()).toBe(mine);
  await kv.wipePersonalData(); expect(await secrets.hideSecretForExport()).toBeNull();
  expect(await secrets.hideSecret()).not.toBe(mine);
});
test('nothing else in the app reads it: only what draws, the export and the restore', () => {
  const src = path.join(__dirname, '../..'), files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.name === '__tests__' ? [] : f.isDirectory() ? files(path.join(d, f.name)) : /\.tsx?$/.test(f.name) ? [path.join(d, f.name)] : []));
  const who = files(src).filter((f) => /hideSecret|HIDE_KEY|hide:number|hideNumber/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(src, f)).sort();
  expect(who).toEqual(['app/route-draft.tsx', 'app/trip/film.tsx', 'core/adventures.ts', 'core/hidden.ts', 'core/tripCard.ts', 'core/tripFilm.ts', 'data/joinKept.ts', 'data/whose.ts', 'services/dataExport.ts', 'services/dataImport.ts', 'services/hideSecret.ts', 'services/postRoads.ts', 'services/tripCard.ts', 'services/workReport.ts']);
  for (const f of ['services/hideSecret.ts', 'core/hidden.ts']) expect(fs.readFileSync(path.join(src, f), 'utf8')).not.toMatch(/console\.|noteProblem|fetch\(/);
});
test('posts from before are cut again from their trip; with the trip gone their road goes, and the rest stays', async () => {
  await trip('j', [at(0), at(20_000)], road(0, 20_000)); await trip('gone', [at(40_000), at(60_000)], road(40_000, 60_000));
  const C = require('../../core/communityPosts') as typeof import('../../core/communityPosts');
  const old = (id: string, a: number, b: number, more = {}) => ({ id, account: 'explorer-a', authorPublicId: 'x', authorName: 'X', caption: 'Lovely', createdAt: T + 9e7, status: 'approved', place: { id: 'osm:1', name: 'P', kind: 'beach', lonlat: at(a), verified: true }, photo: 'p.jpg', consentPublic: true,
    route: { line: [at(a), at(b)], from: 'near A', to: 'near B', km: 9 }, card: { figure: null, tail: null, line: 'hi', way: [[at(a), at(b)]], fresh: [], at: at(a) }, ...more });
  await db.runAsync("DELETE FROM journeys WHERE id = 'gone'");
  // its road from 40 m outside where the old circle ended
  await kv.kvSet('community:test:v1', { ...C.EMPTY_COMMUNITY, posts: [old('post-1', 1060, 18_900), old('post-2', 41_060, 58_900), old('post-3', 1060, 18_900, { trip: 'gone' }), old('test-seed-1', 1060, 18_900, { test: true })] });
  const s = await (require('../communityTest') as typeof import('../communityTest')).communityState(), p = (id: string) => s.posts.find((x) => x.id === id)!;
  const one = p('post-1'); expect(one.card!.way.length).toBeGreaterThan(0); expect([one.cut, one.trip]).toEqual([C.CUT, 'j']);
  for (const ls of [one.card!.way, [one.route!.line]]) { expect(ls.flat()).not.toContainEqual(at(1060)); for (const m of [0, 20_000]) expect(near(ls, at(m))).toBeGreaterThan(HIDE_M); }
  for (const id of ['post-2', 'post-3']) { expect(p(id).card!.way).toEqual([]); expect(p(id).route).toBeUndefined(); expect(p(id).caption).toBe('Lovely'); expect(p(id).photo).toBe('p.jpg'); }
  expect(p('test-seed-1').card!.way).toEqual([[at(1060), at(18_900)]]);
  // kept that way, and neither the trip nor the way it was cut is given to a reader
  expect((await kv.kvGet<any>('community:test:v1', null)).posts.find((x: any) => x.id === 'post-1').card.way).toEqual(one.card!.way);
  const seen = JSON.stringify(C.feedFor(s, 'explorer-b')); expect(seen).toContain('post-1'); expect(seen).not.toMatch(/"trip"|"cut"/); expect(seen).not.toContain(await secrets.hideSecret());
  expect(JSON.stringify(s)).not.toContain(await secrets.hideSecret());
});
test('the number can’t be read: old posts are shown without their road, but what is kept isn’t touched', async () => {
  const C = require('../../core/communityPosts'); await secrets.hideSecret(); await db.runAsync("UPDATE kv SET v = '!' WHERE k = ?", secrets.HIDE_KEY); await trip('j', [at(0), at(20_000)], road(0, 20_000));
  await kv.kvSet('community:test:seeded', 99);
  await kv.kvSet('community:test:v1', { ...C.EMPTY_COMMUNITY, posts: [{ id: 'post-1', account: 'explorer-a', caption: '', createdAt: T + 9e7, status: 'approved', region: { country: 'AU' }, place: { id: 'osm:1', name: 'P', kind: 'beach', lonlat: at(0), verified: true }, card: { figure: null, tail: null, line: '', way: [[at(1060), at(18_900)]], fresh: [], at: at(0) } }] });
  const s = await require('../communityTest').communityState();
  expect(s.posts[0].card.way).toEqual([]);
  expect((await kv.kvGet<any>('community:test:v1', null)).posts[0].card.way).toHaveLength(1);
});
