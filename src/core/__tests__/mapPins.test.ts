import { Place } from '../places';
import { haversine } from '../geo';
import { mergeSamePlaces, samePlace } from '../canonical';
import { MapView, PACE, gatherer } from '../mapPins';

const view = (x: number, zoom = 14): MapView => ({ bounds: [138 + x, -35, 138.03 + x, -34.95], zoom });
let slow = 0;
beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(1_000_000_000); slow = 0; });
afterEach(() => jest.useRealTimers());
/** what is gathered, and when; each takes the phone `slow` ms */
function set() { const runs: { x: number; at: number; waiting: number }[] = [], from = Date.now(); const g = gatherer((v, waiting) => { runs.push({ x: Math.round((v.bounds[0] - 138) * 1e4) / 1e4, at: Date.now() - from, waiting }); jest.setSystemTime(Date.now() + slow); }); return { runs, g }; }
/** following a car: the map comes to rest `hz` times a second */
const drive = (g: ReturnType<typeof set>['g'], secs: number, from = 0, hz = 60, zoom = 14) => { let x = from; for (let i = 0; i < secs * hz; i++) { x += 0.0002 / hz; g.settled(view(x, zoom), true); jest.advanceTimersByTime(1000 / hz); } return x; };

test('sixty rests handed over together: gathered once, afterwards, for the newest', () => {
  for (const following of [true, false]) {
    const { runs, g } = set(); let inside = 0;
    for (let i = 1; i <= 60; i++) { g.settled(view(i / 1000), following); inside += runs.length; }
    expect(inside).toBe(0); jest.advanceTimersByTime(60_000);
    expect(runs).toHaveLength(1); expect(runs[0]).toMatchObject({ x: 0.06, waiting: 60 });
  }
});
test('following: every few seconds at every height, never for every picture drawn', () => {
  for (const [zoom, most] of [[9, 5], [12, 16], [14, 16], [16, 16]]) { const { runs, g } = set(); drive(g, 60, 0, 60, zoom); expect(runs.length).toBeLessThanOrEqual(most); expect(runs.length).toBeGreaterThan(most / 5); }
});
test('a pause of ten seconds is followed by one gather, however slow, and never by a longer pause', () => {
  const { runs, g } = set(); slow = 300; let x = drive(g, 20); const before = runs.length;
  for (let round = 0; round < 6; round++) {
    jest.setSystemTime(Date.now() + 10_000); // nothing was heard; then all of it at once
    const n = runs.length; for (let i = 0; i < 600; i++) { x += 0.0000033; g.settled(view(x), true); }
    expect(runs.length).toBe(n); jest.advanceTimersByTime(750); expect(runs.length - n).toBeLessThanOrEqual(1);
  }
  expect(runs.length - before).toBeLessThanOrEqual(7);
});
test('on a very slow phone it is never more than a tenth of its time', () => {
  const { runs, g } = set(); slow = 2_000; const t0 = Date.now(); drive(g, 120); expect((runs.length * slow) / (Date.now() - t0)).toBeLessThan(0.12);
});
test('one very long freeze doesn’t stop the places for an hour afterwards', () => {
  for (const following of [true, false]) {
    const { runs, g } = set(); slow = 20 * 60_000; g.settled(view(0), following); jest.advanceTimersByTime(1); expect(runs).toHaveLength(1); slow = 0;
    g.settled(view(0.5), following); jest.advanceTimersByTime((following ? PACE.longest : PACE.hand) + PACE.quiet); expect(runs).toHaveLength(2); expect(runs[1].x).toBe(0.5);
  }
});
test('moved by hand on a slow phone: pins within a moment, not after a long rest', () => {
  for (const [ms, most] of [[20, 50], [500, 1000], [2000, 1500]]) {
    const { runs, g } = set(); slow = ms; g.settled(view(0), false); jest.advanceTimersByTime(1); slow = 0; const t0 = Date.now(); g.settled(view(1), false); jest.advanceTimersByTime(3000);
    expect(runs).toHaveLength(2); const waited = runs[1].at - runs[0].at - ms; expect(waited).toBeLessThanOrEqual(most + 1); expect(t0).toBeLessThan(Date.now());
  }
  // and right after a slow one while following, the first touch isn’t made to wait for its long rest
  const { runs, g } = set(); slow = 1000; const x = drive(g, 12); jest.advanceTimersByTime(3000); const n = runs.length; g.settled(view(x + 1), false); jest.advanceTimersByTime(PACE.hand + 1); expect(runs.length).toBe(n + 1);
});
test('places just downloaded are shown soon too, following or not', () => {
  for (const following of [true, false]) { const { runs, g } = set(); slow = 500; g.settled(view(0), following); jest.advanceTimersByTime(1); g.again(); jest.advanceTimersByTime(1100); expect(runs).toHaveLength(2); }
});
test('by hand without a break on a very slow phone, it still gets a rest between two, and ends with the newest', () => {
  const { runs, g } = set(); slow = 500; const t0 = Date.now(); for (let i = 0; i < 1200; i++) { g.settled(view(i / 100), false); jest.advanceTimersByTime(100); }
  expect((runs.length * slow) / (Date.now() - t0)).toBeLessThan(0.36); jest.advanceTimersByTime(PACE.hand); expect(runs[runs.length - 1].x).toBeCloseTo(11.99, 3);
});
test('the car stops: its pins are put right within about a second and a half', () => {
  const { runs, g } = set(); let x = 0;
  for (const secs of [7.3, 9.1, 12.2]) { x = drive(g, secs, x + 0.01); const stopped = Date.now(); jest.advanceTimersByTime(PACE.least + PACE.quiet); expect(Math.abs(runs[runs.length - 1].x - x)).toBeLessThan(0.0009); expect(Date.now() - stopped).toBeLessThan(2_300); }
  const n = runs.length; jest.advanceTimersByTime(600_000); expect(runs.length).toBe(n); expect(jest.getTimerCount()).toBe(0); // and then nothing at all
});
test('standing still while following gathers nothing again', () => {
  const { runs, g } = set(); drive(g, 5); jest.advanceTimersByTime(5000); const n = runs.length, v = view(runs[n - 1].x);
  for (let i = 0; i < 600; i++) { g.settled({ ...v }, true); jest.advanceTimersByTime(100); } expect(runs.length).toBeLessThanOrEqual(n + 1);
});
test('by hand it answers straight away, even in the middle of following', () => {
  const { runs, g } = set(); const x = drive(g, 5), n = runs.length;
  g.settled(view(x + 0.5), false); jest.advanceTimersByTime(1); expect(runs.length).toBe(n + 1); expect(runs[n].x).toBeCloseTo(x + 0.5, 3);
});
test('places that have arrived are shown, though the map hasn’t moved', () => {
  const { runs, g } = set(); g.settled(view(0), false); jest.advanceTimersByTime(1); g.again(); g.again(); jest.advanceTimersByTime(1); expect(runs).toHaveLength(2); g.stop(); g.again(); g.settled(view(1), false); jest.advanceTimersByTime(9999); expect(runs).toHaveLength(2);
});
test('the clock going back holds nothing up', () => {
  const { runs, g } = set(); let x = drive(g, 6); const n = runs.length; jest.setSystemTime(Date.now() - 3_600_000); x = drive(g, 6, x); expect(runs.length).toBeGreaterThan(n);
});

// ——— one gather
let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, pick = <X,>(a: X[]) => a[Math.floor(rnd() * a.length)];
const many = (n: number, size: number): Place[] => Array.from({ length: n }, (_, i) => ({
  id: rnd() < 0.03 ? `n${Math.floor(rnd() * i)}` : `n${i}`, kind: pick(['lookout', 'waterfall', 'beach', 'picnic', 'reserve', 'camp', 'heritage', 'garden', 'cafe'] as const),
  name: rnd() < 0.12 ? null : `${pick(['Stony', 'Quiet', 'Blue', 'The Red', 'Mt Long'])} ${pick(['Creek', 'Ridge', 'Hollow', 'Point'])}${rnd() < 0.8 ? ` ${Math.floor(rnd() * (n / 12))}` : ''} ${pick(['Lookout', 'Reserve', 'Beach', 'Jetty', 'Conservation Park', ''])}`.trim(),
  lonlat: [138 + rnd() * size, -35 + rnd() * size], source: 'osm', ...(rnd() < 0.08 ? { wikidata: `Q${Math.floor(rnd() * n / 20)}` } : {}), ...(rnd() < 0.03 ? { aliases: [`n${Math.floor(rnd() * n)}`] } : {}), ...(rnd() < 0.03 ? { feature: 'suburb' } : {}) } as Place));
test('comparing only places that share a name gives the very same groups as comparing every neighbour', () => {
  for (let k = 0; k < 6; k++) {
    const list = many(400, 0.12), up = list.map((_, i) => i), top = (i: number): number => (up[i] === i ? i : top(up[i])), join = (a: number, b: number) => { const x = top(a), y = top(b); up[Math.max(x, y)] = Math.min(x, y); }, sq = (v: number) => Math.floor(v / 0.025);
    const ids = (p: any) => [p.id, ...(p.aliases ?? [])];
    // the long way round: every two neighbours, and the same id anywhere
    const feature = new Map(list.filter((p) => p.feature).map((p) => [p.id, p.feature])), full = list.map((p) => ({ ...p, feature: p.feature ?? feature.get(p.id) }));
    full.forEach((p, i) => { for (let j = 0; j < i; j++) { const o = full[j]; if (ids(p).some((x) => ids(o).includes(x)) || (Math.abs(sq(o.lonlat[0]) - sq(p.lonlat[0])) < 2 && Math.abs(sq(o.lonlat[1]) - sq(p.lonlat[1])) < 2 && samePlace(o, p, haversine))) join(i, j); } });
    const groups = new Map<number, Set<string>>(); full.forEach((p, i) => { const t = top(i); if (!groups.has(t)) groups.set(t, new Set()); ids(p).forEach((x) => groups.get(t)!.add(x)); });
    const cards = mergeSamePlaces(list, haversine), key = (s: Iterable<string>) => [...s].sort().join();
    const lone = cards.filter((c) => !c.related?.length).map((c) => key(new Set(ids(c)))), wanted = new Set([...groups.values()].map(key));
    expect(lone.length).toBeGreaterThan(100); for (const c of lone) expect(wanted.has(c)).toBe(true);
  }
});
test('the work grows with how many places there are, not with how close together they stand', () => {
  let looks = 0; const list = many(4000, 0.1).map((p, i) => ({ ...p, name: `Sample ${i} Lookout`, id: `s${i}`, wikidata: undefined, aliases: undefined }));
  mergeSamePlaces(list.map((p) => new Proxy(p, { get: (o, k) => { looks++; return (o as any)[k]; } })) as Place[], haversine);
  expect(looks / list.length).toBeLessThan(60);
});
