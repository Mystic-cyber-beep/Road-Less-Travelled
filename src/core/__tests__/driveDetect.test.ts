import { DETECT, DetectFix, beganDriving, boarded, boardedAfterWalk, detectIdle, detectStep, newDetectState, nextLocalHour, zoneRadius } from '../driveDetect';
import { gauss, rng } from './helpers';

const T0 = Date.UTC(2026, 11, 21, 8, 0, 0);
const LAT = -34.9;
const M_PER_DEG_LON = 111_320 * Math.cos((LAT * Math.PI) / 180);

/** fixes moving east at `speed` m/s every `every` seconds, starting `x0` metres east, at `t0` */
function track(n: number, speed: number, opts: { t0?: number; x0?: number; every?: number; gpsSpeed?: boolean } = {}): DetectFix[] {
  const { t0 = T0, x0 = 0, every = 3, gpsSpeed = true } = opts;
  return Array.from({ length: n }, (_, i) => ({
    t: t0 + i * every * 1000,
    lat: LAT,
    lon: 138.6 + (x0 + i * every * speed) / M_PER_DEG_LON,
    speed: gpsSpeed ? speed : null,
    acc: 8,
  }));
}

describe('automatic drive detection', () => {
  test('a drive is confirmed after a few fixes at driving speed', () => {
    const r = detectStep(newDetectState(T0), track(5, 15));
    expect(r.decision).toBe('confirm');
    expect(r.state.phase).toBe('driving');
  });

  test('confirms from distance when the GPS gives no speeds', () => {
    let s = newDetectState(T0);
    let decision = 'none';
    for (const f of track(40, 12, { gpsSpeed: false, every: 4 })) {
      const r = detectStep(s, [f]);
      s = r.state;
      if (r.decision !== 'none') { decision = r.decision; break; }
    }
    expect(decision).toBe('confirm');
  });

  // practice phone, run 117: a trip kept with nobody moving, because one place was 4 km off
  describe('places the phone got wrong', () => {
    const all = (fixes: DetectFix[]) => { let s = newDetectState(T0); for (const f of fixes) { const r = detectStep(s, [f]); s = r.state; if (r.decision !== 'none') return r.decision; } return 'none'; };
    const still = track(150, 0), off = (f: DetectFix, x: number): DetectFix => ({ ...f, lon: f.lon + x / M_PER_DEG_LON });
    test.each([1, 2, 3])('%i places far off, and nobody moving: no drive', (n) => {
      for (const speed of [0, null])
        expect(all(still.map((f, i) => ({ ...(i >= 36 && i < 36 + n ? off(f, 4500) : f), speed })))).toBe('abandon');
    });
    test('the first place was an old one, somewhere else: no drive either', () => { expect(all(still.map((f, i) => (i ? f : off(f, 2300))))).toBe('abandon'); });
    test('two places in turn, over and over: no drive', () => { expect(all(still.map((f, i) => (i % 5 === 4 ? off(f, 4500) : f)))).toBe('abandon'); });
    test('a real drive is still noticed with the same mistakes in it, with or without speeds', () => {
      for (const gpsSpeed of [true, false]) for (const bad of [0, 5, 9])
        expect(all(track(60, 14, { gpsSpeed }).map((f, i) => (i === bad ? off(f, 4500) : f)))).toBe('confirm');
    });
    test('a real drive whose signal was lost for five minutes is noticed at the first place after it', () => {
      const s = detectStep(newDetectState(T0), track(4, 0)).state;
      expect(detectStep(s, [off({ ...still[0], t: T0 + 309_000 }, 5400)]).decision).toBe('confirm');
    });
    test('a very fast train is noticed as before', () => { expect(all(track(40, 83, { gpsSpeed: false }))).toBe('confirm'); });
  });

  test('a walk is abandoned (and never becomes a journey)', () => {
    const r = detectStep(newDetectState(T0), track(150, 1.4)); // 7.5 minutes of walking
    expect(r.decision).toBe('abandon');
  });

  test('a jog or bike ride under ~25 km/h is not a drive', () => {
    const r = detectStep(newDetectState(T0), track(150, 5));
    expect(r.decision).toBe('abandon');
  });

  test('inaccurate fixes are ignored', () => {
    const fixes = track(5, 15).map((f) => ({ ...f, acc: 120 }));
    expect(detectStep(newDetectState(T0), fixes).decision).toBe('none');
  });

  test('traffic lights do not end the journey; parking for 5 minutes does', () => {
    let { state } = detectStep(newDetectState(T0), track(5, 15));
    const lastX = 4 * 3 * 15;
    // 2 minutes stopped at lights
    let r = detectStep(state, track(40, 0, { t0: T0 + 15_000, x0: lastX }));
    expect(r.decision).toBe('none');
    // drive on
    r = detectStep(r.state, track(20, 14, { t0: T0 + 140_000, x0: lastX }));
    expect(r.decision).toBe('none');
    // park: stationary with GPS jitter of a few metres
    const parkX = lastX + 19 * 3 * 14;
    const parked = track(120, 0, { t0: T0 + 210_000, x0: parkX }).map((f, i) => ({ ...f, lon: f.lon + ((i % 3) * 4) / M_PER_DEG_LON }));
    r = detectStep(r.state, parked);
    expect(r.decision).toBe('end');
  });

  test('a long silence (phone off, underground) ends the journey', () => {
    const { state } = detectStep(newDetectState(T0), track(5, 15));
    expect(detectStep(state, track(1, 10, { t0: T0 + DETECT.gapEnd + 60_000 })).decision).toBe('end');
    expect(detectIdle(state, T0 + DETECT.gapEnd + 60_000)).toBe('end');
    expect(detectIdle(state, T0 + 60_000)).toBe('none');
  });

  test('an unfinished check runs out when nothing more arrives', () => {
    const s = newDetectState(T0);
    expect(detectIdle(s, T0 + 60_000)).toBe('none');
    expect(detectIdle(s, T0 + DETECT.checkTimeout + 2 * 60_000)).toBe('abandon');
  });

  test('the wake-up zone grows after repeated false alarms', () => {
    expect(zoneRadius([], T0)).toBe(200);
    expect(zoneRadius([T0 - 1000, T0 - 2000], T0)).toBe(500);
    expect(zoneRadius([1, 2, 3, 4].map((i) => T0 - i * 1000), T0)).toBe(1000);
    expect(zoneRadius([T0 - 2 * 3600_000, T0 - 3 * 3600_000], T0)).toBe(200);
  });

  test('pause until tomorrow morning', () => {
    const evening = new Date(2026, 11, 21, 20, 30).getTime();
    expect(new Date(nextLocalHour(evening, 6)).getDate()).toBe(22);
    const early = new Date(2026, 11, 21, 4, 0).getTime();
    expect(new Date(nextLocalHour(early, 6)).getHours()).toBe(6);
    expect(new Date(nextLocalHour(early, 6)).getDate()).toBe(21);
  });
});

describe('automatic walks (their own opt-in)', () => {
  const both = { drives: true, walks: true };
  const walksOnly = { drives: false, walks: true };
  const run = (s0: any, fixes: DetectFix[], opts: any) => {
    let s = s0;
    for (const f of fixes) {
      const r = detectStep(s, [f], DETECT, opts);
      s = r.state;
      if (r.decision !== 'none') return { decision: r.decision, state: s, at: f.t };
    }
    return { decision: 'none', state: s, at: 0 };
  };

  test('off by default: a walk is still thrown away', () => {
    expect(run(newDetectState(T0), track(150, 1.4), undefined).decision).toBe('abandon');
  });

  test('with walks on, a steady walk becomes a walk after a few minutes', () => {
    const r = run(newDetectState(T0), track(150, 1.4), both);
    expect(r.decision).toBe('walk');
    expect(r.state.phase).toBe('walking');
    expect(r.at - T0).toBeGreaterThanOrEqual(DETECT.walkAfter);
  });

  test('pottering around (garden, shops) never becomes a walk', () => {
    // back and forth within 100 m for 7 minutes
    const fixes: DetectFix[] = Array.from({ length: 140 }, (_, i) => ({ t: T0 + i * 3000, lat: LAT, lon: 138.6 + ((i % 30) * 3) / M_PER_DEG_LON, speed: 1, acc: 8 }));
    expect(run(newDetectState(T0), fixes, both).decision).toBe('abandon');
  });

  test('a drive is still a drive with walks on; with drives off it is thrown away', () => {
    expect(run(newDetectState(T0), track(5, 15), both).decision).toBe('confirm');
    expect(run(newDetectState(T0), track(5, 15), walksOnly).decision).toBe('abandon');
  });

  test('a walk ends after a long pause, but not a short one', () => {
    let s = run(newDetectState(T0), track(150, 1.4), both).state;
    const last = s.lastPosAt;
    const x = (last - T0) / 1000 * 1.4;
    // a 4-minute pause (a view) then walking again: still going
    const pause = Array.from({ length: 80 }, (_, i) => ({ t: last + (i + 1) * 3000, lat: LAT, lon: 138.6 + x / M_PER_DEG_LON, speed: 0, acc: 8 }));
    let r = run(s, pause, both);
    expect(r.decision).toBe('none');
    // then standing still for 9 minutes: over
    const t1 = last + 81 * 3000;
    const stand = Array.from({ length: 180 }, (_, i) => ({ t: t1 + i * 3000, lat: LAT, lon: 138.6 + x / M_PER_DEG_LON, speed: 0, acc: 8 }));
    r = run(r.state, stand, both);
    expect(r.decision).toBe('end');
    expect(detectIdle({ ...s, lastMovingAt: T0 }, T0 + DETECT.walkStopAfter + 61_000)).toBe('end');
  });

  test('getting into a car ends the walk', () => {
    const s = run(newDetectState(T0), track(150, 1.4), both).state;
    const r = run(s, track(5, 15, { t0: s.lastPosAt + 3000, x0: 2000 }), both);
    expect(r.decision).toBe('end');
  });

  test('three stray fast GPS readings, minutes apart, don\u2019t end a long walk', () => {
    const s = run(newDetectState(T0), track(150, 1.4), both).state;
    const on = track(1200, 1.4, { t0: s.lastPosAt + 3000, x0: 400 }).map((f, i) => (i % 400 === 200 ? { ...f, speed: 9 } : f));
    expect(run(s, on, both).decision).toBe('none');
  });
});

describe('where a drive began, after a walk to the car', () => {
  const rough = (n: number, speed: number, gpsSpeed: boolean, o = {}) => track(n, speed, { every: 10, gpsSpeed, ...o }).map((f) => ({ ...f, acc: 45 }));
  const good = (from: DetectFix, x0: number) => track(20, 14, { t0: from.t + 3000, x0 });
  test('a drive whose first places are rough keeps its first 40 seconds, with or without speeds', () => {
    for (const gpsSpeed of [true, false]) { const r = rough(5, 14, gpsSpeed); expect(boarded([...r, ...good(r[4], 602)])).toBeNull(); }
    // …also when it then stood at a red light, seen well
    const r = rough(5, 14, false), light = track(8, 0, { t0: r[4].t + 3000, x0: 570 });
    expect(boarded([...r, ...light, ...good(light[7], 570)])).toBeNull();
  });
  test('a real walk to the car, seen roughly, is still left out', () => {
    const r = rough(12, 1.4, false), sat = track(6, 0, { t0: r[11].t + 3000, x0: 155 });
    expect(boarded([...r, ...sat, ...good(sat[5], 155)])).toBeGreaterThanOrEqual(sat[5].t);
  });
});

describe('a walk first, then a car nobody knew they were walking to', () => {
  const at = (s: number, m: number, acc = 8): DetectFix => ({ t: s * 1000, lat: -35 + m / 111_195, lon: 138.6, speed: null, acc });
  const walk = Array.from({ length: 60 }, (_, i) => at(i * 3, i * 4)), ride = Array.from({ length: 12 }, (_, i) => at(180 + i * 3, 240 + i * 36));
  const steps = (n: number) => [{ t: -60_000, n: 100 }, ...Array.from({ length: 36 }, (_, i) => ({ t: (i + 1) * 5000, n: 100 + Math.round((n * (i + 1)) / 36) }))];
  test('cut where the ride begins when the steps reach that far', () => expect(Math.abs(boardedAfterWalk([...walk, ...ride], steps(310))! - 180_000)).toBeLessThanOrEqual(3000));
  test('rough places that jump don’t hide it', () => expect(boardedAfterWalk([at(-20, -60, 30), at(-10, 50, 30), ...walk, ...ride], steps(310))).not.toBeNull());
  test('left whole when they don’t, when there are none, or nobody counted', () => { for (const r of [steps(60), steps(0), []]) expect(boardedAfterWalk([...walk, ...ride], r)).toBeNull(); });
  test('slowly round a car park after a walk is part of the drive: nothing after the steps end is cut', () => {
    const E = 111_195 * Math.cos((35 * Math.PI) / 180);
    for (const [v, R] of [[3, 30], [3, 20], [2.5, 40]]) for (let seed = 1; seed <= 20; seed++) {
      const r = rng(seed), noisy = (f: DetectFix) => ({ ...f, lat: f.lat + (gauss(r) * 4) / 111_195, lon: f.lon + (gauss(r) * 4) / E });
      const round = Array.from({ length: 30 }, (_, i) => { const w = ((i + 1) * 3 * v) / R, f = at(120 + (i + 1) * 3, 160 + R * Math.sin(w)); return { ...f, lon: 138.6 + (R - R * Math.cos(w)) / E }; });
      const off = Array.from({ length: 12 }, (_, i) => at(213 + i * 3, 160 + (i + 1) * 36));
      for (const foot of [true, false]) { const got = beganDriving([...walk.slice(0, 40), ...round, ...off].map(noisy), [{ t: -60_000, n: 100 }, ...Array.from({ length: 24 }, (_, i) => ({ t: (i + 1) * 5000, n: 100 + (i + 1) * 9 }))], foot);
        // the engine starts at 120 s; most of the walk is still left out
        expect(got).toBeGreaterThanOrEqual(60_000); expect(got).toBeLessThanOrEqual(147_000); }
    }
  });
  // a phone that tells of its steps once a minute, from `off` seconds in; Android says nothing more once they stop, an iPhone does
  const minutely = (end: number, spm: number, off: number, goesOn: boolean) => {
    const out = [{ t: -90_000 + off * 1000, n: 100 }];
    for (let s = off - 30; s < end + 260; s += 60) { const n = 100 + Math.round((Math.max(0, Math.min(end, s)) * spm) / 60); if (goesOn || n > out[out.length - 1].n) out.push({ t: s * 1000, n }); }
    return out;
  };
  test.each([['ordinary', 1.35, 105], ['brisk', 1.9, 125], ['a jog', 2.8, 160]])('steps told of once a minute: %s to the car is all left out', (_, v, spm) => {
    let kept = 0;
    for (const acc of [3, 8]) for (const goesOn of [true, false]) for (let seed = 1; seed <= 50; seed++) {
      const r = rng(seed), end = 150 + (seed % 5) * 12, wander = (f: DetectFix) => ({ ...f, lat: f.lat + (gauss(r) * acc * 0.6) / 111_195, lon: f.lon + (gauss(r) * acc * 0.6) / 91_000 });
      const way = [...Array.from({ length: Math.floor(end / 3) }, (_, i) => at(i * 3, i * 3 * v, acc)), ...Array.from({ length: 6 }, (_, i) => at(end + i * 3, end * v, acc))].map(wander);
      const off = Array.from({ length: 14 }, (_, i) => ({ ...at(end + 18 + i * 3, end * v + (i + 1) * 36, acc), speed: 12 }));
      const got = beganDriving([...way.map((f) => ({ ...f, speed: v })), ...off], minutely(end, spm, seed % 60, goesOn), true);
      if (got == null || got < end * 1000 - 3000) kept++;
    }
    expect(kept).toBe(0);
  });
});
