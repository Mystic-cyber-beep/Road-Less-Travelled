/**
 * Replays of leaving on foot by the front door: what each version of the app misses, and what it does with days that
 * hold no walk. What the phone does is assumed, not known: its motion sensor answers after ten seconds of moving, its step
 * counter reports up to ten seconds late, Wi-Fi places are good to 30 m and GPS out of doors to 8. SAY=1 prints the figures.
 */
import { haversine } from '../geo';
import { DetectState, detectStep, boarded, newDetectState, newFootState, zoneRadius } from '../driveDetect';
import { Look, Parked, QUICK, startGap, watchLooks } from '../departure';
import { ALONG, walkedAnyway } from '../smallWalks';
import { FOOT, GpsRuns, StepReading, satDown, setOff, stepsIn, walkingShare } from '../onFoot';
import { walkDistanceOf, walkPoints } from '../walk';
import { gauss, m as metres, rng } from './helpers';

type XY = [number, number];
/** One stretch: `to` somewhere at a pace (m/s), or staying put; `spm`: steps a minute; `wifi`/`gps`: how good, in metres. */
interface Leg { s: number; to?: XY; spm: number; wifi?: number; gps?: number }
const START = 600; // ten quiet minutes at home first

function world(legs: Leg[]) {
  const pos: XY[] = [], steps: number[] = [], sky: { wifi: number; gps: number }[] = [];
  let at: XY = [0, 0], n = 5000;
  for (const l of [{ s: START, spm: 0, gps: 40 } as Leg, ...legs]) {
    const from = at, to = l.to ?? at;
    for (let i = 1; i <= l.s; i++) {
      pos.push([from[0] + ((to[0] - from[0]) * i) / l.s, from[1] + ((to[1] - from[1]) * i) / l.s]);
      steps.push((n += l.spm / 60)); sky.push({ wifi: l.wifi ?? 30, gps: l.gps ?? 8 });
    }
    at = to;
  }
  return { pos, steps, sky, secs: pos.length };
}
type World = ReturnType<typeof world>;

interface Out { kept: 'walk' | 'drive' | null; noticed: number | null; from: number | null; missedM: number; missedS: number; missedSteps: number; checks: number; looks: number; gps: number; before: number; gap: number | null; boardedAt: number | null; points: (Look & { s: number })[]; endedAt: number | null }
/** `old`: 1.0.135 and 1.0.157, one look a minute; `closer`: the work branch before this; `feet`: with the step counter. */
function live(w: World, version: 'old' | 'closer' | 'feet', o: { /** seconds before GPS has a good position each time it is started */ wakes?: number; phase?: number; seed?: number; misses?: number[]; hint?: boolean; /** GPS for the full two minutes, however often it found nobody leaving */ always?: boolean; /** seconds after leaving when the app is opened: the watch starts afresh */ opens?: number[]; /** the sensor's delay */ lag?: number; leftAt?: number } = {}): Out {
  const r = rng(o.seed ?? 3), left = o.leftAt ?? START, place = (s: number, acc: number): Look => { const [x, y] = w.pos[s], [lon, lat] = metres(x + gauss(r) * acc * 0.4, y + gauss(r) * acc * 0.4); return { t: s * 1000, lat, lon, speed: null, acc }; };
  const at = (x: number, y: number) => { const [lon, lat] = metres(x, y); return { lon, lat }; };
  let door: Parked = { ...at(0, 0), at: 0 }, looks: Look[] = [], misses = [...(o.misses ?? [])], ring: StepReading[] = [{ t: 0, n: 5000 }];
  let auto: DetectState | null = null, pts: Out['points'] = [], since: number | null = null, gps = false, runs: GpsRuns = { at: -1e9, n: 0 }, idle = 0, rest = 0, moved = 0, nextSlow = o.phase ?? 0, lastSlow: Look | null = null;
  const out: Out = { kept: null, noticed: null, from: null, missedM: 0, missedS: 0, missedSteps: 0, checks: 0, looks: 0, gps: 0, before: 0, gap: null, boardedAt: null, points: [], endedAt: null };
  const known = (s: number) => ring.filter((x) => x.t <= s * 1000 - 5000);
  for (let s = 1; s < w.secs; s++) {
    if (s % 5 === 0 && Math.round(w.steps[s]) > ring[ring.length - 1].n) ring.push({ t: s * 1000, n: Math.round(w.steps[s]) });
    moved = w.steps[s] > w.steps[s - 1] || haversine(metres(...w.pos[s]), metres(...w.pos[s - 1])) > 0.3 ? moved + 1 : 0;
    if (auto) {
      out.gps++;
      if (s % 3) continue;
      const was: number = w.sky[s].gps, l: Look = place(s, was); l.speed = haversine(metres(...w.pos[s]), metres(...w.pos[s - 1]));
      pts.push({ ...l, s });
      const { state, decision: said } = detectStep(auto, [l], undefined, { drives: true, walks: true });
      let decision = said, share = state.foot ? walkingShare(known(s), state.foot.from, state.lastFixAt) : null;
      auto = state;
      if (decision === 'walk' && share != null && share < ALONG) { auto = { ...state, phase: 'checking' }; decision = 'none'; }
      if (decision === 'abandon') {
        const clean = walkPoints(pts.map((p) => ({ ...p }))), reach = Math.max(0, ...clean.map((p) => haversine([clean[0].lon, clean[0].lat], [p.lon, p.lat])));
        share = state.foot ? walkingShare(known(s), state.foot.from, state.lastMovingAt) : null;
        if (!state.fastFixes && clean.length >= 10 && walkedAnyway({ reach, meters: walkDistanceOf(clean), steps: stepsIn(known(s), pts[0].t, s * 1000), share })) decision = 'walk';
        else { misses.push(s * 1000); auto = null; pts = []; looks = []; idle = 0; door = { ...at(...w.pos[s]), at: s * 1000 }; nextSlow = s + 60; lastSlow = null; continue; }
      }
      if (decision === 'walk' || decision === 'confirm') {
        const first = pts[0];
        out.kept = decision === 'walk' ? 'walk' : 'drive'; out.points = pts; out.from = first.s; out.noticed ??= s;
        out.missedS = Math.max(0, first.s - left); out.missedM = 0;
        for (let i = left + 1; i <= first.s; i++) out.missedM += haversine(metres(...w.pos[i - 1]), metres(...w.pos[i]));
        out.before = auto!.foot?.steps ?? 0; out.missedSteps = Math.max(0, Math.round(w.steps[first.s] - w.steps[left]) - (decision === 'walk' ? out.before : 0));
        out.gap = startGap(door, first, 60);
        if (decision === 'confirm' && auto!.foot) { const b = boarded(pts); out.boardedAt = b == null ? null : b / 1000; }
        return out;
      }
      continue;
    }
    if (o.opens?.includes(s - left)) { since = null; runs = { ...runs, at: -1e9 }; gps = false; moved = 0; nextSlow = s; lastSlow = null; }
    if (version !== 'old' && o.hint !== false) {
      if (since == null && s >= rest && moved >= (o.lag ?? 10)) { since = s; gps = false; }
      if (since != null && s - since > QUICK.max / 1000) { since = null; moved = 0; nextSlow = s + 60; }
    }
    const quick = since != null;
    if (quick ? (s - since!) % 10 !== 2 : s < nextSlow) continue;
    const l = place(s, gps && quick ? (s - since! < (o.wakes ?? 0) ? Math.max(150, w.sky[s].wifi) : w.sky[s].gps) : w.sky[s].wifi);
    if (!quick) { nextSlow = s + 60; if (lastSlow && haversine([lastSlow.lon, lastSlow.lat], [l.lon, l.lat]) < 75) continue; lastSlow = l; } // Android tells of a slow look only after 75 m
    out.looks++; if (gps && quick) out.gps += 10;
    if (runs.n && satDown(known(s), Math.max(0, runs.at), s * 1000)) runs = { at: -1e9, n: 0 };
    const foot = version === 'feet' ? { steps: known(s), misses: misses.filter((t) => s * 1000 - t < 3600_000).length, gpsAt: runs.at, runs: o.always ? 0 : runs.n, was: runs.was, now: s * 1000 } : null;
    const v = version === 'old'
      ? { looks: [], calm: false, go: l.acc! <= 200 && haversine([door.lon, door.lat], [l.lon, l.lat]) >= Math.max(300, 2 * l.acc!, zoneRadius(misses, s * 1000)) ? [l] : null } as ReturnType<typeof watchLooks>
      : watchLooks(looks, [l], door, zoneRadius(misses, s * 1000), quick ? { since: since! * 1000, vehicle: false, idle, gps } : null, foot);
    looks = v.looks;
    if (gps && quick) runs.here = v.looks.filter((x) => x.t >= since! * 1000 && x.acc! <= 60).pop() ?? runs.here;
    if (v.enough) { idle++; rest = s + QUICK.rest / 1000; since = null; gps = false; moved = 0; nextSlow = s + 60; }
    if (v.closer) { runs = { at: s * 1000, n: runs.n + 1, was: runs.here, here: runs.here }; gps = true; since = s; }
    if (v.calm) { if (++idle > QUICK.idle) rest = s + QUICK.rest / 1000; since = null; moved = 0; nextSlow = s + 60; }
    if (v.go) {
      out.checks++; since = null;
      const first = v.go[0], gap = haversine([door.lon, door.lat], [first.lon, first.lat]);
      auto = v.onFoot ? newFootState(s * 1000, [door.lon, door.lat], setOff(known(s), first.t, gap) ?? { from: first.t, steps: 0 }) : newDetectState(s * 1000);
      pts = v.go.map((x) => ({ ...x, s: x.t / 1000 })); out.noticed = s;
    }
  }
  if (auto) out.kept = null;
  return out;
}

/** `n` metres along the street at a pace, then a corner, and so on: out for a loop, never straight back the same way */
const loop = (v: number, spm: number, side = 400, o: Partial<Leg> = {}): Leg[] => [[side, 0], [side, side], [0, side], [0, 0]].map(([x, y]) => ({ to: [x, y] as XY, s: Math.round(side / v), spm, ...o }));
const phases = [0, 7, 13, 19, 26, 31, 38, 44, 50, 57];
const mean = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
const all = (legs: Leg[], v: 'old' | 'closer' | 'feet', o: Parameters<typeof live>[2] = {}) => phases.map((phase, i) => live(world(legs), v, { ...o, phase, seed: i + 1 }));
const say = (name: string, rows: [string, Out[]][]) => {
  if (process.env.SAY) console.log([name, ...rows.map(([v, xs]) => { const k = xs.filter((x) => x.kept === 'walk');
    return `  ${v}: a walk ${k.length} of ${xs.length}` + (k.length ? `; missed ${mean(k.map((x) => x.missedM))} m (most ${Math.round(Math.max(...k.map((x) => x.missedM)))}), ${(mean(k.map((x) => x.missedS)) / 60).toFixed(1)} min, ${mean(k.map((x) => x.missedSteps))} steps` : '') + `; checks ${mean(xs.map((x) => x.checks))}, looks ${mean(xs.map((x) => x.looks))}, GPS ${mean(xs.map((x) => x.gps))} s`; })].join('\n'));
};
/** a dog: half a minute along, twenty seconds at a post */
const dog = (n: number, step = 32): Leg[] => Array.from({ length: n }, (_, i) => [{ to: [Math.min(i + 1, 14) * step, Math.max(0, i - 13) * step] as XY, s: 28, spm: 95 }, { s: 20, spm: 6 }]).flat();

describe('from the front door', () => {
  const walks: [string, Leg[], number, Parameters<typeof live>[2]?][] = [
    ['an ordinary walk', loop(1.35, 108), 60],
    ['in the hand, looking at the app now and then', loop(1.3, 98), 75, { opens: [15, 40, 95, 180], lag: 20 }],
    ['a slow walk', loop(0.8, 80), 60],
    ['a dog walk with stops', dog(30), 70],
    ['once round the block, then home for the evening', [...loop(1.3, 105, 110), { s: 900, spm: 0, gps: 25 }], 70],
    ['phone in a bag: GPS good to 20 m', loop(1.3, 105, 400, { gps: 20 }), 90],
    ['poor reception between houses: no Wi-Fi, mobile only', loop(1.3, 105, 400, { wifi: 900, gps: 18 }), 90],
    ['pottering about first', [{ s: 60, spm: 40 }, { s: 60, spm: 0 }, { s: 90, spm: 30 }, { s: 30, spm: 0 }, ...loop(1.35, 108)], 70, { leftAt: START + 240 }],
    ['a phone without the motion sensor', loop(1.35, 108), 260, { hint: false }],
    ['after two checks for nothing', loop(1.35, 108), 60, { misses: [100_000, 200_000] }],
  ];
  for (const [name, legs, most, o] of walks) test(name, () => {
    const old = all(legs, 'old', o), closer = all(legs, 'closer', o), feet = all(legs, 'feet', o);
    say(name, [['1.0.135 and 1.0.157', old], ['work branch before', closer], ['now', feet]]);
    for (const x of feet) {
      expect(x.kept).toBe('walk');
      expect(x.missedM).toBeLessThanOrEqual(most);
      // the steps on the way to the first place are the phone's own: nearly all of them, and never more than were taken
      expect(x.missedSteps).toBeLessThanOrEqual(35);
      expect(x.before).toBeLessThanOrEqual(x.missedS * 2.2 + 45);
    }
  });
});

describe('no walk', () => {
  const r = rng(9);
  const days: [string, Leg[], number][] = [
    ['an hour of housework, phone in a pocket', Array.from({ length: 60 }, (_, i) => ({ to: [(i % 3) * 5, (i % 2) * 6] as XY, s: 60, spm: i % 4 === 3 ? 0 : 45, gps: 35 })), 0],
    ['pacing on the phone for twenty minutes', Array.from({ length: 200 }, (_, i) => ({ to: [i % 2 ? 0 : 7, 0] as XY, s: 6, spm: 100, gps: 35 })), 0],
    ['garden and shed', Array.from({ length: 40 }, (_, i) => ({ to: [i % 2 ? 4 : 28, (i % 5) * 4] as XY, s: 40, spm: i % 3 ? 60 : 10, gps: 12 })), 0],
    // the car park, then the aisles: thirty metres and a shelf, for fifty minutes
    ['shopping', [{ to: [110, 0], s: 85, spm: 105 }, ...Array.from({ length: 60 }, () => [{ to: [120 + r() * 80, r() * 60] as XY, s: 22, spm: 85, wifi: 40, gps: 35 }, { s: 28, spm: 5, wifi: 40, gps: 35 }]).flat(), { to: [0, 0], s: 100, spm: 100 }], 3],
    ['a day indoors at work, on their feet', Array.from({ length: 240 }, (_, i) => ({ to: [r() * 55, r() * 40] as XY, s: 60, spm: i % 3 ? 50 : 5, wifi: 35, gps: 40 })), 1],
  ];
  for (const [name, legs, most] of days) test(name, () => {
    const feet = all(legs, 'feet');
    say(name, [['1.0.135 and 1.0.157', all(legs, 'old')], ['work branch before', all(legs, 'closer')], ['now', feet]]);
    for (const x of feet) { expect(x.kept).toBeNull(); expect(x.checks).toBeLessThanOrEqual(most); }
  });
});

test('walked to a car down the street, then drove: a drive, from the car', () => {
  for (const [far, legs] of [150, 220].map((d) => [d, [{ to: [d, 0], s: Math.round(d / 1.3), spm: 105 }, { s: 40, spm: 0 }, { to: [d + 6000, 0], s: 430, spm: 0 }] as Leg[]] as const)) for (const x of all([...legs], 'feet')) {
    expect(x.kept).toBe('drive');
    const drove = START + Math.round(far / 1.3) + 40;
    if (x.boardedAt != null) expect(Math.abs(x.boardedAt - drove)).toBeLessThan(12);
    else expect(x.from!).toBeGreaterThan(drove - 40);
  }
});

describe('GPS for somebody on their feet all day, away from the car', () => {
  // half an hour's worth again and again: two minutes about the place, one still. The car is 45 m off
  const day = (s: number, o: Partial<Leg>, wide = 1): Leg[] => [{ to: [45, 0], s: 40, spm: 100, ...o }, ...Array.from({ length: s / 60 }, (_, i) => ({ to: [45 + (i % 4) * 5 * wide, (i % 3) * 5 * wide] as XY, s: 60, spm: i % 3 ? 70 : 5, ...o }))];
  const places: [string, Partial<Leg>, number][] = [
    ['near the car, good reception', { wifi: 20, gps: 15 }, 1], ['no Wi-Fi, GPS through the roof', { wifi: 900, gps: 40 }, 1], ['deep in a building: neither', { wifi: 900, gps: 150 }, 1], ['a big shop floor, no Wi-Fi', { wifi: 900, gps: 30 }, 3],
  ];
  for (const [name, o, wide] of places) test(`eight hours: ${name}`, () => {
    const was = all(day(8 * 3600, o, wide), 'feet', { always: true }), now = all(day(8 * 3600, o, wide), 'feet');
    say(`eight hours: ${name}`, [['two minutes each time', was], ['now', now]]);
    // deep inside, GPS that hasn't answered keeps its full two minutes in five: a walk missed is worse than the battery
    expect(mean(now.map((x) => x.gps))).toBeLessThan((name.startsWith('deep') ? 135 : 75) * 60);
    expect(mean(now.map((x) => x.gps))).toBeLessThanOrEqual(mean(was.map((x) => x.gps)) * 1.05);
    now.forEach((x, i) => expect(x.kept).toBe(was[i].kept));
  });
  const far = (l: Leg[]) => l.map((x) => ({ ...x, to: x.to && ([x.to[0] + 45, x.to[1]] as XY) }));
  const walks: [string, number, Leg[]][] = [['good reception', 30, loop(1.35, 108)], ['no Wi-Fi outside', 900, loop(1.35, 108)], ['no Wi-Fi outside, a dog walk with stops', 900, dog(40)]];
  for (const [name, wifi, legs] of walks) for (const inside of [40, 150]) for (const [rest, still] of [['straight after four hours of it', 1], ['after an hour sat down', 3600]] as const) test(`a walk ${rest}, ${name}, GPS to ${inside} m inside`, () => {
    // ending a little later each time, so that every moment between two runs of GPS is met
    const go = (always: boolean) => Array.from({ length: 15 }, (_, i) => live(world([...day(4 * 3600, { wifi: 900, gps: inside }), { s: still + i * 21, spm: i ? 60 : 0, wifi: 900, gps: inside }, ...far(legs).map((l) => ({ ...l, wifi, gps: 10 }))]), 'feet', { always, leftAt: START + 4 * 3600 + 40 + still + i * 21, seed: i + 1, phase: phases[i % 10] }));
    const was = go(true), now = go(false), late = (xs: Out[]) => xs.map((x) => (x.kept === 'walk' ? x.missedS : Infinity));
    say(`a walk ${rest}, ${name}, ${inside}`, [['two minutes each time', was], [`now (late by ${late(now).join(' ')} s; was ${late(was).join(' ')})`, now]]);
    expect(Math.max(...late(now))).toBeLessThanOrEqual(Math.max(...late(was), 330));
    expect(mean(late(now))).toBeLessThanOrEqual(mean(late(was)) + 45);
  });
  // in a pocket, or after hours indoors: a run given up before GPS has answered would never see the walk
  for (const wakes of [30, 45, 60, 90]) for (const still of [1, 3600]) test(`GPS that needs ${wakes} s to wake, no Wi-Fi outside, ${still > 1 ? 'an hour sat down first' : 'straight after'}: no walk is lost`, () => {
    for (const x of Array.from({ length: 15 }, (_, i) => live(world([...day(4 * 3600, { wifi: 900, gps: 150 }), { s: still + i * 21, spm: i ? 60 : 0, wifi: 900, gps: 150 }, ...far(loop(1.35, 108)).map((l) => ({ ...l, wifi: 900, gps: 10 }))]), 'feet', { wakes, leftAt: START + 4 * 3600 + 40 + still + i * 21, seed: i + 1, phase: phases[i % 10] }))) expect(x.kept).toBe('walk');
  });
});

test('steps say when it began; an hour in the kitchen is no part of it', () => {
  const r: StepReading[] = Array.from({ length: 200 }, (_, i) => ({ t: i * 5000, n: i * 8 })); // on the go without a pause
  const s = setOff(r, 900_000, 60)!;
  expect(900_000 - s.from).toBeLessThanOrEqual((60 / FOOT.slow) * 1000 + FOOT.atDoor);
  expect(s.steps).toBeLessThan(220);
  expect(setOff([], 900_000, 60)).toBeNull();
  expect(setOff([{ t: 0, n: 5 }, { t: 100_000, n: 5 }], 900_000, 60)).toBeNull();
});
