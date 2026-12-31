import { FIRST_WORDS, Moment, PastTrip, Said, firstText, momentNow, momentOf, shareWords, usualStart } from '../firsts';
import { areaWords, growCircle } from '../circle';
import { along, footprints, isLap, softArea, steady, walkedAnyway } from '../smallWalks';
import { LonLat, haversine } from '../geo';
import { countCalls, gauss, m, rng } from './helpers';

const DAY = 86_400_000, T = 1_780_000_000_000;
const r = rng(3), n = (s: number) => gauss(r) * s;
/** a line through metric corners, a fix each 4 m, with some wobble */
const path = (...c: [number, number][]): LonLat[] => c.slice(1).flatMap(([x, y], i) => { const [a, b] = c[i], k = Math.ceil(Math.hypot(x - a, y - b) / 4); return Array.from({ length: k }, (_, j) => m(a + ((x - a) * j) / k + n(1.5), b + ((y - b) * j) / k + n(1.5))); });
const garden = (x = 0): LonLat[] => Array.from({ length: 80 }, (_, i) => m(x + 5 * Math.cos(i / 3) + n(4), 5 * Math.sin(i / 3) + n(4)));
let id = 0;
const walk = (day: number, line: LonLat[], o: Partial<PastTrip> = {}): PastTrip => ({ id: `t${id++}`, walk: true, start: T + day * DAY, end: T + day * DAY + 300_000, meters: 200, steps: 300, line, ...o });
const drive = (day: number, km: number, o: Partial<PastTrip> = {}): PastTrip => ({ ...walk(day, [m(0, 0), m(km * 500, 0), m(km * 1000, 0)]), walk: false, steps: null, meters: km * 1000, ...o });
const kinds = (ts: PastTrip[]) => ts.map((t) => momentOf(t, ts)?.kind ?? null);

describe('drawn honestly', () => {
  test('laps of a garden are an area; a walk down the street is a line', () => {
    const a = softArea(garden())!;
    expect(haversine(a.center, m(0, 0))).toBeLessThan(5);
    expect(a.radius).toBeGreaterThanOrEqual(14); expect(a.radius).toBeLessThan(26);
    expect(softArea(path([0, 0], [120, 0], [0, 0]))).toBeNull();
    expect(softArea([])).toBeNull();
  });
  test('a lap encloses ground; there-and-back and a garden don’t', () => {
    expect(isLap(path([0, 0], [100, 0], [100, 60], [0, 60], [0, 0]))).toBe(true);
    expect(isLap(path([0, 0], [200, 0], [200, 45], [0, 45], [0, 0]))).toBe(true);
    expect(isLap(path([0, 0], [200, 0], [0, 6]))).toBe(false);
    expect(isLap(path([0, 0], [100, 0], [100, 60]))).toBe(false);
    expect(isLap(garden())).toBe(false);
  });
  test('the walker follows the walk without the wobble, and leaves a few footprints', () => {
    const pts = path([0, 0], [100, 0]).map((p, i) => ({ p, t: T + i * 3000 })), s = steady(pts);
    expect(along(s, 0)!.p).toEqual(s[0].p);
    expect(haversine(along(s, 0.5)!.p, m(50, 0))).toBeLessThan(5);
    expect(along([], 0.5)).toBeNull();
    expect(along([{ p: m(0, 0), t: null }, { p: m(10, 0), t: null }], 0.5)!.p[0]).toBeCloseTo(m(5, 0)[0], 8);
    const f = footprints(s.slice(0, 13).map((x) => x.p), m(50, 0), 2, 8);
    expect(f).toHaveLength(8);
    expect(f[0].left).not.toBe(f[1].left);
    expect(footprints([m(0, 0)], m(0, 0), 2, 8)).toEqual([]);
  });
  test('what counts as a walk after all needs both the ground and the steps', () => {
    expect(walkedAnyway({ reach: 110, meters: 300, steps: 430 })).toBe(true);
    expect(walkedAnyway({ reach: 110, meters: 300, steps: null })).toBe(false);
    expect(walkedAnyway({ reach: 110, meters: 300, steps: 20 })).toBe(false); // drift
    expect(walkedAnyway({ reach: 30, meters: 40, steps: 500 })).toBe(false); // round the kitchen
  });
});

describe('first times', () => {
  test('from the garden to the gate, the lap and the car, each said once', () => {
    const ts = [walk(0, garden()), walk(1, garden()), walk(2, path([0, 0], [80, 0], [0, 0])), walk(3, path([0, 0], [85, 0], [0, 0])), walk(4, path([0, 0], [100, 0], [100, 60], [0, 60], [0, 0])),
      walk(5, path([0, 0], [300, 0], [0, 0])), drive(6, 3), drive(7, 3), drive(80, 3), drive(81, 9)];
    expect(kinds(ts)).toEqual(['first-walk', null, 'beyond', null, 'lap', 'further', 'first-drive', null, 'drive-again', 'furthest']);
  });
  test('a phone on a table is never a first walk, and a car park shuffle is never a first drive', () => {
    expect(kinds([walk(0, garden(), { steps: null, meters: 0 }), walk(1, garden(), { steps: 5, meters: 0 }), drive(2, 0.2), walk(3, garden(), { meters: 0 })])).toEqual([null, null, null, 'first-walk']);
  });
  test('a garden somewhere else isn’t “further”', () => {
    const ts = [walk(0, garden()), walk(1, path([9000, 0], [9080, 0], [9000, 0]))];
    expect(kinds(ts)[1]).toBeNull();
  });
  test('a new street is only said when the phone’s own map knows it', () => {
    const ts = [walk(0, path([0, 0], [300, 0], [0, 0])), walk(1, path([0, 0], [0, 200], [0, 0]), { street: 'Palm Street' })];
    expect(momentOf(ts[1], ts)).toMatchObject({ kind: 'street', street: 'Palm Street' });
    expect(firstText(momentOf(ts[1], ts)!)).toBe('Your first walk along Palm Street.');
    expect(shareWords('street')).not.toMatch(/Palm/);
  });
  test('years of old journeys never pour out as news, one card at a time, and a kind stays quiet for a fortnight', () => {
    const ts = [walk(0, garden()), walk(1, path([0, 0], [80, 0], [0, 0])), walk(2, path([0, 0], [180, 0], [0, 0])), walk(3, path([0, 0], [400, 0], [0, 0]))];
    const said: Said[] = [];
    const say = (day: number): Moment | null => { const mo = momentNow(ts.filter((t) => t.start <= T + day * DAY), said, T + day * DAY + 600_000); if (mo && !said.some((s) => s.id === mo.id)) said.push({ kind: mo.kind, id: mo.id, shownAt: T + day * DAY }); return mo; };
    expect(say(0)?.kind).toBe('first-walk');
    expect(say(1)?.kind).toBe('beyond');
    expect(say(2)?.kind).toBe('further');
    expect(say(3)).toBeNull(); // further again, a day later: quiet
    expect(momentNow(ts, [], T + 400 * DAY)).toBeNull();
    expect(momentNow(ts.slice(0, 1), [{ ...said[0], closed: true }], T + 900_000)).toBeNull();
  });
  test('the usual start is where most trips set off, and needs more than one', () => {
    expect(usualStart([walk(0, garden())])).toBeNull();
    expect(haversine(usualStart([walk(0, garden()), walk(1, garden()), walk(2, garden(900))])!, m(0, 0))).toBeLessThan(30);
  });
  test('the words: no “home”, no pressure, no numbers, no health claims, nobody else', () => {
    for (const w of Object.values(FIRST_WORDS)) for (const s of Object.values(w)) {
      expect(s).not.toMatch(/\bhome|haven.t|streak|missed|finally|at last|only|just|again|health|better|well done|proud|goal|keep it up|day|\d|!/i);
    }
    for (const w of Object.values(FIRST_WORDS)) expect(w.share).not.toMatch(/where|usual|start|set off/i); // nothing that says where from
  });
});

describe('your circle', () => {
  test('starts as small as a garden and only grows', () => {
    const c = growCircle([walk(0, garden()), walk(1, garden()), walk(8, path([0, 0], [100, 0])), walk(30, garden()), walk(31, path([0, 0], [100, 0], [100, 300]))], 'walk');
    expect(c.by).toBe('week');
    expect(c.stages).toHaveLength(3); // the week of only the garden again isn't listed as empty
    expect(c.stages[0].area).toBeGreaterThan(400); expect(c.stages[0].area).toBeLessThan(2000);
    expect(c.stages.every((s, i) => !i || s.area > c.stages[i - 1].area)).toBe(true);
    expect(c.patches[0].area).toBeTruthy(); expect(c.patches[2].line).toBeTruthy();
    // a straight street: its length by the reach either side
    const s = growCircle([walk(0, path([0, 0], [1000, 0]))], 'walk').stages[0].area;
    expect(s / (1000 * 24)).toBeGreaterThan(0.85); expect(s / (1000 * 24)).toBeLessThan(1.35); // the wobble widens it a little
  });
  test('months once there is more history, drives only when asked for, and nothing from nothing', () => {
    const ts = [walk(0, garden()), drive(40, 5), walk(120, path([0, 0], [0, 200]))];
    expect(growCircle(ts, 'walk')).toMatchObject({ by: 'month', stages: [{}, {}] });
    expect(growCircle(ts, 'all').stages).toHaveLength(3);
    expect(growCircle([], 'all').stages).toEqual([]);
  });
  test('the size is in things people know', () => {
    expect(areaWords(300)).toBe('about one tennis court');
    expect(areaWords(1600)).toBe('about 6 tennis courts');
    expect(areaWords(7300)).toBe('about one football pitch');
    expect(areaWords(71_000)).toBe('about 10 football pitches');
    expect(areaWords(2_340_000)).toBe('about 2.3 square kilometres');
    expect(areaWords(2_600_000, true)).toBe('about 1.0 square miles');
  });
  test('ten years of drives are quick', () => {
    const many = Array.from({ length: 1500 }, (_, i) => drive(i * 2, 20 + (i % 30)));
    // counted, not timed, so a busy computer makes no difference: how often it looks at a square of ground
    const looks = (n: number) => countCalls(Set.prototype, 'has', () => growCircle(many.slice(0, n), 'all')).calls;
    const few = looks(150), all = looks(1500);
    // about 870,000 now, growing in step with the drives; 7.8 million if it forgot where it had been
    expect(all).toBeLessThan(2_000_000);
    expect(all / few).toBeLessThan(15);
  });
});
