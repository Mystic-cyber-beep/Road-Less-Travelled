/** What leads Discover: only real, open places with a photo somebody chose. Public places and made-up positions only. */
import { LonLat, haversine } from '../../core/geo';
import { WORTH_LEADING } from '../../data/worthLeading';
import { closureFor } from '../closures';
import { sayBeen } from '../closer';
import { getDb } from '../../data/db';
import { discoverPicks, goodPhoto, knownPick, nightAt, picksFrom, todayLine } from '../discoverPicks';

const ADELAIDE: LonLat = [138.6007, -34.9285], REMOTE: LonLat = [134.755, -29.013], HOUR = 3_600_000;
const DAY = Date.UTC(2026, 11, 15, 23); // half past nine on a December morning in Adelaide
(globalThis as any).fetch = jest.fn(async () => { throw new Error('nobody should be asked'); });
beforeEach(async () => { const db = await getDb(); await db.runAsync("DELETE FROM kv WHERE k IN ('closer:been', 'discover:dealt')"); });

test('the front postcard: a chosen photo, open, within the hour, with a short reason; and a week without the same postcards two days running', async () => {
  const tops = new Set<string>(); let was: string[] = [];
  for (let d = 0; d < 7; d++) {
    const { deck, more } = await discoverPicks(ADELAIDE, DAY + d * 24 * HOUR), top = deck[0], ids = deck.map((x) => x.place.id), on = [...deck, ...more];
    expect(top).toBeTruthy(); expect(top!.photo.unseen).toBeFalsy(); expect(top!.photo.credit).toMatch(/CC|Public domain/);
    expect(top!.top && !closureFor(top!.place) && top!.min <= 60 && top!.why.length <= 90).toBe(true);
    // one place, once: not again below, and nothing at the same spot
    expect(on.length).toBe(10); for (const a of on) for (const b of on) if (a !== b) expect(haversine(a.spot, b.spot)).toBeGreaterThan(1500);
    expect(ids.filter((x) => was.includes(x))).toEqual([]); was = ids;
    expect(new Set(deck.map((x) => x.group)).size).toBeGreaterThanOrEqual(4); deck.forEach((x, i) => { if (i) expect(x.group).not.toBe(deck[i - 1].group); });
    // opening the page again the same day shows the same ones
    expect((await discoverPicks(ADELAIDE, DAY + d * 24 * HOUR + HOUR / 2)).deck.map((x) => x.place.id)).toEqual(ids);
    tops.add(top!.place.id);
  }
  expect(tops.size).toBe(7);
});
test('the rest: nearest first, every one with a photo of its own', async () => {
  const { all } = await discoverPicks(ADELAIDE, DAY);
  if (process.env.SHOW_PICKS) console.log(all.map((x) => `${x.min} ${x.top ? '*' : ' '} ${x.place.name} [${x.photo.key}] ${x.why} | ${x.today}`).join('\n'));
  expect(all.length).toBeGreaterThan(8);
  expect(all.map((x) => x.min)).toEqual([...all.map((x) => x.min)].sort((a, b) => a - b));
  expect(new Set(all.map((x) => x.photo.key)).size).toBe(all.length);
});
test('no good photo, no top spot; and nowhere checked nearby is nothing, not a blank card', async () => {
  const { all } = await discoverPicks(ADELAIDE, DAY), bare = { ...all[0], place: { ...all[0].place, id: 'x', name: 'Somewhere', lonlat: [0, 0] as LonLat, wikidata: undefined, aliases: [] }, photo: null };
  expect(goodPhoto(bare.place as any)).toBeNull();
  expect(picksFrom([bare as any], DAY)).toEqual([]);
  const far = await discoverPicks(REMOTE, DAY);
  expect([far.deck, far.more, far.plain]).toEqual([[], [], []]);
  // with nothing near, real places a long way off, by distance alone
  expect(far.far.length).toBeGreaterThan(3); for (const x of far.far) { expect(x.away).toBeGreaterThan(60_000); expect(x.today).toBeNull(); }
});
test('checked places with no photo are still there, nearest first, for the map', async () => {
  const n = await discoverPicks([-70.0995, 41.2835], DAY);
  expect(n.deck).toEqual([]); expect(n.plain.length).toBeGreaterThan(5); expect(n.plain[0].min).toBeLessThanOrEqual(n.plain[5].min);
});
test('somewhere they say they’ve been is gone', async () => {
  const top = (await discoverPicks(ADELAIDE, DAY)).deck[0];
  await sayBeen(top!.place.id);
  expect((await discoverPicks(ADELAIDE, DAY)).all.map((x) => x.place.id)).not.toContain(top!.place.id);
});
test('no front postcard comes back within five days of leading, for a month from Adelaide', async () => {
  const led: string[] = [];
  for (let d = 0; d < 30; d++) led.push((await discoverPicks(ADELAIDE, DAY + d * 24 * HOUR)).deck[0].place.id);
  led.forEach((x, i) => expect(led.slice(Math.max(0, i - 5), i)).not.toContain(x));
});
test('near sunset a sunset place leads and says when to leave; after dark it is for tomorrow', async () => {
  const eve = await discoverPicks(ADELAIDE, DAY + 9 * HOUR); // half past six
  expect(eve.night).toBeNull(); expect(eve.deck[0].sunset).toBe(true); expect(eve.deck[0].today).toMatch(/^Sunset’s at 8:2\d.*Leave by \d/);
  expect((await discoverPicks(ADELAIDE, DAY + 12.5 * HOUR)).night).toMatchObject({ up: expect.stringMatching(/^5:5\d/) });
  // the tests' phone is on UTC, so is Accra: nine at night, then two in the morning
  const accra = (h: number) => nightAt([-0.19, 5.6], Date.UTC(2026, 11, 15, h))?.tomorrow;
  expect([accra(21), accra(26), accra(35)]).toEqual([true, false, undefined]);
  const at = (min: number) => todayLine(eve.deck[0].place, min, false, DAY);
  // a near place and a further one don't say the same time, and a long drive says none
  expect(at(25)).toMatch(/by about 10:10/); expect(at(45)).toMatch(/by about 10:40/); expect(at(41)).toBe(at(45)); expect(at(70)).toBeNull();
});
test('reasons are a few words and make no claim about how popular a place is', () => {
  for (const w of Object.values(WORTH_LEADING)) { expect(w.why.length).toBeLessThanOrEqual(90); expect(w.why).not.toMatch(/popular|everyone|best|favourite|secret|loved|trending/i); }
});
test('a place opened from the map or from far away still says how far and why', async () => {
  const [near, far] = [await discoverPicks([-70.0995, 41.2835], DAY), await discoverPicks(REMOTE, DAY)];
  for (const c of near.plain) expect(knownPick(c.place.id)).toMatchObject({ when: c.when, why: c.line, photo: null });
  for (const x of far.far) expect(knownPick(x.place.id)!.when).toMatch(/^At least \d+0 (km|mi) away$/);
});
