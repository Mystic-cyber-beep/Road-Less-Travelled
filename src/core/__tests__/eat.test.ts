/** What the map says of a place to eat, against what somebody needs: several at once, and unknown is never yes. */
import { DIET_IDS, Diet, DietTags, NUTS, can, canAll, dietLine, dietList, dietTags, dietWords, eatLine, eatsOf, openNow, partHead } from '../eat';
import { cautionsFor, ownDiets, servesDiet, normalizePrefs } from '../outings';
import { readAsked } from '../nearWords';
import { lookingAway } from '../../state/mapState';

test('every need has to be said; one "no" is a no; nothing said is unknown', () => {
  const both = ['vegan', 'gluten_free'] as const;
  expect(canAll({ vegan: 'yes', gluten_free: 'yes' }, both)).toBe('yes');
  expect(canAll({ vegan: 'only', gluten_free: 'limited' }, both)).toBe('yes');
  expect(canAll({ vegan: 'yes' }, both)).toBe('unsaid');
  expect(canAll({ vegan: 'yes', gluten_free: 'no' }, both)).toBe('no');
  expect(canAll({ gluten_free: 'no' }, both)).toBe('no');
  expect(canAll(undefined, both)).toBe('unsaid');
  expect(canAll(undefined, [])).toBe('yes'); expect(canAll({ vegan: 'no' }, [])).toBe('yes');
});
test('vegan food is vegetarian too; nowhere without vegetarian food has vegan', () => {
  expect(can({ vegan: 'yes' }, 'vegetarian')).toBe('yes'); expect(can({ vegetarian: 'yes' }, 'vegan')).toBe('unsaid'); expect(can({ vegetarian: 'no' }, 'vegan')).toBe('no'); expect(can({ vegan: 'no' }, 'vegetarian')).toBe('unsaid');
});
test('only words the map agrees on count; what is kept is only needs we know', () => {
  expect(dietTags({ 'diet:vegan': 'Yes', 'diet:gluten_free': 'ask staff', 'diet:halal': 'yes' })).toEqual({ vegan: 'yes' }); expect(dietTags({ amenity: 'cafe' })).toBeUndefined();
  expect(dietList(['gluten_free', 'vegan', 'vegan', 'shellfish'])).toEqual(['vegan', 'gluten_free']); for (const x of [null, 'vegan', { vegan: true }, 3]) expect(dietList(x)).toEqual([]);
});
test('dairy-free: said, or vegan; lactose-free can still be milk, so it is told and never counted', () => {
  const d = 'dairy_free'; expect(can({ dairy_free: 'yes' }, d)).toBe('yes'); expect(can({ vegan: 'limited' }, d)).toBe('yes'); expect(can({ vegan: 'yes', dairy_free: 'no' }, d)).toBe('no'); expect(can({ vegetarian: 'yes' }, d)).toBe('unsaid'); expect(can({ vegan: 'no' }, d)).toBe('unsaid');
  expect(can({ lactose_free: 'only' }, d)).toBe('unsaid'); expect(dietTags({ 'diet:lactose_free': 'yes', 'diet:dairy_free': 'limited' })).toEqual({ lactose_free: 'yes', dairy_free: 'limited' });
  expect(dietLine({ vegan: 'limited' }, [d], true)).toBe('Says it has dairy-free food, not much of it'); expect(dietLine({ lactose_free: 'yes' }, [d], true)).toBe('Doesn’t say dairy-free. Says lactose-free, which can still be milk');
});
test('nuts: nothing the map could say ever makes a place count, and it is always "ask them"', () => {
  const every = { vegan: 'only', vegetarian: 'only', gluten_free: 'only', dairy_free: 'only', lactose_free: 'only', nuts: 'yes', nut_free: 'only' } as DietTags;
  expect(can(every, 'nuts')).toBe('unsaid'); expect(dietTags({ 'diet:nut_free': 'only', 'diet:nuts': 'no', 'diet:peanut_free': 'yes' })).toBeUndefined();
  for (let i = 0; i < 1 << DIET_IDS.length; i++) {
    const needs = DIET_IDS.filter((_, k) => i & (1 << k)) as Diet[]; if (!needs.includes('nuts')) continue;
    for (const t of [every, undefined, { vegan: 'yes' }]) { expect(canAll(t, needs)).not.toBe('yes'); for (const brief of [true, false]) expect(dietLine(t, needs, brief)).toMatch(/Ask them about nuts$/); expect(dietLine(t, needs)).not.toMatch(/no nuts|nut-free/i); }
    expect(partHead('nuts', needs)).toMatch(/Ask about nuts$/);
  }
  expect(partHead('ask', ['nuts'])).toBe('Ask them about nuts'); expect(partHead('nuts', ['vegan', 'nuts'])).toBe('Say vegan. Ask about nuts'); expect(NUTS).toMatch(/Always ask/);
});
test('the day planner and nuts: any café may be offered, and every one of them says to ask', () => {
  const cafe = (diet?: object) => ({ id: 'x', kind: 'cafe', name: 'X', lonlat: [0, 0], source: 'osm', info: { diet } }) as any, p = normalizePrefs({ interests: ['cafes'] });
  expect(servesDiet(cafe(), ['nuts'])).toBe(true); expect(servesDiet(cafe(), ['vegan', 'nuts'])).toBe(false); expect(servesDiet(cafe({ vegan: 'yes' }), ['dairy_free', 'nuts'])).toBe(true);
  for (const d of [undefined, { vegan: 'only' }, { gluten_free: 'yes' }]) { const said = cautionsFor(cafe(d), p); expect(said.join()).toMatch(/nuts/); expect(cautionsFor(cafe(d), { ...p, diets: ['nuts'] })).toEqual(said); } // the same for everybody: a plan can be passed on
});
test('a phone number and a page only when they are that', () => {
  expect(eatsOf({ amenity: 'pub', 'contact:phone': '+61 8 8555 0100; +61 8 8555 0101', website: 'https://example.org/', opening_hours: '24/7' })).toEqual({ is: 'Pub', phone: '+61 8 8555 0100', web: 'https://example.org/', hours: '24/7' });
  expect(eatsOf({ shop: 'bakery', phone: 'n/a', website: 'javascript:alert(1)' })).toEqual({ is: 'Bakery' });
});

// 5 January 2027 is a Tuesday
const at = (d: number, h: number, m = 0) => new Date(2027, 0, d, h, m);
test('open now only by hours that are known, past midnight too', () => {
  expect(openNow('Mo-Fr 07:00-15:00', at(5, 9))).toEqual({ state: 'open', until: '15:00' }); expect(openNow('Mo-Fr 07:00-15:00', at(5, 15)).state).toBe('closed'); expect(openNow('Mo-Fr 07:00-15:00', at(9, 9)).state).toBe('closed');
  expect(openNow('Mo-Su 11:30-14:00,17:00-21:00', at(5, 16)).state).toBe('closed'); expect(openNow('Mo-Su 11:30-14:00,17:00-21:00', at(5, 18))).toEqual({ state: 'open', until: '21:00' });
  expect(openNow('Fr 17:00-02:00', at(9, 1))).toEqual({ state: 'open', until: '02:00' }); expect(openNow('Fr 17:00-02:00', at(9, 3)).state).toBe('closed');
  expect(openNow('Mo-Su 17:00-22:00+', at(5, 23)).state).toBe('unknown');
  for (const h of [undefined, '', 'ring us', 'Jan-Mar 09:00-17:00', 'sunrise-sunset']) expect(openNow(h, at(5, 12)).state).toBe('unknown');
  expect(openNow('24/7', at(5, 3))).toEqual({ state: 'open' });
});
test('unknown hours say nothing, and nor does a place where the clock may be another', () => {
  const e = { is: 'Café', hours: 'Mo-Su 07:00-15:00' };
  expect(eatLine(e, '4 King Street', 900, at(5, 9))).toBe('Café · 4 King Street · Open now until 15:00 by the map'); expect(eatLine(e, '', 900, at(5, 20))).toBe('Café · Closed now by the map');
  expect(eatLine({ is: 'Pub' }, '', 900, at(5, 9))).toBe('Pub'); expect(eatLine(e, '', 2_000_000, at(5, 9))).toBe('Café'); expect(eatLine(e, '', null, at(5, 9))).toBe('Café');
});
test('the words never promise: not safe, not good', () => {
  const needs = ['vegan', 'gluten_free'] as const;
  const said = [dietLine({ vegan: 'yes', gluten_free: 'limited' }, needs), dietLine({ vegan: 'yes' }, needs), dietLine(undefined, needs), partHead('can', needs), partHead('ask', needs), dietWords(['gluten_free', 'vegetarian', 'vegan'])];
  expect(said).toEqual(['Says it has vegan and gluten-free food, not much of it', 'Says vegan. Doesn’t say gluten-free', 'Doesn’t say vegan and gluten-free', 'Say they have vegan and gluten-free food', 'Don’t say. Ring first', 'vegan, vegetarian and gluten-free']);
  expect(said.join()).not.toMatch(/\b(safe|good|best|coeliac|suitable)\b/i);
  expect(dietLine({ vegan: 'yes', gluten_free: 'yes' }, needs, true)).toBe(''); expect(dietLine(undefined, needs, true)).toBe(''); expect(dietLine({ vegan: 'yes' }, needs, true)).toBe('Says vegan. Doesn’t say gluten-free');
});

test.each(['where can I eat', 'Where can I eat?', 'food', 'eat', 'somewhere good to eat', 'where can we eat near me', 'lunch', 'I’m hungry', 'places to eat nearby'])('“%s” asks for somewhere to eat, and never for a place called that', (q) => {
  expect(readAsked(q).near).toMatchObject({ what: { id: 'food', eat: true }, sure: true, only: true }); expect(readAsked(q).near?.where).toBeUndefined();
});
test('in a town; and names stay names', () => {
  expect(readAsked('where can I eat in Hahndorf?').near).toMatchObject({ what: { id: 'food' }, where: 'hahndorf', only: true });
  for (const q of ['Eaton', 'Foodland', 'Hungry Jacks', 'Pubnico']) expect([q, readAsked(q).near?.sure ?? false]).toEqual([q, false]);
});
test('the map looking somewhere they aren’t is where they mean; a map of half the world isn’t', () => {
  const bounds: [number, number, number, number] = [138.5, -35, 138.7, -34.8];
  expect(lookingAway([138.6, -34.9], { bounds, zoom: 12 })).toBe(false); expect(lookingAway([137, -34.9], { bounds, zoom: 12 })).toBe(true); expect(lookingAway([137, -34.9], { bounds, zoom: 5 })).toBe(false); expect(lookingAway(null, { bounds, zoom: 12 })).toBe(false); expect(lookingAway([137, -34.9], { bounds: null, zoom: 12 })).toBe(false);
});

test('the day planner: its own choice, old or new, wins; only with none does it begin from what they can eat', () => {
  expect(ownDiets(normalizePrefs(null))).toBeUndefined(); expect(ownDiets(normalizePrefs({ interests: ['cafes'] }))).toBeUndefined();
  expect(ownDiets(normalizePrefs({ diet: 'vegetarian' }))).toEqual(['vegetarian']); expect(ownDiets(normalizePrefs({ diets: [] }))).toEqual([]); expect(ownDiets(normalizePrefs({ diets: ['vegan', 'gluten_free'] }))).toEqual(['vegan', 'gluten_free']);
  const cafe = (diet?: object) => ({ id: 'x', kind: 'cafe', name: 'X', lonlat: [0, 0], source: 'osm', info: { diet } }) as any;
  expect(servesDiet(cafe({ vegan: 'yes' }), ['vegan', 'gluten_free'])).toBe(false); expect(servesDiet(cafe({ vegan: 'yes', gluten_free: 'yes' }), ['vegan', 'gluten_free'])).toBe(true); expect(servesDiet(cafe(), [])).toBe(true); expect(servesDiet({ ...cafe(), kind: 'beach' }, ['vegan'])).toBe(true);
});
