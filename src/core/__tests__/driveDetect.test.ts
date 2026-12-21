import { DETECT, DetectFix, detectIdle, detectStep, newDetectState, nextLocalHour, zoneRadius } from '../driveDetect';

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
