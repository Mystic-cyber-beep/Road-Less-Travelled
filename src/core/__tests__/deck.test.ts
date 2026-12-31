/** Which postcards, on which day. Made-up places only. */
import { Card, Dealt, Group, deal, remember } from '../deck';

const card = (id: string, group: Group, min: number, i: number): Card => ({ id, group, top: true, min, spot: [138 + i * 0.05, -35] });
const POOL = (['sea', 'sea', 'sea', 'sea', 'sea', 'high', 'high', 'green', 'green', 'green', 'garden', 'garden', 'drive', 'drive', 'falls'] as Group[]).map((g, i) => card(`p${i}`, g, 10 + i * 3, i));
const run = (pool: Card[], days: number) => { let past: Dealt[] = []; for (let d = 100; d < 100 + days; d++) past = remember(past, deal(pool, past, d)); return past; };

test('a month of mornings: kinds mixed, none two days running, none twice on a page, and the front one keeps changing', () => {
  const kind = new Map(POOL.map((c) => [c.id, c.group])), month = run(POOL, 30);
  month.forEach((d, i) => {
    expect(d.deck.length).toBe(6); expect(new Set([...d.deck, ...d.more]).size).toBe(10);
    expect(new Set(d.deck.map((x) => kind.get(x))).size).toBeGreaterThanOrEqual(4);
    d.deck.forEach((x, k) => { if (k) expect(kind.get(x)).not.toBe(kind.get(d.deck[k - 1])); });
    if (i) expect(d.deck.filter((x) => month[i - 1].deck.includes(x))).toEqual([]);
  });
  for (let i = 0; i + 5 <= 30; i++) expect(new Set(month.slice(i, i + 5).map((d) => d.deck[0])).size).toBe(5);
});
test('the same day deals the same cards; one that has gone is filled; the sunset can take the front', () => {
  const past = run(POOL, 3), today = past[2];
  expect(deal(POOL, past, 102)).toEqual(today);
  const less = deal(POOL.filter((c) => c.id !== today.deck[2]), past, 102);
  expect(less.deck.length).toBe(6); expect(less.deck).not.toContain(today.deck[2]); expect(less.deck[0]).toBe(today.deck[0]);
  expect(deal(POOL, past, 102, 'p3').deck[0]).toBe('p3');
});
test('two names for one spot are one card, and little or nothing is still an answer', () => {
  const twin = { ...POOL[0], id: 'twin' };
  const d = deal([POOL[0], twin], [], 1); expect([...d.deck, ...d.more]).toHaveLength(1);
  expect(deal([], [], 1)).toEqual({ day: 1, deck: [], more: [] });
  expect(run(POOL, 80).length).toBeLessThanOrEqual(46);
});
