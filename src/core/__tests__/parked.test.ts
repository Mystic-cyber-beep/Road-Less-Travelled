/** Parked, then walked away: replays. `SAY=1` prints how long each took to end, and what was wrong before. */
import { gauss, m as metres, rng } from './helpers';
import { DetectFix, detectStep, newDetectState } from '../driveDetect';
import { StepReading } from '../onFoot';
import { carMovedAt, minutes, walkMeters, walkedAway } from '../parked';
import { walkDistance } from '../walk';

const T0 = 1_780_000_000_000;
/** A stretch: seconds, metres a second (or a place by the second), steps a minute, and how far wrong the places are (what the phone says; what it really is). */
interface Part { s: number; v?: number | ((s: number) => number); turn?: (s: number) => number; spm?: number; acc?: number; off?: number; speed?: boolean }
function trip(parts: Part[], seed = 1) {
  const r = rng(seed), fixes: DetectFix[] = [], steps: StepReading[] = [{ t: T0 - 600_000, n: 5000 }], marks: number[] = [];
  let x = 0, y = 0, dir = 0, t = 0, n = 5000, bx = 0, by = 0, path = 0;
  for (const p of parts) {
    for (let s = 0; s < p.s; s++, t++) {
      const v = typeof p.v === 'function' ? p.v(s) : p.v ?? 0; dir = p.turn ? p.turn(s) : dir;
      x += Math.cos(dir) * v; y += Math.sin(dir) * v; path += v; n += (p.spm ?? 0) / 60;
      if ((p.spm ?? 0) && t % 5 === 0) steps.push({ t: T0 + t * 1000, n: Math.round(n) });
      if (t % 3) continue;
      const off = p.off ?? 3; bx = bx * 0.85 + gauss(r) * off * 0.53; by = by * 0.85 + gauss(r) * off * 0.53; // drifts, as GPS does
      const [lon, lat] = metres(x + bx, y + by);
      fixes.push({ t: T0 + t * 1000, lat, lon, speed: p.speed === false ? null : Math.max(0, v + gauss(r) * (off > 10 ? 0.8 : 0.3)), acc: p.acc ?? 6 });
    }
    marks.push(T0 + t * 1000);
  }
  return { fixes, steps, marks, path, taken: Math.round(n) - 5000 };
}
/** What the app does with it: when the drive ends, and from when. `new`: with this; else as it was. */
function drive(t: ReturnType<typeof trip>, how: 'before' | 'steps' | 'blind'): { at: number; ended: number; walk: boolean } | null {
  let s = { ...newDetectState(T0), phase: 'driving' as const } as ReturnType<typeof newDetectState>, last = 0;
  for (let i = 0; i < t.fixes.length; i++) {
    const f = t.fixes[i], r = detectStep(s, [f]); s = r.state;
    const over = r.decision === 'end';
    if (how !== 'before' && (over || f.t - last >= 30_000)) {
      last = f.t;
      const w = walkedAway(t.fixes.slice(0, i + 1), how === 'steps' ? t.steps.filter((x) => x.t <= f.t) : null, f.t, over);
      if (w) return { at: f.t, ended: w.parkedAt, walk: w.walk };
    }
    if (over) return { at: f.t, ended: s.lastMovingAt, walk: false };
  }
  return null;
}
const wander = (s: number) => Math.floor(s / 40) * 1.9 + Math.floor(s / 300);
const out: Part = { s: 600, v: 14 }, park: Part = { s: 40, v: 2, turn: () => 1.2 }, sit: Part = { s: 30 };
const mall = (s: number, off: number, acc: number): Part => ({ s, v: (k) => (k % 120 < 70 ? 1.2 : 0.1), turn: wander, spm: 65, off, acc });

const REAL: [string, Part[]][] = [
  ['a street', [out, park, sit, { s: 1500, v: 1.35, turn: (s) => Math.floor(s / 200), spm: 110 }]],
  ['a shopping centre, places 15 m out', [out, park, sit, { s: 90, v: 1.3, spm: 105 }, mall(2000, 15, 18)]],
  ['a shopping centre, places 30 m out', [out, park, sit, { s: 90, v: 1.3, spm: 105 }, mall(2000, 30, 35)]],
  ['a shopping centre, places 50 m out', [out, park, sit, { s: 90, v: 1.3, spm: 105 }, mall(2000, 50, 48)]],
];
const say: string[] = [];
afterAll(() => { if (process.env.SAY) console.log(say.join('\n')); });
const min = (a: number, b: number) => `${((a - b) / 60_000).toFixed(1)} min`;

describe.each(REAL)('parked and walked away: %s', (name, parts) => {
  test.each([1, 2, 3, 4, 5])('the drive ends at the car (%s)', (seed) => {
    const t = trip(parts, seed), car = t.marks[1], b = drive(t, 'before'), a = drive(t, 'steps'), c = drive(t, 'blind');
    say.push(`${name} ${seed}: before ${b ? `${min(b.at, car)}, ended ${min(b.ended, car)} after parking` : 'never'}; steps ${a ? `${min(a.at, car)}, ended ${min(a.ended, car)}` : 'never'}; no steps ${c ? `${min(c.at, car)}, ended ${min(c.ended, car)}` : 'never'}`);
    for (const [r, most] of [[a, 7], [c, 14]] as const) {
      expect(r?.walk).toBe(true);
      expect(Math.abs(r!.ended - car)).toBeLessThan(75_000);
      expect(r!.at - car).toBeLessThan(most * 60_000);
    }
  });
});

const go = (s: number): Part => ({ s, v: 14 });
const DRIVES: [string, Part[]][] = [
  ['a queue creeping along for 15 minutes', [out, { s: 900, v: (s) => (s % 60 < 25 ? 2.6 : 0) }, go(300)]],
  ['a slower queue', [out, { s: 900, v: (s) => (s % 60 < 25 ? 1.8 : 0) }, go(300)]],
  ['roadworks, walking pace behind a truck', [out, { s: 480, v: 1.5 }, go(300)]],
  ['red lights', [out, ...Array.from({ length: 6 }, (): Part[] => [{ s: 110 }, { s: 60, v: 12 }]).flat()]],
  ['a jam that lurches', [out, { s: 1200, v: (s) => (s % 50 < 12 ? 4.6 : 0.3) }, go(300)]],
  ['a drive-through', [out, { s: 230, v: (s) => (s % 40 < 8 ? 1.6 : 0) }, go(300)]],
  ['fuel: out, pay and back', [out, { s: 90 }, { s: 40, v: 1.2, spm: 100 }, { s: 60 }, { s: 40, v: 1.2, turn: () => Math.PI, spm: 100 }, go(300)]],
  ['looking for a space', [out, { s: 420, v: (s) => (s % 30 < 24 ? 2.4 : 0.2), turn: (s) => Math.floor(s / 45) * (Math.PI / 2) }, go(200)]],
  ['back for something, at a jog, within two minutes', [out, sit, { s: 50, v: 1.3, spm: 110 }, { s: 25, v: 2.9, turn: () => Math.PI, spm: 165 }, go(300)]],
  ['on a ferry, strolling about', [out, { s: 240 }, { s: 1800, v: 5, spm: 70 }, go(300)]],
  ['up and down a train', [{ s: 600, v: 25 }, { s: 900, v: 28, spm: 80 }, { s: 100, spm: 60 }, { s: 600, v: 25, spm: 70 }]],
  ['a delivery round', [out, ...Array.from({ length: 14 }, (): Part[] => [{ s: 25 }, { s: 35, v: 1.4, spm: 115 }, { s: 20 }, { s: 35, v: 1.4, turn: () => Math.PI, spm: 115 }, { s: 60, v: 9, turn: () => 0 }]).flat()]],
  ['deliveries of nearly four minutes, 130 m from the van', [out, ...Array.from({ length: 6 }, (): Part[] => [{ s: 20 }, { s: 95, v: 1.4, spm: 115 }, { s: 15 }, { s: 95, v: 1.4, turn: () => Math.PI, spm: 115 }, { s: 120, v: 11, turn: () => 0 }]).flat()]],
];
describe.each(DRIVES)('still a drive: %s', (name, parts) => {
  test.each([1, 2, 3, 4, 5])('it isn’t ended (%s)', (seed) => {
    const t = trip(parts, seed), b = drive(t, 'before'), a = drive(t, 'steps'), c = drive(t, 'blind');
    say.push(`${name} ${seed}: before ${b ? 'ENDED' : 'ok'}; steps ${a ? `ENDED ${a.walk}` : 'ok'}; no steps ${c ? `ENDED ${c.walk}` : 'ok'}`);
    expect([!!a, !!c]).toEqual([!!b, !!b]); // never where it didn't before
  });
});

test.each([15, 30, 50])('indoors, places %s m out: the distance is close to what was walked', (off) => {
  for (const seed of [1, 2, 3]) {
    const t = trip([mall(2400, off, Math.max(12, off * 0.6))], seed), gps = walkDistance(t.fixes as any), r = walkMeters(gps, t.taken, t.fixes as any);
    say.push(`indoors ${off} m ${seed}: walked ${Math.round(t.path)}, places say ${Math.round(gps)}, kept ${Math.round(r.meters)}${r.bySteps ? ' by steps' : ''}`);
    expect(Math.abs(r.meters / t.path - 1)).toBeLessThan(off > 15 ? 0.15 : 0.4);
  }
});
