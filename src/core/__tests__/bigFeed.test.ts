import { clock, leading, minutes, road, shortCredit } from '../bigFeed';

const x = (name: string, km: number | null, lead: number, big = true) => ({ name, m: km == null ? null : km * 1000, lead, big });

describe('the bolder Feeds', () => {
  it('says how long, to the nearest five, and nothing when it isn’t known', () => {
    expect(minutes(null)).toBeNull(); expect(minutes(700_000)).toBeNull(); expect(minutes(100)).toBe(5);
    expect(clock(20)).toBe('20 min'); expect(clock(60)).toBe('1 h'); expect(clock(75)).toBe('1 h 15');
  });
  it('only lets the photos picked by eye through, best first, each place once', () => {
    expect(leading([x('B', 1, 2), x('Street', 1, 0, false), x('A', 1, 1), x('A, Somewhere', 1, 5)]).map((p) => p.name)).toEqual(['A', 'B']);
  });
  it('goes further the further you scroll, with the best photo straight after each signpost, and shows every place once', () => {
    const xs = [x('near', 13, 5), x('near2', 14, 1), x('near3', 14.5, 7), x('near4', 15, 8), x('mid', 40, 3), x('far', 90, 2), x('Bali', 3800, 0)], out = road(xs);
    const signs = out.flatMap((s) => (s.kind === 'sign' && s.min != null ? [s.min] : []));
    expect(signs).toEqual([...signs].sort((a, b) => a - b)); expect(signs.length).toBeGreaterThan(1);
    expect(out[1]).toMatchObject({ kind: 'big', x: { name: 'near2' } });
    const names = out.flatMap((s) => (s.kind === 'big' ? [s.x.name] : s.kind === 'two' ? s.xs.map((y) => y.name) : []));
    expect([...names].sort()).toEqual(['Bali', 'far', 'mid', 'near', 'near2', 'near3', 'near4']);
    expect(out.slice(-2)).toMatchObject([{ kind: 'sign', min: null }, { kind: 'big', x: { name: 'Bali' } }]);
    expect(road([])).toEqual([]);
    // no position: still a road, with nothing said about how far
    expect(road([x('A', null, 1), x('B', null, 0)]).map((s) => s.kind)).toEqual(['big', 'big']);
  });
  it('shortens a credit only where the licence can be one press away', () => {
    expect(shortCredit('© Ann · CC BY-SA 4.0', 'full')).toEqual({ text: '© Ann', more: true });
    expect(shortCredit('© Ann · All rights reserved', 'full')).toEqual({ text: 'full', more: false });
    expect(shortCredit('Photo: Ann', 'full')).toEqual({ text: 'full', more: false });
  });
});
