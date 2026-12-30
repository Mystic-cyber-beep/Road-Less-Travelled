import { nearScreen } from '../../core/pinWall';
import { makeWallScroll } from '../wallScroll';

const at = (y: number, h: number) => ({ nativeEvent: { contentOffset: { x: 0, y }, layoutMeasurement: { width: 400, height: h }, layout: { x: 0, y, width: 400, height: h } } }) as any;

test('a long wall only keeps the pictures around the screen, wherever it is scrolled to', () => {
  const prints = Array.from({ length: 200 }, (_, i) => ({ y: i * 300, h: 290 })), shown = (y: number) => prints.filter((p) => nearScreen(p, { y, h: 800 }));
  for (const y of [0, 5000, 30_000, 59_000]) {
    expect(shown(y).length).toBeLessThanOrEqual(15);
    for (const p of prints) if (p.y < y + 800 && p.y + p.h > y) expect(shown(y)).toContain(p); // never an empty print on the screen
  }
  expect(shown(30_000).some((p) => p.y < 30_000 - 1200)).toBe(true); // ready above and below, for a quick flick
  expect(prints.every((p) => nearScreen(p, { y: 9000, h: 0 }))).toBe(true); // until the page has a size, all of them count
});
test('scrolling is heard at once; many prints being laid out are answered together', () => {
  jest.useFakeTimers();
  const w = makeWallScroll(), f = jest.fn(), stop = w.listen(f);
  w.onScroll(at(500, 800));
  expect(w.screen).toEqual({ y: 500, h: 800 }); expect(f).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 100; i++) w.tell();
  w.onBox(at(210, 9000)); expect(w.box).toBe(210);
  expect(f).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(60); expect(f).toHaveBeenCalledTimes(2);
  stop(); w.onScroll(at(0, 800)); expect(f).toHaveBeenCalledTimes(2);
  jest.useRealTimers();
});
