import { LonLat } from '../../core/geo';
import { FOLLOW, beginFollow } from '../followMe';

beforeEach(() => jest.useFakeTimers()); afterEach(() => jest.useRealTimers());
const here: LonLat = [138.8, -34.9];
/** a map that, like the real one, stops any other movement the moment its own following begins, and then keeps the height it has */
function map(zoom: number, find: () => Promise<LonLat | null> = async () => null) {
  const m = { zoom, live: null as LonLat | null, following: false, did: [] as string[], moving: null as any };
  const off = () => stop(), stop = beginFollow({ zoom: () => m.zoom, live: () => m.live, find, go: () => { m.did.push('closer'); m.moving = setTimeout(() => { m.zoom = FOLLOW.to; }, FOLLOW.ms); }, track: () => { clearTimeout(m.moving); m.following = true; m.did.push('follow'); } });
  return { m, off };
}
test('a drive begun from the wide opening view is followed from the street, not from the sky', async () => {
  const { m } = map(9); m.live = here; jest.advanceTimersByTime(FOLLOW.look + FOLLOW.ms + 200);
  expect(m).toMatchObject({ zoom: FOLLOW.to, following: true, did: ['closer', 'follow'] });
});
test('already close: followed at once, at the height somebody chose', () => { const { m } = map(16.2); expect(m).toMatchObject({ zoom: 16.2, following: true, did: ['follow'] }); });
test('nobody knows where they are yet: the map waits, then goes to the first position, or to where the phone finds them', async () => {
  const a = map(6); jest.advanceTimersByTime(30_000); expect(a.m.did).toEqual([]); a.m.live = here; jest.advanceTimersByTime(3000); expect(a.m.did).toEqual(['closer', 'follow']);
  const b = map(6, async () => here); await Promise.resolve(); await Promise.resolve(); jest.advanceTimersByTime(3000); expect(b.m.did).toEqual(['closer', 'follow']);
});
test('a hand on the map, or the end of the trip, calls it off', () => {
  const { m, off } = map(9); m.live = here; jest.advanceTimersByTime(FOLLOW.look + 100); off(); jest.advanceTimersByTime(60_000); expect(m.following).toBe(false); expect(jest.getTimerCount()).toBeLessThanOrEqual(1);
});
