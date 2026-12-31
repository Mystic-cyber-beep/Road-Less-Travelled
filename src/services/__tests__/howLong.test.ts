/** "How long have you got?" at public places, with the bundled places only. */
import { LonLat } from '../../core/geo';
import { UNROUTED_PAD } from '../../core/gemFit';
import { QUARTER, backByCount, firstBackBy, headBackAt, minutesLeft, roughly } from '../../core/headBack';
import { fitsIn, fitsNear, forgetReminder, headBack, reachNear, remindMe, stillFits } from '../howLong';
import { BUDGET_STEPS } from '../../core/outings';
import { photoTaste } from '../catalogue';
import { photoName } from '../placeGallery';

const AT: Record<string, LonLat> = { henley: [138.4935, -34.92], semaphore: [138.482, -34.839], stirling: [138.716, -35.0042], glenelg: [138.512, -34.98], sydney: [151.2093, -33.8688], ubud: [115.2625, -8.5069], remote: [134.755, -29.013] };
const g = globalThis as any, MIN = 60_000, T0 = new Date(2026, 11, 30, 10, 7).getTime();
const DAY = Date.parse('2026-12-30T00:30:00Z'), NIGHT = Date.parse('2026-12-30T12:00:00Z'); // 11 am and 10:30 pm in Adelaide

test.each(Object.keys(AT).flatMap((k) => [30, 60, 120, 240].map((m) => [k, m] as [string, number])))('%s with %i minutes: everything offered fits and is checked, photos first', async (k, m) => {
  const r = await fitsNear(AT[k], m, DAY);
  for (const f of r.list) {
    expect(f.gem.verdict).toBe('verified'); if (f.photo) expect(f.photo.credit).toBeTruthy();
    expect(f.gem.fit.totalMin).toBeLessThanOrEqual(m);
    const until = T0 + m * MIN, turn = headBack(f, until);
    expect(turn + Math.ceil(f.homeMin * UNROUTED_PAD) * MIN).toBeLessThanOrEqual(until - (f.gem.fit.parts.buffer <= 2 ? 2 : 5) * MIN); // home with a margin
    expect(turn - T0).toBeGreaterThan(f.gem.driveMin * MIN); // and time to have been there at all
  }
  expect(r.list.map((f) => !f.photo)).toEqual(r.list.map((f) => !f.photo).sort());
  if (r.next) { expect(r.list).toEqual([]); expect(r.next.minutes).toBeGreaterThan(m); expect(r.next.list.length).toBeGreaterThan(0); for (const f of r.next.list) expect(f.gem.fit.totalMin).toBeLessThanOrEqual(r.next.minutes); }
  if (k === 'remote') expect(r).toEqual({ list: [], next: null, dark: false });
});
test('four hours in Adelaide gives a real choice, and more time never gives less', async () => {
  const [a, b] = [await fitsNear(AT.henley, 60, DAY), await fitsNear(AT.henley, 240, DAY)];
  expect(b.list.length).toBeGreaterThanOrEqual(4); expect(b.list.length).toBeGreaterThanOrEqual(a.list.length);
});
test('dragging the bar: every step answers from what was worked out once, and quickly', async () => {
  for (const k of ['henley', 'stirling', 'sydney', 'ubud']) {
    const r = await reachNear(AT[k], DAY);
    let had = 0;
    const began = performance.now();
    for (const m of BUDGET_STEPS) {
      const a = fitsIn(r, m);
      expect(a.list.length).toBeGreaterThanOrEqual(had); had = a.list.length; // more time never gives less
      expect(new Set(a.list.map((f) => f.gem.place.id)).size).toBe(a.list.length);
      for (const f of a.list) expect(f.gem.fit.totalMin).toBeLessThanOrEqual(m);
      if (!a.list.length && r.all.length) { expect(a.next!.minutes).toBeGreaterThan(m); expect(fitsIn(r, a.next!.minutes).list).toEqual(a.next!.list); }
    }
    expect((performance.now() - began) / BUDGET_STEPS.length).toBeLessThan(40);
  }
});
test('half an hour by the beach finds the beach; a quarter of an hour is a quick look at it; a day goes further out', async () => {
  const r = await reachNear(AT.henley, DAY), [q, half, day] = [15, 30, 480].map((m) => fitsIn(r, m));
  for (const [a, m] of [[q, 15], [half, 30]] as const) for (const f of a.list) { const p = f.gem.fit.parts; expect(p.stay).toBeGreaterThanOrEqual(Math.max(5, p.drive / 2)); expect(p.drive + p.walk + p.stay + p.buffer).toBe(f.gem.fit.totalMin); expect(f.gem.fit.totalMin).toBeLessThanOrEqual(m); }
  // standing on the sand
  for (const f of [q, half]) { expect(f.next).toBeNull(); expect(f.list[0].gem.place.name).toBe('Henley Beach'); }
  const far = (a: typeof day) => Math.max(...a.list.slice(0, 6).map((f) => f.gem.fit.totalMin));
  expect(far(day)).toBeGreaterThan(150);
});
test('nobody is sent down a track or into a park in the dark', async () => {
  const r = await fitsNear(AT.henley, 240, NIGHT);
  expect(r.dark).toBe(true);
  for (const f of r.list) { expect(f.dark).toBe(true); expect(f.gem.fit.parts.walk).toBe(0); expect(['beach', 'lookout', 'scenic']).toContain(f.gem.place.kind); }
  for (const f of (await fitsNear(AT.henley, 240, DAY)).list) { expect(f.dark).toBe(false); expect(new Date(f.sunset!).toISOString()).toMatch(/^2026-12-30T(09|10):/); }
});
test('as time goes by, what no longer fits drops out', async () => {
  const { list } = await fitsNear(AT.henley, 240, DAY);
  const f = list[0]; expect(stillFits(f, f.gem.fit.totalMin)).toBe(true); expect(stillFits(f, f.gem.fit.totalMin - 1)).toBe(false);
});
test('the times', () => {
  expect(headBackAt(T0 + 120 * MIN, 20, 8)).toBe(new Date(2026, 11, 30, 11, 30).getTime()); // 12:07, less 25 and 8, rounded earlier
  expect(firstBackBy(T0)).toBe(new Date(2026, 11, 30, 10, 45).getTime());
  const last = firstBackBy(T0) + (backByCount(T0) - 1) * QUARTER; // up to twelve hours away, never more
  expect(last - T0).toBeLessThanOrEqual(12 * 60 * MIN); expect(last + QUARTER - T0).toBeGreaterThan(12 * 60 * MIN);
  expect(minutesLeft(T0 + 59_999, T0)).toBe(0);
});
test('a rough time never says less', () => { expect([58, 60, 69, 141].map(roughly)).toEqual(['1 h', '1 h', '1 h 10 min', '2 h 25 min']); });
describe('the reminder', () => {
  beforeEach(() => { g.__notifications = []; });
  test('one, only when asked for, replaced by the next and gone when switched off', async () => {
    expect(g.__notifications).toEqual([]);
    const at = Date.now() + 90 * MIN;
    expect(await remindMe({ id: 'a', name: 'Semaphore Beach', at })).toBe(true);
    expect(await remindMe({ id: 'b', name: 'Port Willunga', at })).toBe(true);
    expect(g.__notifications).toHaveLength(1);
    expect(g.__notifications[0].content.title).toMatch(/^Head back by /); expect(g.__notifications[0].content.body).toContain('Port Willunga');
    expect(g.__notifications[0].trigger.date.getTime()).toBe(at - 5 * MIN); expect(g.__notifications[0].trigger.repeats).toBeUndefined();
    await forgetReminder(); expect(g.__notifications).toEqual([]);
  });
  test('never one for a time that has come', async () => { expect(await remindMe({ id: 'a', name: 'x', at: Date.now() + 2 * MIN })).toBe(false); expect(g.__notifications).toEqual([]); });
});
test('a dull photo never leads: another photo or the piece of map does, and the best ones come first', async () => {
  const r = await reachNear(AT.henley, DAY);
  for (const f of r.all) if (f.photo) expect(photoTaste(photoName(f.photo))).not.toBe('dull');
  expect(r.all.find((f) => f.gem.place.name === 'Norton Summit Road')?.photo ?? null).toBeNull();
  for (const m of [60, 120, 240, 480]) { const l = fitsIn(r, m).list, any = l.some((f) => f.photo && photoTaste(photoName(f.photo)) === 'best'); if (any) expect(photoTaste(photoName(l[0].photo!))).toBe('best'); }
});
test('a beach they already know is still somewhere to go when nothing new is close enough', async () => {
  const r = await reachNear(AT.henley, DAY), known = { ...r, all: r.all.map((f) => ({ ...f, been: true })) };
  expect(fitsIn(known, 15).list[0].gem.place.name).toBe('Henley Beach');
});
