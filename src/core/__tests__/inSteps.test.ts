/** Measuring a trip a moment at a time gives the same answer, to the last digit, as the plain code it was made from (kept here to compare with). */
import { straight } from '../bySteps';
import { DRIVE_TIME, driveTime, driveTimeSteps } from '../driveTime';
import { haversine } from '../geo';
import { DEFAULT_MATCH, GpsPoint, drivenDistanceOf, drivenPoints } from '../matcher';
import { measureSoFar } from '../recordedLines';
import { WalkFix, walkDistanceOf, walkPoints } from '../walk';

type Fix = GpsPoint & { seg: number };
const ll = (p: { lon: number; lat: number }): [number, number] => [p.lon, p.lat], far = (a: any, b: any) => haversine(ll(a), ll(b));
// ── as it was
function wasClean(points: GpsPoint[], o: { maxAccuracy: number; minSpacing: number }, max: number) {
  let out: GpsPoint[] = [], support = 0, away: GpsPoint[] = [];
  const over = (m: number, a: GpsPoint, b: GpsPoint) => m / Math.max(0.5, (b.t - a.t) / 1000), speed = (a: GpsPoint, b: GpsPoint) => over(far(a, b), a, b);
  for (const p of points) {
    if (!isFinite(p.lat) || !isFinite(p.lon) || (p.acc != null && p.acc > o.maxAccuracy)) continue;
    const last = out[out.length - 1]; if (!last) { out.push(p); support = 1; continue; }
    const moved = far(last, p), v = over(moved, last, p), prev = away[away.length - 1], doubted = support === 1 && moved > 2000 && (v > max * 0.7 || (prev != null && speed(prev, p) <= max));
    if (v > max || doubted) {
      if (prev && speed(prev, p) > max) away = [];
      away.push(p);
      if (support <= 5 && away.length >= 3 && away.length > support) { support = away.length; out = []; for (const q of away) if (!out.length || far(out[out.length - 1], q) >= o.minSpacing) out.push(q); away = []; }
      continue;
    }
    away = []; support++; if (moved < o.minSpacing) continue; out.push(p);
  }
  return out;
}
function wasDriven(c: GpsPoint[]) {
  const sm = c.map((p, i) => { let lon = 0, lat = 0, n = 0; for (let k = Math.max(0, i - 2); k <= Math.min(c.length - 1, i + 2); k++) { if (Math.abs(c[k].t - p.t) > 30_000) continue; lon += c[k].lon; lat += c[k].lat; n++; } return { lon: lon / n, lat: lat / n, t: p.t }; });
  let d = 0; for (let i = 1; i < sm.length; i++) { const s = far(sm[i - 1], sm[i]); if (sm[i].t - sm[i - 1].t > 300_000 && s > 5000) continue; d += s; }
  if (c.length > 4) { d += far(c[0], sm[0]); d += far(c[c.length - 1], sm[sm.length - 1]); }
  return d;
}
function wasWalked(p: WalkFix[]) {
  const ok: WalkFix[] = [];
  for (let i = 0; i < p.length;) {
    let lon = p[i].lon, lat = p[i].lat, n = 1, j = i + 1; const ky = 111_195, kx = ky * Math.cos((lat * Math.PI) / 180);
    const inside = (q: WalkFix) => { const x = (q.lon - lon / n) * kx, y = (q.lat - lat / n) * ky, a = 1.2 * (q.acc ?? 0), r = a <= 22 ? 22 : a >= 30 ? 30 : a; return x * x + y * y <= r * r; };
    while (j < p.length && inside(p[j])) { lon += p[j].lon; lat += p[j].lat; n++; j++; }
    if (p[j - 1].t - p[i].t >= 120_000) { const c = { lon: lon / n, lat: lat / n, acc: p[i].acc }; ok.push({ ...c, t: p[i].t }, { ...c, t: p[j - 1].t }); i = j; } else ok.push(p[i++]);
  }
  const sm = ok.map((f, i) => { let { lon, lat } = f, r = 1; for (; i - r >= 0 && i + r < ok.length && f.t - ok[i - r].t <= 12_000 && ok[i + r].t - f.t <= 12_000; r++) { lon += ok[i - r].lon + ok[i + r].lon; lat += ok[i - r].lat + ok[i + r].lat; } const n = 2 * r - 1; return { lon: lon / n, lat: lat / n, acc: f.acc }; });
  let d = 0, last = sm[0]; for (const f of sm.slice(1)) { const s = far(last, f); if (s < Math.max(8, (f.acc ?? 10) * 0.7)) continue; d += s; last = f; }
  return d && d + far(last, sm[sm.length - 1]);
}
function wasTime(points: Fix[]) {
  const o = { spanMs: 0, movingMs: 0, stoppedMs: 0, estMs: 0, estM: 0, pausedMs: 0 }, p0 = points.filter((x) => Number.isFinite(x.t) && Number.isFinite(x.lat) && Number.isFinite(x.lon)).sort((a, b) => a.t - b.t), parts: Fix[][] = [];
  p0.forEach((x, i) => { if (i && x.seg === p0[i - 1].seg) parts[parts.length - 1].push(x); else parts.push([x]); });
  let last: Fix | null = null;
  for (const p of parts) {
    if (last) o.pausedMs += p[0].t - last.t; last = p[p.length - 1];
    const parked: [number, number][] = [];
    for (let i = 0; i < p.length - 1;) { let j = i; while (j + 1 < p.length && far(p[i], p[j + 1]) <= DRIVE_TIME.stopRadius) j++; if (j > i && p[j].t - p[i].t >= DRIVE_TIME.minStop) { parked.push([p[i].t, p[j].t]); i = j; } else i++; }
    const stopped = parked.reduce((s, [a, b]) => s + b - a, 0);
    for (let k = 1; k < p.length; k++) { const dt = p[k].t - p[k - 1].t; if (dt <= DRIVE_TIME.gap || parked.some(([s, e]) => p[k - 1].t >= s && p[k].t <= e)) continue; const d = far(p[k - 1], p[k]); if (d > DRIVE_TIME.stopRadius) { o.estMs += dt; o.estM += d; } }
    o.stoppedMs += stopped; o.movingMs += p[p.length - 1].t - p[0].t - stopped;
  }
  o.spanMs = o.movingMs + o.stoppedMs + o.pausedMs; return o;
}
// ── made-up trips of every kind: stops, rests, gaps, pauses, wild fixes, an old first one
function made(seed: number): { fixes: Fix[]; walk: boolean } {
  const r = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const walk = r() < 0.4, n = [0, 1, 2, 99, 100, 101][Math.floor(r() * 20)] ?? Math.floor(r() * 2500), fixes: Fix[] = [];
  let lon = 138.6, lat = -35, a = r() * 6, t = 1_700_000_000_000, seg = 0, still = 0;
  for (let i = 0; i < n; i++) {
    if (still > 0) still--; else if (r() < 0.004) still = Math.floor(r() * 300);
    const v = still ? 0 : walk ? 1.4 : 5 + r() * 20, dt = r() < 0.003 ? r() * 900_000 : 1000 + Math.floor(r() * 4000);
    if (r() < 0.002) { seg++; t += Math.floor(r() * 2_000_000); }
    a += (r() - 0.5) * 0.4; t += dt; const m = v * Math.min(dt, 60_000) / 1000 / 111_195; lon += Math.cos(a) * m; lat += Math.sin(a) * m;
    const wild = r() < 0.004 || (i === 0 && r() < 0.3) ? 0.2 : (r() - 0.5) * 0.00008;
    fixes.push({ seg, t: Math.floor(t), lon: r() < 0.001 ? NaN : lon + wild, lat: lat + (r() - 0.5) * 0.00008, acc: r() < 0.05 ? null : 3 + r() * (r() < 0.1 ? 80 : 20), speed: v, heading: null });
  }
  return { fixes, walk };
}
const opts = (walk: boolean) => (walk ? { ...DEFAULT_MATCH, minSpacing: 0, maxAccuracy: 30 } : { ...DEFAULT_MATCH, minSpacing: 3, maxAccuracy: 50 });
test('over 400 trips: the same to the last digit', () => {
  let stopped = 0, gaps = 0, paused = 0, walks = 0;
  for (let k = 1; k <= 400; k++) {
    const { fixes, walk } = made(k), time = wasTime(fixes);
    expect(straight(driveTimeSteps(fixes))).toEqual(time); expect(driveTime(fixes)).toEqual(time);
    const from = k % 3 && fixes.length > 10 ? -Infinity : fixes[5]?.t ?? 0, segs = new Map<number, Fix[]>(); let distance = 0; const track: number[][] = [];
    for (const f of fixes) if (f.t >= from) { const l = segs.get(f.seg); if (l) l.push(f); else segs.set(f.seg, [f]); }
    for (const s of segs.values()) {
      const c = wasClean(s, opts(walk), walk ? 7 : 70), d = walk ? wasWalked(c as WalkFix[]) : wasDriven(c);
      if (walk) { expect(walkPoints(s as WalkFix[])).toEqual(c); expect(walkDistanceOf(c as WalkFix[])).toBe(d); } else { expect(drivenPoints(s)).toEqual(c); expect(drivenDistanceOf(c)).toBe(d); }
      distance += d; for (const p of c) track.push([p.lon, p.lat]);
    }
    expect(straight(measureSoFar(fixes, from, walk))).toEqual({ distance, track });
    stopped += +(time.stoppedMs > 0); gaps += +(time.estM > 0); paused += +(time.pausedMs > 0); walks += +walk;
  }
  expect(Math.min(stopped, gaps, paused, walks)).toBeGreaterThan(50); // the trips really had them
});
test('places to stop come often, whatever the trip is like', () => {
  const parked = Array.from({ length: 20_000 }, (_, i) => ({ seg: 0, t: i * 3000, lon: 138.6 + (i % 2500 < 2000 ? Math.floor(i / 2500) * 0.05 : i * 0.0001), lat: -35 + (i % 7) * 1e-5, acc: 6, speed: 0, heading: null }));
  for (const work of [() => driveTimeSteps(parked), () => measureSoFar(parked, -Infinity, true), () => measureSoFar(parked, -Infinity, false)]) { let n = 0; for (const it = work(); !it.next().done;) n++; expect(n).toBeGreaterThan(150); }
});
