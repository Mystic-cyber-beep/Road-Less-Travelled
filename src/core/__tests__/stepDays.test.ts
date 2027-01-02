import { StepBook, StepsHow, beginSteps, joinStepDays, midnight, readStepDays, stepAsks, stepKey, stepList, stepWords, stepsLine, walkSteps, withSteps } from '../stepDays';
import { TopFact, journeysTop, stepsToday, withToday } from '../journeysTop';

const H = 3600_000, DAY = 24 * H, reach = 9 * DAY;
// a test has its own copy of the environment: the phone's time zone is the real one's
const env = (require('vm') as typeof import('vm')).runInThisContext('process').env as Record<string, string | undefined>, home = env.TZ;
const zone = (tz: string) => { env.TZ = tz; expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(tz); };
afterEach(() => { if (home == null) delete env.TZ; else env.TZ = home; });
/** A phone that took a step each second it was carried, and remembers all of them: how many in a stretch. */
const counted = (walks: [number, number][]) => (a: number, b: number) => walks.reduce((n, [x, y]) => n + Math.max(0, Math.round((Math.min(b, y) - Math.max(a, x)) / 1000)), 0);
const read = (b: StepBook, now: number, phone: (a: number, b: number) => number | null, back = reach) => { const asks = stepAsks(b, now, back); return withSteps(b, asks, asks.map((a) => phone(a.from, a.to)), now); };
const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();

test('the day it is switched on is only partly known; the next ones are whole, once read after they ended', () => {
  zone('Australia/Adelaide');
  const on = at(2026, 12, 30, 14, 40), phone = counted([[at(2026, 12, 30, 9), at(2026, 12, 30, 9, 30)], [on + H, on + 2 * H], [at(2026, 12, 31, 10), at(2026, 12, 31, 11)]]);
  let b = beginSteps(null, 'm', on);
  b = read(b, on + 3 * H, phone);
  expect(stepWords(b.days['2026-12-30'], on + 3 * H)).toBe('at least 3,600 steps');
  const noon = at(2026, 12, 31, 12); b = read(b, noon, phone);
  expect(stepWords(b.days['2026-12-31'], noon)).toBe('3,600 steps'); // today: all of it so far
  const later = at(2027, 1, 2, 9);
  expect(stepWords(b.days['2026-12-31'], later)).toBe('at least 3,600 steps'); // nobody has looked since noon that day
  b = read(b, later, phone);
  expect(stepWords(b.days['2026-12-31'], later)).toBe('3,600 steps');
  expect(stepWords(b.days['2026-12-30'], later)).toBe('at least 3,600 steps');
  expect(b.days['2027-01-01']).toBeUndefined(); // no steps told of: nothing is said, never 0
  expect(stepWords(b.days['2027-01-01'], later)).toBe('');
});

test('a later reading raises a day and never lowers it; what the phone has forgotten stays', () => {
  zone('Australia/Adelaide');
  const t = at(2026, 12, 20, 0), phone = counted([[at(2026, 12, 21, 9), at(2026, 12, 21, 10)]]);
  let b = beginSteps(null, 'm', t); b = read(b, at(2026, 12, 21, 12), phone);
  expect(b.days['2026-12-21'].n).toBe(3600);
  b = read(b, at(2026, 12, 21, 13), () => 40);
  expect(b.days['2026-12-21']).toMatchObject({ n: 3600, part: 1 }); // some were lost: no longer said to be all
  b = read(b, at(2026, 12, 21, 14), () => null); expect(b.days['2026-12-21'].n).toBe(3600);
  b = read(b, at(2026, 12, 21, 15), () => 0); expect(b.days['2026-12-21'].n).toBe(3600);
  b = read(b, at(2026, 12, 21, 16), () => 5000); expect(b.days['2026-12-21'].n).toBe(5000);
  // weeks later the phone knows nothing of it, and isn't even asked
  const late = at(2027, 1, 20, 9); expect(stepAsks(b, late, reach).every((a) => a.s >= late - reach)).toBe(true);
  expect(read(b, late, () => 7).days['2026-12-21'].n).toBe(5000);
});

test('switched off and on again the same day: what was counted is kept, and the day says it isn’t all', () => {
  zone('Australia/Adelaide');
  let b = beginSteps(null, 'm', at(2026, 12, 1)); b = read(b, at(2026, 12, 31, 12), () => 3000, DAY);
  b = beginSteps(b, 'n', at(2026, 12, 31, 15));
  b = read(b, at(2026, 12, 31, 16), () => 200); b = read(b, at(2026, 12, 31, 17), () => 1000);
  expect(stepWords(b.days['2026-12-31'], at(2026, 12, 31, 17))).toBe('at least 4,000 steps');
});

test('days of 23 and 25 hours, and midnight, lose and repeat nothing', () => {
  zone('Australia/Adelaide');
  for (const [m, d, hours] of [[10, 4, 23], [4, 5, 25]] as const) {
    const key = stepKey(at(2026, m, d, 12)); expect((midnight(key, 1) - midnight(key)) / H).toBe(hours);
    const from = midnight(key, -1), now = midnight(key, 2) + 3 * H, b = read(beginSteps(null, 'm', from), now, (a, z) => (z - a) / 1000);
    expect(Object.values(b.days).reduce((n, x) => n + x.n, 0)).toBe((now - from) / 1000);
    expect(b.days[key].n).toBe(hours * 3600);
  }
});

test('across time zones each step is on one day and only one', () => {
  for (const [from, to] of [['Australia/Adelaide', 'Pacific/Auckland'], ['Australia/Adelaide', 'Australia/Perth'], ['Australia/Adelaide', 'Europe/London'], ['Pacific/Auckland', 'America/Los_Angeles'], ['America/Los_Angeles', 'Pacific/Auckland']]) {
    zone(from);
    const start = at(2026, 12, 28), flight = at(2026, 12, 30, 20), steps = (a: number, z: number) => Math.round((z - a) / 1000); // always on the go
    let b = beginSteps(null, 'm', start);
    for (let t = start + 5 * H; t < flight; t += 5 * H) b = read(b, t, steps);
    zone(to);
    let t = flight + 11 * H;
    for (; t < flight + 80 * H; t += 7 * H) b = read(b, t, steps);
    t -= 7 * H;
    const days = Object.values(b.days).sort((x, y) => x.s - y.s);
    days.forEach((d, i) => { if (i) expect(d.s).toBe(days[i - 1].e); });
    expect(Math.abs(days.reduce((n, d) => n + d.n, 0) - (t - start) / 1000)).toBeLessThan(5);
  }
});

test('in words: one step, and never fewer than the day’s own walks', () => {
  const now = at(2026, 12, 31, 12), d = { n: 300, s: midnight('2026-12-31'), e: midnight('2026-12-31', 1), to: now };
  expect(stepWords({ ...d, n: 1 }, now)).toBe('1 step'); expect(stepWords(undefined, now, 900)).toBe('');
  const walk = { activity: 'walk', steps: 900, started_at: now - H, ended_at: now - H / 2 };
  expect(stepWords(d, now, walkSteps([walk, { ...walk, started_at: d.s - 1 }, { ...walk, ended_at: null }, { ...walk, activity: 'drive' }], d))).toBe('900 steps');
});

test('from a file: only what can be a day, and the fuller of two', () => {
  const d = { n: 10, s: 0, e: DAY, to: DAY };
  expect(readStepDays({ '2026-12-31': d, x: d, '2026-12-30': { ...d, n: -4 }, '2026-12-29': { ...d, e: 90 * DAY }, '2026-12-28': null, '2026-12-27': { ...d, n: 'a' } })).toEqual({ '2026-12-31': d });
  expect(readStepDays([d])).toEqual({});
  expect(joinStepDays({ a: d, b: d }, { a: { ...d, n: 12 }, b: { ...d, n: 3 } })).toEqual({ a: { ...d, n: 12 }, b: d });
});

test('today’s steps are at the top, trip or no trip, as they are known', () => {
  const now = at(2026, 12, 31, 15), j = (started_at: number) => ({ started_at, ended_at: started_at + H, status: 'complete', distance_m: 5000, activity: 'drive', moving_ms: H });
  const old = journeysTop([j(now - 3 * DAY)], true, now).facts, out = journeysTop([j(now - 2 * H)], true, now).facts, d = { n: 4210, s: midnight('2026-12-31'), e: midnight('2026-12-31', 1), to: now };
  const words = (f: TopFact[]) => f.map((x) => `${x.value} ${x.what}`.replace(/[\u00a0\u202f]/g, ' ').replace(/(\d) ?[PpAa][Mm]$/, '$1'));
  expect(words(withToday(old, stepsToday(d, { now })))).toEqual(['4,210 steps today', '1 h driving']);
  expect(words(withToday(out, stepsToday(d, { now })))[1]).toBe('4,210 steps today'); expect(withToday(out, stepsToday(d, { now }))[0]).toBe(out[0]); expect(withToday(out, stepsToday(d, { now }))).toHaveLength(out.length + 1);
  expect(words(withToday([], stepsToday(d, { now })))).toEqual(['4,210 steps today']);
  const say = (...a: Parameters<typeof stepsToday>) => { const f = stepsToday(...a); return f && words([f])[0]; };
  expect(say({ ...d, part: 1 }, { now })).toBe('4,210 steps or more today'); expect(say({ ...d, part: 1 }, { now, since: at(2026, 12, 31, 13) })).toMatch(/^4,210 steps since (1:00|13:00)$/);
  expect(say(d, { now, off: true })).toBe('4,210 steps or more today'); expect(say({ ...d, n: 1 }, { now })).toBe('1 step today');
  expect(say(undefined, { now, walks: 560 })).toBe('560 steps or more today');
  // never a nought
  expect(stepsToday(undefined, { now })).toBeNull(); expect(stepsToday({ ...d, n: 0 }, { now })).toBeNull(); expect(withToday(old, null)).toBe(old);
});
test('the line about steps: how to have them, what is in the way, and when the counting began', () => {
  const now = at(2026, 12, 31, 15), line = (how: StepsHow, x = {}) => stepsLine(how, { counted: false, since: null, now, time: () => '1 pm', ...x });
  expect(line('off')).toMatchObject({ does: 'on' }); expect(line('off', { counted: true })).toMatchObject({ does: 'on' });
  expect(line('blocked')!.say).toContain('Physical activity'); expect(line('blocked', { ios: true })!.say).toContain('Motion & Fitness'); expect(line('old')!.say).toContain('Google Play services'); expect(line('no')).toMatchObject({ does: 'on' });
  expect(line('on', { since: now - 60_000 })).toEqual({ say: 'Steps: counting from now' }); expect(line('on', { since: now - 2 * H })).toEqual({ say: 'Steps: counting since 1 pm' });
  expect(line('on', { since: now - DAY })).toEqual({ say: 'No steps counted yet today' }); expect(line('on', { counted: true, since: now })).toBeNull(); expect(line('none')).toBeNull();
});
test('every day there are steps for, trip or no trip, the newest first', () => {
  const d = { n: 10, s: 0, e: DAY, to: DAY }; expect(stepList({ '2026-12-29': d, '2026-12-31': d, '2026-12-30': { ...d, n: 0 } })).toEqual(['2026-12-31', '2026-12-29']);
});
