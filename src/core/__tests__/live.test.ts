import { LiveMember, LiveSession, aboutMinutes, ago, arriveWithin, cleanCode, goTo, hasArrived, iWalk, inviteText, leftLabel, memberLine, nearPrivate, readSessions, shareTrail, sharingWith, shouldSend, spotWarnings, visible } from '../live';
import { DEFAULT_LOOK, MARKERS, onFoot, TravelState, accuracyRing, fadingTrail, readLook, spriteOf, stepMotion, stepTravel, trailMetres, travelMarker } from '../vehicleMarkers';
import { haversine, LonLat } from '../geo';
import { googleMapsUrl } from '../router';

const now = Date.UTC(2026, 11, 28, 3, 0, 0), min = 60_000;
const at = (m: number): LonLat => [138.6 + m / 91_300, -34.92];
const pos = (p = {}) => ({ lat: -34.92, lon: 138.6, acc: 8, heading: 90, moving: false, at: now - 5000, trail: [], ...p });
const mem = (p: Partial<LiveMember> = {}): LiveMember => ({ id: 'b', me: false, host: false, name: 'Ben Lee', color: '#3A86FF', marker: 'car', status: 'in', sharing: true, until: now + min * 30, pos: pos(), statusAt: null, access: null, ...p });
const ses = (p: Partial<LiveSession> = {}): LiveSession => ({ id: 's', kind: 'convoy', title: null, host: true, endsAt: now + 60 * min, maxEndsAt: now + 600 * min, untilFinish: false, meeting: null, pickup: null, mutual: false, agreed: false, suggestion: null, members: [mem()], ...p });

describe('what is said about someone', () => {
  test('fresh, late and old positions are never dressed up', () => {
    expect(memberLine(mem({ pos: pos({ moving: true }) }), now)).toMatchObject({ state: 'On the move', when: 'just now', fresh: 'live' });
    expect(memberLine(mem({ pos: pos({ moving: true, at: now - 2 * min }) }), now)).toMatchObject({ state: 'Was moving', when: '2 min ago', fresh: 'recent' });
    expect(memberLine(mem({ pos: pos({ moving: true, at: now - 20 * min }) }), now)).toMatchObject({ state: 'Last seen here', fresh: 'old' });
    expect(memberLine(mem({ pos: pos({ acc: 400 }) }), now).rough).toBe(true);
  });
  test('refused, stopped and timed out all read the same', () => {
    const off = memberLine(mem({ sharing: false, pos: null }), now).state;
    expect(off).toBe('Not sharing');
    expect(memberLine(mem({ until: now - 1 }), now).state).toBe(off);
    expect(visible(ses({ members: [mem({ until: now - 1 }), mem({ sharing: false })] }), now)).toEqual([]);
    expect(visible(ses({ endsAt: now }), now)).toEqual([]);
  });
  test('time left, how long ago, who with', () => {
    expect([leftLabel(now + 90 * min, now), leftLabel(now + 5 * min, now), leftLabel(now, now), leftLabel(now + 120 * min, now)]).toEqual(['1 h 30 min left', '5 min left', 'Ended', '2 h left']);
    expect(ago(now - 40_000, now)).toBe('40 sec ago');
    expect(sharingWith([ses({ members: [mem({ me: true, name: 'Me' })] })])).toBe('nobody yet');
    expect(sharingWith([ses({ members: [mem(), mem({ name: 'Cy' }), mem({ name: 'Dee' }), mem({ name: 'Asker', status: 'asked' })] })])).toBe('3 people');
  });
});

describe('Take me to them', () => {
  test('never to a moving car, an old or a rough position', () => {
    expect(goTo(mem({ pos: pos({ moving: true }) }), ses(), now)).toMatchObject({ ok: false });
    expect(goTo(mem({ pos: pos({ at: now - 11 * min }) }), ses(), now)).toMatchObject({ ok: false });
    expect(goTo(mem({ pos: pos({ acc: 250 }) }), ses(), now)).toMatchObject({ ok: false });
    expect(goTo(mem({ sharing: false, pos: null }), ses(), now)).toMatchObject({ ok: false });
  });
  test('a raw position always carries the bridge warning; a pin they confirmed wins and does not', () => {
    const raw = goTo(mem(), ses(), now);
    expect(raw).toMatchObject({ ok: true, from: 'position' });
    expect((raw as any).warn).toMatch(/bridge/);
    const access = { lat: -34.921, lon: 138.601, name: null, note: 'On the service road', at: now - 5 * min };
    expect(goTo(mem({ access }), ses(), now)).toMatchObject({ ok: true, from: 'access', warn: null, pin: access });
    // they drove off again: the old pin is no longer where they are
    expect(goTo(mem({ access, pos: pos({ moving: true }) }), ses(), now)).toMatchObject({ ok: false });
    const meeting = { lat: 1, lon: 2, name: 'Park', note: null, at: now };
    expect(goTo(mem({ status: 'arrived', sharing: false, pos: null }), ses({ meeting }), now)).toMatchObject({ ok: true, from: 'meeting' });
  });
});

describe('sending', () => {
  test('about every 8 s moving and 45 s stopped, at once when that changes', () => {
    const p = { lat: -34.92, lon: at(200)[0], moving: true }, l = { at: now, lat: -34.92, lon: 138.6, moving: true };
    expect(shouldSend(null, now, p)).toBe(true);
    expect(shouldSend(l, now + 6000, p)).toBe(false);
    expect(shouldSend(l, now + 8000, p)).toBe(true);
    expect(shouldSend({ ...l, moving: false }, now + 5000, p)).toBe(true);
    expect(shouldSend({ ...l, moving: false }, now + 30_000, { ...p, moving: false })).toBe(false);
    expect(shouldSend({ ...l, moving: false }, now + 45_000, { ...p, moving: false })).toBe(true);
  });
  test('the shared trail stops before home and is only recorded points', () => {
    const track = Array.from({ length: 100 }, (_, i) => at(i * 20)), home = [at(0)];
    const tr = shareTrail(track, (q) => nearPrivate(q, home));
    expect(tr.length).toBeLessThanOrEqual(41);
    expect(tr.every((p) => !nearPrivate(p, home))).toBe(true);
    expect(tr[tr.length - 1][0]).toBeCloseTo(track[99][0], 5);
  });
  test('arrived only when parked close by for a while', () => {
    const meeting = { lat: -34.92, lon: 138.6, name: null, note: null, at: now }, m = { moving: false, heading: null, at: now, lat: 0, lon: 0, slowSince: now - 50_000 };
    const p = { lat: -34.92, lon: at(60)[0], acc: 10 };
    expect(hasArrived(meeting, p, m, now)).toBe(true);
    expect(hasArrived(meeting, p, { ...m, moving: true }, now)).toBe(false);
    expect(hasArrived(meeting, p, { ...m, slowSince: now - 10_000 }, now)).toBe(false);
    expect(hasArrived(meeting, { ...p, lon: at(400)[0] }, m, now)).toBe(false);
    expect(hasArrived(meeting, { ...p, acc: 300 }, m, now)).toBe(false);
  });
  test('links and answers from outside are checked', () => {
    expect(cleanCode('abcd efgh-jklm NPQR')).toBe('ABCDEFGHJKLMNPQR');
    expect(cleanCode('short')).toBeNull();
    expect(readSessions('x', 0)).toEqual([]);
    const s = readSessions([{ id: 'a', kind: 'meet', ends_at: now, members: [{ id: 1, color: 'red;', marker: 'tank', status: 'in', sharing: true, pos: { lat: 'x' } }] }, { id: 'b', kind: 'track-everyone' }], 5000);
    expect(s).toHaveLength(1);
    expect(s[0].endsAt).toBe(now + 5000); // this phone's clock is 5 s ahead of the server's
    expect(s[0].members[0]).toMatchObject({ color: '#3A86FF', marker: 'dot', pos: null });
    expect(aboutMinutes(10_000)).toBeGreaterThan(15);
  });
});

describe('the personal marker', () => {
  const f = (t: number, m: number, p = {}) => ({ t: now + t * 1000, lat: -34.92, lon: at(m)[0], speed: null, heading: null, acc: 8, ...p });
  test('turns on the move, holds still when stopped', () => {
    let m = stepMotion(null, f(0, 0));
    expect(m).toMatchObject({ moving: false, heading: null });
    m = stepMotion(m, f(2, 30, { speed: 15, heading: 91 }));
    expect(m).toMatchObject({ moving: true, heading: 91 });
    m = stepMotion(m, f(4, 32, { speed: 0.2, heading: 300 })); // GPS direction spins when stopped
    expect(m.heading).toBe(91);
    m = stepMotion(m, f(14, 32, { speed: 0, heading: 10 }));
    expect(m).toMatchObject({ moving: false, heading: 91 });
    expect(stepMotion(m, f(15, 500, { speed: 20, heading: 200, acc: 150 })).heading).toBe(91); // a poor fix never turns it
    expect(stepMotion(m, f(1, 0, { speed: 20, heading: 5 }))).toBe(m); // nor does a late one
  });
  test('works out the direction itself when the phone gives none', () => {
    const m = stepMotion(stepMotion(null, f(0, 0)), f(3, 45));
    expect(m.moving).toBe(true);
    expect(m.heading).toBeGreaterThan(85); expect(m.heading).toBeLessThan(95);
  });
  /** a marker's picture files in the order the app has them */
  const names = (m: string): string[] => { const src: string = require('fs').readFileSync(require('path').join(__dirname, '../../data/markerArt.ts'), 'utf8'); return [...src.split('\n').find((l) => l.includes(`"${m}": [`))!.matchAll(/markers\/([^']+)'/g)].map((x) => x[1]); };
  test('the miniature faces the way you go on the screen, however the map is turned', () => {
    for (const bearing of [0, 37, 180, 300]) for (let h = 0; h < 360; h += 7) {
      const v = spriteOf('convertible', h, bearing);
      expect(v.n).toBeGreaterThanOrEqual(0); expect(v.n).toBeLessThan(16);
      expect(((v.n * 22.5 + v.turn - h) % 360 + 360) % 360).toBeCloseTo(0, 5); // picture + turn = the real direction
      const onScreen = ((v.n * 22.5 - (h - bearing)) % 360 + 540) % 360 - 180;
      expect(names('convertible')[v.n]).toBe(`convertible-${v.n}.png`);
      expect(Math.abs(onScreen)).toBeLessThanOrEqual(11.26); // and the slant drawn is the one seen
      const w = spriteOf('walkhat', h, bearing, 2);
      expect(w.turn).toBe(0); // people never lean over
      // the very picture shown, by its file name (walkhat-<direction>-<foot>): facing the way they go, on the right foot
      const [, k, foot] = /walkhat-(\d)-(\d)\.png/.exec(names('walkhat')[w.n])!.map(Number);
      expect(foot).toBe(2);
      expect(Math.abs(((k * 45 - (h - bearing)) % 360 + 540) % 360 - 180)).toBeLessThanOrEqual(22.51);
    }
    expect(spriteOf('car', null, 90).n).toBe(2); // no direction yet: the same friendly angle on any map
  });
  test('every marker has all its pictures', () => {
    const { ART } = require('../../data/markerArt');
    for (const m of MARKERS) if (m !== 'dot') expect(ART[m === '4wd' ? 'fourwd' : m]).toHaveLength(onFoot(m) ? 24 : 16);
    expect(MARKERS).toEqual(expect.arrayContaining(['convertible', 'walkhat', 'walk', 'walkumbrella', 'walkdog', 'dot']));
  });
  test('the trail is about as long on the screen at every zoom, never more than 450 m', () => {
    expect(trailMetres(17, -35)).toBeLessThan(trailMetres(15, -35));
    expect(trailMetres(8, -35)).toBe(450);
    expect(trailMetres(22, -35)).toBe(30);
  });
  test('the trail is only the recorded line, fades, and leaves gaps as gaps', () => {
    const tr = Array.from({ length: 60 }, (_, i) => at(i * 15)), out = fadingTrail(tr, 450, 6);
    expect(out).toHaveLength(6);
    expect(out.map((x) => x.o)).toEqual([...out.map((x) => x.o)].sort((a, b) => b - a));
    expect(out[0].line[0]).toEqual(tr[59]);
    const len = out.reduce((n, x) => n + x.line.slice(1).reduce((k, p, i) => k + haversine(x.line[i], p), 0), 0);
    expect(len).toBeCloseTo(450, -1);
    const gap = fadingTrail([at(0), at(50), at(3000), at(3040)]);
    expect(Math.min(...gap.flatMap((x) => x.line.map((p) => p[0])))).toBeGreaterThanOrEqual(at(3000)[0] - 1e-9);
    expect(fadingTrail([at(0)])).toEqual([]);
    expect(fadingTrail([at(0), at(1)])).toEqual([]);
  });
  test('accuracy in real metres; unknown settings fall back', () => {
    const r = accuracyRing([138.6, -34.92], 50)!;
    expect(haversine([138.6, -34.92], r[7])).toBeGreaterThan(48); expect(haversine([138.6, -34.92], r[7])).toBeLessThan(52);
    expect(accuracyRing([138.6, -34.92], 5)).toBeNull();
    expect(readLook({ drive: 'spaceship', trail: false })).toEqual({ ...DEFAULT_LOOK, trail: false });
    expect(readLook(null)).toEqual(DEFAULT_LOOK);
  });
});

describe('driving or on foot', () => {
  /** speeds in m/s, a fix every `every` seconds, heading east */
  const go = (speeds: number[], from: TravelState | null = null, every = 5, acc = 8) => {
    let st = from, x = from ? from.lon : 138.6, t = from ? from.at : now;
    const seen = new Set<string>();
    for (const v of speeds) { t += every * 1000; x += (v * every) / 91_300; st = stepTravel(st, { t, lat: -34.92, lon: x, speed: v, heading: 90, acc }, 'drive'); seen.add(st.as); }
    return { st: st!, seen };
  };
  const n = (k: number, v: number) => Array(k).fill(v) as number[];
  test('park, walk to the others, walk back and drive off', () => {
    const park = go([...n(20, 14), ...n(14, 0)]);
    expect([...park.seen]).toEqual(['drive']); // standing still isn't walking
    const walk = go(n(30, 1.4), park.st);
    expect([...walk.seen]).toEqual(['drive', 'unsure', 'walk']);
    expect(go(n(60, 0), walk.st).st.as).toBe('walk'); // waiting on foot
    expect(go([6, 7, 9, 12], walk.st).st.as).toBe('drive');
  });
  test('a queue of cars, a slow car park, poor GPS and one wild fix never make a walker', () => {
    const queue = Array.from({ length: 30 }, () => [2, 2.2, 1.5, 0, 0, 0, 3.5, 2]).flat();
    expect(go(queue).seen.has('walk')).toBe(false);
    expect(go([...n(10, 14), ...n(80, 1.4)], null, 5, 80).seen.has('walk')).toBe(false);
    const w = go([...n(20, 14), ...n(14, 0), ...n(30, 1.4)]).st;
    expect(go([1.4, 9, 1.4, 1.4], w).st.as).toBe('walk');
    expect(travelMarker(DEFAULT_LOOK, 'unsure')).toBe('dot');
  });
});

describe('meeting places', () => {
  test('near home, beside a fast road or nowhere near a road is said; unknown roads are not guessed at', () => {
    const p: [number, number] = [138.6, -34.9];
    expect(spotWarnings(p, true, null)).toEqual(['home']);
    expect(spotWarnings(p, false, null)).toEqual([]);
    expect(spotWarnings(p, false, [])).toEqual(['no-road']);
    expect(spotWarnings(p, false, [{ h: 'motorway_link', m: 12 }, { h: 'residential', m: 60 }])).toEqual(['motorway']);
    expect(spotWarnings(p, false, [{ h: 'motorway', m: 30 }, { h: 'residential', m: 8 }])).toEqual([]);
  });
  test('the walker gets the way on foot, the driver the way by road', () => {
    const me = (host: boolean, marker: any) => ({ me: true, host, marker }) as any;
    expect(iWalk({ pickup: 'host_rides', host: true, members: [me(true, 'car')] } as any)).toBe(true);
    expect(iWalk({ pickup: 'host_rides', host: false, members: [me(false, 'car')] } as any)).toBe(false);
    // parked and walking near home: nothing has been sent, so the marker is still a car
    expect(iWalk({ pickup: null, host: true, members: [me(true, 'car')] } as any, true)).toBe(true);
    const s = (p: any) => arriveWithin(ses({ kind: 'meet', members: [mem({ me: true })], ...p }));
    expect([s({}), s({ agreed: true }), s({ agreed: true, pickup: 'host_drives' }), s({ agreed: true, pickup: 'host_rides' }), s({ pickup: 'host_drives' })]).toEqual([null, 40, 40, null, null]);
    expect(iWalk({ pickup: null, host: true, members: [me(true, 'walkdog')] } as any)).toBe(true);
    expect(googleMapsUrl([138.6, -34.9], { walk: true })).toContain('travelmode=walking');
    expect(googleMapsUrl([138.6, -34.9])).toContain('travelmode=driving');
    expect(inviteText('meet', 'u', 0, 'Test Beach', 'host_rides')).toContain('Can you pick me up at Test Beach?');
  });
});
