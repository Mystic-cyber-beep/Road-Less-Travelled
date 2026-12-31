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
function drive(t: ReturnType<typeof trip>, how: 'before' | 'steps' | 'blind', late = 0): { at: number; ended: number; walk: boolean } | null {
  let s = { ...newDetectState(T0), phase: 'driving' as const } as ReturnType<typeof newDetectState>, last = 0;
  for (let i = 0; i < t.fixes.length; i++) {
    const f = t.fixes[i], r = detectStep(s, [f]); s = r.state;
    const over = r.decision === 'end';
    if (how !== 'before' && (over || f.t - last >= 30_000)) {
      last = f.t;
      const w = walkedAway(t.fixes.slice(0, i + 1), how === 'steps' ? t.steps.filter((x) => x.t <= f.t - late) : null, f.t, over);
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
    for (const [r, most] of [[a, 7], [c, 20]] as const) {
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
/** A rough track winding through the bush, slower than a run. */
const track = (v: number, bend = 1): Part[] => [out, { s: 900, v: (s) => v * (1 + 0.3 * Math.sin(s / 17)), turn: (s) => bend * Math.sin(s / 45) + 0.6 * bend * Math.sin(s / 19) }, go(300)];
DRIVES.push(['a rough track at 1.2 m/s', track(1.2)], ['a rough track at 1.8 m/s', track(1.8)], ['a rough track at 2.4 m/s', track(2.4)], ['a rough track at 3.1 m/s', track(3.1)], ['a rough track with hairpins, 1.8 m/s', track(1.8, 2)], ['a rough track with hairpins, 2.4 m/s', track(2.4, 2)]);
/** The phone shaken about while the car moves: steps nobody took. */
const shaken = (parts: Part[], spm: number): Part[] => parts.map((p) => (p.spm || !p.v ? p : { ...p, spm }));
const HARD: [string, Part[]][] = [
  ['short steps', [out, park, sit, { s: 1500, v: 0.75, turn: (s) => Math.floor(s / 200), spm: 118 }]],
  ['with a child by the hand, stopping', [out, park, sit, { s: 1500, v: (s) => (s % 60 < 40 ? 0.8 : 0), turn: (s) => Math.floor(s / 90), spm: 60 }]],
  ['long strides', [out, park, sit, { s: 1500, v: 1.7, turn: (s) => Math.floor(s / 200), spm: 112 }]],
  ['the phone in a bag, a third of the steps missed', [out, park, sit, { s: 1500, v: 1.3, turn: (s) => Math.floor(s / 200), spm: 70 }]],
  ['a shaken phone, then a walk', [...shaken([out, park], 30), sit, { s: 1500, v: 1.3, turn: (s) => Math.floor(s / 200), spm: 108 }]],
];
/** Only some of the steps counted: a trolley, a pram, the bottom of a bag. */
const PART: [string, Part[], number][] = [30, 40, 50, 60, 70, 80].flatMap((c): [string, Part[], number][] => [
  [`on the street, ${c}% of the steps counted`, [out, park, sit, { s: 1500, v: 1.3, turn: (s) => Math.floor(s / 200), spm: 1.08 * c }], c],
  [`a trolley round a shopping centre, ${c}% counted`, [out, park, sit, { s: 90, v: 1.2, spm: 1.05 * c }, { s: 2000, v: (k) => (k % 120 < 80 ? 1.1 : 0.1), turn: wander, spm: 0.67 * c, off: 20, acc: 25 }], c],
]);
describe.each(PART)('parked and walked away, %s', (_n, parts) => {
  test.each([1, 2, 3, 4, 5])('the drive ends at the car (%s)', (seed) => {
    const t = trip(parts, seed), car = t.marks[1], a = drive(t, 'steps'); expect(a?.walk).toBe(true); expect(Math.abs(a!.ended - car)).toBeLessThan(75_000); expect(a!.at - car).toBeLessThan(20 * 60_000);
  });
});
test('a slow rough track to the car park, then a walk: known as soon as after any drive', () => {
  for (let seed = 1; seed <= 5; seed++) { const t = trip([...track(1.8).slice(0, 2), sit, { s: 1500, v: 1.3, turn: (s) => Math.floor(s / 200), spm: 108 }], seed), car = t.marks[1], a = drive(t, 'steps'); expect(a?.walk).toBe(true); expect(Math.abs(a!.ended - car)).toBeLessThan(75_000); expect(a!.at - car).toBeLessThan(8 * 60_000); }
});
test('places 8 m out just after setting off on foot aren’t the car moving', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const t = trip([out, { s: 20, v: 2 }, { s: 15 }, { s: 100, v: 1.2, spm: 95, turn: () => 1, off: 8, acc: 12 }], seed), end = t.marks[3];
    expect(Math.abs(carMovedAt(t.fixes, t.steps, end)! - t.marks[1])).toBeLessThan(15_000);
  }
});
test.each([[60, true], [150, true], [150, false]] as const)('one place %s m off for 20 s, said to be 10 m right (speed told: %s), isn’t the car moving', (far, told) => {
  for (let seed = 1; seed <= 5; seed++) {
    const t = trip([out, park, sit, { s: 900, v: 1.3, turn: (s) => Math.floor(s / 200), spm: 108 }], seed), car = t.marks[1], j = t.marks[2] + 150_000;
    const fixes = t.fixes.map((f) => (f.t >= j && f.t < j + 20_000 ? { ...f, lat: f.lat + far / 111_320, acc: 10, speed: told ? f.speed : null } : { ...f, speed: told ? f.speed : null }));
    const a = drive({ ...t, fixes }, 'steps'); expect(Math.abs(a!.ended - car)).toBeLessThan(75_000); expect(a!.walk).toBe(true);
  }
});
describe.each(HARD)('parked and walked away, harder to tell: %s', (_n, parts) => {
  test.each([1, 2, 3, 4, 5])('the drive ends at the car (%s)', (seed) => {
    const t = trip(parts, seed), car = t.marks[1];
    for (const late of [0, 40_000]) { // told of its steps late
      const a = drive({ ...t, steps: t.steps }, 'steps', late); expect(a?.walk).toBe(true); expect(Math.abs(a!.ended - car)).toBeLessThan(75_000); expect(a!.at - car).toBeLessThan((/bag/.test(_n) ? 13 : 8) * 60_000);
    }
  });
});
describe.each([15, 30, 60])('still a drive, with %s steps a minute that nobody took', (spm) => {
  // (at an hour's walk of 4 km and a step a second, nothing tells the car from somebody walking: the slowest track is left out there)
  test.each(DRIVES.filter(([n]) => spm < 60 || !/1\.2 m/.test(n)))('%s', (_n, parts) => { for (let seed = 1; seed <= 5; seed++) { const t = trip(shaken(parts, spm), seed); expect(drive(t, 'steps')).toEqual(drive(t, 'before')); } });
});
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

/** `TABLE=20` replays each of them that many times as each phone, and prints how it went. */
(process.env.TABLE ? test : test.skip)('the table', () => {
  const N = Number(process.env.TABLE), rows: string[] = [], line = (w: string, x: (string | number)[]) => rows.push(`${w.padEnd(58)}${x.map((v) => String(v).padStart(9)).join('')}`);
  // an Android phone: a place every 3 s and its step counter; an iPhone: every 6 s, steps asked for by the quarter minute; and either without steps
  const as = (t: ReturnType<typeof trip>, how: string) => how === 'iPhone' ? { ...t, fixes: t.fixes.filter((_, i) => i % 2 === 0), steps: t.steps.filter((x, i) => !i || x.t % 15_000 === 0) } : t;
  const med = (a: number[]) => (a.length ? [...a].sort((p, q) => p - q)[a.length >> 1] : NaN);
  for (const how of ['Android', 'iPhone', 'no steps', 'before', '15 false', '30 false', '60 false']) {
    line(how.toUpperCase(), ['right', 'late', 'wrong', 'never', 'walk', 's out', 'most', 'm out', 'most', 'min to']);
    const all = { right: 0, late: 0, wrong: 0, never: 0, walk: 0, real: 0 };
    for (const [name, parts, real] of [...[...REAL, ...HARD, ...PART].map((r) => [r[0], r[1], true] as const), ...DRIVES.map((r) => [...r, false] as const)]) {
      const n = { right: 0, late: 0, wrong: 0, never: 0, walk: 0 }, secs: number[] = [], mets: number[] = [], wait: number[] = [];
      for (let seed = 101; seed < 101 + N; seed++) {
        const t = as(trip(/false/.test(how) ? shaken(parts, parseInt(how)) : parts, seed), how), r = drive(t, how === 'before' ? 'before' : how === 'no steps' ? 'blind' : 'steps');
        if (!real) { if (r) n.wrong++; else n.right++; continue; }
        const car = t.marks[1]; if (!r) { n.never++; continue; }
        const s = Math.abs(r.ended - car) / 1000, at = (x: number) => t.fixes.filter((f) => f.t <= x).pop()!, p = at(r.ended), q = at(car);
        secs.push(s); mets.push(Math.hypot((p.lat - q.lat) * 111_320, (p.lon - q.lon) * 91_300)); wait.push((r.at - car) / 60_000);
        if (s <= 60) n.right++; else if (r.ended > car) n.late++; else n.wrong++;
        if (r.walk) n.walk++;
      }
      line(`  ${name}`, [n.right, n.late, n.wrong, n.never, real ? n.walk : '-', ...(secs.length ? [Math.round(med(secs)), Math.round(Math.max(...secs)), Math.round(med(mets)), Math.round(Math.max(...mets)), med(wait).toFixed(1)] : ['-', '-', '-', '-', '-'])]);
      for (const k of ['right', 'late', 'wrong', 'never', 'walk'] as const) all[k] += n[k]; if (real) all.real += N;
    }
    line(`  all; walks there were: ${all.real}`, [all.right, all.late, all.wrong, all.never, all.walk]);
  }
  console.log(rows.join('\n'));
});
