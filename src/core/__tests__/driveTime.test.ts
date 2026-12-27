import { driveTime, sumDriveTime } from '../driveTime';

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
