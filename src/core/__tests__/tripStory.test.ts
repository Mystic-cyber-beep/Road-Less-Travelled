import { LonLat, haversine } from '../geo';
import {
  Item, SITTING, START, StoryLeg, StoryStop, TrackPoint, advance, buildTimeline, byPart, centreFor, chapterFrom, countedOnce, ended, findStops, firstSpeed, watchMs, parkedAfter, flightArc, followZoom, frameAt, goTo, goodPoints, howWords, inOrder,
  playedOf, resume, seek, splitAtDateLine, stretchAt, totals, travelOf, viewOf,
} from '../tripStory';
import { clockAt, dayAt, dayLabel, isZone, toUtc, zoneLabel } from '../tripTime';

const T0 = Date.UTC(2027, 5, 4, 0, 0); // 9:30 am in Adelaide
const ADL = 'Australia/Adelaide', DPS = 'Asia/Makassar';
/** due north from `a` at v m/s, a fix every `every` seconds */
const drive = (a: LonLat, t: number, secs: number, v = 15, seg = 0, every = 5): TrackPoint[] =>
  Array.from({ length: Math.floor(secs / every) + 1 }, (_, i) => ({ seg, t: t + i * every * 1000, lon: a[0], lat: a[1] + (i * every * v) / 111_195, acc: 8 }));
const park = (p: TrackPoint, secs: number, every = 5): TrackPoint[] =>
  Array.from({ length: Math.floor(secs / every) }, (_, i) => ({ seg: p.seg, t: p.t + (i + 1) * every * 1000, lon: p.lon + ((i % 3) - 1) * 0.00005, lat: p.lat + ((i % 2) - 0.5) * 0.00006, acc: 12 }));
const last = <X>(x: X[]) => x[x.length - 1];
const len = (p: TrackPoint[]) => p.reduce((s, x, i) => (i ? s + haversine([p[i - 1].lon, p[i - 1].lat], [x.lon, x.lat]) : 0), 0);
const leg = (id: string, points: TrackPoint[], more: Partial<StoryLeg> = {}): StoryLeg => ({
  id, ord: 0, source: 'recorded', status: 'completed', mode: 'car', role: 'driver', title: id, start: points[0]?.t ?? null, end: last(points)?.t ?? null, startTz: ADL, endTz: ADL,
  points, meters: len(points), movingMs: points.length ? last(points).t - points[0].t : 0, journeyId: id, ...more });
const stop = (id: string, start: number | null, end: number | null, more: Partial<StoryStop> = {}): StoryStop => ({ id, ord: 0, start, end, tz: ADL, lonlat: null, name: id, source: 'manual', media: [], ...more });
const kinds = (x: { items: Item[] }) => x.items.map((i) => (i.kind === 'gap' ? `gap:${i.why}` : i.kind));

describe('fixes worth drawing', () => {
  it('drops poor, repeated and wildly jumping fixes, and keeps the rest as they are', () => {
    const p = drive([138.6, -34.9], T0, 60);
    const bad = [...p, { ...p[3] }, { ...p[4], t: p[4].t + 1000, acc: 400 }, { seg: 0, t: p[6].t + 1000, lon: 138.7, lat: -34.9, acc: 10 }, { seg: 0, t: NaN, lon: 1, lat: 1 }];
    expect(goodPoints(bad, 'car')).toEqual(p);
  });
});

describe('stops', () => {
  const a = drive([138.6, -34.9], T0, 300), b = park(last(a), 900), c = drive([138.6, last(a).lat], last(b).t + 5000, 300);
  it('finds a real 15-minute stop at the 10-minute setting, not at 20', () => {
    const s = findStops([...a, ...b, ...c], 10 * 60_000);
    expect(s).toHaveLength(1);
    expect((s[0].end - s[0].start) / 60_000).toBeGreaterThan(14.5);
    expect(haversine(s[0].lonlat, [last(a).lon, last(a).lat])).toBeLessThan(40);
    expect(findStops([...a, ...b, ...c], 20 * 60_000)).toEqual([]);
  });
  it('one stray fix does not break a stop in two', () => {
    const wild = b.map((x, i) => (i === 80 ? { ...x, lon: x.lon + 0.0015 } : x));
    expect(findStops([...a, ...wild, ...c], 10 * 60_000)).toHaveLength(1);
  });
  it('silence is not a stop: the phone said nothing for 40 minutes and woke in the same place', () => {
    const later = drive([138.6, last(a).lat], last(a).t + 40 * 60_000, 300);
    expect(findStops([...a, ...later], 10 * 60_000)).toEqual([]);
  });
  it('a slow queue that keeps creeping forward is not a stop', () => expect(findStops(drive([138.6, -34.9], T0, 1800, 0.6), 10 * 60_000)).toEqual([]));
});

describe('a day with only a short walk in it', () => {
  // laps of a back garden, 12 m across, at a stroll: 20 minutes, never more than 12 m from the door
  const laps = (mins: number, speed: number | null = 0.9): TrackPoint[] => Array.from({ length: mins * 12 }, (_, i) => {
    const a = (i * 5 * 0.9) / 6; return { seg: 0, t: T0 + i * 5000, lon: 138.6 + (6 * Math.cos(a)) / 91_300, lat: -34.9 + (6 * Math.sin(a)) / 111_195, acc: 6, speed };
  });
  it('laps of the garden are a walk, not one long stop', () => {
    const p = laps(20), tl = buildTimeline([leg('garden', p, { mode: 'walk' })], []);
    expect(findStops(p, 10 * 60_000)).toEqual([]);
    expect(kinds(tl)).toEqual(['move']);
    expect(tl.total).toBeGreaterThan(18 * 60_000); // not squeezed away as standing still
    expect(frameAt(tl, tl.total / 2)!.p).not.toBeNull();
  });
  it('sitting down afterwards is still a stop, and an unknown speed is never taken for walking', () => {
    const p = laps(5), sat = park(last(p), 900).map((x) => ({ ...x, speed: 0 }));
    expect(findStops([...p, ...sat], 10 * 60_000)).toHaveLength(1);
    expect(findStops(laps(20, null), 10 * 60_000)).toHaveLength(1);
  });
  it('a minute to the letterbox plays, slowly enough to see and close enough to follow', () => {
    const tl = buildTimeline([leg('box', drive([138.6, -34.9], T0, 60, 1.1), { mode: 'walk' })], []);
    expect(kinds(tl)).toEqual(['move']);
    expect(firstSpeed(tl)).toBe(2);
    // about as long as a song, whatever the drive: 20 minutes, an hour, three hours
    const far = (s: number) => buildTimeline([leg('far', drive([138.6, -34.9], T0, s, 27))], [], { open: true });
    expect([20 * 60, 3600, 3 * 3600].map((s) => firstSpeed(far(s)))).toEqual([10, 30, 50]);
    expect([20 * 60, 3600, 3 * 3600].map((s) => watchMs(far(s), firstSpeed(far(s))) <= SITTING)).toEqual([true, true, true]);
    expect(firstSpeed(far(12 * 3600))).toBe(50); // the fastest there is, so it takes longer
  });
});

describe('part of a recording was a bus, a train or a ferry', () => {
  // ten minutes on foot, twenty at speed, ten on foot, recorded as one drive
  const a = drive([138.6, -34.9], T0, 600, 1.2), b = drive([138.6, last(a).lat], last(a).t, 1200, 22).slice(1), c = drive([138.6, last(b).lat], last(b).t, 600, 1.2).slice(1);
  const whole = leg('w', [...a, ...b, ...c]), part = (start: number, end: number, mode: 'train' | 'bus' | 'ferry', id = mode) => ({ id, start, end, mode, role: 'passenger' as const });
  const marked = { ...whole, parts: [part(last(a).t, last(b).t, 'train')] };
  it('nothing marked, nothing changed: fast isn’t taken for a train', () => expect(byPart(whole)).toEqual([whole]));
  it('plays in three pieces that meet, and adds up to exactly what was measured', () => {
    const copy = JSON.stringify(marked), p = byPart(marked);
    expect(p.map((x) => [x.mode, x.role, x.points.length])).toEqual([['car', 'driver', a.length], ['train', 'passenger', b.length + 1], ['car', 'driver', c.length + 1]]);
    expect(p[0].end).toBe(p[1].start); expect(p[1].end).toBe(p[2].start);
    expect(p.reduce((s, x) => s + x.meters, 0)).toBeCloseTo(whole.meters, 3);
    expect(p[1].title).toBe('On a train');
    expect(JSON.stringify(marked)).toBe(copy);
    expect(buildTimeline([marked], []).items.filter((i) => i.kind === 'move').map((i) => i.leg.mode)).toEqual(['car', 'train', 'car']);
  });
  it('the train’s distance leaves driving and joins passenger', () => {
    const t0 = totals([whole]), t1 = totals([marked]);
    expect(t1.meters.driving).toBeLessThan(t0.meters.driving / 5);
    expect(t1.meters.driving + t1.meters.passenger).toBeCloseTo(t0.meters.driving, 3);
  });
  it('a later mark wins where two overlap, and a mark outside the recording does nothing', () => {
    expect(byPart({ ...whole, parts: [part(last(a).t, last(b).t, 'train'), part(last(a).t, last(b).t, 'bus')] }).map((x) => x.mode)).toEqual(['car', 'bus', 'car']);
    expect(byPart({ ...whole, parts: [part(T0 - 7200_000, T0 - 3600_000, 'ferry')] }).map((x) => x.mode)).toEqual(['car']);
  });
  it('a lost signal stays a gap on a ferry', () => {
    const far = drive([138.6, -34.5], last(a).t + 3000_000, 300), l = leg('f', [...a, ...far]);
    expect(kinds(buildTimeline([{ ...l, parts: [part(T0, last(far).t, 'ferry')] }], []))).toEqual(['move', 'gap:lost', 'move']);
  });
  it('offers the stretch between the stops either side', () => {
    const stops = [stop('s', last(a).t - 60_000, last(a).t), stop('x', last(b).t, last(b).t + 60_000)];
    expect(stretchAt(whole, stops, last(a).t + 300_000)).toEqual([last(a).t, last(b).t]);
    expect(stretchAt(whole, [], last(a).t)).toEqual([whole.start, whole.end]);
  });
  it('says each in its own words', () => expect([howWords('bus', 'passenger'), howWords('train', 'passenger'), howWords('ferry', 'passenger'), howWords('car', 'passenger')]).toEqual(['On a bus', 'On a train', 'On a ferry', 'Car · As a passenger']));
});

describe('gaps', () => {
  const a = drive([138.6, -34.9], T0, 300), b = drive([138.6, -34.8], T0 + 1500_000, 300);
  const tl = buildTimeline([leg('a', [...a, ...b])], []);
  it('stay gaps: no point is ever played between the two ends, and the length is said', () => {
    expect(kinds(tl)).toEqual(['move', 'gap:lost', 'move']);
    const g = tl.items[1];
    expect(g.kind === 'gap' && Math.round(g.ms! / 60_000)).toBe(20);
    for (let k = 0; k < 400; k++) {
      const f = frameAt(tl, (tl.total * k) / 400)!;
      if (f.item.kind === 'gap') { expect(f.p).toBeNull(); expect(f.t).toBeNull(); } else expect(f.p![1] <= last(a).lat + 1e-6 || f.p![1] >= b[0].lat - 1e-6).toBe(true);
    }
  });
  it('a pause is a break, however short: never drawn or travelled across, and never a stop', () => {
    const c = drive([138.6, last(a).lat], last(a).t + 5000, 300, 15, 1);
    expect(kinds(buildTimeline([leg('a', [...a, ...c])], []))).toEqual(['move', 'gap:paused', 'move']);
    const p1 = park(last(a), 400), p2 = park({ ...last(p1), seg: 1, t: last(p1).t + 60_000 }, 400);
    expect(findStops([...a, ...p1, ...p2], 600_000)).toEqual([]);
    const t = totals([leg('a', [...a, ...c])]);
    expect([t.gapMs, t.pausedMs]).toEqual([0, 5000]);
  });
  it('two recordings that do not meet have a gap said between them', () => {
    expect(kinds(buildTimeline([leg('a', a), leg('b', b)], []))).toEqual(['move', 'gap:between', 'move']);
    const next = drive([138.6, last(a).lat], last(a).t + 3600_000, 300);
    expect(kinds(buildTimeline([leg('a', a), leg('b', next)], []))).toEqual(['move', 'move']);
  });
  it('are counted in the totals', () => expect(Math.round(totals([leg('a', [...a, ...b])]).gapMs / 60_000)).toBe(20));
});

describe('flights typed in by hand', () => {
  const NAN: LonLat = [177.44, -17.755], HNL: LonLat = [-157.92, 21.32], ADE: LonLat = [138.53, -34.945], DEN: LonLat = [115.167, -8.748];
  it('the curve starts and ends at the airports and crosses the date line the short way', () => {
    const arc = flightArc(NAN, HNL);
    expect(arc[0]).toEqual(NAN); expect(last(arc)).toEqual(HNL);
    const lines = splitAtDateLine(arc);
    expect(lines).toHaveLength(2);
    expect(Math.abs(last(lines[0])[0])).toBe(180); expect(lines[1][0][0]).toBe(-last(lines[0])[0]);
    for (const l of lines) for (let i = 1; i < l.length; i++) expect(Math.abs(l[i][0] - l[i - 1][0])).toBeLessThan(5);
    expect(arc.reduce((s, p, i) => (i ? s + haversine(arc[i - 1], p) : 0), 0) / haversine(NAN, HNL)).toBeCloseTo(1, 3);
    const v = viewOf(arc, { width: 400, height: 400 })!;
    expect(Math.abs(v.center[0])).toBeGreaterThan(165); expect(v.zoom).toBeGreaterThan(1.5);
  });
  it('the plane never jumps back across the world at the date line', () => {
    const tl = buildTimeline([leg('f', [], { source: 'manual', mode: 'flight', from: { name: 'Nadi', lonlat: NAN }, to: { name: 'Honolulu', lonlat: HNL }, start: T0, end: T0 + 6 * 3600_000, meters: 0, movingMs: 0 })], []);
    let prev = frameAt(tl, 0)!.p!;
    for (let k = 1; k <= 200; k++) { const p = frameAt(tl, (tl.total * k) / 200)!.p!; expect(haversine(prev, p)).toBeLessThan(60_000); expect(Math.abs(p[0])).toBeLessThanOrEqual(180); prev = p; }
  });
  it('never claims a position or a time in the air, and adds no kilometres', () => {
    const f = leg('f', [], { source: 'manual', mode: 'flight', from: { name: 'ADL', lonlat: ADE }, to: { name: 'DPS', lonlat: DEN }, start: T0, end: T0 + 5 * 3600_000, meters: 0, movingMs: 0 });
    const tl = buildTimeline([f], []);
    expect(kinds(tl)).toEqual(['flight']);
    expect(frameAt(tl, tl.total / 2)!.t).toBeNull();
    const s = totals([f]);
    expect(s.meters.flying).toBe(0); expect(s.ms.flying).toBe(5 * 3600_000); expect(s.ms.driving).toBe(0);
    expect(buildTimeline([{ ...f, status: 'planned' }], [])).toMatchObject({ items: [], planned: 1 });
  });
  it('without airports on the map it is a card, not an invented line', () =>
    expect(kinds(buildTimeline([leg('f', [], { source: 'manual', mode: 'flight', from: { name: 'Somewhere', lonlat: null }, to: null })], []))).toEqual(['gap:hand']));
});

describe('playing', () => {
  const a = drive([138.6, -34.9], T0, 600), b = park(last(a), 900), c = drive([138.6, last(a).lat], last(b).t + 5000, 600);
  const all = [...a, ...b, ...c], [s] = findStops(all, 600_000);
  const tl = buildTimeline([leg('a', all)], [stop('Lookout', s.start, s.end), stop('Lookout again', s.start, s.end)]);
  it.each([2, 10, 30] as const)('%ix real speed covers the distance it says, and halts at the stop', (speed) => {
    const p = advance(tl, START, 10_000, speed), f = frameAt(tl, p.pos)!;
    expect(haversine([138.6, -34.9], f.p!)).toBeCloseTo(15 * 10 * speed, -2);
    expect(f.t! - T0).toBeCloseTo(10_000 * speed, -2);
    const far = advance(tl, START, 3600_000, speed);
    expect(far.stop).toBe(0); expect(far.pos).toBe(tl.stops[0].at);
    expect(advance(tl, far, 60_000, speed)).toBe(far); // an open card holds everything
  });
  it('carries on from exactly the same point after a stop, and shows two stops at one place in turn', () => {
    const one = advance(tl, START, 1e9, 30), two = advance(tl, resume(one), 16, 30), on = resume(two);
    expect([one.stop, two.stop]).toEqual([0, 1]);
    expect(on.pos).toBe(one.pos);
    expect(haversine(frameAt(tl, advance(tl, on, 16, 2).pos)!.p!, s.lonlat)).toBeLessThan(60);
    expect(ended(tl, advance(tl, on, 1e9, 30))).toBe(true);
  });
  it('many small steps and one large one end in the same place', () => {
    let p = START; for (let i = 0; i < 300; i++) p = advance(tl, p, 33, 10);
    expect(p.pos).toBeCloseTo(advance(tl, START, 9900, 10).pos, 3);
  });
  it('scrubbing goes anywhere; a stop skipped over is offered again when you go back', () => {
    const past = seek(tl, tl.total * 0.9);
    expect(past.next).toBe(2);
    expect(advance(tl, seek(tl, 0), 1e9, 30).stop).toBe(0);
    expect(seek(tl, -5).pos).toBe(0); expect(seek(tl, 1e12).pos).toBe(tl.total);
  });
  it('time standing at a stop is not sat through', () => expect(tl.total).toBeLessThan(1250_000));
  it('draws only recorded points as travelled', () => {
    const it0 = tl.items[0]; if (it0.kind !== 'move') throw new Error();
    const f = frameAt(tl, it0.len / 2)!, l = playedOf(it0, it0.len / 2, f.p!);
    expect(l.slice(0, -1)).toEqual(a.slice(0, l.length - 1).map((x) => [x.lon, x.lat]));
  });
  it('looks closer at a walk than at a drive, and further out when playing faster', () => {
    const w = buildTimeline([leg('w', drive([138.6, -34.9], T0, 600, 1.3), { mode: 'walk' })], []).items[0];
    expect(followZoom(w, 10)).toBeGreaterThan(followZoom(tl.items[0], 10));
    expect(followZoom(tl.items[0], 2)).toBeGreaterThan(followZoom(tl.items[0], 30));
  });
});

describe('days and chapters', () => {
  it('a new day starts at midnight where you are, in the middle of a drive too', () => {
    const late = toUtc('2027-06-04', '23:55', ADL)!;
    const tl = buildTimeline([leg('a', drive([138.6, -34.9], late, 600))], [stop('Servo', late + 60_000, null)]);
    expect(tl.chapters.map((c) => c.label)).toEqual(['Day 1', 'Servo', 'Day 2']);
    const day2 = tl.chapters[2];
    expect(clockAt(frameAt(tl, day2.at)!.t!, ADL)).toBe('00:00');
    expect(chapterFrom(tl, START, 1)!.label).toBe('Servo');
    expect(chapterFrom(tl, goTo(tl, tl.chapters[1]), 1)!.label).toBe('Day 2');
    expect(chapterFrom(tl, seek(tl, tl.total), -1)!.label).toBe('Day 2');
    expect(goTo(tl, tl.chapters[1]).stop).toBe(0);
  });
  it('things without a time stay where they were put', () => {
    const x = inOrder([{ id: 'c', ord: 3, start: 30 }, { id: 'a', ord: 1, start: 10 }, { id: 'b', ord: 2, start: null }, { id: 'z', ord: 0, start: null }, { id: 'e', ord: 5, start: 5 }]);
    expect(x.map((e) => e.id).join('')).toBe('zeabc');
  });
});

describe('totals', () => {
  const a = drive([138.6, -34.9], T0, 600), b = drive([138.6, -34.8], T0 + 3600_000, 600, 10);
  it('keep driving apart from being a passenger; correcting a leg moves it across', () => {
    const drove = leg('a', a), rode = leg('b', b, { mode: 'bus', role: 'driver' });
    const t = totals([drove, rode]);
    expect(t.meters.driving).toBeCloseTo(9000, -2); expect(t.meters.passenger).toBeCloseTo(6000, -2);
    expect(totals([{ ...drove, role: 'passenger' }, rode]).meters.driving).toBe(0);
    expect(travelOf('taxi', 'driver')).toBe('passenger');
  });
  it('the same drive recorded twice is played and counted once', () => {
    const twice = [leg('phone', a), leg('auto', a.slice(5, 100), { role: 'passenger' })];
    expect(countedOnce(twice).repeated).toEqual(['auto']);
    const t = totals(twice);
    expect(t.meters.driving).toBeCloseTo(9000, -2); expect(t.meters.passenger).toBe(0);
    expect(buildTimeline(twice, []).items).toHaveLength(1);
  });
  it('a journey restored from a backup keeps its line and distance, without made-up times', () => {
    const r = leg('r', [], { source: 'restored', start: T0, end: T0 + 600_000, meters: 9000, movingMs: 600_000, lines: [[[138.6, -34.9], [138.6, -34.85]], [[138.6, -34.8], [138.6, -34.78]]] });
    const tl = buildTimeline([r], []);
    expect(kinds(tl)).toEqual(['move', 'gap:lost', 'move']);
    expect(frameAt(tl, 1000)!.t).toBeNull();
    expect(totals([r]).meters.driving).toBe(9000);
  });
});

describe('times and zones', () => {
  it('shows the clock of the place, whatever zone the phone is in', () => {
    expect(clockAt(T0, ADL)).toBe('09:30'); expect(clockAt(T0, DPS)).toBe('08:00'); expect(dayAt(Date.UTC(2027, 5, 4, 15, 0), ADL)).toBe('2027-06-05');
    expect(zoneLabel(DPS, T0)).toBe('Makassar time (UTC+8)'); expect(zoneLabel(ADL, T0)).toBe('Adelaide time (UTC+9:30)');
    expect(dayLabel('2027-06-04', 'en-AU')).toMatch(/Fri.*4 Jun/);
  });
  it('turns what was typed into UTC, daylight saving included, and refuses nonsense', () => {
    expect(toUtc('2027-06-04', '09:30', ADL)).toBe(T0);
    expect(toUtc('2027-01-04', '09:30', ADL)).toBe(Date.UTC(2027, 0, 3, 23, 0));
    for (const [d, c] of [['2027-02-30', '10:00'], ['2027-13-01', '10:00'], ['2027-06-04', '25:00'], ['soon', '10:00']]) expect(toUtc(d, c, ADL)).toBeNull();
    expect(isZone('Asia/Makassar')).toBe(true); expect(isZone('Bali')).toBe(false);
  });
});

test('the map is centred lower down so the traveller shows above the controls', () => {
  const y = (lat: number) => (1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2;
  for (const p of [[138.7, -34.98], [115.26, -8.5], [15.2, 60]] as LonLat[]) {
    const c = centreFor(p, 13, 100);
    expect(c[0]).toBe(p[0]);
    expect((y(c[1]) - y(p[1])) * 512 * 2 ** 13).toBeCloseTo(100, 3);
  }
  expect(centreFor([-179.9, 0], 3, 0, 100)[0]).toBeCloseTo(-179.9 - (100 / 4096) * 360 + 360, 6); // over the date line
  expect(centreFor([10, -20], 9, 0)[1]).toBeCloseTo(-20, 9);
});

describe('parked between two journeys', () => {
  const tz = 'Australia/Adelaide', H = 3600_000, end = Date.UTC(2027, 5, 4, 1), A: [number, number] = [138.6, -34.9], leg = { end, tz, at: A }, min = 10 * 60_000;
  it('is a stop from the end of one to the start of the next, and says whether the next began there', () => {
    expect(parkedAfter(leg, { start: end + 3 * H, at: [138.601, -34.9] }, min, [])).toEqual({ start: end, end: end + 3 * H, lonlat: A, parked: 'here' });
    expect(parkedAfter(leg, { start: end + 3 * H, at: [138.7, -34.9] }, min, [])!.parked).toBe('away');
    expect(parkedAfter(leg, { start: end + 3 * H, at: null }, min, [])!.parked).toBe('away');
  });
  it('is nothing for a short break, the next day, no next journey, or where the person has a stop already', () => {
    expect(parkedAfter(leg, { start: end + min - 1, at: A }, min, [])).toBeNull();
    expect(parkedAfter(leg, { start: end + 20 * H, at: A }, min, [])).toBeNull();
    expect(parkedAfter(leg, null, min, [])).toBeNull();
    expect(parkedAfter(leg, { start: end + 3 * H, at: A }, min, [{ start: end - H, end: end }])).toBeNull();
    expect(parkedAfter(leg, { start: end + 3 * H, at: A }, min, [{ start: end + H, end: null }])).toBeNull();
    expect(parkedAfter(leg, { start: end + 3 * H, at: A }, min, [{ start: end - 2 * H, end: end - H }])).not.toBeNull();
  });
});
