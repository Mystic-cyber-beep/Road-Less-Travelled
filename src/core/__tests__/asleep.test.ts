/**
 * How late a trip is noticed with nothing running between trips (the store version), beside the quiet watch.
 * What wakes the app is the phone's, so its delays are assumed, not measured. The zone: Android's own page says usually
 * under two minutes, two to three on average in the background, up to six after a long stop. "In a vehicle" and "walking":
 * Android gives no figure; 30 to 120 seconds are tried, and never. SAY=1 prints the table.
 */
import { ASLEEP, asleepZone, hasLeft, leftWalking } from '../asleep';
import { QUICK, Look, Parked, watchLooks } from '../departure';
import { DetectState, detectStep, newDetectState, newFootState } from '../driveDetect';
import { haversine } from '../geo';
import { gauss, m as metres, rng } from './helpers';

type Way = { at: (s: number) => number; secs: number; ride: boolean };
/** a town: up to speed in 10 s, a red light of 25 s every 600 m or so */
const drive = (v: number, far: number): Way => {
  const at = [0]; let d = 0;
  for (let s = 1; d < far; s++) { const cycle = s % Math.round(600 / v + 25); d += s < 10 ? (v * s) / 10 : cycle > 600 / v ? 0 : v; at.push(d); }
  const end = at.length; return { at: (s) => (s < 0 ? 0 : at[Math.min(s, end - 1)]), secs: end + 420, ride: true };
};
const walk = (v: number, far: number): Way => ({ at: (s) => Math.min(far, Math.max(0, s) * v), secs: Math.round(far / v) + 600, ride: false });
interface Phone { zone: number | null; says: number | null; /** seconds from the wake to the first place GPS gives */ gps: number }
interface Got { kept: boolean; missed: number; late: number }
const place = (r: () => number, m: number, acc: number) => { const [lon, lat] = metres(m + gauss(r) * acc * 0.6, gauss(r) * acc * 0.6); return { lon, lat }; };

/** Woken once at `from`: GPS every 3 s, and the app's own rule for whether it is a trip. */
function record(w: Way, from: number, foot: number | null, walks: boolean, r: () => number): Got {
  const [lon, lat] = metres(0, 0); let first: number | null = null, s0: DetectState = foot == null ? newDetectState(from * 1000) : newFootState(from * 1000, [lon, lat], { from: foot * 1000, steps: 0 });
  for (let s = from; s < w.secs; s += 3) {
    first ??= s;
    const x = detectStep(s0, [{ ...place(r, w.at(s), 8), t: s * 1000, acc: 8, speed: w.at(s) - w.at(s - 1) }], undefined, { drives: true, walks });
    s0 = x.state;
    if (x.decision === 'confirm' || x.decision === 'walk') return { kept: true, missed: w.at(first), late: first };
    if (x.decision === 'abandon') break;
  }
  return { kept: false, missed: w.at(w.secs), late: Infinity };
}

function asleep(w: Way, p: Phone, walks: boolean, seed: number): Got {
  const r = rng(seed), radius = asleepZone(200, walks); let cross: number | null = null;
  for (let s = 0; s < w.secs && cross == null; s++) if (w.at(s) > radius + 25) cross = s; // surely outside, by Wi-Fi
  const byZone = p.zone == null || cross == null ? Infinity : cross + p.zone;
  let bySaying = Infinity;
  if (p.says != null && w.ride) bySaying = p.says;
  if (p.says != null && !w.ride && walks) { const l = place(r, w.at(p.says), 25), [lon, lat] = metres(0, 0); if (hasLeft(haversine([lon, lat], [l.lon, l.lat]), 25)) bySaying = p.says + 3; }
  const woken = Math.min(byZone, bySaying);
  if (!isFinite(woken) || woken >= w.secs) return { kept: false, missed: w.at(w.secs), late: Infinity };
  return record(w, woken + p.gps, !w.ride && p.says != null && p.says <= woken ? p.says : null, walks, r);
}

/** The quiet watch as it is in Kara's version, drives only: a look a minute, and closer ones once its movement sensor speaks (null: never). */
function watching(w: Way, sensor: number | null, seed: number): Got {
  const r = rng(seed), [lon, lat] = metres(0, 0), home: Parked = { lon, lat, at: -1e9 }; let looks: Look[] = [], next = (seed * 7) % 60, since: number | null = null;
  for (let s = 0; s < w.secs; s++) {
    if (sensor != null && since == null && s >= sensor) { since = s; next = s + 2; }
    if (since != null && s - since > QUICK.max / 1000) { since = null; sensor = null; }
    if (s < next) continue;
    next = s + (since != null ? 10 : 60);
    const x = watchLooks(looks, [{ ...place(r, w.at(s), 30), t: s * 1000, acc: 30, speed: null }], home, 200, since != null ? { since: since * 1000, vehicle: false } : null);
    looks = x.looks;
    if (x.go) return { kept: true, missed: w.at(x.go[0].t / 1000), late: x.go[0].t / 1000 };
  }
  return { kept: false, missed: w.at(w.secs), late: Infinity };
}

const seeds = Array.from({ length: 60 }, (_, i) => i + 1);
const sum = (xs: Got[]) => { const k = xs.filter((x) => x.kept), by = (f: (x: Got) => number) => k.map(f).sort((a, b) => a - b); const mid = (a: number[]) => (a.length ? Math.round(a[a.length >> 1]) : NaN); return { kept: k.length / xs.length, missed: mid(by((x) => x.missed)), most: Math.round(by((x) => x.missed).pop() ?? NaN), late: mid(by((x) => x.late)) }; };
const PHONES: [string, Phone][] = [
  ['both, quick', { zone: 60, says: 30, gps: 6 }], ['both, as Android describes', { zone: 150, says: 60, gps: 8 }], ['both, slow', { zone: 360, says: 120, gps: 12 }],
  ['zone only, quick', { zone: 60, says: null, gps: 6 }], ['zone only, as Android describes', { zone: 150, says: null, gps: 8 }], ['zone only, slow', { zone: 360, says: null, gps: 12 }],
  ['no zone, only what the phone says', { zone: null, says: 60, gps: 8 }], ['app closed by Android: woken from nothing', { zone: 154, says: 64, gps: 8 }], ['put to sleep by the phone, or force stopped', { zone: null, says: null, gps: 8 }],
];
const TRIPS: [string, Way][] = [['drive of 1 km', drive(11, 1000)], ['drive of 2 km', drive(11, 2000)], ['drive of 5 km', drive(12, 5000)], ['drive of 15 km', drive(16, 15_000)], ['walk of 400 m', walk(1.35, 400)], ['walk of 800 m', walk(1.35, 800)], ['walk of 2 km', walk(1.35, 2000)]];
const table = () => TRIPS.map(([name, w]) => ({ name, w, rows: PHONES.map(([phone, p]) => ({ phone, ...sum(seeds.map((s) => asleep(w, p, true, s))) })) }));

test('how much is missed, by what woke it', () => {
  const t = table(), say: string[] = [], get = (trip: string, phone: string) => t.find((x) => x.name === trip)!.rows.find((x) => x.phone === phone)!;
  for (const x of t) {
    say.push(x.name);
    if (x.w.ride) for (const [n, l] of [['quiet watch, sensor works', 10], ['quiet watch, sensor silent', null]] as const) { const y = sum(seeds.map((s) => watching(x.w, l, s))); say.push(`  ${n}: kept ${Math.round(y.kept * 100)}%, first ${y.missed} m missed (most ${y.most}), ${y.late} s late`); }
    for (const y of x.rows) say.push(`  ${y.phone}: kept ${Math.round(y.kept * 100)}%${y.kept ? `, first ${y.missed} m missed (most ${y.most}), ${y.late} s late` : ''}`);
  }
  if (process.env.SAY) console.log(say.join('\n'));
  // a drive of any length is kept when either way wakes the app as Android describes
  for (const trip of ['drive of 5 km', 'drive of 15 km']) for (const p of ['both, as Android describes', 'zone only, as Android describes', 'no zone, only what the phone says', 'app closed by Android: woken from nothing']) expect(get(trip, p).kept).toBe(1);
  // and what is said out loud: the first part is missed, more than by the quiet watch
  expect(get('drive of 15 km', 'both, as Android describes').missed).toBeGreaterThan(sum(seeds.map((s) => watching(TRIPS[3][1], 10, s))).missed);
  // a phone that puts the app to sleep keeps nothing: never promised
  for (const [trip] of TRIPS) expect(get(trip, 'put to sleep by the phone, or force stopped').kept).toBe(0);
});

test('one look at somebody walking: indoors is not gone, down the street is', () => {
  expect(hasLeft(30, 20)).toBe(false); expect(hasLeft(90, 60)).toBe(false); expect(hasLeft(400, 300)).toBe(false);
  expect(hasLeft(81, 25)).toBe(true); expect(ASLEEP.walkZone).toBeGreaterThanOrEqual(100);
  expect([asleepZone(200, true), asleepZone(200, false), asleepZone(500, true)]).toEqual([150, 200, 500]);
});

test('on foot only when Android said walking lately, and hasn’t said "in a vehicle" since', () => {
  const e = (t: number, a: string, x: 'enter' | 'exit' = 'enter') => ({ t, e: 'transition' as const, a, x }), now = 1e6;
  expect(leftWalking([e(now - 60_000, 'walking')], now)).toBe(now - 60_000);
  expect(leftWalking([e(now - 60_000, 'walking'), e(now - 5000, 'vehicle')], now)).toBeNull();
  expect(leftWalking([e(now - 60_000, 'walking'), e(now - 30_000, 'still')], now)).toBe(now - 60_000);
  expect(leftWalking([e(now - 700_000, 'walking')], now)).toBeNull(); expect(leftWalking([], now)).toBeNull();
});
