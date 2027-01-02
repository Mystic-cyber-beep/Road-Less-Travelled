import { NavFix, RoutePlan, newNav, planOf, stepNav } from '../navigation';
import { gauss, m, rng } from './helpers';

/**
 * "You're off the route", said wrongly: made-up trips driven along their route, on the roads where a hasty rule cries wolf, and
 * corners really missed on ordinary streets. `before` and `hasty` are the same trips measured on 31 December 2026 with the rule
 * before a wrong turn was noticed quickly (fc1fb52), and with the first quick one (03992a7). The trips are the same every time.
 */
type XY = [number, number];
type Kind = 'streets' | 'lanes' | 'hairpins' | 'roundabouts';
/** `out`: how far the position wanders (m); `head`: how unsure its heading is (radians); `lag`: how much of the old heading lingers */
interface Way { out: number; loose?: number; head?: number; lag?: number; top?: number; leave?: boolean }
const far = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function road(kind: Kind, r: () => number): XY[] {
  let a = 0, x = 0, y = 0; const p: XY[] = [[0, 0]], side = () => (r() < 0.5 ? 1 : -1);
  const go = (d: number) => { x += Math.sin(a) * d; y += Math.cos(a) * d; p.push([x, y]); };
  if (kind === 'streets') for (let i = 0; i < 14; i++) { go(80 + r() * 250); a += side() * Math.PI / 2; }
  if (kind === 'lanes') for (let i = 0; i < 20; i++) { go(25 + r() * 30); a += side() * Math.PI / 2; }
  if (kind === 'hairpins') for (let i = 0; i < 14; i++) { go(120 + r() * 150); for (let q = 0; q < 9; q++) { a += (i % 2 ? 1 : -1) * Math.PI / 9; go(5); } }
  if (kind === 'roundabouts') for (let i = 0; i < 14; i++) { go(200); a -= Math.PI / 3; for (let q = 4 * (1 + Math.floor(r() * 3)); q > 0; q--) { go(5); a += Math.PI / 8; } a -= Math.PI / 3 - 0.26; }
  return p;
}
/** A reading a second. The car cuts its corners; the position drifts, and stays out for a while, as a phone's does. */
function drive(p: XY[], w: Way, r: () => number): { fixes: NavFix[]; left: number } {
  const cum = [0]; for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + far(p[i - 1], p[i]));
  const end = cum[cum.length - 1], leave = w.leave ? cum[4] : Infinity;
  const at = (d: number): XY => { d = Math.max(0, Math.min(end, d)); let i = 1; while (i < p.length - 1 && cum[i] < d) i++; const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1]); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f]; };
  const pos = (d: number): XY => { let X = 0, Y = 0; for (let q = -9; q <= 9; q += 3) { const b = at(d + q); X += b[0] / 7; Y += b[1] / 7; } return [X, Y]; };
  const way = (a: XY, b: XY) => Math.atan2(b[0] - a[0], b[1] - a[1]), away = way(at(leave - 6), at(leave - 1));
  const fixes: NavFix[] = []; let nx = 0, ny = 0, hs: XY | null = null, left = 0;
  for (let d = 0, t = 1000; d < end - 60 && d < leave + 400; t += 1000) {
    const bend = Math.abs(((way(pos(d), pos(d + 3)) - way(pos(d + 12), pos(d + 15)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI), speed = d < leave && bend > 0.5 ? Math.min(6.5, w.top ?? 14) : w.top ?? 14;
    d += speed; nx = nx * 0.9 + gauss(r) * w.out * 0.44; ny = ny * 0.9 + gauss(r) * w.out * 0.44;
    let q = pos(d), h = way(q, pos(d + 3));
    if (d >= leave) { left ||= t - ((d - leave) / speed) * 1000; const c = at(leave); h = away; q = [c[0] + Math.sin(h) * (d - leave), c[1] + Math.cos(h) * (d - leave)]; }
    const k = w.lag ?? 0; hs = hs ? [hs[0] * k + Math.sin(h) * (1 - k), hs[1] * k + Math.cos(h) * (1 - k)] : [Math.sin(h), Math.cos(h)];
    fixes.push({ t, lonlat: m(q[0] + nx, q[1] + ny), acc: w.out * 1.6, speed, heading: (((Math.atan2(hs[0], hs[1]) + gauss(r) * (w.head ?? 0.09)) * 180) / Math.PI + 720) % 360 });
  }
  return { fixes, left };
}
function trips(kind: Kind, w: Way, many = 60): { plan: RoutePlan; fixes: NavFix[]; left: number }[] {
  const r = rng(5), out = (w.loose ?? 0) * 2;
  return Array.from({ length: many }, () => {
    const p = road(kind, r), line = p.map(([x, y]) => m(x + (r() - 0.5) * out, y + (r() - 0.5) * out));
    return { plan: planOf({ line, distance: 0, duration: 0, steps: [], notices: [], by: 'x', credit: 'x', at: 0 }, m(...p[p.length - 1])), ...drive(p, w, r) };
  });
}
/** Each time it says "off the route". */
function offs(x: { plan: RoutePlan; fixes: NavFix[] }): number[] {
  let s = newNav(); const out: number[] = [];
  for (const f of x.fixes) { const was = s.phase; s = stepNav(x.plan, s, f); if (s.phase === 'off' && was !== 'off') out.push(f.t); }
  return out;
}
const wrongly = (l: ReturnType<typeof trips>) => l.reduce((n, x) => n + offs(x).length, 0);
/** Seconds from the missed corner until it's noticed, quickest first; 99 is never. */
const noticed = (l: ReturnType<typeof trips>) => l.map((x) => { const t = offs(x).find((q) => q >= x.left); return t == null ? 99 : (t - x.left) / 1000; }).sort((a, b) => a - b);

/** what it is, the road, the drive, `before`, `hasty` */
const CASES: [string, Kind, Way, number, number][] = [
  ['ordinary streets, poor position', 'streets', { out: 10 }, 4, 4],
  ['back lanes', 'lanes', { out: 3 }, 5, 28],
  ['back lanes on a loosely drawn map', 'lanes', { out: 6, loose: 7 }, 4, 27], // was 3: the fourth is a trip that ends where it began, and the old rule called that one arrived at its first reading
  ['back lanes, slowly, with a vague heading', 'lanes', { out: 4, loose: 4, head: 0.35, lag: 0.4, top: 8 }, 6, 37],
  ['hairpins, poor position', 'hairpins', { out: 10 }, 37, 49],
  ['hairpins, poor position and a vague heading', 'hairpins', { out: 10, loose: 4, head: 0.35, lag: 0.4, top: 12 }, 49, 51],
  ['roundabouts, poor position', 'roundabouts', { out: 10 }, 7, 11],
  ['roundabouts, poor position on a loosely drawn map', 'roundabouts', { out: 10, loose: 7 }, 17, 16],
];
test.each(CASES)('driven right: %s', (_, kind, w, before) => { expect(wrongly(trips(kind, w))).toBeLessThanOrEqual(before); });
test('a corner missed on an ordinary street is noticed in about three seconds', () => {
  const s = noticed(trips('streets', { out: 4, leave: true }, 100));
  expect(s[50]).toBeLessThan(4); expect(s[89]).toBeLessThan(7); expect(s[97]).toBeLessThan(20); // the odd one drives onto its own route again
});
