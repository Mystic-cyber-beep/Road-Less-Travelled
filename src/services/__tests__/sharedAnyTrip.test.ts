/**
 * Any trip at all: what is passed on never goes near a place they stood at, or turned round at, that they didn't press to show. Made up by the
 * hundred, with every sort of stop, known and unknown roads, either order and every way of pressing. SEED and TRIPS: others, and more of them.
 */
import { LonLat, encodePolyline, haversine, projectToSegment } from '../../core/geo';

jest.mock('../sync', () => ({ photoUrl: async () => null, requestBackup: () => {} }));
jest.setTimeout(3_000_000);
const realFetch = global.fetch; beforeAll(() => { global.fetch = (async () => { throw new TypeError('Network request failed'); }) as any; }); afterAll(() => { global.fetch = realFetch; });
const T = 1_710_000_000_000, M = 111_320, kx = M * Math.cos((33.3 * Math.PI) / 180), P = Math.PI;
type XY = [number, number]; const at = ([x, y]: XY): LonLat => [139.5 + x / kx, -33.3 + y / M], un = (p: LonLat): XY => [(p[0] - 139.5) * kx, (p[1] + 33.3) * M];
let S = 1; const R = () => { S = (S + 0x6d2b79f5) >>> 0; let t = S; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const g = () => Math.sqrt(-2 * Math.log(R() || 1e-9)) * Math.cos(2 * P * R()), pick = <X,>(l: readonly X[]): X => l[Math.floor(R() * l.length)], from = (a: number, b: number) => a + R() * (b - a);
/** a corner of the way, with seconds stood there, and metres a second going to it */
type V = { p: XY; s?: number; v?: number; /** standing there */ how?: How; /** heard again only this many metres further on */ gap?: number };
/** heard all the while, or nothing: the recording paused by hand (on again in a part of its own), or the phone asleep; `left` and `closed`: the same two, and on again only 15 to 1000 m further on */
type How = 'heard' | 'paused' | 'asleep' | 'left' | 'closed';
/** Somewhere they stood or turned. `own`: the way off the road to it. `plain`: at the road, or so short a way off it that it must look like driving past. */
interface Place { what: string; p: XY; s: number; plain: boolean; own: XY[][]; road: string | null; /** nothing was recorded there */ unheard?: boolean }
interface Trip { says: string; way: V[]; main: XY[]; roads: { name: string; way: XY[] }[]; places: Place[]; through: XY[][]; noise: number; /** how far its position wanders while it stands */ wander: number; /** where it went on, after they had moved meanwhile */ backs: XY[] }
const KINDS = ['kerb', 'driveway', 'long driveway', 'court', 'court with a circle', 'crescent', 'café', 'café up a dead end', 'halfway up a dead end'] as const;
function trip(n: number): Trip {
  const bend = pick([0, 1, 1]), y = (x: number) => bend * 300 * Math.sin(x / 900), side = 13000, known = pick(['all', 'all', 'main', 'none'] as const), noise = pick([1, 2, 4]), wander = pick([1, 1, 3]);
  const way: V[] = [], main: XY[] = [], roads: Trip['roads'] = [], places: Place[] = [], through: XY[][] = [], says: string[] = []; let x = -side;
  const go = (to: number) => { for (; x < to; x = Math.min(to, x + 50)) { const p: XY = [x, y(x)]; way.push({ p, v: Math.abs(x) > 900 ? 16 : 9 }); main.push(p); } };
  go(0); const hows = R() < 0.5 ? ['heard'] as const : ['heard', 'paused', 'asleep', 'left', 'closed'] as const; const features = 1 + Math.floor(R() * 3);
  for (let f = 0; f < features; f++) {
    const what = pick(KINDS), up = pick([1, -1]), o: XY = [x, y(x)], s = pick([0, 0, 10, 30, 60, 60, 100, 200, 330, 600, 900, 2400]), v = pick([2, 5, 9]), name = `Secret ${f}`, off = (a: number, b: number): XY => [o[0] + a, o[1] + up * b];
    way.push({ p: o, v: 9 }); main.push(o);
    const dead = (tip: V[], road: XY[], place: Omit<Place, 'what' | 'own' | 'road'>, isRoad: boolean) => { way.push(...tip, { p: [o[0] + 1, o[1] + up], v }); const real = isRoad && known === 'all'; if (real) roads.push({ name, way: road }); places.push({ what, own: [road], road: name, ...place }); };
    if (what === 'kerb') { way.push({ p: off(0, 4), s, v }); if (s) places.push({ what, p: off(0, 4), s, plain: true, own: [], road: null }); }
    else if (what === 'café') { way.push({ p: off(0, 8), s: 900, v }); places.push({ what, p: off(0, 8), s: 900, plain: true, own: [], road: null }); }
    else if (what === 'driveway') { const d = from(8, 30); dead([{ p: off(0, d), s, v: 5 }], [o, off(0, d)], { p: off(0, d), s, plain: true }, false); }
    else if (what === 'long driveway') { const d = from(65, 400); dead([{ p: off(0, d), s, v }], [o, off(0, d)], { p: off(0, d), s, plain: false }, false); }
    else if (what === 'court' || what === 'café up a dead end') { const d = from(65, 500), t = what === 'court' ? s : 900; dead([{ p: off(0, d), s: t, v }], [o, off(0, d)], { p: off(0, d), s: t, plain: false }, true); }
    else if (what === 'halfway up a dead end') { const d = from(150, 500), h = d * from(0.35, 0.8); dead([{ p: off(0, h), s, v }, { p: off(0, d), v }], [o, off(0, d)], { p: off(0, d), s: 0, plain: false }, true); if (s >= 24) places.push({ what: 'on the way up it', p: off(0, h), s, plain: false, own: [[o, off(0, d)]], road: name }); }
    else if (what === 'court with a circle') {
      const d = from(12, 250), r = from(8, 22), ring = Array.from({ length: 13 }, (_, i): XY => off(r * Math.sin((i * P) / 6), d + r - r * Math.cos((i * P) / 6))), tip = off(0, d + 2 * r), far = d + 2 * r;
      dead(ring.map((p, i): V => ({ p, v: 5, s: i === 6 ? s : 0 })), [o, ...ring], { p: tip, s, plain: far <= 65 }, true);
    } else {
      const w = from(90, 380), st = s; let d = from(60, 250); const beside = () => Array.from({ length: 40 }, (_, i) => Math.hypot(((i - 20) * w) / 20, o[1] + up * d - y(o[0] + w / 2 + ((i - 20) * w) / 20))).some((m) => m < 45); while (beside()) d += 10; const to = x + w, end: XY = [to, y(to)], mid = off(w / 2, d), c: XY[] = [o, off(0, d), off(w, d), end];
      const on = st >= 24 ? v : Math.max(5, v); way.push({ p: c[1], v: on }, { p: mid, s: st, v: on }, { p: c[2], v: on }, { p: end, v: on }); if (known === 'all') roads.push({ name, way: c });
      const along: XY[] = []; for (; x < to; x = Math.min(to, x + 50)) along.push([x, y(x)]); main.push(...along);
      if (st >= 24) places.push({ what, p: mid, s: st, plain: false, own: [c], road: name }); else through.push(c);
    }
    says.push(`${what} at ${Math.round(o[0])} ${s}s`); go(x + pick([60, 100, 150, 250, 400, 700]));
  }
  go(side); for (const w of way) if (w.s) { w.how = pick(hows); if (w.s < 30 && (w.how === 'left' || w.how === 'closed')) w.how = 'heard'; if (w.how === 'left' || w.how === 'closed') w.gap = Math.round(R() < 0.5 ? from(15, 80) : from(100, 1000)); if (w.how !== 'heard') says.push(`${w.how} for ${w.s}s${w.gap ? `, on again after ${w.gap} m` : ''}`); }
  if (known !== 'none') roads.push({ name: 'Long Road', way: main });
  return { says: `${n}: ${says.join(', ')}; roads ${known}, noise ${noise}, wander ${wander}, bend ${bend}`, way, main, roads, places, through, noise, wander, backs: [] };
}
const off = (p: LonLat, l: XY[]) => { let d = Infinity; for (let i = 1; i < l.length; i++) { if (Math.min(Math.abs(un(p)[0] - l[i][0]), Math.abs(un(p)[0] - l[i - 1][0])) > 700) continue; d = Math.min(d, projectToSegment(p, at(l[i - 1]), at(l[i])).dist); } return d; };
let db: any, drives: typeof import('../sharedDrives');
/** a name of its own for each: what was worked out for one trip is kept by its name */
async function put(t: Trip, id: string) {
  const l: { t: number; p: LonLat; seg: number }[] = []; let seg = 0, quiet = 0, now = T + Math.floor(R() * 20) * 1000, left = 0, wx = 0, wy = 0;
  const add = (x: number, y: number, k = 1) => { wx = 0.95 * wx + g() * t.noise * k * 0.3; wy = 0.95 * wy + g() * t.noise * k * 0.3; if (quiet > 0) { now += 2000; return; } if (quiet < 0) { quiet = 0; t.backs.push([x, y]); } l.push({ t: now, p: at([x + wx + g() * 0.5, y + wy + g() * 0.5]), seg }); now += 2000; };
  for (let i = 1; i < t.way.length; i++) { const a = t.way[i - 1].p, b = t.way[i], d = Math.hypot(b.p[0] - a[0], b.p[1] - a[1]), v = (b.v ?? 9) * 2; for (; left < d; left += v) { if (quiet > 0) quiet = quiet - v || -1; add(a[0] + ((b.p[0] - a[0]) * left) / d, a[1] + ((b.p[1] - a[1]) * left) / d); } left -= d; if (quiet > 0) { for (const p of t.places) if (Math.hypot(p.p[0] - b.p[0], p.p[1] - b.p[1]) < 5) p.unheard = true; if (b.s) { now += b.s * 1000; continue; } } if (b.s && b.how !== 'heard') { now += b.s * 1000; if (b.how === 'paused' || b.how === 'left') seg++; quiet = b.gap ?? 0; continue; } for (let s = 0; s < (b.s ?? 0); s += 2) add(...b.p, t.noise < 4 ? t.wander : 1); }
  await db.execAsync('DELETE FROM journeys; DELETE FROM points; DELETE FROM explored; DELETE FROM journey_pieces');
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, distance_m, new_m, activity, route, places, photos, title, updated_at) VALUES (?, 'u1', ?, ?, 'complete', 'driver', 18000, 0, 'drive', ?, '[]', '[]', 't', 1)", id, l[0].t, l[l.length - 1].t, JSON.stringify([encodePolyline(l.map((x) => x.p))]));
  const sql = l.map((x) => `INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES ('${id}', ${x.seg}, ${x.t}, ${x.p[1]}, ${x.p[0]}, 5, 10);`); let k = 0;
  t.roads.forEach((r, w) => { for (let i = 1; i < r.way.length; i++) { const a = at(r.way[i - 1]), b = at(r.way[i]), m = Math.max(1, Math.ceil(haversine(a, b) / 50)), f = (q: number): LonLat => [a[0] + ((b[0] - a[0]) * q) / m, a[1] + ((b[1] - a[1]) * q) / m]; if (haversine(a, b) > 0.5) for (let q = 0; q < m; q++) { const [A, B] = [f(q), f(q + 1)]; k++; sql.push(`INSERT INTO explored (user_id, piece_id, way_id, seq, lon1, lat1, lon2, lat2, len, name, first_at, last_at) VALUES ('u1', 'k${k}', ${w + 1}, ${k}, ${A[0]}, ${A[1]}, ${B[0]}, ${B[1]}, ${haversine(A, B)}, '${r.name}', 1, 1); INSERT INTO journey_pieces VALUES ('${id}', 'k${k}');`); } } });
  await db.execAsync(`BEGIN;${sql.join('')}COMMIT;`);
}
/** What is wrong with what would be sent, when these are pressed. */
function wrong(t: Trip, r: import('../sharedDrives').Ready): string[] {
  const out: string[] = [], on = r.stops.filter((s) => s.shown), is = (p: Place) => r.stops.filter((s) => haversine(s.at, at(p.p)) <= 60).sort((a, b) => haversine(a.at, at(p.p)) - haversine(b.at, at(p.p)))[0];
  const open = t.places.filter((p) => on.some((s) => s === is(p))), shut = t.places.filter((p) => !open.includes(p)), pressed = open.flatMap((p) => p.own), words = JSON.stringify([r.drive.name, r.drive.turns]);
  const pts: LonLat[] = r.drive.parts.flatMap((l) => l.slice(1).flatMap((b, i) => { const n = Math.ceil(haversine(l[i], b) / 5); return Array.from({ length: n }, (_, k): LonLat => [l[i][0] + ((b[0] - l[i][0]) * k) / n, l[i][1] + ((b[1] - l[i][1]) * k) / n]); }));
  const corners = new Set(r.drive.parts.flatMap((l) => l.map(String)));
  for (const p of shut) {
    if (p.unheard && !p.s) continue; // they turned round there and the phone never knew
    const hide = p.s >= 300 || !p.plain, near = pts.filter((q) => haversine(q, at(p.p)) < 300);
    if (hide && !is(p) && !p.unheard && !(p.s === 0 && t.backs.some((b) => Math.hypot(b[0] - p.p[0], b[1] - p.p[1]) < 100)) /* on again right by where they turned: one with where they paused */ && !(t.backs.some((b) => Math.hypot(b[0] - p.p[0], b[1] - p.p[1]) < 100) && r.stops.some((s) => haversine(s.at, at(p.p)) < 100)) /* only part of the way to it was heard: listed, and not quite at the spot */) out.push(`${p.what} ${p.s}s isn’t listed`);
    if (hide && near.length) out.push(`${p.what} ${p.s}s: comes within ${Math.round(Math.min(...near.map((q) => haversine(q, at(p.p)))))} m`);
    // (by a stop they show, each point of the line is on its way in or on the road, and from one to the next it may cut the corner)
    // a moment at the road or just off it: only the road itself may be there, as true as there was room for in a link
    const stray = hide ? 0 : Math.max(0, ...near.filter((q) => !t.through.some((l) => off(q, l) < r.within + 10) && !pressed.some((l) => off(q, l) < (corners.has(String(q)) ? 15 : 60))).map((q) => off(q, t.main))); if (stray > Math.max(14, 10 + 2.5 * t.noise, r.within + 5)) out.push(`${p.what} ${p.s}s: the line is ${Math.round(stray)} m off the road`);
    if (p.road && words.includes(p.road) && !open.some((x) => x.road === p.road)) out.push(`${p.what} ${p.s}s: its road is named`);
  }
  for (const b of t.backs) if (r.stops.some((s) => haversine(s.at, at(b)) <= 60 && !t.places.some((p) => haversine(s.at, at(p.p)) <= 80))) out.push(`one stop is listed twice, again at ${b.map(Math.round)}`);
  // and one they do show is really there, unless the line ends at something left out nearby
  for (const s of on) if (!s.still) { const d = Math.min(...pts.map((q) => haversine(q, s.at))), cut = r.drive.parts.some((l) => [l[0], l[l.length - 1]].some((q) => haversine(q, s.at) < 400)); if (d > 50 && !cut) out.push(`shown at ${un(s.at).map(Math.round)}, and the line stops ${Math.round(d)} m short`); }
  return out;
}
const SEED = Number(process.env.SEED ?? 1), TRIPS = Number(process.env.TRIPS ?? 40);
test(`${TRIPS} made-up trips, whatever is pressed`, async () => {
  require('expo-sqlite').__resetAll(); jest.resetModules(); drives = require('../sharedDrives'); db = await require('../../data/db').getDb(); const { store } = require('../../state/store'); store.set({ me: { ...store.get().me, id: 'u1', name: 'T' } });
  // what is hidden is moved by this phone's own number: another for every trip, and the same ones each time this runs
  const number = jest.spyOn(require('../hideSecret'), 'hideSecret');
  const places = jest.spyOn(require('../places'), 'cachedPlaces'), bad: string[] = []; let sent = 0, shown = 0;
  for (let n = 0; n < TRIPS; n++) {
    S = (SEED * 100_003 + n) >>> 0; const t = trip(n); await put(t, `j${n}`); number.mockResolvedValue(Array.from({ length: 32 }, () => '123456789abcdef'[Math.floor(R() * 15)]).join('') as never);
    places.mockReturnValue(t.places.filter((p) => p.what.startsWith('café')).map((p, i) => ({ id: `osm:n${i}`, kind: 'cafe', name: `Café ${i}`, lonlat: at(p.p) })) as never);
    const first = await drives.driveFromTrip(`j${n}`); if (!first) throw new Error('nothing'); const may = (first.stops ?? []).filter((s) => s.canShow).map((s) => s.id);
    for (let c = 0; c < 2 ** may.length; c++) {
      const press = may.filter((_, i) => c & (1 << i)), r = c ? await drives.driveFromTrip(`j${n}`, undefined, press) : first; if (!r || 'why' in r) continue;
      sent++; if (press.length && r.stops.some((s) => s.shown && !s.still)) shown++;
      for (const w of wrong(t, r)) bad.push(`${t.says}; pressed ${press.length ? r.stops.flatMap((s, i) => (s.shown ? [`${i + 1}: ${un(s.at).map(Math.round)}`] : [])) : 'nothing'} → ${w}`);
    }
  }
  if (process.env.SAY) require('fs').writeFileSync(process.env.SAY, [`${sent} drives, ${shown} with a stop on them, ${bad.length} wrong`, ...bad].join('\n'));
  expect(bad.slice(0, 20)).toEqual([]); expect(sent).toBeGreaterThan(TRIPS); expect(shown).toBeGreaterThan(TRIPS / 10);
});
