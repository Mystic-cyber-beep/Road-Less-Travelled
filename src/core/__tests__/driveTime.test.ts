import { driveTime, legs, sumDriveTime } from '../driveTime';

const LAT0 = -34.9, LON0 = 138.6;
const M = 1 / 111_320; // degrees of latitude per metre
const T0 = 1_800_000_000_000;

/** fixes every `dt` s moving north at `v` m/s for `secs`, then returns the list and the end state */
function leg(start: { t: number; y: number }, secs: number, v: number, dt = 1, jitter = 0) {
  const out: { t: number; lat: number; lon: number }[] = [];
  let { t, y } = start;
  for (let s = 0; s < secs; s += dt) {
    out.push({ t, lat: LAT0 + (y + (jitter ? ((s * 7919) % 11) - 5 : 0) * (jitter / 5)) * M, lon: LON0 });
    t += dt * 1000; y += v * dt;
  }
  return { pts: out, end: { t, y } };
}

describe('driving time from recorded fixes', () => {
  test('a steady 10-minute drive is 10 minutes of driving, nothing parked or estimated', () => {
    const a = leg({ t: T0, y: 0 }, 600, 14);
    const r = driveTime(a.pts);
    expect(Math.round(r.movingMs / 1000)).toBe(599);
    expect(r.stoppedMs).toBe(0);
    expect(r.estMs).toBe(0);
  });

  test('a 20-minute café stop (GPS jitter ±10 m) is parked time, not driving', () => {
    const a = leg({ t: T0, y: 0 }, 300, 14);
    const b = leg(a.end, 1200, 0, 5, 10);
    const c = leg(b.end, 300, 14);
    const r = driveTime([...a.pts, ...b.pts, ...c.pts]);
    expect(r.stoppedMs / 60000).toBeGreaterThan(19);
    expect(r.stoppedMs / 60000).toBeLessThan(21);
    expect(r.movingMs / 60000).toBeGreaterThan(9.5);
    expect(r.movingMs / 60000).toBeLessThan(11);
  });

  test('a 90-second red light stays part of the drive', () => {
    const a = leg({ t: T0, y: 0 }, 300, 14);
    const b = leg(a.end, 90, 0, 1, 3);
    const c = leg(b.end, 300, 14);
    const r = driveTime([...a.pts, ...b.pts, ...c.pts]);
    expect(r.stoppedMs).toBe(0);
    expect(Math.round(r.movingMs / 60000)).toBe(11);
  });

  test('a 6-minute GPS gap while driving 5 km is counted and flagged as estimated', () => {
    const a = leg({ t: T0, y: 0 }, 300, 14);
    const gapEnd = { t: a.end.t + 360_000, y: a.end.y + 5000 };
    const c = leg(gapEnd, 300, 14);
    const r = driveTime([...a.pts, ...c.pts]);
    expect(Math.round(r.estMs / 60000)).toBe(6);
    expect(Math.round(r.estM / 1000)).toBe(5);
    expect(Math.round(r.movingMs / 60000)).toBe(16);
  });

  test('a gap with no movement (parked, phone asleep) is parked time, not estimated driving', () => {
    const a = leg({ t: T0, y: 0 }, 300, 14);
    const back = { t: a.end.t + 600_000, y: a.end.y };
    const c = leg(back, 300, 14);
    const r = driveTime([...a.pts, ...c.pts]);
    expect(r.estMs).toBe(0);
    expect(Math.round(r.stoppedMs / 60000)).toBe(10);
  });

  test('fewer than two fixes: nothing to measure', () => {
    expect(driveTime([]).movingMs).toBe(0);
    expect(driveTime([{ t: T0, lat: LAT0, lon: LON0 }]).spanMs).toBe(0);
  });

  test('totals use measured time where known, and count unmeasured journeys as estimated', () => {
    const s = sumDriveTime([
      { moving_ms: 600_000, est_ms: 60_000, started_at: 0, ended_at: 900_000 },
      { moving_ms: null, est_ms: null, started_at: 2_000_000, ended_at: 2_300_000 },
    ]);
    expect(s).toEqual({ movingMs: 900_000, estMs: 360_000, unknown: 1, overlapping: 0 });
  });
});

describe('time the person pressed Pause', () => {
  const seg = (n: number, pts: { t: number; lat: number; lon: number }[]) => pts.map((p) => ({ ...p, seg: n }));
  const min = (ms: number) => Math.round(ms / 60_000);
  /** 5 min driving, `mins` paused while the phone moved `m` metres, 5 min driving */
  const trip = (mins: number, m: number) => {
    const a = leg({ t: T0, y: 0 }, 301, 14);
    const b = leg({ t: a.end.t + mins * 60_000, y: a.end.y + m }, 301, 14);
    return [...seg(0, a.pts), ...seg(1, b.pts)];
  };

  test.each([['in one spot', 20, 0], ['while the phone moved', 20, 8000], ['for a minute', 1, 0]])('paused %s: neither driving, stopped nor estimated', (_n, mins, m) => {
    const r = driveTime(trip(mins, m));
    expect(min(r.movingMs)).toBe(10);
    expect(r).toMatchObject({ stoppedMs: 0, estMs: 0, estM: 0 });
    expect(min(r.pausedMs)).toBe(mins);
    expect(r.movingMs + r.stoppedMs + r.pausedMs).toBe(r.spanMs);
  });

  test('parked, then paused in the same spot: only the unpaused part is a stop', () => {
    const a = leg({ t: T0, y: 0 }, 300, 14), park = leg(a.end, 300, 0);
    const back = leg({ t: park.end.t + 1_200_000, y: park.end.y }, 300, 14);
    const pts = [...seg(0, a.pts), ...seg(0, park.pts), ...seg(1, back.pts)];
    const r = driveTime(pts);
    expect([min(r.movingMs), min(r.stoppedMs), min(r.pausedMs)]).toEqual([10, 5, 20]);
    const l = legs(pts);
    expect(l).toHaveLength(2);
    expect([min(l[0].stopMs!), min(l[0].pausedMs!)]).toEqual([5, 20]);
  });

  test('the drives of an outing: a pause adds no time and no distance to either side', () => {
    const l = legs(trip(20, 8000));
    expect(l.map((x) => [min(x.to - x.from), Math.round(x.meters / 100)])).toEqual([[5, 42], [5, 42]]);
    expect(l[0].stopMs).toBeNull();
    expect(min(l[0].pausedMs!)).toBe(20);
  });

  test('single fixes either side of a pause measure nothing', () => {
    const [a, b] = trip(20, 8000).filter((_, i, all) => i === 0 || i === all.length - 1);
    expect(driveTime([a, b])).toMatchObject({ movingMs: 0, stoppedMs: 0, estMs: 0, estM: 0 });
  });
});
