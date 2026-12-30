/**
 * Replays of setting off, before and after the closer looks: how many metres are missed, and what a day of it costs.
 * What the phone does is assumed, not known: its motion sensor is taken to answer after 5, 10, 20 or 40 seconds of
 * moving (or never), and "in a vehicle" after a minute. Only a real drive can say which of these a Samsung is.
 */
import { Look, Parked, QUICK, startGap, watchLooks } from '../departure';

const LAT = 1 / 111_195, home: Parked = { lat: -35, lon: 138.6, at: 0 };
type Going = (s: number) => number; // metres along the road, `s` seconds after midnight of this little world
interface Person { at: Going; moving: (s: number) => boolean; vehicle?: (s: number) => boolean }

const look = (m: number, s: number, i: number, acc = 30): Look => ({ t: s * 1000, lat: home.lat + (m + (i % 3 - 1) * 12) * LAT, lon: home.lon, speed: null, acc });
/** what the app did until now */
const slowRule = (l: Look, m: number) => m >= Math.max(300, 2 * l.acc!, 200);

/** One stretch of time. `lag`: seconds the sensor takes, null: it has none. Gives when and where recording begins, and the looks taken. */
function live(p: Person, secs: number, opt: { quick: boolean; lag: number | null; phase: number; vehicleLag?: number | null; idle?: number }) {
  let looks: Look[] = [], taken = 0, nextSlow = opt.phase, nextQuick = Infinity, since: number | null = null, vehicle = false, movedFor = 0, rode = 0, idle = opt.idle ?? 0, restTill = 0;
  for (let s = 0; s < secs; s++) {
    movedFor = p.moving(s) ? movedFor + 1 : 0;
    rode = p.vehicle?.(s) ? rode + 1 : 0;
    if (opt.quick) {
      if (s < restTill) movedFor = 0;
      const says = opt.lag != null && movedFor >= opt.lag, rides = opt.vehicleLag !== null && rode === (opt.vehicleLag ?? 60);
      if (since == null && (says || rides)) { since = s; vehicle = rides; nextQuick = s + 2; movedFor = 0; }
      else if (rides && !vehicle) { since = s; vehicle = true; }
      if (since != null && s - since > QUICK.max / 1000) { since = null; nextQuick = Infinity; movedFor = 0; nextSlow = s + 60; }
    }
    const due = since != null ? s >= nextQuick : s >= nextSlow;
    if (!due) continue;
    if (since != null) nextQuick = s + QUICK.every / 1000; else nextSlow = s + 60;
    taken++;
    const m = p.at(s), l = look(m, s, taken);
    if (!opt.quick) { if (slowRule(l, m)) return { began: s, missed: m, taken }; continue; }
    const r = watchLooks(looks, [l], home, 200, since != null ? { since: since * 1000, vehicle, idle } : null);
    looks = r.looks;
    if (r.go) return { began: s, missed: Math.max(0, (r.go[0].lat - home.lat) / LAT), taken };
    if (r.calm) { if (++idle > QUICK.idle) restTill = s + QUICK.rest / 1000; since = null; nextQuick = Infinity; movedFor = 0; nextSlow = s + 60; }
  }
  return { began: null, missed: null, taken };
}

const speedUp = (v: number, from: number): Going => (s) => { const x = s - from; return x <= 0 ? 0 : x < 10 ? (v * x * x) / 20 : v * 5 + v * (x - 10); };
const drive = (v: number, from = 600): Person => ({ at: speedUp(v, from), moving: (s) => s >= from, vehicle: (s) => s >= from });
const mean = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), phases = Array.from({ length: 60 }, (_, i) => i);
const missed = (p: Person, quick: boolean, lag: number | null, vehicleLag?: number | null) => phases.map((phase) => live(p, 1200, { quick, lag, phase, vehicleLag }).missed!);

test('parked, then driving off: metres missed, before and after', () => {
  const rows: string[] = [];
  for (const v of [10, 14, 20]) {
    const before = missed(drive(v), false, null);
    rows.push(`${v * 3.6} km/h before: ${mean(before)} m, at most ${Math.max(...before)}`);
    for (const lag of [5, 10, 20, 40]) {
      const after = missed(drive(v), true, lag);
      rows.push(`  sensor after ${lag} s: ${mean(after)} m, at most ${Math.max(...after)}`);
      expect(Math.max(...after)).toBeLessThanOrEqual(Math.max(...before));
      if (lag <= 10) expect(mean(after)).toBeLessThan(mean(before) / 3);
    }
    // a phone without the sensor, or one that says nothing, is never worse off than it was
    const none = missed(drive(v), true, null, null);
    expect(Math.max(...none)).toBeLessThanOrEqual(Math.max(...before));
  }
  if (process.env.SAY) console.log(rows.join('\n'));
});

test('driving off after an hour on their feet at home: still far less is missed', () => {
  for (const lag of [10, 20]) {
    const before = missed(drive(14), false, null), after = phases.map((phase) => live(drive(14), 1200, { quick: true, lag, phase, idle: 9 }).missed!);
    if (process.env.SAY) console.log(`after many runs for nothing, sensor ${lag} s: before ${mean(before)}, after ${mean(after)}, at most ${Math.round(Math.max(...after))}`);
    expect(mean(after)).toBeLessThan(mean(before) / 2);
  }
  // the worst of it: straight from walking about into the car, just as it was resting
  const p: Person = { at: (s) => speedUp(14, 600)(s), moving: (s) => s >= 300, vehicle: (s) => s >= 600 };
  const after = phases.map((phase) => live(p, 1200, { quick: true, lag: 10, phase, idle: 9 }).missed!);
  if (process.env.SAY) console.log(`straight from walking about, resting: after ${mean(after)}, at most ${Math.round(Math.max(...after))}`);
  expect(mean(after)).toBeLessThan(721);
});

test('walked out to the car, sat a moment, then drove off', () => {
  const p: Person = { at: (s) => speedUp(14, 600)(s), moving: (s) => (s >= 500 && s < 570) || s >= 600, vehicle: (s) => s >= 600 };
  const before = missed(p, false, null), after = missed(p, true, 10);
  if (process.env.SAY) console.log(`walk to the car first: before ${mean(before)}, after ${mean(after)}, at most ${Math.round(Math.max(...after))}`);
  expect(mean(after)).toBeLessThan(mean(before) / 3);
});

test('stopped at a red light soon after leaving: the beginning is still kept', () => {
  const p: Person = { at: (s) => (s < 600 ? 0 : s < 615 ? (s - 600) * 10 : s < 675 ? 150 : 150 + (s - 675) * 14), moving: (s) => (s >= 600 && s < 615) || s >= 675, vehicle: (s) => s >= 600 };
  const before = missed(p, false, null), after = missed(p, true, 10);
  if (process.env.SAY) console.log(`red light before ${mean(before)}, after ${mean(after)}, at most ${Math.max(...after)}`);
  expect(mean(after)).toBeLessThan(mean(before));
  expect(Math.max(...after)).toBeLessThanOrEqual(170);
});

test('a walk is never taken for a drive on its own pace, only once well away, as before', () => {
  const walk: Person = { at: (s) => Math.max(0, s - 60) * 1.4, moving: (s) => s >= 60 };
  for (const phase of phases) {
    const r = live(walk, 1200, { quick: true, lag: 10, phase });
    expect(60 + 280 / 1.4).toBeLessThanOrEqual(r.began!); // 300 m, less what a look can be wrong by
  }
});

test('a bus going past, a phone picked up, a lift: at the parked place nothing begins and the closer looks stop', () => {
  const still: Person = { at: () => 0, moving: (s) => s % 300 < 40 };
  for (const lag of [5, 10, 20]) expect(live(still, 3600, { quick: true, lag, phase: 7 }).began).toBeNull();
  // even when the phone wrongly says "vehicle"
  expect(live({ ...still, vehicle: (s) => s > 100 && s < 400 }, 3600, { quick: true, lag: 10, phase: 7 }).began).toBeNull();
});

test('one wild place among good ones starts nothing by its pace', () => {
  const at = [0, 0, 220, 0, 0].map((m, i) => look(m, 600 + i * 10, 1));
  let looks: Look[] = [];
  for (const l of at) { const r = watchLooks(looks, [l], home, 200, { since: 600_000, vehicle: false }); expect(r.go).toBeNull(); looks = r.looks; }
});

test('what an ordinary day costs in looks', () => {
  // up at 7, at the desk or about the house till 11 pm: forty short walks about of two minutes (none leaves the place)
  const about = (s: number) => s > 7 * 3600 && s < 23 * 3600 && (s % (16 * 90)) < 120;
  const day: Person = { at: () => 0, moving: about };
  const before = live(day, 86_400, { quick: false, lag: null, phase: 3 }).taken, after = live(day, 86_400, { quick: true, lag: 10, phase: 3 }).taken;
  // on their feet all day: a nurse, a cook
  const feet: Person = { at: () => 0, moving: (s) => s > 7 * 3600 && s < 15 * 3600 };
  const worst = live(feet, 86_400, { quick: true, lag: 10, phase: 3 }).taken;
  if (process.env.SAY) console.log(`looks a day: ${before} before, ${after} after, ${worst} on your feet for eight hours`);
  expect(after - before).toBeLessThan(before * 0.3);
  expect(worst - before).toBeLessThan(before * 1.2);
});

test('the trip begins with the looks on the way out, in order, and nothing from before the last stop', () => {
  const p = { ...home, at: 595_000 };
  const old = [look(900, 590, 1)]; // the end of the last trip
  let looks = old, go: Look[] | null = null;
  for (const [s, m] of [[600, 0], [610, 60], [620, 190], [630, 330]] as const) { const r = watchLooks(looks, [look(m, s, 1)], p, 200, { since: 600_000, vehicle: false }); looks = r.looks; if (r.go) { go = r.go; break; } }
  expect(go!.map((l) => l.t / 1000)).toEqual([600, 610, 620]);
});

test('the start that is missing is said only when it is plainly missing', () => {
  expect(startGap(home, look(1200, 60, 1))).toBeGreaterThan(1150);
  expect(startGap(home, look(200, 60, 1))).toBeNull();
  expect(startGap(home, look(90_000, 60, 1))).toBeNull(); // a flight, or a new phone: not this trip's beginning
  expect(startGap(null, look(1200, 60, 1))).toBeNull();
});
