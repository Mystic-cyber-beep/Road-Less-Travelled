import { driveWords, firstLine, mixed, nameSize, needsBoat, waterBetween } from '../closer';
import { LonLat, haversine } from '../geo';
import { LOOP, around, loopStops, newStreets, shareWords, streetLoops, walkedPieces } from '../newStreet';
import { KEEP_OUT, NO_FOOT, RoadNetwork, Way, compactWay, roadCare } from '../roads';
import { m, way } from './helpers';

/** A made-up suburb: streets every 150 m, 1.8 km across. Names and shape are invented. */
const S = 150, N = 6, node = (i: number, j: number) => (i + 50) * 1000 + j + 50;
function suburb(over: (name: string) => Partial<Way> = () => ({})): Way[] {
  const out: Way[] = []; let id = 1;
  const idx = Array.from({ length: N * 2 + 1 }, (_, i) => i - N);
  for (const k of idx) {
    out.push(way(id++, idx.map((i) => [i * S, k * S]), { nm: `East ${k}`, cr: 0, nodes: idx.map((i) => node(i, k)), ...over(`East ${k}`) } as any));
    out.push(way(id++, idx.map((j) => [k * S, j * S]), { nm: `North ${k}`, cr: 0, nodes: idx.map((j) => node(k, j)), ...over(`North ${k}`) } as any));
  }
  return out.map((w, i) => { const o = over(w.nm!); return { ...w, cr: 'cr' in o ? o.cr : 0, ...(o.ow ? { ow: o.ow } : {}), id: i + 1 }; });
}
const ends = (l: LonLat[]) => haversine(l[0], l[l.length - 1]);

describe('who a road is for', () => {
  const r = (t: Record<string, string>) => roadCare({ highway: 'residential', ...t });
  test('an ordinary street is for everybody', () => { expect(r({})).toBe(0); expect(r({ access: 'yes', maxspeed: '50' })).toBe(0); });
  test.each([{ access: 'private' }, { access: 'destination' }, { access: 'residents' }, { motor_vehicle: 'no' }, { 'access:conditional': 'no @ night' }, { ownership: 'private' }, { hazard: 'landslide' }, { ford: 'yes' }, { smoothness: 'impassable' }, { highway: 'track' }, { highway: 'service', name: 'Back Lane' }])('%j is left out for everyone', (t) => {
    expect(r(t as any) & KEEP_OUT).toBeTruthy();
  });
  test.each([{ foot: 'no' }, { foot: 'private' }, { foot: 'use_sidepath' }, { 'foot:conditional': 'no @ night' }, { motorroad: 'yes' }, { highway: 'motorway' }, { highway: 'trunk', sidewalk: 'both' }, { highway: 'primary' }, { highway: 'secondary', maxspeed: '60' }, { highway: 'tertiary' }, { highway: 'tertiary', maxspeed: '80' }, { highway: 'unclassified', maxspeed: '100' }, { highway: 'unclassified' }, { maxspeed: '80' }, { tunnel: 'yes' }, { maxspeed: '45 mph' }])('%j is not for walkers', (t) => {
    expect(r(t as any) & NO_FOOT).toBeTruthy();
  });
  test('a busy road with a footpath is fine on foot', () => { expect(r({ highway: 'primary', sidewalk: 'both', maxspeed: '60' })).toBe(0); expect(r({ highway: 'tertiary', maxspeed: '50' })).toBe(0); });
  test('it is saved with the road', () => {
    expect(compactWay({ id: 1, nodes: [1, 2], geometry: [m(0, 0), m(50, 0)], tags: { highway: 'residential', foot: 'no' } })?.cr).toBe(NO_FOOT);
  });
});

describe('the nearest new streets', () => {
  const net = new RoadNetwork(suburb()), here = m(20, 30);
  test('nearest first, leaving out the ones already on the map', () => {
    expect(newStreets(net, here, new Set(), 'walk', true, 2).map((s) => s.name)).toEqual(['North 0', 'East 0']);
    const done = new Set(net.pieces.filter((p) => p.name === 'North 0' || p.name === 'East 0').map((p) => p.id));
    const next = newStreets(net, here, done, 'walk');
    expect(next[0].name).toBe('East 1'); expect(next[0].away).toBeGreaterThan(110); expect(next[0].away).toBeLessThan(130);
  });
  test('roads saved before anyone looked at who they are for are never suggested', async () => {
    const old = new RoadNetwork(suburb(() => ({ cr: undefined })));
    expect(newStreets(old, here, new Set(), 'walk')).toEqual([]);
    expect(await streetLoops(old, here, new Set(), 'walk')).toEqual([]);
  });
  test('a street walked along is theirs; one merely crossed is not', () => {
    const w = walkedPieces(net, [[m(-300, 4), m(-150, -5), m(0, 6), m(300, 3)]]), names = new Set(net.pieces.filter((p) => w.has(p.id)).map((p) => p.name));
    expect([...names]).toEqual(['East 0']);
    expect(walkedPieces(net, [[m(-900, 0), m(900, 0)]]).size).toBe(0); // a gap in a recording
  });
});

describe('a loop from here', () => {
  const here = m(20, 30);
  for (const mode of ['walk', 'drive'] as const) test(`${mode}: ends where it began, a sensible length, mostly new`, async () => {
    const big = mode === 'drive' ? new RoadNetwork(suburb().map((w) => ({ ...w, c: w.c.map(([x, y]) => [138.6 + (x - 138.6) * 2.5, -34.92 + (y + 34.92) * 2.5] as LonLat) }))) : new RoadNetwork(suburb());
    const loops = await streetLoops(big, here, new Set(), mode);
    expect(loops.length).toBeGreaterThan(1);
    for (const l of loops) {
      expect(ends(l.line)).toBeLessThan(1);
      expect(l.meters).toBeGreaterThanOrEqual(LOOP[mode].min); expect(l.meters).toBeLessThanOrEqual(LOOP[mode].max);
      expect(l.newM).toBeGreaterThan(l.meters * 0.7);
      for (let i = 1; i < l.line.length; i++) expect(haversine(l.line[i - 1], l.line[i])).toBeLessThan(400); // along roads, no jumps
      const s = loopStops(l.line);
      for (const p of [...s.via, s.to]) expect(haversine(p, here)).toBeGreaterThan(100); // the start is never handed over
    }
  });
  test('never along a private road or one not for walkers', async () => {
    const shut = new RoadNetwork(suburb((n) => (/^North [1-6]$/.test(n) ? { cr: KEEP_OUT } : /^East -/.test(n) ? { cr: NO_FOOT } : {})));
    const loops = await streetLoops(shut, here, new Set(), 'walk');
    expect(loops.length).toBeGreaterThan(0);
    for (const l of loops) for (const n of l.names) { expect(n).not.toMatch(/^North [1-6]$/); expect(n).not.toMatch(/^East -/); }
  });
  test('goes round one-way streets the right way by car', async () => {
    const ways = suburb((n) => (n.startsWith('North') ? { ow: 1 } : {})).map((w) => ({ ...w, c: w.c.map(([x, y]) => [138.6 + (x - 138.6) * 2.5, -34.92 + (y + 34.92) * 2.5] as LonLat) }));
    for (const l of await streetLoops(new RoadNetwork(ways), here, new Set(), 'drive')) for (let i = 1; i < l.line.length; i++) {
      const dx = Math.abs(l.line[i][0] - l.line[i - 1][0]), dy = l.line[i][1] - l.line[i - 1][1];
      if (dx < 1e-9) expect(dy).toBeGreaterThan(0);
    }
  });
  test('an honest none: a dead end, nowhere near a street, or nothing new', async () => {
    const lane = new RoadNetwork([{ ...way(1, [[0, 0], [900, 0], [1800, 0]], { nm: 'Long Lane' }), cr: 0 }]);
    expect(await streetLoops(lane, m(5, 5), new Set(), 'walk')).toEqual([]);
    const net = new RoadNetwork(suburb());
    expect(await streetLoops(net, m(5000, 5000), new Set(), 'walk')).toEqual([]);
    expect(await streetLoops(net, here, new Set(net.pieces.map((p) => p.id)), 'walk')).toEqual([]);
  });
});

test('the share around here starts low, kindly, and private roads are not held against anyone', () => {
  const net = new RoadNetwork(suburb((n) => (n === 'East 1' ? { cr: KEEP_OUT } : {})));
  const none = around(net, m(0, 0), new Set(), 1000), all = around(net, m(0, 0), new Set(net.pieces.filter((p) => p.name !== 'East 1').map((p) => p.id)), 1000);
  expect(shareWords(none)).toMatchObject({ share: 0, title: 'A fresh start' });
  expect(shareWords(all).title).toBe('All of it');
  expect(shareWords({ totalM: 100_000, doneM: 400 }).title).toBe('Your first streets');
  expect(shareWords({ totalM: 100_000, doneM: 3000 }).title).toBe('About 3%');
  for (const d of [0, 1, 5, 20, 60, 95, 100]) { const w = shareWords({ totalM: 100, doneM: d }); expect(`${w.title} ${w.text}`).not.toMatch(/only|just|still haven|poor|low/i); }
});

describe('closer: the words', () => {
  test('a time is said as about, and rounded up', () => {
    expect([3, 11, 15, 44, 58, 75, 121].map(driveWords)).toEqual(['About 5 minutes’ drive', 'About 15 minutes’ drive', 'About 15 minutes’ drive', 'About 45 minutes’ drive', 'About 1 hour’s drive', 'About 1 hour 15 minutes’ drive', 'About 2 hours 5 minutes’ drive']);
  });
  test('one line', () => {
    expect(firstLine('A long timber jetty over a wide beach. Second sentence.')).toBe('A long timber jetty over a wide beach.');
    expect(firstLine(`Bush hills near the cape hiding the remains of an old mine: ${'an open cut, '.repeat(20)}`)).toBe('Bush hills near the cape hiding the remains of an old mine.');
  });
  test('every word of a long name fits', () => { for (const s of ['Onkaparinga River National Park', 'Henley Beach', 'Penglipuran']) { const w = Math.max(...s.split(' ').map((x) => x.length)); expect(nameSize(s, 320) * 0.6 * w).toBeLessThanOrEqual(330); } });
  test('the sea is not a road', () => {
    expect(waterBetween([138.1, -35.6], [137.94, -35.72])).toBe(true); // Cape Jervis and Penneshaw
    expect(waterBetween([137.94, -35.72], [137.6, -35.65])).toBe(false); // both on the island
    expect(waterBetween([115.26, -8.69], [115.5, -8.73])).toBe(true); // Sanur and Nusa Penida
    expect(needsBoat('Reached by ferry from town')).toBe(true); expect(needsBoat('Old boat caves in the cliffs')).toBe(false);
  });
  test('nearest first, with a change now and then', () => {
    expect(mixed([{ min: 10, kind: 'beach' }, { min: 11, kind: 'beach' }, { min: 14, kind: 'garden' }, { min: 40, kind: 'garden' }]).map((x) => x.min)).toEqual([10, 14, 11, 40]);
  });
});
