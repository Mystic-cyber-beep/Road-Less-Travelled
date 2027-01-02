/**
 * "Where am I" when the phone can't say (seen on the emulator in build 117: location allowed, no fresh
 * fix, and the planner blamed the permission). It must give up in seconds, use the phone's own recent
 * fix, and tell the truth about why.
 */
jest.mock('../planner', () => ({ placesFor: async () => ({ places: [], offline: true }), exploredNear: async () => 0 }));
import * as Location from 'expo-location';
import { FIND_MS, getHere, noLocationReason } from '../exploreActions';
import { planOutings } from '../outings';
import { DEFAULT_PREFS } from '../../core/outings';
import { mapState } from '../../state/mapState';

const fix = (lon: number, lat: number) => ({ coords: { longitude: lon, latitude: lat }, timestamp: Date.now() }) as any;
const HILLS: [number, number] = [138.8, -35.02];
/** The phone's last fix is this many minutes old; asking for a new one never answers. */
function silentPhone(ageMin: number | null) {
  jest.spyOn(Location, 'getLastKnownPositionAsync').mockImplementation(async (o?: any) =>
    (ageMin != null && ageMin * 60_000 <= (o?.maxAge ?? Infinity) ? fix(...HILLS) : null));
  jest.spyOn(Location, 'getCurrentPositionAsync').mockImplementation(() => new Promise(() => {}));
}
const allowed = (granted: boolean) => {
  jest.spyOn(Location, 'getForegroundPermissionsAsync').mockResolvedValue({ granted } as any);
  jest.spyOn(Location, 'requestForegroundPermissionsAsync').mockResolvedValue({ granted } as any);
};
const settle = async <T>(p: Promise<T>) => { const r = p.then((value) => ({ value }), (error) => ({ error })); await jest.advanceTimersByTimeAsync(FIND_MS + 30_000); return r as Promise<{ value?: T; error?: Error }>; };

beforeEach(() => { jest.useFakeTimers(); mapState.userPos = null; mapState.zoom = 2; allowed(true); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

test('a phone that never answers: gives up in seconds and uses its fix from ten minutes ago', async () => {
  silentPhone(10);
  expect((await settle(getHere())).value).toEqual(HILLS);
});

test('an old fix is never passed off as where you are now', async () => {
  silentPhone(300);
  expect((await settle(getHere())).value).toBeNull();
  const plan = (await settle(planOutings(DEFAULT_PREFS, () => {}))).value!;
  expect(plan.from).toEqual(HILLS);
  expect(plan.exact).toBe(false);
  expect(plan.measuredFrom).toBe('where your phone last knew you were');
});

test('location allowed but nothing known: says so, without blaming the permission', async () => {
  silentPhone(null);
  const { error } = await settle(planOutings(DEFAULT_PREFS, () => {}));
  expect(error?.message).toContain('couldn’t work out where you are');
  expect(error?.message).not.toMatch(/allow/i);
});

test('location not allowed: says that instead', async () => {
  silentPhone(null); allowed(false);
  expect((await settle(noLocationReason())).value).toContain('isn’t allowed');
});

describe('"Follow my location"', () => {
  const NOW: [number, number] = [138.6, -35.4];
  test('a place from before is never passed off as where they are now: Location was off and on, and the phone can’t say yet', async () => {
    silentPhone(10); mapState.userPos = HILLS;
    expect((await settle(getHere({ now: true }))).value).toBeNull(); expect((await settle(getHere())).value).toEqual(HILLS);
    allowed(false); expect((await settle(getHere({ now: true }))).value).toBeNull();
  });
  test('the phone is asked, with its GPS, and its answer is what is used', async () => {
    silentPhone(1); mapState.userPos = HILLS; const ask = jest.spyOn(Location, 'getCurrentPositionAsync').mockResolvedValue(fix(...NOW));
    expect((await settle(getHere({ now: true }))).value).toEqual(NOW); expect(ask).toHaveBeenCalledTimes(1); expect(ask.mock.calls[0][0]).toMatchObject({ accuracy: Location.Accuracy.High });
  });
  test('the button asks that way, and takes the map there', () => {
    const s: string = require('fs').readFileSync(require('path').join(__dirname, '../../app/(tabs)/index.tsx'), 'utf8'), press = s.slice(s.indexOf('testID="map-follow"')).slice(0, 900);
    expect(press).toContain('getHere({ now: true })'); expect(press).toContain('noLocationReason()'); expect(press).toContain('comeCloser(here');
  });
});
