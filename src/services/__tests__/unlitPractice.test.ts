/** The walkthrough's made-up streets always have a road to light up, at any hour, and a late one waits before it is lit. */
import { getDb } from '../../data/db';
import { store } from '../../state/store';
import { encodePolyline } from '../../core/geo';
import { resetRoadMemory } from '../roadData';
import { unlitToday } from '../unlit';
import { beginUnlit, lateRoads, noonAt, unlitWay } from '../unlitPractice';
import { TripLight, watchTripLight } from '../tripLight';

jest.setTimeout(120_000);
(globalThis as any).fetch = jest.fn(async () => { throw new Error('nothing is asked for'); });
beforeEach(async () => { const db = await getDb(); for (const t of ['explored', 'journeys', 'road_tiles', 'kv']) await db.runAsync(`DELETE FROM ${t}`); resetRoadMemory(); });

test.each([0.2, 5, 11, 17, 23.8])('begun at %s o’clock (UTC): a short daytime walk', async (h) => {
  const now = Date.UTC(2026, 11, 31) + h * 3600_000, here = noonAt(now);
  await beginUnlit(here);
  const u = await unlitToday(here, { now });
  if (u.state !== 'dark') throw new Error(JSON.stringify(u));
  expect(u.pick.mode).toBe('walk'); expect(u.pick.minutes).toBeLessThanOrEqual(25);
  const w = (await unlitWay())!; expect(w.line.length).toBeGreaterThan(3); expect(JSON.stringify(w).length).toBeLessThan(6000);
  await (await getDb()).runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, route, updated_at) VALUES ('w', ?, ?, ?, 'complete', 'passenger', 'walk', ?, 1)", store.get().me.id, now, now + 60_000, JSON.stringify([encodePolyline(w.line)]));
  expect(await unlitToday(here, { now: now + 61_000 })).toMatchObject({ state: 'lit', fresh: true });
});
test('late roads: saving, then waiting for the roads, then lit', async () => {
  const here = noonAt(Date.now()); await beginUnlit(here);
  const said: string[] = [], see = async () => { const u = await unlitToday(here); said.push(`${u.state} ${(u as any).wait ?? ''}`.trim()); };
  let opened: Promise<void> | null = null;
  const all = lateRoads(here, () => { opened = (async () => { await see(); await new Promise((r) => setTimeout(r, 900)); await see(); })(); }, 600);
  await all; await opened; await see();
  expect(said).toEqual(['dark saving', 'dark roads', 'lit']);
});
test('the walk of part 27 is among the streets: they are found, and some are drawn (lit.js asks for that)', async () => {
  const here = noonAt(Date.now()), lat = Math.round(here[1] * 500) / 500, lon = Math.round(here[0] * 500) / 500, db = await getDb(), now = Date.now(); await beginUnlit(here);
  const a = lon - 0.03, way = [[a, lat], [a, lat + 0.002], [a + 0.002, lat + 0.002]] as [number, number][];
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, route, updated_at) VALUES ('w', ?, ?, ?, 'complete', 'passenger', 'walk', 415, ?, 1)", store.get().me.id, now - 300_000, now, JSON.stringify([encodePolyline(way)]));
  let t: TripLight | null = null; const w = watchTripLight('w', false, (x) => { t = x; }, 20_000); await w.look(); w.stop();
  expect(t!.streets).toBe('there'); expect(t!.scene.dim.length + t!.scene.lit.length).toBeGreaterThan(0);
});
