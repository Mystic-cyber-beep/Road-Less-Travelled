/** Hours of driving, on every page that shows them: the app is never held up while the way is thinned or measured, and it is the same picture as before. Made-up roads. */
import * as fs from 'fs';
import * as path from 'path';
import { LonLat, encodePolyline, haversine, projectToSegment, simplify } from '../../core/geo';
import { filmSteps } from '../../core/tripFilm';
import { pathOf } from '../../core/chase';
import { linesOf } from '../../core/replayLamps';
import { paintSteps } from '../../core/roadPaint';
import { rowSteps, standSteps, standWholeSteps, viewOfChase } from '../../core/standingLamps';
import { followZoom, frameAt } from '../../core/tripStory';
import { turnsOf } from '../../core/leftRight';
import { LiveLine } from '../../core/liveLine';
import { getDb, inTransaction } from '../../data/db';
import { store } from '../../state/store';
import { beginLeftRight, endLeftRight, shapeOf } from '../leftRight';
import { watchLiveLine } from '../liveLine';
import { readyTimeline, totalsOf, wayOf } from '../longTrip';
import { inSteps } from '../pauses';
import { tripCard } from '../tripCard';
import { loadOuting } from '../tripStories';
import { cpu, longest, notOurs } from './ownTime';

jest.setTimeout(170_000);
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => {}, fetch: async () => ({ isConnected: false }) } }), { virtual: true });
jest.mock('../tracking', () => ({ onLiveFixes: () => () => {} }));
jest.mock('../sync', () => ({ photoUrl: async () => null, requestBackup: () => {} }));
/** `km` of bends with a position every 15 m, each a few metres out, as a phone records it. */
const drive = (km: number): LonLat[] => { let a = 0.6, x = 0, y = 0, seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5; return Array.from({ length: Math.round((km * 1000) / 15) }, (_, i) => { a += r() * 0.12 + Math.sin(i / 900) * 0.004; x += Math.cos(a) * 15; y += Math.sin(a) * 15; return [138 + (x + r() * 6) / 91_000, -30 + (y + r() * 6) / 111_000]; }); };
const KM = 600, line = drive(KM), T = Date.UTC(2026, 5, 1), saved = JSON.stringify([encodePolyline(simplify(line, 4))]);
const NOTE = process.env.LONG_NOTE;
/** The longest the app was held up while `job` ran, by its own work. */
async function held(what: string, job: () => Promise<unknown>) {
  const { most, all } = await longest(job);
  if (NOTE) fs.appendFileSync(NOTE, `${what}: longest ${most.toFixed(0)} ms, all ${all.toFixed(0)} ms\n`);
  return most;
}
const HELD = 50;
/** How far every point of `a` is from the nearest part of `b`, at the most, in metres. Both go the same way, so only what is near along it is looked at. */
function apart(a: LonLat[], b: LonLat[]): number {
  let at = 1, most = 0;
  for (const p of a) { let best = Infinity, k = at; for (let i = at; i < Math.min(b.length, at + 60); i++) { const d = projectToSegment(p, b[i - 1], b[i]).dist; if (d < best) { best = d; k = i; } } at = Math.max(1, k - 3); most = Math.max(most, best); }
  return most;
}

beforeAll(async () => {
  require('../catalogue').catalogueIn([138, -31, 139, -30]); // the list of places is read once, when the app opens
  const db = await getDb(), me = store.get().me.id;
  for (const m of ['getAllAsync', 'getFirstAsync'] as const) { const was = (db as any)[m].bind(db); (db as any)[m] = async (...a: unknown[]) => { const r = await was(...a); notOurs(); return r; }; }
  const add = (id: string, at: number, route: string | null, status: string, end: number | null) => db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, new_m, route, updated_at) VALUES (?, ?, ?, ?, ?, 'driver', 'drive', ?, 90000, ?, 1)", id, me, at, end, status, KM * 1000, route);
  const done = T + line.length * 1000;
  await add('saved', T, saved, 'complete', done); await add('raw', T - 3 * 86_400_000, null, 'processing', done - 3 * 86_400_000); await add('live', T + 86_400_000, null, 'recording', null);
  await inTransaction(async () => { for (const [id, from] of [['saved', T], ['raw', T - 3 * 86_400_000], ['live', T + 86_400_000]] as const) for (const [i, p] of line.entries()) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, 0, ?, ?, ?, 5, 15)', id, from + i * 1000, p[1], p[0]); });
});
afterAll(() => endLeftRight());

test('this file would notice: the same work done in one go is held up far too long', async () => {
  await getDb();
  expect(await held('thinned in one go', async () => { simplify(line, 4); })).toBeGreaterThan(HELD);
  expect(await held('turns in one go', async () => { turnsOf(line); })).toBeGreaterThan(HELD);
});
test('left or right while driving: a position late in the day costs what an early one does', async () => {
  let got: LiveLine | null = null; const w = watchLiveLine(false, (l) => { got = l; });
  // the page opened again, hours into it
  expect(await held('live, opened again', () => w.look(line.slice(0, -500)))).toBeLessThan(HELD);
  expect(got).toBeTruthy();
  let worst = 0, same = 0, track = line.slice(0, -500), older = got!.older;
  const times: number[] = [];
  for (const p of line.slice(-500)) { track = [...track, p]; const t = cpu(); await w.look(track); times.push(cpu() - t); if (got!.older === older) same++; older = got!.older; }
  worst = times.sort((a, b) => a - b)[495];
  if (NOTE) fs.appendFileSync(NOTE, `live, one position: 99 in 100 within ${worst.toFixed(1)} ms, middle ${times[250].toFixed(2)} ms\n`);
  expect(worst).toBeLessThan(HELD); expect(same).toBeGreaterThan(490); // the long part goes to the map again only now and then
  expect(got!.newest.length).toBeLessThan(20_000);
  const parts = (x: string): LonLat[][] => JSON.parse(x).features.map((f: any) => f.geometry.coordinates), all = [...parts(got!.older), ...parts(got!.newest)];
  const upTo = (l: LonLat[], end: LonLat) => l.slice(0, l.findIndex((q) => q[0] === end[0] && q[1] === end[1]) + 1), older1 = parts(got!.older).flat(), raw = upTo(line, older1[older1.length - 1]);
  expect(raw.length).toBeGreaterThan(line.length - 121); expect(apart(simplify(raw, 5), older1)).toBeLessThan(11);
  expect(all[all.length - 1].pop()).toEqual(line[line.length - 1]); // right up to where they are
});
test('the live line: holes stay holes, nothing is lost where two pieces meet, and points read again from the phone draw the same', async () => {
  const a = line.slice(0, 700), far = a.map((p): LonLat => [p[0] + 1, p[1]]), track = [...a, ...far]; let got: LiveLine | null = null;
  const w = watchLiveLine(false, (l) => { got = l; }); await w.look(track);
  const parts = (x: string): LonLat[][] => JSON.parse(x).features.map((f: any) => f.geometry.coordinates), of = (l: LiveLine) => [...parts(l.older), ...parts(l.newest)];
  for (const l of of(got!)) for (let i = 1; i < l.length; i++) expect(haversine(l[i - 1], l[i])).toBeLessThan(5000);
  const older = parts(got!.older); let holes = 0; for (let i = 1; i < older.length; i++) if (haversine(older[i - 1][older[i - 1].length - 1], older[i][0]) > 1) holes++;
  expect(holes).toBe(1);
  const before = got!; await w.look(track.map((p) => [...p] as LonLat)); expect(got!.older).toBe(before.older); expect(got!.newest).toBe(before.newest);
  await w.look(track.slice(0, 300)); expect(of(got!).flat().length).toBeLessThan(of(before).flat().length);
  w.stop(); await w.look(track); expect(of(got!).flat().length).toBeLessThan(of(before).flat().length);
});
test('back on the page of a long trip: the road so far is counted without holding the app up', async () => {
  store.set({ recording: { journeyId: 'live', state: 'recording', activity: 'drive', role: 'driver' } as any });
  expect(await held('left or right, begun again', () => beginLeftRight(false))).toBeLessThan(HELD);
  endLeftRight(); store.set({ recording: null });
});
test.each(['saved', 'raw'])('its end page (%s)', async (id) => {
  let s: Awaited<ReturnType<typeof shapeOf>> = null;
  expect(await held(`end page, ${id}`, async () => { s = await shapeOf(id); })).toBeLessThan(HELD);
  const was = id === 'raw' ? line : simplify(line, 4), old = turnsOf(was);
  expect(apart(simplify(was, 6), s!.line)).toBeLessThan(13); expect(s!.line.length).toBeLessThan(9000);
  for (const k of ['left', 'right'] as const) expect(Math.abs(s!.turns[k] - old[k])).toBeLessThanOrEqual(id === 'saved' ? 1 : Math.max(2, old[k] * 0.1));
});
test('its postcard: the same way to the eye, and still nothing near its ends', async () => {
  let c: Awaited<ReturnType<typeof tripCard>> = null;
  expect(await held('postcard', async () => { c = await tripCard('saved'); })).toBeLessThan(HELD);
  const way = c!.kept.way.flat(), full = c!.way.flat(), size = haversine([Math.min(...full.map((p) => p[0])), Math.min(...full.map((p) => p[1]))], [Math.max(...full.map((p) => p[0])), Math.max(...full.map((p) => p[1]))]);
  expect(way.length).toBeLessThanOrEqual(400); expect(way.length).toBeGreaterThan(60);
  let k = 25, was = simplify(full, k); while (was.length > 400) was = simplify(full, (k *= 1.6));
  expect(apart(was, way) / size).toBeLessThan(0.006); // two dots of a card 390 wide
  for (const end of [line[0], line[line.length - 1]]) for (const l of [...c!.way, ...c!.kept.way]) for (let i = 1; i < l.length; i++) expect(projectToSegment(end, l[i - 1], l[i]).dist).toBeGreaterThan(1000);
});
test('watching it again opens, and plays, without a pause; so does its video', async () => {
  let story: Awaited<ReturnType<typeof loadOuting>> = null, tl: Awaited<ReturnType<typeof readyTimeline>> = null;
  expect(await held('replay, read', async () => { story = await loadOuting({ journey: 'saved' }); })).toBeLessThan(HELD);
  expect(await held('replay, made ready', async () => { tl = await readyTimeline(story!.legs, story!.stops, { legs: true, fine: true, open: true }); })).toBeLessThan(HELD);
  expect(await held('replay, totals', () => totalsOf(story!.legs))).toBeLessThan(HELD);
  expect(wayOf(tl!)).toBeTruthy();
  const move = tl!.items.find((i) => i.kind === 'move') as any, t = cpu(), p = pathOf(move); expect(cpu() - t).toBeLessThan(2); // ready already
  expect(apart(simplify(move.pts.map((x: any) => x.p), 5), p.line)).toBeLessThan(0.1);
  expect(await held('replay, lamps', async () => { await inSteps('measuring a trip', standSteps(p, viewOfChase(p, 50, 390, null), { lines: linesOf(tl!) })); await inSteps('measuring a trip', standWholeSteps(tl!, { zoom: 6, pitch: 48, facing: () => 0 }, linesOf(tl!))); })).toBeLessThan(HELD);
  const u = cpu(); for (let i = 0; i < 20; i++) { frameAt(tl!, (tl!.total * i) / 20); followZoom(move, 50); } expect((cpu() - u) / 20).toBeLessThan(5);
  const o = { title: 'A long one', hide: 500 as const, secret: '0123456789abcdef0123456789abcdef', spots: [], look: 'gulf' as const, tz: 'Australia/Adelaide', distance: (m: number) => `${Math.round(m / 1000)} km`, minutes: () => '' };
  let film: any; expect(await held('video', async () => { film = await inSteps('measuring a trip', filmSteps(tl!, o)); })).toBeLessThan(HELD);
  expect(film.maps.length).toBeGreaterThan(0); expect(film.scenes.length).toBeGreaterThan(1);
});

test('there, and all the way home again: the lamps of the road behind, and its one row of dashes, without a pause either', async () => {
  const t = (from: number, l: LonLat[]) => l.map((p, i) => ({ t: from + i * 1000, lat: p[1], lon: p[0], seg: 0, acc: 5 })), leg = (k: number, l: LonLat[]) => ({ id: `w${k}`, ord: k, source: 'recorded', status: 'completed', role: 'driver', startTz: 'Australia/Adelaide', endTz: 'Australia/Adelaide', meters: 1, movingMs: 1, mode: 'car', points: t(T + k * 86_400_000, l), start: T + k * 86_400_000, end: T + k * 86_400_000 + l.length * 1000, title: null, journeyId: `w${k}` }) as any;
  const half = line.slice(0, line.length / 2), tl = (await readyTimeline([leg(0, half), leg(1, [...half].reverse())], [], { legs: true, fine: true, open: true }))!, n = tl.items.length - 1, p = pathOf(tl.items[n] as any);
  for (const speed of [2, 50] as const) expect(await held(`replay, lamps behind, ${speed}x`, async () => { await inSteps('measuring a trip', rowSteps(tl, n, p, viewOfChase(p, speed, 390, null), { stops: [], lines: linesOf(tl) })); })).toBeLessThan(HELD);
  let paint: any; expect(await held('replay, dashes', async () => { paint = await inSteps('measuring a trip', paintSteps(tl)); })).toBeLessThan(HELD); expect(paint.get(n).length).toBeLessThan(40);
});

// ───────────────────────────────────────────── and it stays that way

/** What goes through a whole line or a whole recording in one go. Each has a twin written in steps, for `inSteps` (services/pauses.ts), `useSteps` or `useTimeline` (services/longTrip.ts). */
const IN_ONE_GO: Record<string, string[]> = {
  geo: ['simplify', 'lineLength'], bySteps: ['straight'], homeArea: ['clearParts', 'awayFromHome'], leftRight: ['turnsOf'], tripCard: ['cutOut', 'thin'], posterMap: ['wayAround'], lampClear: ['clearOf'], circle: ['growCircle'], adventures: ['draftLine'],
  tripStory: ['goodPoints', 'findStops', 'byPart', 'openRoad', 'buildTimeline', 'totals', 'playedOf'], driveTime: ['driveTime', 'legs', 'parkedRuns'], tripFilm: ['filmPlan'], replayLamps: ['lampsAlong', 'lampsWhole'], recordedLines: ['recordedLines'],
  walk: ['walkPoints', 'walkDistance', 'walkDistanceOf'], matcher: ['cleanPoints', 'drivenPoints', 'drivenDistance', 'drivenDistanceOf', 'matchTrack'], workReport: ['measure'],
};
/** The few that may, and why it is never a long recording there. */
const MAY: Record<string, string> = {
  'components/PosterTops.tsx simplify': 'lines the Journeys page has thinned already, in steps',
  'services/stamp.ts simplify': 'a public route, or a line already cut and thinned for sharing',
  'services/leftRight.ts lineLength': 'the thinned line, and only when the trip has no distance yet',
  'services/routing.ts lineLength': 'a way that was asked for, not a recording',
  'services/liveLine.ts straight': 'at most three pieces of 120 positions; more goes in steps',
  'services/discoverPicks.ts straight': 'places to pick from, never the positions of a trip; the page itself goes in steps',
  'services/smallSteps.ts walkPoints': 'one walk, seen close up',
  'services/autoTrack.ts walkPoints': 'the few minutes since a walk may have begun',
  'services/autoTrack.ts walkDistanceOf': 'the few minutes since a walk may have begun',
};
function inOneGo(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s+'[./]*core\/(\w+)'|\{([^{}]*)\}\s*=\s*(?:await\s+)?(?:require|import)\('[./]*core\/(\w+)'\)/g)) for (const n of (m[1] ?? m[3]).split(',')) if (IN_ONE_GO[m[2] ?? m[4]]?.includes(n.trim().split(/\s*(?::| as )\s*/)[0])) out.push(n.trim().split(/\s*(?::| as )\s*/)[0]);
  for (const m of text.matchAll(/\bimport\s+\*\s+as\s+(\w+)\s+from\s+'[./]*core\/(\w+)'/g)) for (const n of IN_ONE_GO[m[2]] ?? []) if (new RegExp(`\\b${m[1]}\\.${n}\\b`).test(text)) out.push(n);
  return out;
}
test('no page, part of one or service thins or measures a trip in one go', () => {
  const root = path.resolve(__dirname, '../..'), files: string[] = [], found = new Set<string>();
  const go = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== '__tests__') go(p); } else if (/\.tsx?$/.test(f.name)) files.push(p); } };
  for (const d of ['app', 'components', 'services', 'hooks', 'state']) go(path.join(root, d));
  expect(files.length).toBeGreaterThan(200);
  for (const f of files) for (const n of inOneGo(fs.readFileSync(f, 'utf8'))) found.add(`${path.relative(root, f)} ${n}`);
  // something new here? Use its twin in steps. Only what can never be hours of driving belongs in MAY
  expect([...found].filter((x) => !MAY[x])).toEqual([]);
  expect(Object.keys(MAY).filter((x) => !found.has(x))).toEqual([]); // and nothing stays on the list for no reason
});
test('that look finds every way of asking for one', () => {
  expect(inOneGo("import { LonLat, simplify } from '../core/geo';")).toEqual(['simplify']);
  expect(inOneGo("import {\n  Item, buildTimeline as build,\n} from '../../core/tripStory';")).toEqual(['buildTimeline']);
  expect(inOneGo("const { filmPlan } = require('../core/tripFilm') as X;")).toEqual(['filmPlan']);
  expect(inOneGo("import * as geo from '../core/geo'; geo.simplify(line, 5);")).toEqual(['simplify']);
  expect(inOneGo("import { simplifySteps, haversine } from '../core/geo';")).toEqual([]);
});
