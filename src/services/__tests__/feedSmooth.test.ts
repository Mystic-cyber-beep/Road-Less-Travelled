jest.mock('expo-router', () => ({ router: {} }));
import { needsPlaces } from '../../config/feedLook';
import { pictureUp } from '../../core/pinWall';
import { newPin } from '../../core/pins';
import { leads, lookFrom, marked } from '../leads';
import type { PinsState } from '../pins';
import { makeWallScroll } from '../wallScroll';

const home: [number, number] = [138.6, -34.9], none = new Set<string>();

describe('My Pins only keeps the pictures near the screen', () => {
  const H = 800, CARD = 640, at = (i: number) => ({ y: i * CARD, h: CARD }), count = (y: number, laid = true) => Array.from({ length: 24 }, (_, i) => i).filter((i) => pictureUp(i, laid ? at(i) : null, { y, h: laid ? H : 0 }));
  test('the first drawing puts up three, not all twenty-four', () => expect(count(0, false)).toEqual([0, 1, 2]));
  test('a new one further down waits until it is known where it is', () => expect(pictureUp(30, null, { y: 9000, h: H })).toBe(false));
  test('wherever the page is, the ones on it and two screens either side are up, and never more than eight', () => {
    for (let y = 0; y <= CARD * 24 - H; y += 50) {
      const up = count(y);
      for (let i = 0; i < 24; i++) if (at(i).y < y + H * 3 && at(i).y + CARD > y - H * 2) expect(up).toContain(i);
      expect(up.length).toBeLessThanOrEqual(8);
    }
  });
  test('one far behind is put down, and comes back on the way up', () => { expect(count(0)).toContain(0); expect(count(CARD * 12)).not.toContain(0); expect(count(CARD * 2)).toContain(0); });
  test('scrolling tells the pictures', () => {
    const s = makeWallScroll(); let heard = 0; const stop = s.listen(() => { heard++; });
    s.onScroll({ nativeEvent: { contentOffset: { y: 700 }, layoutMeasurement: { height: H } } } as any);
    expect(heard).toBe(1); expect(s.screen).toEqual({ y: 700, h: H }); stop();
  });
});

describe('finding every place’s photos is done once', () => {
  const found = leads(home, none, null), pin = newPin({ kind: 'place', place: found[2].pin.place as any }, 'p1', 1);
  const pins = { ready: true, boards: [{ id: 'b', name: 'Someday' }], pins: [pin], entries: [{ boardId: 'b', pinId: 'p1', addedAt: 1, dayId: null, ord: 0 }], days: [] } as unknown as PinsState;
  const plain = (xs: any[]) => xs.map(({ go, ...x }) => x);
  test('marking gives what looking again would have', () => {
    const liked = new Set([found[0].key]);
    expect(plain(marked(found, liked, pins))).toEqual(plain(leads(home, liked, pins)));
    expect(marked(found, none, pins).filter((x) => x.pinned)).toHaveLength(1);
  });
  test('only the card that changed is a new one', () => {
    const a = marked(found, none, pins);
    expect(a.filter((x, i) => x !== found[i])).toHaveLength(1);
    const b = marked(found, none, { ...pins, pins: [...pins.pins] }); // the pins are read again each time the page is opened
    expect(b.every((x, i) => x === a[i])).toBe(true);
    expect(marked(found, none, null).every((x, i) => x === found[i])).toBe(true);
  });
  test('it looks again only when you have gone a kilometre', () => {
    const near: [number, number] = [138.605, -34.9], far: [number, number] = [138.7, -34.9];
    expect(lookFrom(null, home)).toBe(home); expect(lookFrom(home, near)).toBe(home); expect(lookFrom(home, far)).toBe(far);
    expect(lookFrom(home, null)).toBe(home); expect(lookFrom(null, null)).toBeNull();
  });
});

describe('the road doesn’t find the older look’s places as well', () => {
  const road = { look: 'road' as const, exploring: false, view: 'feed', focused: false, picked: false, scope: 'all', bare: false };
  test('not for the road itself', () => expect(needsPlaces(road)).toBe(false));
  test('but for every page that shows them', () => {
    for (const x of [{ look: 'print' as const }, { exploring: true }, { view: 'saved' }, { focused: true }, { picked: true }, { scope: 'nearby' }, { bare: true }]) expect(needsPlaces({ ...road, ...x })).toBe(true);
  });
});
