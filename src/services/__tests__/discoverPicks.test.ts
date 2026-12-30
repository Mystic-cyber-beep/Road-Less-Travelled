/** What leads Discover: only real, open places with a photo somebody chose. Public places and made-up positions only. */
import { LonLat } from '../../core/geo';
import { WORTH_LEADING } from '../../data/worthLeading';
import { closureFor } from '../closures';
import { sayBeen } from '../closer';
import { getDb } from '../../data/db';
import { discoverPicks, goodPhoto, picksFrom, todayLine, topPick } from '../discoverPicks';

const ADELAIDE: LonLat = [138.6007, -34.9285], REMOTE: LonLat = [134.755, -29.013], HOUR = 3_600_000;
const DAY = Date.UTC(2026, 11, 15, 23); // half past nine on a December morning in Adelaide
(globalThis as any).fetch = jest.fn(async () => { throw new Error('nobody should be asked'); });
beforeEach(async () => { const db = await getDb(); await db.runAsync("DELETE FROM kv WHERE k = 'closer:been'"); });

test('the top spot: a chosen photo, open, within the hour, with a short reason; and a different place on other days', async () => {
  const tops = new Set<string>();
  for (let d = 0; d < 6; d++) {
    const { top, rest } = await discoverPicks(ADELAIDE, DAY + d * 24 * HOUR);
    expect(top).toBeTruthy(); expect(top!.photo.unseen).toBeFalsy(); expect(top!.photo.credit).toMatch(/CC|Public domain/);
    expect(top!.top && !closureFor(top!.place) && top!.min <= 60 && top!.why.length <= 90).toBe(true);
    expect(rest.map((x) => x.place.id)).not.toContain(top!.place.id);
    tops.add(top!.place.id);
  }
  expect(tops.size).toBeGreaterThan(1);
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
  expect((await discoverPicks(REMOTE, DAY)).top).toBeNull();
});
test('somewhere they say they’ve been is gone', async () => {
  const { top } = await discoverPicks(ADELAIDE, DAY);
  await sayBeen(top!.place.id);
  expect((await discoverPicks(ADELAIDE, DAY)).all.map((x) => x.place.id)).not.toContain(top!.place.id);
});
test('near sunset a sunset place leads and says when to leave; after dark it is for tomorrow', async () => {
  const eve = await discoverPicks(ADELAIDE, DAY + 9 * HOUR); // half past six
  expect(eve.top!.sunset).toBe(true); expect(eve.top!.today).toMatch(/^Sunset’s at 8:2\d.*Leave by \d/);
  expect((await discoverPicks(ADELAIDE, DAY + 12.5 * HOUR)).top!.today).toMatch(/tomorrow/);
  expect(todayLine(eve.top!.place, 40, true, DAY)).toMatch(/^Leave now, be there about 10:10/);
  expect(topPick([], DAY)).toBeNull();
});
test('reasons are a few words and make no claim about how popular a place is', () => {
  for (const w of Object.values(WORTH_LEADING)) { expect(w.why.length).toBeLessThanOrEqual(90); expect(w.why).not.toMatch(/popular|everyone|best|favourite|secret|loved|trending/i); }
});
