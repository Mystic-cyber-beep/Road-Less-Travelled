/** Kara parked behind her daughter's work (2 January, 1.0.197): no "You made it", nothing to press, and then a trip still recording on the map. Made-up streets. */
import { LonLat } from '../../core/geo';
import { m } from '../../core/__tests__/helpers';
import type { NavFix } from '../../core/navigation';
import { endGuidance, guidance, imHere, onFix, startGuidance, tick } from '../guidance';
import { NoRoute } from '../routing';

const settle = () => new Promise((r) => setImmediate(r));
// 2 km north to the front door; the car park is 100 m to the side and a little behind, by another street
const line = Array.from({ length: 101 }, (_, i) => m(0, i * 20)), TO = m(0, 2000), BEHIND: [number, number] = [100, 2030];
const route = { line, distance: 2000, duration: 150, steps: [{ turn: 'start', at: 0 }, { turn: 'arrive', at: 2000 }], notices: [], by: 'x', credit: 'x', at: 0 } as any;
let t = 0, asked = 0; const said: string[] = [];
function rnd(s: number) { return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
const hear = async (at: LonLat, o: Partial<NavFix> = {}) => { t += 1000; onFix({ t, lonlat: at, acc: 6, speed: 14, heading: 0, ...o }, t); await settle(); const l = guidance()?.line; if (l && said[said.length - 1] !== l) said.push(l); };
const round = async () => { await along(0, 1900); for (let x = 8; x <= 100; x += 8) await hear(m(x, 1900), { speed: 8, heading: 90 }); for (let y = 1908; y <= 2030; y += 8) await hear(m(100, y), { speed: 8, heading: 0 }); };
const along = async (from: number, to: number, v = 14, o: Partial<NavFix> = {}) => { for (let y = from; y <= to; y += v) await hear(m(0, y), { speed: v, ...o }); };
/** Between walls: 20 to 60 m out, each reading pulled about from the last, with speeds from 0 to 6 that nobody is doing. */
async function walls(at: [number, number], secs: number, seed = 1, until?: () => boolean) {
  const r = rnd(seed); let dx = 0, dy = 0, moving = 0;
  for (let i = 0; i < secs; i++) {
    dx += -dx / 5 + (r() - 0.5) * 40; dy += -dy / 5 + (r() - 0.5) * 40;
    await hear(m(at[0] + dx, at[1] + dy), { acc: 20 + r() * 40, speed: r() * 6, heading: r() * 360 }); if (guidance()!.moving) moving++;
    if (until?.()) return { secs: i + 1, moving };
  }
  return { secs, moving };
}
beforeEach(() => {
  require('expo-location').watchPositionAsync = async () => ({ remove() {} }); t = 0; asked = 0; said.length = 0;
  startGuidance({ name: 'Made-up Works', to: TO }, route, { now: 0, by: { name: 'this phone', onPhone: true, route: async () => { asked++; throw new NoRoute('none'); } } as any });
});
afterEach(() => endGuidance());

test.each([1, 2, 3, 4, 5, 6])('parked between walls behind the building: asked within a minute and told within five, pressable as soon as it is asked (%i)', async (seed) => {
  await round(); expect(guidance()).toMatchObject({ beside: false, moving: true }); expect(guidance()!.view.phase).not.toBe('arrived');
  const first = await walls(BEHIND, 300, seed, () => guidance()!.beside || guidance()!.view.phase === 'arrived');
  expect(first.secs).toBeLessThan(90); expect(guidance()!.moving).toBe(false);
  const lines = said.length, then = await walls(BEHIND, 300, seed + 50, () => guidance()!.view.phase === 'arrived');
  expect(first.secs + then.secs).toBeLessThan(300); expect(guidance()!.view.phase).toBe('arrived');
  expect(said.slice(lines).filter((x) => /route/.test(x)).length).toBeLessThan(3); expect(said[said.length - 1]).toBe('You’re at Made-up Works');
});
test('a new way found close by, and parked before the end of it: told all the same', async () => {
  endGuidance(); t = 0; const back = { ...route, line: [m(100, 1900), m(0, 1900), TO], distance: 200, steps: [{ turn: 'start', at: 0 }, { turn: 'arrive', at: 200 }] };
  startGuidance({ name: 'Made-up Works', to: TO }, route, { now: 0, by: { name: 'this phone', onPhone: true, route: async () => { asked++; return back; } } as any });
  await round(); expect(asked).toBeGreaterThan(0); await walls(BEHIND, 300, 9, () => guidance()!.view.phase === 'arrived'); expect(guidance()!.view.phase).toBe('arrived');
});
test('a good signal, in the side street: told within two minutes', async () => {
  await along(0, 1990, 14); for (let x = 0; x < 110; x += 8) await hear(m(x, 1990), { speed: 8, heading: 90 });
  for (let i = 0; i < 110 && guidance()!.view.phase !== 'arrived'; i++) await hear(m(110 + (i % 3), 1990), { speed: 0, heading: null });
  expect(guidance()!.view.phase).toBe('arrived');
});
test('a red light, or a slow queue, on the way in: never told they are there', async () => {
  await along(0, 1860); for (let i = 0; i < 120; i++) { await hear(m(i % 3, 1860 + (i % 2)), { speed: 0, heading: null }); expect(guidance()!.view.phase).toBe('following'); if (i < 40) expect(guidance()!.beside).toBe(false); }
  await along(1865, 1900, 5); // and then a queue, a car length at a time
  for (let y = 1900; y < 1950; y += 6) for (let i = 0; i < 20; i++) { await hear(m(0, y), { speed: i < 2 ? 3 : 0, heading: 0 }); expect(guidance()!.view.phase).toBe('following'); }
  expect(asked).toBe(0);
});
test('so long in a queue that it was taken for parked: driving on towards it carries on with the directions; driving off afterwards doesn’t', async () => {
  await along(0, 1870); for (let i = 0; i < 200; i++) await hear(m(0, 1870), { speed: 0, heading: null }); expect(guidance()!.view.phase).toBe('arrived');
  await along(1872, 1930, 8); expect(guidance()!.view.phase).toBe('following');
  for (let i = 0; i < 200; i++) await hear(m(0, 1930), { speed: 0, heading: null }); expect(guidance()!.view.phase).toBe('arrived');
  for (let y = 1930; y > 1500; y -= 12) await hear(m(0, y), { speed: 12, heading: 180 }); expect(guidance()!.view.phase).toBe('arrived');
});
test('“Yes, I’m here” is believed at once; a garage with no signal is asked about, never decided', async () => {
  await along(0, 1900); for (let i = 0; i < 300; i++) tick((t += 1000)); expect(guidance()!.view.phase).toBe('following'); expect(guidance()!.beside).toBe(true);
  imHere(t); expect(guidance()!.view.phase).toBe('arrived'); expect(guidance()!.nav.short).toBe(0);
});
test('not asked of somebody parked far off, about to set out from next door, or passing on the way to somewhere else first', async () => {
  await along(0, 1000); for (let i = 0; i < 300; i++) await hear(m(0, 1000), { speed: 0, heading: null }); expect(guidance()).toMatchObject({ beside: false, view: { phase: 'following' } });
  endGuidance(); t = 0; const near = line.slice(94); startGuidance({ name: 'x', to: TO }, { ...route, line: near, distance: 120 }, { now: 0, by: null });
  for (let i = 0; i < 300; i++) await hear(m(0, 1880), { speed: 0, heading: null }); expect(guidance()).toMatchObject({ beside: false }); expect(guidance()!.view.phase).not.toBe('arrived');
  endGuidance(); t = 0; startGuidance({ name: 'x', to: TO }, { ...route, stops: [{ along: 1980, name: 'first', at: m(0, 1980) }] }, { now: 0, by: null }); await along(0, 1880); for (let i = 0; i < 200; i++) await hear(m(0, 1880), { speed: 0, heading: null }); expect(guidance()).toMatchObject({ beside: false });
});
