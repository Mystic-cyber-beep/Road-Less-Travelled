import { offerFor } from '../postcardOffer';
import { farOf, isMixed, outingsOf, whenName } from '../oneOuting';

const min = 60_000, t0 = Date.UTC(2026, 11, 31, 1);
const trip = (id: string, from: number, to: number | null, activity: string | null, distance_m = 10_000, more = {}) => ({ id, started_at: t0 + from * min, ended_at: to == null ? null : t0 + to * min, activity, distance_m, status: 'complete', purpose: null as string | null, new_m: 0, photos: 0, ...more });
const there = trip('there', 0, 20, null, 10_000, { new_m: 6000 }), walk = trip('walk', 22, 80, 'walk', 2100), back = trip('back', 85, 105, null);

test('drive, walk and drive home are one outing, told in the order it happened', () => {
  const [one, ...rest] = outingsOf([back, walk, there]);
  expect(rest).toEqual([]); expect(one.map((j) => j.id)).toEqual(['there', 'walk', 'back']);
  expect(isMixed(one)).toBe(true); expect(farOf(one)).toEqual({ driven: 20_000, walked: 2100 });
});
test('a drive hours later is another outing, and one still being recorded takes nothing in after it', () => {
  expect(outingsOf([there, trip('later', 300, 320, null)]).map((o) => o.length)).toEqual([1, 1]);
  expect(outingsOf([trip('now', 0, null, null), walk]).map((o) => o.length)).toEqual([1, 1]);
  expect(isMixed([there, back])).toBe(false);
});
test('home by roads they know: the postcard offered is of the way out, once', () => {
  const o = { trips: [back, walk, there], asked: 0, now: back.ended_at! + min, recording: false, driving: false };
  expect(offerFor(o)).toEqual({ trip: 'there', end: back.ended_at });
  expect(offerFor({ ...o, asked: back.ended_at! })).toBeNull();
  // the way out has had its own moment already
  expect(offerFor({ ...o, asked: there.ended_at! })).toBeNull();
  // not while part of it is still waiting for its roads
  expect(offerFor({ ...o, trips: [back, walk, { ...there, status: 'pending' }] })).toBeNull();
});
test('the day says how far was driven and how far walked, never one figure for both', () => {
  const { dayFacts, farWords, goneWords, kmWords: km } = require('../journeyDays');
  const row = (j: object) => ({ role: 'driver', repeat_m: 0, title: null, error: null, route: null, places: null, note: null, steps: null, ...j, photos: '[]' });
  const day = (items: object[]) => dayFacts({ key: 'd', start: t0, items: items.map(row) });
  expect(farWords(day([back, walk, there]))).toBe(`${km(20_000)} driven, ${km(2100)} walked, ${km(6000)} of new road`);
  expect(farWords(day([there]))).toBe(`${km(10_000)}, ${km(6000)} of it new`); expect(goneWords(day([walk]))).toBe(km(2100));
});
test('without a name of its own it is called the day and the time of day, and after midnight it is still that night', () => {
  const at = (d: number, h: number) => whenName(new Date(2026, 11, d, h, 30).getTime());
  expect([at(31, 8), at(31, 14), at(31, 19), at(31, 22)]).toEqual(['Thursday morning', 'Thursday afternoon', 'Thursday evening', 'Thursday night']);
  expect(new Date(2026, 11, 31).getDay()).toBe(4); expect(at(32, 1)).toBe('Thursday night');
});
