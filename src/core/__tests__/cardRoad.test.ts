import { PUBLIC_PAGE, pageWords } from '../../config/publicPage';
import * as fs from 'fs';
import * as path from 'path';
import { IN_FROM_END, XY, alongRoad, lieOf, onLie } from '../cardRoad';
import { LonLat } from '../geo';
import { offerFor, OFFER_FOR, OFFER_WITHIN } from '../postcardOffer';

const bendy = (n: number, x0: number, y0: number, long: number, wave = 40): XY[] => Array.from({ length: n }, (_, i) => [x0 + (long * i) / (n - 1), y0 + Math.sin(i / 7) * wave]);
const WIN = { w: 1428, h: 463 };
test('lamps, the car, the walker and footprints keep well in from both ends of every piece, whatever its shape', () => {
  for (let i = 0; i < 300; i++) {
    const pieces = [bendy(60, 80 + (i % 40), 250, 300 + (i * 37) % 700, i % 120), bendy(30, 900, 200 + (i % 90), 150 + (i % 300), 20)], ends = pieces.flatMap((p) => [p[0], p[p.length - 1]]);
    const on = alongRoad(pieces, { ...WIN, by: i % 2 ? 'car' : 'walk' });
    for (const x of [...on.lamps, ...(on.me ? [on.me] : []), ...on.prints]) for (const e of ends) expect(Math.hypot(e[0] - x.x, e[1] - x.y)).toBeGreaterThanOrEqual(IN_FROM_END - 1);
    expect(on.lamps.length).toBeLessThanOrEqual(7);
  }
});
test('a piece too short to stand clear of its ends has nothing on it', () => {
  const on = alongRoad([bendy(20, 600, 250, IN_FROM_END * 2 - 10, 0)], { ...WIN, by: 'car' });
  expect(on).toMatchObject({ lamps: [], me: null, prints: [] });
  expect(alongRoad([], { ...WIN, by: 'walk' }).me).toBeNull();
});
test('footprints are for walks, and nobody is on a road nobody is named for', () => {
  const l = [bendy(80, 100, 260, 1200)];
  expect(alongRoad(l, { ...WIN, by: 'walk' }).prints.length).toBeGreaterThan(5);
  expect(alongRoad(l, { ...WIN, by: 'car' }).prints).toEqual([]);
  const none = alongRoad(l, { ...WIN, by: null }); expect(none.me).toBeNull(); expect(none.lamps.length).toBeGreaterThan(2);
});
test('a marked place and its name are left clear', () => {
  const keep = [{ x: 700, y: 260, r: 60 }], on = alongRoad([bendy(80, 100, 260, 1200, 0)], { ...WIN, by: 'car', keep });
  for (const x of [...on.lamps, on.me!]) expect(Math.hypot(x.x - 700, x.y - 260)).toBeGreaterThan(60);
});
test('in a strip the road runs left to right; a tall map is north up; every point is in the window either way', () => {
  const south: LonLat[] = Array.from({ length: 50 }, (_, i) => [138.6 + Math.sin(i / 5) * 0.01, -34.9 - i * 0.006]);
  for (const h of [330, 463, 580, 1715]) {
    const l = lieOf(south, { w: 1428, h }, { top: 100, right: 110, bottom: 70, left: 110 }), p = south.map((x) => onLie(l, x));
    for (const [x, y] of p) { expect(x).toBeGreaterThan(100); expect(x).toBeLessThan(1328); expect(y).toBeGreaterThan(90); expect(y).toBeLessThan(h - 60); }
    if (h < 600) { expect(p[49][0] - p[0][0]).toBeGreaterThan(1000); expect(l.view.w * 40_075 / 2 ** l.view.z).toBeGreaterThan(9); } else expect(l.turn).toBe(0);
  }
});
test('no web address is printed until there is a real public page', () => {
  expect(PUBLIC_PAGE).toBeNull(); expect(pageWords()).toBeNull();
  expect(pageWords('https://example.com/')).toBe('example.com');
  for (const bad of ['', 'soon', 'someone.github.io/rlt', 'expo.dev/abc', 'test.example.com', 'https://example.com/a/very/long/path/that/nobody/types']) expect(pageWords(bad)).toBeNull();
  const src = path.join(__dirname, '../..'), art = fs.readFileSync(path.join(src, 'components/TripCardArt.tsx'), 'utf8');
  expect(art).not.toMatch(/https?:|www\.|\.(com|io|app)\b/);
});
test('no words about the lamps: they never say a street is lit or safe', () => {
  const src = path.join(__dirname, '../../components');
  for (const f of ['PostcardMaker.tsx', 'PostcardPost.tsx', 'PostcardOffer.tsx', 'TripCardArt.tsx']) {
    const said = fs.readFileSync(path.join(src, f), 'utf8').replace(/^import .*$|\/\*[\s\S]*?\*\/|\/\/.*/gm, '').match(/'[^'\n]*'|>[^<{]*</g)!.join(' ');
    expect(said).not.toMatch(/\b(street ?light|street ?lamp|lamps?|well lit|lit up|safe at night)\b/i);
  }
});
const trip = { id: 'a', status: 'complete', activity: 'drive', purpose: null, distance_m: 40_000, new_m: 8000, ended_at: 1_000_000, photos: 0 };
test('a postcard is offered once, soon after the trip, and never while recording or driving', () => {
  const o = { trips: [trip], asked: 0, now: 1_060_000, recording: false, driving: false };
  expect(offerFor(o)).toEqual({ trip: 'a', end: 1_000_000 });
  expect(offerFor({ ...o, asked: 1_000_000 })).toBeNull();
  expect(offerFor({ ...o, recording: true })).toBeNull(); expect(offerFor({ ...o, driving: true })).toBeNull();
  expect(offerFor({ ...o, now: 1_000_001 + OFFER_FOR })).toBeNull();
  expect(offerFor({ ...o, trips: [{ ...trip, status: 'processing' }] })).toBeNull();
  expect(offerFor({ ...o, trips: [{ ...trip, purpose: 'work' as any }] })).toBeNull();
  expect(offerFor({ ...o, trips: [trip, { ...trip, id: 'shop', new_m: 0, ended_at: 1_050_000 }] })).toBeNull(); // the last trip isn't worth one: an older one isn't dug up
});
test('a trip that had to wait for reception is asked about once its roads are in, but not a week later', () => {
  const trip = { id: 'a', status: 'complete', activity: null, purpose: null, distance_m: 40_000, new_m: 9000, ended_at: 1_000_000, photos: 0 };
  const day = 24 * 3600_000, o = { trips: [{ ...trip, ready: 1_000_000 + day }], asked: 0, now: 1_060_000 + day, recording: false, driving: false };
  expect(offerFor(o)).toEqual({ trip: 'a', end: 1_000_000 });
  expect(offerFor({ ...o, trips: [trip] })).toBeNull();
  const late = 1_000_001 + OFFER_WITHIN;
  expect(offerFor({ ...o, trips: [{ ...trip, ready: late }], now: late })).toBeNull();
});
