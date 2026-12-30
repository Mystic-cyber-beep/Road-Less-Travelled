import { MixItem, MixPlace, MixPost, gridRows, mixFeed, onThisDay, shuffled, todaysPost } from '../feedMix';

const posts: MixPost[] = Array.from({ length: 16 }, (_, i) => ({ id: `p${i}`, placeId: `home${i}`, shape: i % 5 === 2 ? 'words' : i % 4 === 1 ? 'drive' : 'photo' }));
const places: MixPlace[] = Array.from({ length: 60 }, (_, i) => ({ id: `g${i}`, photos: 1 + (i % 4), near: i % 2 === 0 }));
const used = (xs: MixItem[]) => xs.flatMap((x) => ('post' in x ? [x.post] : 'place' in x ? [x.place] : 'places' in x ? x.places : []));

describe('the order of the Feed', () => {
  const out = mixFeed({ posts, places });
  test('nothing twice, every post is there, and it ends once', () => {
    const ids = used(out);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of posts) expect(ids).toContain(p.id);
    expect(new Set(out.map((x) => x.key)).size).toBe(out.length);
    expect(out.filter((x) => x.shape === 'end').length).toBe(1);
    expect(out[out.length - 1].shape).toBe('end');
  });
  test('the rhythm changes: several shapes early on, never three the same running', () => {
    expect(new Set(out.slice(0, 8).map((x) => x.shape)).size).toBeGreaterThanOrEqual(5);
    for (let i = 2; i < 30; i++) expect([out[i].shape, out[i - 1].shape, out[i - 2].shape].every((s) => s === out[i].shape)).toBe(false);
    expect('post' in out[0]).toBe(true); // people first
  });
  test('near and far take turns, with one row of places close by', () => {
    const near = new Set(places.filter((p) => p.near).map((p) => p.id)), row = out.filter((x) => x.shape === 'near');
    expect(row.length).toBe(1);
    expect((row[0] as { places: string[] }).places.every((x) => near.has(x))).toBe(true);
    const big = out.slice(0, 24).flatMap((x) => ('place' in x ? [near.has(x.place)] : []));
    expect(big).toContain(true); expect(big).toContain(false);
  });
  test('a place someone already posted about isn’t shown again as a place', () => {
    expect(used(mixFeed({ posts: [{ id: 'a', placeId: 'g3', shape: 'photo' }], places }))).not.toContain('g3');
  });
  test('works with only posts, only places, and nothing', () => {
    expect(used(mixFeed({ posts, places: [] })).length).toBe(posts.length);
    expect(used(mixFeed({ posts: [], places })).length).toBeGreaterThan(50);
    expect(mixFeed({ posts: [], places: [] })).toEqual([]);
  });
  test('a memory comes second, only when there is one', () => {
    expect(mixFeed({ posts, places, memory: true })[1].shape).toBe('memory');
    expect(out.some((x) => x.shape === 'memory')).toBe(false);
  });
});

test('the order is the same all day and different tomorrow', () => {
  const xs = places.map((p) => p.id);
  expect(shuffled(xs, 7)).toEqual(shuffled(xs, 7));
  expect(shuffled(xs, 7)).not.toEqual(shuffled(xs, 8));
  expect([...shuffled(xs, 7)].sort()).toEqual([...xs].sort());
});

test('on this day: a year ago before a month ago, and nothing made up', () => {
  const at = (y: number, m: number, d: number) => ({ started_at: new Date(y, m, d, 10).getTime() });
  const now = new Date(2026, 11, 30, 9);
  expect(onThisDay([at(2025, 11, 30), at(2026, 10, 30)], now)!.label).toBe('A year ago today');
  expect(onThisDay([at(2023, 11, 30)], now)!.label).toBe('3 years ago today');
  expect(onThisDay([at(2026, 10, 30)], now)!.label).toBe('A month ago today');
  expect(onThisDay([at(2026, 11, 30), at(2025, 11, 29)], now)).toBeNull();
  expect(onThisDay([at(2026, 2, 3)], new Date(2026, 2, 31))).toBeNull(); // there is no 31 February
});

test('the wall of photos keeps every place, in rows of three with a big one on alternate sides', () => {
  const xs = Array.from({ length: 14 }, (_, i) => ({ id: `${i}` })), rows = gridRows(xs);
  expect(rows.flatMap((r) => r.cells.map((c) => c.id))).toEqual(xs.map((x) => x.id));
  expect(rows.map((r) => r.kind)).toEqual(['left', 'three', 'right', 'three', 'three']);
});

describe('today’s post', () => {
  const good = places.map((p, i) => ({ ...p, good: i % 3 !== 0 }));
  const key = (x: MixItem) => ('post' in x ? x.post : (x as { place: string }).place);
  test('five cards, each worth going to and within reach, and only really new posts', () => {
    const out = todaysPost({ posts: posts.map((p, i) => ({ ...p, fresh: i < 1 })), places: good });
    expect(out.length).toBe(5);
    expect(out.filter((x) => 'post' in x).map(key)).toEqual(['p0']);
    for (const x of out.filter((y) => 'place' in y)) expect(good.find((p) => p.id === key(x))).toMatchObject({ good: true, near: true });
    expect(new Set(out.map(key)).size).toBe(5);
  });
  test('fewer when there are fewer, none when there are none: never padded with flat ones', () => {
    expect(todaysPost({ posts: [], places: good.slice(0, 3) }).length).toBe(2);
    expect(todaysPost({ posts: posts.map((p) => ({ ...p, fresh: false })), places: good.map((p) => ({ ...p, good: false })) })).toEqual([]);
  });
});
