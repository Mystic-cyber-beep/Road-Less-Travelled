import { NO_TASTE, fewWords, forToday, luck, withPeople } from '../freshFeed';

const xs = Array.from({ length: 30 }, (_, i) => ({ key: `p${i}`, lead: i, m: i * 4000 }));
const keys = (l: { key: string }[]) => l.map((x) => x.key);

describe('a different Feed every day', () => {
  it('is the same all day, whatever is looked at', () => {
    const a = keys(forToday(xs, 500, NO_TASTE));
    expect(keys(forToday(xs, 500, { ...NO_TASTE, seen: Object.fromEntries(a.map((k) => [k, 500])) }))).toEqual(a);
    expect(new Set(a).size).toBe(14);
  });
  it('starts somewhere else each morning for a month, and gets round to nearly everything', () => {
    const seen: Record<string, number> = {}, first: string[] = [], shown = new Set<string>();
    for (let day = 600; day < 630; day++) { const l = keys(forToday(xs, day, { ...NO_TASTE, seen })); first.push(l[0]); l.forEach((k) => shown.add(k)); l.slice(0, 5).forEach((k) => { seen[k] = day; }); }
    first.slice(1).forEach((k, i) => expect(k).not.toBe(first[i]));
    expect(new Set(first).size).toBeGreaterThan(9);
    expect(shown.size).toBeGreaterThan(26);
  });
  it('keeps where you have been for last, and always has something close', () => {
    const been = new Set(['p0', 'p1', 'p2']), l = keys(forToday(xs, 77, { ...NO_TASTE, been }, 30));
    expect(l.slice(-6)).toEqual(expect.arrayContaining(['p0', 'p1', 'p2']));
    for (let d = 0; d < 40; d++) expect(forToday(xs, d, NO_TASTE, 8).filter((x) => x.m < 40_000).length).toBeGreaterThanOrEqual(4);
  });
  it('dreams of one or two far places at most, unless you are far from everything', () => {
    const mix = [...xs.slice(0, 12), ...['a', 'b', 'c', 'd'].map((key, i) => ({ key, lead: i, m: 3_800_000 }))];
    for (let d = 0; d < 40; d++) expect(forToday(mix, d, NO_TASTE).filter((x) => x.m > 300_000).length).toBeLessThanOrEqual(2);
    expect(forToday(mix.slice(-4), 3, NO_TASTE)).toHaveLength(4);
  });
  it('spreads its luck', () => { const v = xs.map((x) => luck(x.key, 9)); expect(Math.max(...v)).toBeGreaterThan(0.8); expect(Math.min(...v)).toBeLessThan(0.2); });
  it('mixes people in, a new one first, and loses nobody', () => {
    const now = 1e12, p = [{ key: 'you', at: now - 86_400_000 }, { key: 'maya', at: 0 }];
    expect(keys(withPeople<{ key: string; at?: number }>([{ key: 'a' }, { key: 'b' }, { key: 'c' }], p, now))).toEqual(['you', 'a', 'maya', 'b', 'c']);
    expect(keys(withPeople<{ key: string; at?: number }>([{ key: 'a' }, { key: 'b' }], [{ key: 'maya', at: 0 }], now))).toEqual(['a', 'maya', 'b']);
    expect(withPeople([], [], now)).toEqual([]);
  });
  it('says a little of a long note', () => {
    expect(fewWords('A broad city beach that faces the sunset, with a jetty to stroll and a square of cafes opening straight onto the sand.')).toBe('A broad city beach that faces the sunset.');
    expect(fewWords('We loved it here. Then it rained for hours.')).toBe('We loved it here.');
    expect(fewWords('word '.repeat(40)).length).toBeLessThan(75); expect(fewWords(null)).toBe('');
  });
});
