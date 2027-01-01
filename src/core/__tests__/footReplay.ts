/**
 * The phone of walkStart.test.ts, for walkSooner.test.ts: the same replay, which also says when a walk was known to be one
 * (`decided`), and can try how soon the steps may say so (`soon`). What follows is as it is there:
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

export type XY = [number, number];
/** One stretch: `to` somewhere at a pace (m/s), or staying put; `spm`: steps a minute; `wifi`/`gps`: how good, in metres. */
export interface Leg { s: number; to?: XY; spm: number; wifi?: number; gps?: number }
export const START = 600; // ten quiet minutes at home first

export function world(legs: Leg[]) {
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

export interface Out { decided: number | null; kept: 'walk' | 'drive' | null; noticed: number | null; from: number | null; missedM: number; missedS: number; missedSteps: number; checks: number; looks: number; gps: number; before: number; gap: number | null; boardedAt: number | null; points: (Look & { s: number })[]; endedAt: number | null }
/** `old`: 1.0.135 and 1.0.157, one look a minute; `closer`: the work branch before this; `feet`: with the step counter. */
export function live(w: World, version: 'old' | 'closer' | 'feet', o: { /** seconds before GPS has a good position each time it is started */ wakes?: number; phase?: number; seed?: number; misses?: number[]; hint?: boolean; /** GPS for the full two minutes, however often it found nobody leaving */ always?: boolean; /** seconds after leaving when the app is opened: the watch starts afresh */ opens?: number[]; /** the sensor's delay */ lag?: number; leftAt?: number; /** the walk is known by its steps */ soon?: (s: NonNullable<DetectState>, steps: StepReading[]) => boolean } = {}): Out {
  const r = rng(o.seed ?? 3), left = o.leftAt ?? START, place = (s: number, acc: number): Look => { const [x, y] = w.pos[s], [lon, lat] = metres(x + gauss(r) * acc * 0.4, y + gauss(r) * acc * 0.4); return { t: s * 1000, lat, lon, speed: null, acc }; };
  const at = (x: number, y: number) => { const [lon, lat] = metres(x, y); return { lon, lat }; };
  let door: Parked = { ...at(0, 0), at: 0 }, looks: Look[] = [], misses = [...(o.misses ?? [])], ring: StepReading[] = [{ t: 0, n: 5000 }];
  let auto: DetectState | null = null, pts: Out['points'] = [], since: number | null = null, gps = false, runs: GpsRuns = { at: -1e9, n: 0 }, idle = 0, rest = 0, moved = 0, nextSlow = o.phase ?? 0, lastSlow: Look | null = null;
  const out: Out = { decided: null, kept: null, noticed: null, from: null, missedM: 0, missedS: 0, missedSteps: 0, checks: 0, looks: 0, gps: 0, before: 0, gap: null, boardedAt: null, points: [], endedAt: null };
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
      if (decision === 'none' && o.soon && auto.phase === 'checking' && auto.foot && !auto.fastFixes && o.soon(auto, known(s))) { auto = { ...auto, phase: 'walking' }; decision = 'walk'; }
      if (decision === 'abandon') {
        const clean = walkPoints(pts.map((p) => ({ ...p }))), reach = Math.max(0, ...clean.map((p) => haversine([clean[0].lon, clean[0].lat], [p.lon, p.lat])));
        share = state.foot ? walkingShare(known(s), state.foot.from, state.lastMovingAt) : null;
        if (!state.fastFixes && clean.length >= 10 && walkedAnyway({ reach, meters: walkDistanceOf(clean), steps: stepsIn(known(s), pts[0].t, s * 1000), share })) decision = 'walk';
        else { misses.push(s * 1000); auto = null; pts = []; looks = []; idle = 0; door = { ...at(...w.pos[s]), at: s * 1000 }; nextSlow = s + 60; lastSlow = null; continue; }
      }
      if (decision === 'walk' || decision === 'confirm') {
        const first = pts[0];
        out.kept = decision === 'walk' ? 'walk' : 'drive'; out.points = pts; out.from = first.s; out.decided = s; out.noticed ??= s;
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
export const loop = (v: number, spm: number, side = 400, o: Partial<Leg> = {}): Leg[] => [[side, 0], [side, side], [0, side], [0, 0]].map(([x, y]) => ({ to: [x, y] as XY, s: Math.round(side / v), spm, ...o }));
