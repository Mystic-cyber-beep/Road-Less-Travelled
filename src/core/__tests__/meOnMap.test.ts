import { LonLat, haversine } from '../geo';
import { LastTrip, MeRec, PARKED_MS, QUIET_MS, Seen, meLook, stepSeen } from '../meOnMap';
import { DEFAULT_LOOK, MapLook, Motion, behind, courseOfTrack, fadingTrail, stepMotion } from '../vehicleMarkers';

/** A made-up phone on a made-up straight road (any hillside will do). */
const T = 1_800_000_000_000;
const look: MapLook = { ...DEFAULT_LOOK, drive: '4wd', walk: 'walkhat' };
const DRIVE: MeRec = { id: 'd', paused: false, checking: false };
const WALK: MeRec = { id: 'w', paused: false, checking: false, activity: 'walk' };
class Phone {
  seen: Seen | null = null; motion: Motion | null = null; t = T; m = 0;
  constructor(public rec: MeRec | null = null, public last: LastTrip | null = null, public look = look0) {}
  /** `n` positions, 3 s apart, at this speed */
  go(speed: number, n: number, acc = 8) {
    for (let i = 0; i < n; i++) {
      this.t += 3000; this.m += speed * 3;
      const f = { t: this.t, lat: -34.92, lon: 138.7 + this.m / 91_300, speed, heading: speed > 1 ? 90 : null, acc };
      this.motion = stepMotion(this.motion, f); this.seen = stepSeen(this.seen, f, this.rec, this.last);
    }
    return this.me();
  }
  me(later = 0, shared: any = null) { return meLook(this.look, { rec: this.rec, seen: this.seen, motion: this.motion, now: this.t + later, shared }); }
}
const look0 = look;
const here: LonLat = [138.7, -34.92];
const parked = (ago: number, end: LonLat | null = here): LastTrip => ({ as: 'drive', endedAt: T - ago, end });

test('a walk being recorded is your walker, with steps while you really move', () => {
  const p = new Phone(WALK);
  expect(p.go(0, 3)).toMatchObject({ id: 'walkhat', state: 'walking', moving: false, stride: false, trail: 'steps' });
  expect(p.go(1.4, 5)).toMatchObject({ id: 'walkhat', moving: true, stride: true, trail: 'steps' });
  expect(p.go(0, 5)).toMatchObject({ id: 'walkhat', moving: false, stride: false });
});
test('a drive is your vehicle, driver or passenger, and stays it in traffic', () => {
  const p = new Phone(DRIVE);
  expect(p.go(14, 5)).toMatchObject({ id: '4wd', state: 'driving', moving: true, stride: false, trail: 'puffs' });
  expect(p.go(0, 10)).toMatchObject({ id: '4wd', state: 'parked', moving: false });
  for (let i = 0; i < 20; i++) { p.go(2, 3); expect(p.go(0, 2).id).toBe('4wd'); }
});
test('nothing recorded and nothing known: a person standing, never a car', () => {
  const p = new Phone();
  expect(p.me()).toMatchObject({ id: 'walkhat', state: 'resting', moving: false, stride: false, trail: null });
  expect(p.go(0, 40)).toMatchObject({ id: 'walkhat', state: 'resting', moving: false, trail: null });
});
test('just parked: your vehicle; later, or somewhere else, you', () => {
  expect(new Phone(null, parked(5 * 60_000)).go(0, 3)).toMatchObject({ id: '4wd', state: 'parked', moving: false, trail: null });
  expect(new Phone(null, parked(5 * 60_000, null)).go(0, 3).id).toBe('4wd');
  expect(new Phone(null, parked(PARKED_MS + 1)).go(0, 3).id).toBe('walkhat');
  expect(new Phone(null, parked(5 * 60_000, [138.72, -34.92])).go(0, 3).id).toBe('walkhat');
  expect(new Phone(null, { ...parked(60_000), as: 'walk' }).go(0, 3).id).toBe('walkhat');
  const p = new Phone(null, parked(5 * 60_000));
  p.go(0, 3); p.t += PARKED_MS;
  expect(p.go(0, 1, 90).id).toBe('walkhat'); // even if the position is poor indoors
});
test('park and walk during a drive: the vehicle until it is certain, then the walker with only walked steps behind', () => {
  const p = new Phone(DRIVE);
  p.go(14, 10); p.go(0, 25);
  expect(p.go(1.4, 5).id).toBe('4wd');
  expect(p.go(1.4, 40)).toMatchObject({ id: 'walkhat', state: 'walking', stride: true, trail: 'steps', trailMax: 60 });
  expect(p.go(12, 6)).toMatchObject({ id: '4wd', trail: 'puffs' }); // back in the car
  p.rec = null; // finished: still at the car
  expect(p.go(0, 5)).toMatchObject({ id: '4wd', state: 'parked', trail: null });
});
test('a drive recorded while no map was open is noticed when one is', () => {
  const p = new Phone(); p.go(0, 3); p.t += 3600_000;
  p.last = { as: 'drive', endedAt: p.t - 60_000, end: null };
  expect(p.go(0, 1)).toMatchObject({ id: '4wd', state: 'parked' });
});
test('finishing a walk leaves the walker standing, starting a drive brings the vehicle', () => {
  const p = new Phone(WALK); p.go(1.4, 10); p.rec = null;
  expect(p.go(0, 5)).toMatchObject({ id: 'walkhat', state: 'resting', stride: false });
  p.rec = DRIVE;
  expect(p.go(0, 1).id).toBe('4wd');
});
test('paused: the same picture, still, with no trail', () => {
  for (const [rec, id] of [[DRIVE, '4wd'], [WALK, 'walkhat']] as const) {
    const p = new Phone(rec); p.go(rec === WALK ? 1.4 : 12, 5); p.rec = { ...rec, paused: true };
    expect(p.me()).toMatchObject({ id, state: 'paused', moving: false, stride: false, trail: null });
  }
});
test('automatic recording still working out what this is: nothing is claimed', () => {
  const p = new Phone({ id: 'a', paused: false, checking: true });
  expect(p.go(0, 3)).toMatchObject({ id: 'walkhat', state: 'resting', trail: null });
  p.rec = DRIVE; expect(p.go(14, 1).id).toBe('4wd');
});
test('poor GPS and lost GPS never make anyone walk or drive', () => {
  const p = new Phone();
  p.go(0, 2);
  expect(p.go(1.6, 60, 80)).toMatchObject({ id: 'walkhat', moving: false, stride: false });
  expect(p.go(9, 20, 80)).toMatchObject({ id: 'walkhat', moving: false });
  const w = new Phone(WALK); w.go(1.4, 10);
  expect(w.me(QUIET_MS - 1).stride).toBe(true);
  expect(w.me(QUIET_MS)).toMatchObject({ id: 'walkhat', moving: false, stride: false });
});
test('the map open, nothing recorded: really walking takes steps, really driving is the vehicle', () => {
  const p = new Phone();
  expect(p.go(1.4, 2).stride).toBe(false); // not yet certain
  expect(p.go(1.4, 6)).toMatchObject({ id: 'walkhat', state: 'walking', stride: true, trail: null });
  expect(p.go(13, 5)).toMatchObject({ id: '4wd', state: 'driving', moving: true, trail: null });
});
test('what you picked for resting is kept, and real movement still shows', () => {
  for (const [rest, id] of [['walk', 'walkhat'], ['drive', '4wd'], ['dot', 'dot']] as const) {
    const p = new Phone(null, parked(60_000), { ...look, rest });
    expect(p.go(0, 3)).toMatchObject({ id, moving: false });
    expect(p.go(13, 5).id).toBe('4wd');
    expect(p.go(0, 6).id).toBe(id);
  }
  expect(new Phone(WALK, null, { ...look, walk: 'dot' }).go(1.4, 5)).toMatchObject({ id: 'dot', stride: false, trail: 'steps' });
});
test('while sharing live, your map shows the marker they see', () => {
  const p = new Phone(DRIVE); p.go(0, 3);
  expect(p.me(0, 'unsure')).toMatchObject({ id: 'dot', trail: null });
  expect(p.me(0, 'walk').id).toBe('walkhat');
  p.rec = WALK; expect(p.go(1.4, 3) && p.me(0, 'drive').id).toBe('walkhat');
});

test('the trail stops behind the marker, and never runs ahead of it while it slides', () => {
  const x = (m: number): LonLat => [138.7 + m / 91_300, -34.92], end = x(300);
  const far = (l: LonLat[]) => haversine(l[l.length - 1], end);
  expect(far(behind([x(0), x(280), x(290), end], 27))).toBeCloseTo(27, 0);
  expect(far(behind([x(0), x(240), end], 27))).toBeCloseTo(60, 0); // sliding from 60 m back
  expect(far(behind([x(0), x(280), x(290), end], 27, 100))).toBeCloseTo(127, 0); // the trip's line, before the trail
  expect(behind([x(299), end], 27)).toEqual([]);
  expect(behind([end], 27)).toEqual([]);
  const f = fadingTrail(behind([x(0), x(150), x(270), end], 27), 100);
  expect(haversine(f[0].line[0], end)).toBeGreaterThan(26);
});
test('on the map, routes and trails are drawn before the person, so nothing crosses them', () => {
  const src = (f: string): string => require('fs').readFileSync(require('path').join(__dirname, '../../components', f), 'utf8');
  const order = (s: string, ids: string[]) => ids.map((i) => { const n = s.indexOf(i); expect([i, n > 0]).toEqual([i, true]); return n; });
  const map = order(src('ExploreMap.tsx'), ['<OwnRoads', 'id="rlt-route"', 'id="rlt-highlight"', '<TrackLine', 'id="rlt-places"', '<PeopleLayers', '<MeMarker']);
  const s = src('MapPeople.tsx');
  const me = order(s.slice(s.indexOf('export function MeMarker')), ['id="rlt-me-trail-line"', 'id="rlt-me-steps"', 'id="rlt-me-ring-line"', '<Pad id="rlt-me"', 'id="rlt-me-vehicle"', 'id="rlt-me-walk"']);
  for (const l of [map, me]) expect(l).toEqual([...l].sort((a, b) => a - b));
});

describe('they face the way they are going, and keep facing it when they stop', () => {
  const M = 1 / 111_195, E = M / Math.cos((34.92 * Math.PI) / 180);
  /** a fix every second, west along a road, as a phone that says nothing of direction (or 0) gives them */
  const west = (v: number, secs: number, say: number | null, x: { speed?: number | null; m?: Motion | null; t?: number; off?: number; acc?: number } = {}) => {
    let m = x.m ?? null; const t0 = x.t ?? 0;
    for (let i = 0; i <= secs; i++) m = stepMotion(m, { t: t0 + i * 1000, lat: -34.92, lon: 138.7 - ((x.off ?? 0) + i * v) * E, speed: x.speed === undefined ? v : x.speed, heading: say, acc: x.acc ?? 6 });
    return m!;
  };
  test.each([[14, 5], [5, 5], [1.4, 12]])('at %s m/s with no direction from the phone, it comes from the last few metres', (v, secs) => {
    for (const say of [null, -1, 0]) { const m = west(v, secs, say); expect(m.moving).toBe(true); expect(Math.abs(m.heading! - 270)).toBeLessThanOrEqual(1); }
    expect(west(v, secs, null, { speed: null }).heading).toBe(270); // nor any speed
  });
  test('a direction the phone does give is the one used', () => expect(west(14, 3, 251).heading).toBe(251));
  test('stopped it is kept, whatever the phone says then; and a turn is followed on going again', () => {
    const on = west(5, 10, null), stop = west(0, 90, 0, { m: on, t: 11_000, off: 50 }); expect(stop).toMatchObject({ heading: 270, moving: false });
    let m = stop; for (let i = 1; i <= 8; i++) m = stepMotion(m, { t: 102_000 + i * 1000, lat: -34.92 + i * 5 * M, lon: 138.7 - 50 * E, speed: 5, heading: null, acc: 6 });
    expect(Math.min(m.heading!, 360 - m.heading!)).toBeLessThanOrEqual(1);
  });
  test('a map opened while they stand still: the way the trip’s last stretch went', () => {
    const line = [0, 30, 60, 66].map((x): LonLat => [138.7 - x * E, -34.92]); expect(courseOfTrack(line)).toBe(270);
    expect(courseOfTrack([...line, line[3]])).toBe(270); expect(courseOfTrack(line.slice(0, 1))).toBeNull(); expect(courseOfTrack(null)).toBeNull();
    expect(require('fs').readFileSync(require('path').join(__dirname, '../../components/MapPeople.tsx'), 'utf8')).toContain('m?.heading ?? (recording ? courseOfTrack(track) : null)');
  });
});
