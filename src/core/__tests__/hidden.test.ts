/** What is hidden round a spot needs this phone's own number, and what is left out never shows where the circle is. Made-up spots. */
import { createHash } from 'crypto';
import { LonLat, haversine } from '../geo';
import { straight } from '../bySteps';
import { privateSpots } from '../gems';
import { JOIN_M, MOST_ON_M, areaOf, hideZone, pausesSteps, sha256 } from '../hidden';
import { cutOut, holes, often } from '../tripCard';
import { HIDE, m } from './helpers';

const key = (i: number) => createHash('sha256').update(`k${i}`).digest('hex').slice(0, 32), KM = 1000;
test('SHA-256 is the real one', () => {
  for (const t of ['', 'abc', 'a'.repeat(55), 'b'.repeat(56), 'c'.repeat(64), 'd'.repeat(300), `${HIDE} 13850 -3485`]) expect(sha256(t)).toBe(createHash('sha256').update(t).digest('hex'));
});
test('without a proper number there is no circle at all', () => {
  for (const bad of ['', 'abc', '0'.repeat(32), HIDE.toUpperCase() + '1', undefined as never, null as never]) expect(() => hideZone(m(0, 0), 500, bad)).toThrow();
});
test('another phone moves it another way; this one always the same way, and a car parked a little further along gets the same circle', () => {
  const way = (i: number, p: LonLat = m(0, 0)) => { const z = hideZone(p, 1030, key(i)); return Math.atan2(z.c[0] - p[0], z.c[1] - p[1]); };
  const four = [0, 0, 0, 0]; for (let i = 0; i < 400; i++) four[Math.floor(((way(i) + Math.PI) / (2 * Math.PI)) * 4) % 4]++;
  for (const n of four) expect(n).toBeGreaterThan(60); // any direction, about as often
  let far = 0;
  for (let i = 0; i < 400; i++) { const at = m(i * 137, i * 91), z = hideZone(at, 1030, key(1)), y = hideZone([at[0] + 0.0001, at[1] + 0.0001], 1030, key(1)); expect(hideZone(at, 1030, key(1))).toEqual(z); if (haversine(z.c, y.c) > 60) far++; }
  expect(far).toBeLessThan(8);
});
test('however big the circle, its middle says no more than another size would', () => {
  for (let i = 0; i < 40; i++) {
    const p = m(i * 700, -i * 300), a = hideZone(p, 500, HIDE), b = hideZone(p, 1000, HIDE), c = hideZone(p, 1030, HIDE), big = hideZone(p, 2000, HIDE), q = hideZone(m(9000, 9000), 2000, HIDE), r = hideZone(m(9000, 9000), 1030, HIDE);
    expect(b.c).toEqual(a.c); expect(c.c).toEqual(a.c);
    for (const [z, d] of [[a, 500], [b, 1000], [c, 1030], [big, 2000]] as const) expect(z.r - haversine(z.c, p)).toBeGreaterThan(d - 6);
    // from the smaller to the bigger is the same step at every spot
    expect(big.c[1] - c.c[1]).toBeCloseTo(q.c[1] - r.c[1], 9);
  }
});
const line = (from: LonLat, turn: number, metres: number, step = 30) => Array.from({ length: Math.ceil(metres / step) }, (_, k) => [from[0] + (k * step * Math.sin(turn)) / 91_000, from[1] + (k * step * Math.cos(turn)) / 111_195] as LonLat);
test('a road ends the same way for everybody whose home is in the same squares, wherever in them it is and whichever number the phone has', () => {
  // seven homes some 100 m apart: far fewer different ends than homes, and never at the circle
  const road = Array.from({ length: 600 }, (_, k) => m(-9000 + k * 30, 40)), ends = new Set<string>(); let near = 0, n = 0;
  for (let h = 0; h < 7; h++) for (let s = 0; s < 6; s++) {
    const home = m(h * 15, 0), [z] = holes({ secret: key(s), ends: [home] });
    for (const p of cutOut([road], [z])) for (const e of [p[0], p[p.length - 1]]) if (haversine(e, home) < 8000) { n++; ends.add(e.map((x) => x.toFixed(4)).join()); if (haversine(e, z.c) - z.r < 100) near++; expect(haversine(e, home)).toBeGreaterThan(KM); }
  }
  expect(n).toBeGreaterThan(60); expect(ends.size).toBeLessThan(9); expect(near).toBe(0);
});
test('everything a circle touches is hidden, in whole squares', () => {
  for (let i = 0; i < 60; i++) {
    const z = hideZone(m(i * 731, i * 417), 1030, key(i)), a = areaOf([z]);
    for (let k = 0; k < 72; k++) for (const f of [0, 0.5, 0.999]) { const t = (k * Math.PI) / 36; expect(a.has([z.c[0] + (z.r * f * Math.sin(t)) / (111_195 * Math.cos((z.c[1] * Math.PI) / 180)), z.c[1] + (z.r * f * Math.cos(t)) / 111_195])).toBe(true); }
    expect(a.size).toBeLessThan(26);
  }
});
test('a road running straight in begins at its first real turn, and one with none some way on', () => {
  const home = m(0, 0), out = line(home, 0.4, 4200), bend = line(out[out.length - 1], 1.6, 9000), [z] = holes({ secret: HIDE, ends: [home] }), a = cutOut([[...out, ...bend.slice(1)]], [z]);
  expect(a).toHaveLength(1);
  const corner = out[out.length - 1]; expect(haversine(a[0][0], corner)).toBeLessThan(260); // the turn, looked at over 200 m
  // the first of what is drawn no longer points back at home
  const q = a[0][Math.min(a[0].length - 1, 2)], back = Math.atan2((a[0][0][0] - q[0]) * 0.82, a[0][0][1] - q[1]), home1 = Math.atan2((home[0] - q[0]) * 0.82, home[1] - q[1]);
  expect(Math.abs(Math.atan2(Math.sin(back - home1), Math.cos(back - home1)))).toBeGreaterThan(0.3);
  const straight = cutOut([line(home, 0.4, 14_000)], [z]); expect(haversine(straight[0][0], home)).toBeGreaterThan(z.r + MOST_ON_M - 412);
  // a gap in it before it turns gives nothing away either
  const l = line(home, 0.4, 14_000).filter((_, i) => i < 120 || i > 135); for (const p of cutOut([l], [z])) expect(haversine(p[0], home)).toBeGreaterThan(5000);
});
const T = 1e12;
type Pt = { t: number; p: LonLat; acc: number };
/** Along the road, 25 m a second unless told otherwise, and standing (or wandering) somewhere. */
const go = (from: number, to: number, t: number, v = 25): Pt[] => Array.from({ length: Math.floor(Math.abs(to - from) / (v * 2)) + 1 }, (_, i) => ({ t: t + i * 2000, p: m(from + Math.sign(to - from) * i * v * 2, 0), acc: 5 }));
const stay = (mins: number, t: number, where: (i: number) => LonLat, acc: (i: number) => number = () => 12): Pt[] => Array.from({ length: mins * 30 }, (_, i) => ({ t: t + i * 2000, p: where(i), acc: acc(i) }));
const end = (l: Pt[]) => l[l.length - 1].t + 2000, trip = (...parts: ((t: number) => Pt[])[]) => { let l: Pt[] = []; for (const p of parts) l = [...l, ...p(l.length ? end(l) : T)]; return l; };
const found = (l: Pt[]) => straight(pausesSteps(l));
let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, bell = () => rnd() + rnd() + rnd() + rnd() - 2;
test('long stops: half an hour or more, recorded or not, whatever is nearby', () => {
  for (const mins of [25, 40, 600]) for (const still of [true, false]) {
    const a = go(0, 5000, T), s = found([...a, ...(still ? stay(mins, end(a), (i) => m(5000 + (i % 3) * 12, (i % 5) * 9)) : []), ...go(5000, 9000, end(a) + mins * 60_000)]);
    if (mins === 25) expect(s).toEqual([]); else { expect(s.length).toBeGreaterThan(0); for (const p of s) expect(haversine(p, m(5000, 0))).toBeLessThan(400); }
  }
  expect(pausesSteps.length).toBe(2); // nothing can be handed to it that excuses a stop
  // no times: every place where one recording ends and the next begins
  expect(straight(pausesSteps([{ t: null, p: m(0, 0), part: 1 }, { t: null, p: m(900, 0), part: 1 }, { t: null, p: m(1000, 0), part: 2 }]))).toEqual([m(900, 0), m(1000, 0)]);
});
test('a stop indoors is found however poor the positions, and however often one jumps away', () => {
  for (const mins of [45, 120]) for (const [good, stray] of [[0, 0], [0.05, 0], [0.3, 0], [1, 0.01], [0.3, 0.03]]) for (let n = 0; n < 12; n++) {
    const acc: number[] = [], where = () => { const ok = rnd() < good, off = ok && rnd() < stray, w = rnd() * 6.28, d = off ? 160 + rnd() * 240 : Math.abs(bell()) * (ok ? 30 : 100); acc.push(ok ? 15 + rnd() * 40 : 65 + rnd() * 80); return m(5000 + d * Math.cos(w), d * Math.sin(w)); };
    const s = found(trip((t) => go(0, 5000, t), (t) => stay(mins, t, where, (i) => acc[i]), (t) => go(5000, 0, t)));
    expect(Math.min(...s.map((p) => haversine(p, m(5000, 0))))).toBeLessThan(200);
  }
});
test('two visits to one door add up, passing it again and again doesn’t', () => {
  const door = (i: number) => m(5000 + (i % 3) * 8, 0), twice = (mins: number) => trip((t) => go(0, 5000, t), (t) => stay(mins, t, door), (t) => go(5000, 9000, t), (t) => go(9000, 5000, t, 13), (t) => stay(mins, t, door), (t) => go(5000, 0, t));
  expect(Math.min(...found(twice(20)).map((p) => haversine(p, m(5000, 0))))).toBeLessThan(60); expect(found(twice(10))).toEqual([]);
  expect(found(trip(...Array.from({ length: 12 }, (_, i) => (t: number) => go(i % 2 ? 9000 : 0, i % 2 ? 0 : 9000, t))))).toEqual([]);
});
test('two hours about one place counts as a stop there; a walk, or an hour of a park’s paths, doesn’t', () => {
  let at = m(5000, 0); const x = { e: 5000, n: 0 }; // from job to job, resting between
  const farm = (i: number) => { if (i % 90 === 0) { const w = rnd() * 6.28, d = 240 * Math.sqrt(rnd()); x.e = 5000 + d * Math.cos(w); x.n = d * Math.sin(w); } at = m(x.e, x.n); return at; };
  const day = trip((t) => go(0, 5000, t), (t) => stay(125, t, farm), (t) => go(5000, 0, t)), s = found(day);
  for (let w = 0; w < 6.28; w += 0.5) expect(Math.min(...s.map((p) => haversine(p, m(5000 + 200 * Math.cos(w), 200 * Math.sin(w)))))).toBeLessThan(200);
  const lap = (r: number) => (i: number) => m(5000 + r * Math.cos((i * 2.6) / r), r * Math.sin((i * 2.6) / r));
  expect(found(trip((t) => go(0, 5000, t, 1.3), (t) => stay(60, t, lap(220)), (t) => go(5000, 0, t, 1.3)))).toEqual([]);
  expect(found(trip((t) => go(0, 9000, t, 1.2), (t) => go(9000, 0, t, 1.2)))).toEqual([]);
});
test('usual places are the same ones as when every end was compared with every other', () => {
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spots0 = (l: { lonlat: LonLat; work: boolean }[]) => { const out: LonLat[] = []; for (const e of l) { if (out.some((o) => haversine(o, e.lonlat) < 200)) continue; const n = l.filter((x) => haversine(x.lonlat, e.lonlat) < 200).length; if (e.work || n >= 3) out.push(e.lonlat); } return out; };
  const often0 = (ends: LonLat[]) => { const near: { p: LonLat; n: number }[] = []; for (const p of ends) { const g = near.find((x) => haversine(x.p, p) < 250); if (g) g.n++; else near.push({ p, n: 1 }); } return near.filter((g) => g.n >= 3).map((g) => g.p); };
  let some = 0;
  for (let k = 0; k < 120; k++) {
    const mid: LonLat = [[138.6, -34.9], [179.9995, -17], [15, 78], [0, 0]][k % 4] as LonLat, wide = [0.01, 0.05, 0.3][k % 3];
    const l = Array.from({ length: 250 }, () => ({ lonlat: [mid[0] + (r() - 0.5) * wide, mid[1] + (r() - 0.5) * wide].map((x, i) => (i === 0 && x > 180 ? x - 360 : x)) as LonLat, work: r() < 0.03 }));
    const a = privateSpots(l), e = l.map((x) => x.lonlat); some += a.length;
    expect(a).toEqual(spots0(l)); expect(often(e)).toEqual(often0(e));
  }
  expect(some).toBeGreaterThan(500);
});
test('two positions missed at 110 km/h are still a road; more is a gap', () => {
  const l = (gap: number) => [...Array.from({ length: 60 }, (_, i) => m(i * 90, 0)), ...Array.from({ length: 60 }, (_, i) => m(59 * 90 + gap + i * 90, 0))];
  expect(3 * 3 * (110 / 3.6)).toBeLessThan(JOIN_M);
  expect(cutOut([l(276)], [])).toHaveLength(1); expect(cutOut([l(320)], [])).toHaveLength(2);
});
