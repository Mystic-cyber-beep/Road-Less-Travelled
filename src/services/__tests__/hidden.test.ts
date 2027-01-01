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
  const pts = road(0, 22_000, 5).map((p, i) => [p[0] + (i % 2 ? 0.00025 : -0.00025), p[1]] as LonLat); // jumping about: far more than the steps say
  await trip('w', [at(0), at(1)], pts, { walk: true, steps: 25_000, every: 3000, acc: 25 });
  await db.runAsync("UPDATE journeys SET status = 'pending', route = NULL WHERE id = 'w'");
  await require('../processing').processJourney('w', { quiet: true });
  const r = await db.getFirstAsync('SELECT route, distance_m, status FROM journeys'); expect(r.status).toBe('complete'); expect(r.distance_m).toBeLessThan(22_000); // by its steps
  const c = (await cards.tripCard('w'))!;
  expect(c.way.length).toBeGreaterThan(0);
  for (const ls of [c.way, c.kept.way]) for (const p of [pts[0], pts[pts.length - 1]]) expect(near(ls, p)).toBeGreaterThan(HIDE_M);
  // the line stopping two kilometres short of where they did, with long steps in it, so that the positions are drawn
  await db.runAsync("UPDATE journeys SET route = ?", JSON.stringify([encodePolyline([at(2000), at(20_000)])]));
  const d = (await cards.tripCard('w'))!;
  expect(d.way.length).toBeGreaterThan(0);
  for (const p of [pts[0], pts[pts.length - 1], at(2000), at(20_000)]) expect(near(d.way, p)).toBeGreaterThan(HIDE_M);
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
  expect(who).toEqual(['app/route-draft.tsx', 'app/trip/film.tsx', 'core/adventures.ts', 'core/hidden.ts', 'core/tripCard.ts', 'core/tripFilm.ts', 'data/joinKept.ts', 'data/whose.ts', 'services/adventures.ts', 'services/dataExport.ts', 'services/dataImport.ts', 'services/hideSecret.ts', 'services/postRoads.ts', 'services/tripCard.ts', 'services/workReport.ts']);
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
  const community = require('../communityTest') as typeof import('../communityTest');
  // there at once, with the old roads left off, which are still kept meanwhile
  const at1 = await community.communityState(); expect(at1.posts.filter((x) => !x.test && (x.card?.way?.length || x.route))).toEqual([]); expect(at1.posts.some((x) => x.id === 'post-1')).toBe(true);
  expect((await kv.kvGet<any>('community:test:v1', null)).posts.find((x: any) => x.id === 'post-1').card.way).toHaveLength(1);
  await community.act((x) => ({ ...x, saves: x.saves })); expect((await kv.kvGet<any>('community:test:v1', null)).posts.find((x: any) => x.id === 'post-1').card.way).toHaveLength(1);
  await community.roadsMended();
  const s = await community.communityState(), p = (id: string) => s.posts.find((x) => x.id === id)!;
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
  await require('../communityTest').roadsMended(); const s = await require('../communityTest').communityState();
  expect(s.posts[0].card.way).toEqual([]);
  expect((await kv.kvGet<any>('community:test:v1', null)).posts[0].card.way).toHaveLength(1);
});

const wait = (id: string, seg: number, l: LonLat[], from: number) => (async () => { for (const [i, p] of l.entries()) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, 5, 25)', id, seg, from + i * 2000, p[1], p[0]); return from + l.length * 2000; })();
test('several days in one trip: every door slept behind is hidden like an end of it, also two kilometres down its own road; on the card, in what a post keeps, in a route and in a film', async () => {
  const NIGHT = 9 * 3600_000, side = (m: number): LonLat => [at(48_000)[0] + m / 93_300, at(48_000)[1]], lane = Array.from({ length: 41 }, (_, i) => side(i * 50));
  const days = [road(0, 24_000), [...road(24_000, 48_000), ...lane], [...lane.slice().reverse(), ...road(48_000, 72_000)]], doors = [at(0), at(24_000), side(2000), at(72_000)];
  let t = T; for (const [i, d] of days.entries()) t = (await wait('days', i, d, t)) + NIGHT;
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, activity, route, places, photos, title, updated_at) VALUES ('days', 'u1', ?, ?, 'complete', 'driver', 76000, 0, 'drive', ?, '[]', '[]', 't', 0)", T, t, JSON.stringify(days.map((d) => encodePolyline(d))));
  await secrets.hideSecret();
  const c = (await cards.tripCard('days'))!; expect(c.way.length).toBeGreaterThan(1);
  for (const ls of [c.way, c.kept.way]) for (const p of doors) expect(near(ls, p)).toBeGreaterThan(HIDE_M);
  // a public place next door makes no difference to a night; it does to an hour
  await db.runAsync("INSERT INTO place_stops (user_id, place_id, kind, name, at, journey_id, lat, lon) VALUES ('u1', 'osm:x', 'beach', 'A Beach', 0, 'days', ?, ?)", at(24_000)[1], at(24_000)[0]);
  expect(near((await cards.tripCard('days'))!.way, at(24_000))).toBeGreaterThan(HIDE_M);
  const ends = require('../tripEnds') as typeof import('../tripEnds'), { draftLine } = require('../../core/adventures'), secret = await secrets.hideSecret(), stood = (await ends.endsAndPauses('days')).stood;
  const route = draftLine({ track: days.flat(), trimStartM: 500, trimEndM: 500, secret, pauses: stood }); expect(route).not.toBeNull(); for (const p of doors) expect(near([route], p)).toBeGreaterThan(500);
  await db.runAsync('DELETE FROM points WHERE seg = 2'); await db.runAsync('UPDATE points SET t = t - ? WHERE seg = 1', NIGHT - 3600_000); // now one hour, at the beach
  expect((await ends.endsAndPauses('days')).stood).toEqual([]);
  // the positions gone from this phone: it can't be told how long it stood anywhere, so every break in the line counts
  await db.runAsync('DELETE FROM points'); const g = (await cards.tripCard('days'))!; expect(g.way.length).toBeGreaterThan(0); for (const p of doors) expect(near(g.way, p)).toBeGreaterThan(HIDE_M);
});
test('drafts of a route made the old way get a new line from their trip, or keep everything but the line; one is never shown as it was', async () => {
  await trip('j', [at(0), at(20_000)], road(0, 20_000));
  const d = (id: string) => ({ id: `draft:${id}`, title: 'My road', activity: 'drive', theme: 'hills', start: { name: 'The start', lonlat: at(500) }, stops: [], loop: false, summary: 's', road: 'r', cautions: [], heroPhotoId: '', credit: 'You', sample: false, draft: true, line: [at(500), at(10_000), at(19_500)] });
  await kv.kvSet('adventures:drafts', [d('j'), d('gone')]);
  const A = require('../adventures') as typeof import('../adventures');
  await secrets.hideSecret(); const good = (await db.getFirstAsync('SELECT v FROM kv WHERE k = ?', secrets.HIDE_KEY)).v; await db.runAsync("UPDATE kv SET v = '!' WHERE k = ?", secrets.HIDE_KEY);
  for (const x of await A.draftAdventures()) { expect(x.line).toEqual([]); expect(x.start.lonlat).not.toEqual(at(500)); expect(x.title).toBe('My road'); }
  expect((await kv.kvGet<any>('adventures:drafts', null))[0].line).toHaveLength(3); // still there to be made again from
  await db.runAsync('UPDATE kv SET v = ? WHERE k = ?', good, secrets.HIDE_KEY);
  const [one, two] = await A.draftAdventures();
  for (const m of [0, 20_000]) expect(near([one.line!], at(m))).toBeGreaterThan(HIDE_M); expect(one.start).toEqual({ name: 'The start', lonlat: one.line![0] });
  expect(two).toMatchObject({ title: 'My road', summary: 's', line: [] }); expect(two.start.lonlat).not.toEqual(at(500));
  expect(JSON.stringify(await kv.kvGet('adventures:drafts', null))).not.toContain(JSON.stringify(at(500)));
});
test('hundreds of trips: the usual places are worked out once, again only when a trip changes, and nothing holds the app up', async () => {
  const { longest } = require('./ownTime') as typeof import('./ownTime'); let sd = 5; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const lines = Array.from({ length: 900 }, () => { let x = 138.6 + r() * 0.4, y = -34.9 + r() * 0.4, a = r() * 6.28; return Array.from({ length: 220 }, () => { a += (r() - 0.5) * 0.7; x += (170 * Math.sin(a)) / 91_000; y += (170 * Math.cos(a)) / 111_320; return [x, y] as LonLat; }); });
  await db.execAsync('BEGIN'); for (const [i, l] of lines.entries()) await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, activity, route, places, photos, title, updated_at) VALUES (?, 'u1', ?, ?, 'complete', 'driver', 37000, 9000, 'drive', ?, '[]', '[]', 't', 0)", `t${i}`, T + i * 1e7, T + i * 1e7 + 5e6, JSON.stringify([encodePolyline(l)])); await db.execAsync('COMMIT');
  const E = require('../tripEnds') as typeof import('../tripEnds'); let a = await longest(() => cards.tripCard('t899')); expect(a.most).toBeLessThan(100);
  const was = await E.tripEnds(); expect(await E.tripEnds()).toBe(was); expect(was.trips).toHaveLength(900);
  for (const sql of ["UPDATE journeys SET purpose = 'work' WHERE id = 't3'", "DELETE FROM journeys WHERE id = 't4'", "UPDATE journeys SET updated_at = 9 WHERE id = 't5'"]) { const before = await E.tripEnds(); await db.runAsync(sql); expect(await E.tripEnds()).not.toBe(before); }
  const C = require('../../core/communityPosts'), P = require('../postRoads') as typeof import('../postRoads');
  const posts = Array.from({ length: 30 }, (_, k) => { const l = lines[k * 7 + 30].slice(60, -60); return { id: `post-${k}`, account: 'explorer-a', caption: '', createdAt: T + 1e11, status: 'approved', place: { id: 'osm:1', name: 'P', kind: 'beach', lonlat: l[0], verified: true }, card: { figure: null, tail: null, line: '', way: [l], fresh: [], at: l[0] } }; });
  let done: any[] = []; await E.tripEnds(); a = await longest(() => P.cutAgain(posts as any, async (p) => { done.push(p); return true; }));
  expect(done.map((p) => p.trip)).toEqual(posts.map((_, k) => `t${k * 7 + 30}`)); expect(done.every((p) => p.cut === C.CUT)).toBe(true); expect(a.most).toBeLessThan(100); expect(a.all).toBeLessThan(8000);
});
