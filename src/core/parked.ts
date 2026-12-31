import type { DetectFix } from './driveDetect';
import { LonLat, haversine } from './geo';
import { StepReading, stepsIn } from './onFoot';
import type { WalkFix } from './walk';

/**
 * Parked, then walked away. While a drive is recorded, somebody on foot looks to a phone like a very slow car, so a drive
 * used to go on for as long as they walked about. What says the car itself is moving: ground covered faster than anyone
 * keeps up on foot, or ground covered with no steps taken. Everything after the last of that is the walk's.
 */
export const PARKED = {
  /** the car hasn't driven for this long: over (Kara's rule). A shop counter, a fuel stop or a parcel is back before then */
  wait: 5 * 60_000,
  /** the phone can't count steps: going along at a walk is also what a queue or a slow track looks like, so for longer. Wandering about where GPS is poor, as in a big shop, isn't */
  waitStraight: 10 * 60_000,
  /** m/s: already too far to be back at the car within `wait` is as good as having waited */
  back: 1.6,
  /** metres: nobody walking gets further than that with a step */
  stride: 1.15,
  /** m/s over about 20 s, after all the places could be wrong by; and over a minute and a half, whatever the steps say (a stroll on a ferry) */
  fast: 3.5,
  far: 3.2,
  /** the phone can't count steps: twice running, with a good place, is already faster than a walk (a queue moving up) */
  brisk: 2.3,
  /** a walk: this far from the car with the steps for it; or, close by, many more steps */
  reach: 80,
  steps: 120,
  near: 40,
  nearSteps: 400,
};

const at = (f: { lon: number; lat: number }): LonLat => [f.lon, f.lat];
const mid = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
/** The middle of each minute's places: where somebody was, without the jumps of a phone indoors. */
export function minutes(fixes: { t: number; lat: number; lon: number; acc: number | null }[], every = 60_000) {
  const by = new Map<number, typeof fixes>();
  for (const f of fixes) { const k = Math.floor(f.t / every), l = by.get(k); if (l) l.push(f); else by.set(k, [f]); }
  return [...by.values()].map((l) => ({ t: l[Math.floor(l.length / 2)].t, n: l.length, lat: mid(l.map((f) => f.lat)), lon: mid(l.map((f) => f.lon)), acc: mid(l.map((f) => f.acc ?? 10)) }));
}

/** The last moment the car itself was moving, or null when nothing here says it was. `steps`: null when the phone can't count them. */
export function carMovedAt(all: DetectFix[], steps: StepReading[] | null, now: number): number | null {
  const f = all.filter((x) => (x.acc ?? 10) <= 50), acc = (i: number) => f[i].acc ?? 10;
  /** the latest place at least `ms` before this one */
  const before = (i: number, ms: number) => { let j = i - 1; while (j > 0 && f[i].t - f[j].t < ms) j--; return j; };
  /** more ground than that many steps can cover: a phone shaken about in a car counts steps nobody took */
  const carried = (meters: number, n: number) => meters > PARKED.stride * n;
  /** walking all along, off to another place and back again within the minute: the GPS jumped, however right it says it was */
  const jumped = (j: number, i: number) => {
    const d = haversine(at(f[j]), at(f[i])), near = (k: number, to: number) => haversine(at(f[k]), at(f[to])) < d / 2;
    for (let k = j - 1; k >= 0 && f[j].t - f[k].t <= 30_000; k--) if (near(k, i)) return true;
    for (let k = i + 1; k < f.length && f[k].t - f[i].t <= 30_000; k++) if (near(k, j)) return true;
    return false;
  };
  const onFoot = (j: number, i: number) => {
    const n = steps ? stepsIn(steps, f[j].t, f[i].t) ?? 0 : 0;
    return n / Math.max(1, (f[i].t - f[j].t) / 1000) >= 0.8 && (jumped(j, i) || !carried(haversine(at(f[j]), at(f[i])) - (acc(i) + acc(j)) / 2, n * 1.4));
  };
  const quick = (i: number) => {
    const j = before(i, 15_000); if (j < 0) return false;
    const s = (f[i].t - f[j].t) / 1000;
    return s >= 5 && (haversine(at(f[j]), at(f[i])) - (acc(i) + acc(j)) / 2) / s >= PARKED.fast && !(f[i].speed != null && f[i].speed! >= 0 && f[i].speed! < 3) && !onFoot(j, i);
  };
  const brisk = (i: number) => {
    if (i < 0 || acc(i) > 15) return false;
    if (f[i].speed != null && f[i].speed! >= 0) return f[i].speed! >= PARKED.brisk;
    const j = before(i, 9000), s = j < 0 ? 0 : (f[i].t - f[j].t) / 1000;
    return s >= 5 && (haversine(at(f[j]), at(f[i])) - 3) / s >= PARKED.brisk;
  };
  // a counter can hand its steps over late: walking when it last spoke, a silence since then isn't a car
  const spoke = steps?.length ? steps[steps.length - 1].t : 0, held = !!steps && (stepsIn(steps, spoke - 60_000, spoke) ?? 0) >= 40;
  for (let i = f.length - 1; i > 0; i--) {
    if (!steps && brisk(i) && brisk(i - 1)) return f[i].t;
    if (quick(i) && (quick(i - 1) || f[i].t - f[i - 1].t > 15_000)) return f[i].t;
    const k = before(i, 90_000), s = (f[i].t - f[k].t) / 1000;
    // (still going at the end of it, not only at its beginning)
    if (s >= 80 && (haversine(at(f[k]), at(f[i])) - acc(i) - acc(k)) / s >= PARKED.far && haversine(at(f[before(i, 20_000)]), at(f[i])) > 2.5 * 20 + acc(i) / 2) return f[i].t;
    // creeping along (a queue, a rough track, looking for a space): one way, further than its steps could take anybody.
    // A phone lying in a café jumps about instead
    if (steps && f[i].t <= now - 15_000 && acc(i) <= 25 && !(held && f[i].t > spoke && f[i].t - spoke < 90_000)) {
      const c = before(i, 60_000), net = haversine(at(f[c]), at(f[i])), sure = net - (acc(i) + acc(c)) / 2, n = stepsIn(steps, f[c].t, f[i].t) ?? 99;
      if (acc(c) > 25 || sure < 25) continue;
      // `went`: only while it moved, where the places are good. Somebody on foot takes steps then; a queue's are spread over its stops
      let way = 0, last = c, went = 0, then = 0;
      for (let j = c + 1; j <= i; j++) if (f[j].t - f[last].t >= 9000 || j === i) {
        const d = haversine(at(f[last]), at(f[j])); way += d;
        if (acc(j) <= 10 && d >= 8) { went += d - 2; then += stepsIn(steps, f[last].t, f[j].t) ?? 0; }
        last = j;
      }
      if (n >= 15 && !carried(sure, acc(i) <= 10 && acc(c) <= 10 ? n : 1.5 * n) && !(went > 20 && carried(went, then))) continue;
      if (net < 0.4 * way) continue;
      const b = before(i, 9000), d = haversine(at(f[b]), at(f[i])), m = stepsIn(steps, f[b].t, f[i].t + 5000) ?? 0;
      if (d >= 4 + acc(i) / 2 && (m < 4 || carried(acc(i) <= 10 && acc(b) <= 10 ? d : d - (acc(i) + acc(b)) / 2, m)) && !(d > 20 && m >= 10 && jumped(b, i))) return f[i].t;
    }
  }
  return null;
}

/**
 * No steps to go by, so only what a car hardly ever does counts: going round and round in one place, or standing and then
 * going along evenly at a walk. A queue stops and starts, and a rough track is taken now faster, now slower, and leads away.
 */
function walkLike(fixes: DetectFix[]): 'wanders' | 'steady' | null {
  const p = minutes(fixes, 30_000), hop = (a: number, b: number) => haversine(at(p[a]), at(p[b]));
  if (p.length < 4) return null;
  let way = 0; const v: number[] = [];
  for (let i = 1; i < p.length; i++) { const d = hop(i - 1, i); way += d; v.push(d / Math.max(1, (p[i].t - p[i - 1].t) / 1000)); }
  if (Math.max(...p.map((_, i) => hop(0, i))) < 0.4 * way) return 'wanders';
  const on = v.filter((x) => x >= 0.6), mean = on.reduce((n, x) => n + x, 0) / Math.max(1, on.length);
  if (on.length < 0.7 * v.length || on.length < 4 || mean > 1.8) return null;
  return Math.sqrt(on.reduce((n, x) => n + (x - mean) ** 2, 0) / on.length) < 0.14 * mean ? 'steady' : null;
}

export interface WalkedAway { /** the car stopped */ parkedAt: number; /** the first steps away from it */ from: number; /** they went somewhere on foot. If not, only the drive is over */ walk: boolean }
/**
 * Has the driver parked and walked away? Then the drive ended when the car last moved, however long ago that was seen.
 * `over`: the drive is ending anyway, so nothing has to be waited for. Null: no, or not yet known.
 */
export function walkedAway(fixes: DetectFix[], steps: StepReading[] | null, now: number, over = false): WalkedAway | null {
  const r = look(fixes, steps, now, over);
  // behind a trolley or a pram, or deep in a bag, a phone counts only some of the steps, and the rest of the walk looks like
  // a car. So where there were steps at all, what the places alone say counts too, as on a phone that can't count
  if (!steps || (stepsIn(steps, Math.max(steps[0].t, now - 10 * 60_000), now) ?? 0) < PARKED.steps) return r;
  const alone = carMovedAt(fixes, null, now);
  if (alone == null || (r && r.parkedAt - alone < 60_000)) return r;
  const b = look(fixes, null, now, false);
  if (b) return b;
  // they don't agree about when the car stopped, and steps were taken in between: it is soon known
  const between = r ? (stepsIn(steps, alone, r.parkedAt) ?? 0) / ((r.parkedAt - alone) / 60_000) : 0;
  return r && !over && between >= 15 && now - alone < 1.85 * PARKED.waitStraight ? null : r;
}
function look(fixes: DetectFix[], steps: StepReading[] | null, now: number, over: boolean): WalkedAway | null {
  let car = carMovedAt(fixes, steps, now);
  if (car == null) return null;
  const after = fixes.filter((f) => f.t >= car! && (f.acc ?? 10) <= 100);
  if (!after.length) return null;
  if (!steps) {
    // the last of the drive was slower than that: into the space, until it first stood still
    const i = after.findIndex((f, k) => { const g = after.slice(k).find((x) => x.t - f.t >= 9000); return !!g && f.t - car! <= 3 * 60_000 && haversine(at(f), at(g)) <= 4 + ((f.acc ?? 10) + (g.acc ?? 10)) / 8; });
    if (i > 0) car = after[i].t;
  }
  const spot = minutes(after.filter((f) => f.t >= car! && f.t < car! + 20_000))[0] ?? after[0], gone = now - car;
  const away = minutes(after.filter((f) => f.t > car!), 30_000).map((p) => haversine(at(spot), at(p)) - (p.acc ?? 10) / 2), reach = Math.max(0, ...away);
  // further off than the steps since could have taken them: still in the car (or its steps haven't all been told yet)
  if (steps && !over && reach > PARKED.stride * (stepsIn(steps, car, now) ?? Infinity) + 30) return null;
  if (!steps) {
    const how = walkLike(after.filter((f) => f.t > car!)), sizes = after.map((f) => f.acc ?? 10).sort((a, b) => a - b), rough = sizes[sizes.length >> 1] > 12; // rough: indoors, most likely
    if (!how || reach < PARKED.reach || (!over && gone < (how === 'steady' || !rough ? PARKED.waitStraight : PARKED.wait))) return null;
    return { parkedAt: car, from: car, walk: true };
  }
  const n = stepsIn(steps, car, now) ?? 0, walk = (reach >= PARKED.reach && n >= PARKED.steps) || (reach >= PARKED.near && n >= PARKED.nearSteps);
  // (somebody else's car can't be known about: being further off than they could walk back from in time counts as gone)
  if (!over && gone < PARKED.wait && !(walk && gone >= PARKED.wait / 2 && gone + (away[away.length - 1] / PARKED.back) * 1000 >= PARKED.wait)) return null;
  if (!walk) return over || n >= PARKED.steps / 2 ? { parkedAt: car, from: now, walk } : null;
  let from = car;
  while (from < now && (stepsIn(steps, from, from + 15_000) ?? 0) < 8) from += 5000;
  return { parkedAt: car, from: from < now ? from : car, walk };
}

/** Not over yet, but it looks as if they have parked and got out: since when. Lights and queues don't look like that. */
export function maybeParked(fixes: DetectFix[], steps: StepReading[] | null, now: number): number | undefined {
  const car = carMovedAt(fixes, steps, now);
  if (car == null || now - car < (steps ? 60_000 : 2 * 60_000)) return undefined;
  if (steps) return (stepsIn(steps, car, now) ?? 0) >= 40 ? car : undefined;
  return walkLike(fixes.filter((f) => f.t > car)) ? car : undefined;
}

/**
 * On a walk, and now going as fast as a car: when they got in. Null when the car is only the GPS jumping. The walk ends
 * there and the drive begins there, so nothing is in both.
 */
export function droveOff(all: DetectFix[], steps: StepReading[] | null, now: number): number | null {
  const f = all.filter((x) => (x.acc ?? 10) <= 50), car = carMovedAt(f.filter((x) => x.t >= now - 120_000), steps, now);
  if (car == null || now - car > 45_000 || f.length < 3) return null;
  let i = f.length - 1;
  const v = (k: number) => (f[k].speed != null && f[k].speed! >= 0 ? f[k].speed! : k ? haversine(at(f[k - 1]), at(f[k])) / Math.max(1, (f[k].t - f[k - 1].t) / 1000) : 0);
  while (i > 0 && (v(i) >= 2.5 || v(i - 1) >= 2.5)) i--;
  let from = f[i].t;
  // creeping out of the space first: from the last step taken, when that was just before
  const last = steps?.filter((x, k) => x.t <= from && k > 0 && x.n > steps[k - 1].n).pop();
  if (last && from - last.t <= 3 * 60_000) from = Math.min(from, last.t + 1000);
  return from > f[0].t ? from : null;
}

/** Metres a step on a stroll: only ever used where the places can't be believed. */
export const STRIDE = 0.7;
/**
 * How far a walk really was. Outdoors the places say it best. Inside a big building they jump about, which adds distance
 * nobody walked, or are too poor to use, which loses it: then the steps are nearer the truth.
 */
export function walkMeters(meters: number, steps: number | null, fixes: WalkFix[]): { meters: number; bySteps: boolean } {
  if (!steps || steps < 100 || !fixes.length) return { meters, bySteps: false };
  const est = steps * STRIDE, poor = fixes.filter((f) => (f.acc ?? 10) > 20).length / fixes.length;
  return meters > steps || (poor > 0.4 && (meters > est * 1.15 || meters < est * 0.85)) ? { meters: est, bySteps: true } : { meters, bySteps: false };
}
