/** Save pressed after hours of driving: the light-up page draws the way from the raw line, and never stops answering while it makes it small enough. */
import { AppState } from 'react-native';
import { LonLat, simplify } from '../../core/geo';
import { flat } from '../../core/unlit';
import { getDb } from '../../data/db';
import { store } from '../../state/store';
import { heardAt, lightDue, lightNow, tripLight } from '../tripLight';
import { longest } from './ownTime';

jest.setTimeout(60_000);
/** `km` of bends with a position every 15 m, each a few metres out, as a phone records it. */
const drive = (km: number): LonLat[] => { let a = 0.6, x = 0, y = 0, seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5; return Array.from({ length: Math.round(km * 1000 / 15) }, (_, i) => { a += r() * 0.12 + Math.sin(i / 900) * 0.004; x += Math.cos(a) * 15; y += Math.sin(a) * 15; return [138 + (x + r() * 6) / 91_000, -34.5 + (y + r() * 6) / 110_900] as LonLat; }); };
const begin = async (id: string, line: LonLat[]) => {
  (AppState as any).currentState = 'active'; const db = await getDb(); await db.runAsync('DELETE FROM journeys');
  await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, updated_at) VALUES (?, ?, 1000, 900000, 'processing', 'driver', 'drive', 1, 1)", id, store.get().me.id);
  heardAt({ t: 1, lon: 0, lat: 0, speed: 0, acc: 5 }); for (let s = 70; s >= 0; s -= 2) heardAt({ t: Date.now() - s * 1000, lon: 0, lat: 0, speed: 0, acc: 5 }); expect(lightNow(id, line, false)).toBe(true);
};
const near = (p: number[], l: number[][]) => Math.min(...l.slice(1).map((b, i) => { const a = l[i], dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy); }));

test('a drive of 300 km: the app is held up no longer than a tap can wait, however often it is looked at', async () => {
  const line = drive(300); await tripLight('none'); await begin('far', line);
  expect((await longest(() => Promise.all([tripLight('far'), tripLight('far'), tripLight('far')]))).most).toBeLessThan(150);
  expect((await longest(async () => { simplify(line, 6); })).most).toBeGreaterThan(150); // thinned in one go, it would be noticed
});
test('and the line is the one it always drew, as far as an eye can tell', async () => {
  const line = drive(120); await begin('same', line);
  const runs = (await tripLight('same'))!.scene.runs!; expect(runs).toHaveLength(1);
  let k = 1, was = simplify(line, 6); while (was.length > 80 && k < 800) was = simplify(line, 6 * (k *= 1.6));
  const old = was.map((p) => flat(line[0], p)), xs = old.map((p) => p[0]), ys = old.map((p) => p[1]), size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  expect(runs[0].length).toBeLessThanOrEqual(80); expect(runs[0].length).toBeGreaterThan(8);
  expect(Math.max(...runs[0].map((p) => near(p, old)), ...old.map((p) => near(p, runs[0]))) / size).toBeLessThan(0.006); // two dots of a picture 390 wide
});
test('what the map had is only read, never changed; a hole in it stays a hole', async () => {
  const a = drive(5), line = [...a, ...a.map((p) => [p[0] + 1, p[1]] as LonLat)], was = JSON.stringify(line); await begin('read', line);
  expect((await tripLight('read'))!.scene.runs).toHaveLength(2);
  await (await getDb()).runAsync("UPDATE journeys SET status = 'complete', ended_at = ?", Date.now() - 3600_000); expect(await lightDue()).toBe('read');
  expect(JSON.stringify(line)).toBe(was);
});
