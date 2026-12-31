/** The top of Journeys says what Profile and the pages of days say, in every case somebody can be in. */
import { sumDriveTime } from '../driveTime';
import { journeysTop } from '../journeysTop';
import { setUnits } from '../units';

const now = new Date(2026, 5, 20, 18).getTime(), H = 3600_000, at = (days: number, h = 8) => new Date(2026, 5, 20 - days, h).getTime();
const trip = (days: number, km: number, min: number, x: object = {}) => ({ started_at: at(days), ended_at: at(days) + 2 * H, status: 'complete', distance_m: km * 1000, activity: 'drive', moving_ms: min * 60_000, est_ms: 0, ...x });
const top = (js: any[], any = true) => { const { headline, facts } = journeysTop(js, any, now); return [headline.replace(/\u00A0/g, ' '), ...facts.map((f) => `${f.value} ${f.what}`)]; };
beforeEach(() => setUnits('km')); afterAll(() => setUnits('auto'));

test('kilometres over the days, today, the hours at the wheel and the way on foot', () => {
  const js = [trip(0, 10, 25), trip(1, 80, 100), trip(1, 2.4, 30, { activity: 'walk', started_at: at(1, 14), ended_at: at(1, 15) }), trip(9, 110, 80)];
  expect(top(js)).toEqual(['202 km over 3 days', '10 km today', '3 h 25 min driving', '2.4 km on foot']);
  expect(sumDriveTime(js.filter((j) => j.activity === 'drive')).movingMs).toBe(205 * 60_000);
});
test('no trips yet, none today, none finished, and one too short to measure', () => {
  expect(top([], false)).toEqual(['']); expect(top([trip(3, 0, 0, { status: 'recording', ended_at: null })])).toEqual(['Your first road is on its way']);
  expect(top([trip(1, 12.4, 20)])).toEqual(['12 km over 1 day', '0 km today', '20 min driving']);
  expect(top([trip(0, 0.2, 0)])).toEqual(['1 trip over 1 day', '0.2 km today']);
});
test('only walks on the page: their time, because their distance is the big line', () => {
  expect(top([trip(0, 3, 40, { activity: 'walk' }), trip(2, 4, 50, { activity: 'walk' })])).toEqual(['7 km over 2 days', '3 km today', '1 h 30 min walking']);
});
test('the same drive recorded twice counts once, and one still waiting for reception counts', () => {
  expect(top([trip(0, 40, 60), trip(0, 40, 60), trip(1, 10, 60, { status: 'pending' })])).toEqual(['50 km over 2 days', '40 km today', '2 h driving']);
});
test('in miles, and after years', () => {
  setUnits('mi'); expect(top([trip(0, 16.09344, 30)])).toEqual(['10 mi over 1 day', '10 mi today', '30 min driving']);
  expect(top(Array.from({ length: 900 }, (_, i) => trip(i, 16.09344, 90)))[2]).toMatch(/^1[ ,.]?350 h driving$/);
});
