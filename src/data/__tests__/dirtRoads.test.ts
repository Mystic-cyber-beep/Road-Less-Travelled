/** The dirt roads near Adelaide: unsealed, public, near enough, with where it was read, and words that say to check first. */
import { LonLat, bboxOf, haversine } from '../../core/geo';
import { legEstimate } from '../../core/outings';
import { DIRT_ROADS, ROADS_MAP, ROADS_READ, ROADS_TILES, dirtDrives, dirtLine } from '../dirtRoads';
import { stopWarning } from '../../core/stopWarnings';
import { SCENIC_DRIVES } from '../scenicDrives';

const ADELAIDE: LonLat = [138.6007, -34.9285];
const length = (l: LonLat[]) => l.slice(1).reduce((s, p, i) => s + haversine(l[i], p), 0) / 1000;
const off = (p: LonLat, l: LonLat[]) => Math.min(...l.slice(1).map((b, i) => { const a = l[i], k = Math.cos((p[1] * Math.PI) / 180), dx = (b[0] - a[0]) * k, dy = b[1] - a[1], f = Math.max(0, Math.min(1, (((p[0] - a[0]) * k * dx) + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return haversine(p, [a[0] + (b[0] - a[0]) * f, a[1] + dy * f]); }));

test('twelve or more, each once, and all of them among the scenic drives', () => {
  expect(DIRT_ROADS.length).toBeGreaterThanOrEqual(12);
  expect(new Set(DIRT_ROADS.map((d) => d.id)).size).toBe(DIRT_ROADS.length); expect(new Set(DIRT_ROADS.map((d) => d.name)).size).toBe(DIRT_ROADS.length);
  for (const d of dirtDrives()) expect(SCENIC_DRIVES.filter((x) => x.id === d.id)).toHaveLength(1);
});
test.each(DIRT_ROADS.map((d) => [d.name, d] as const))('%s', (_n, d) => {
  const drive = dirtDrives().find((x) => x.id === `scenic:${d.id}`)!, line = dirtLine(drive.id)!;
  // a road the map calls a road, mostly unsealed; what the map doesn't say is said
  expect(['minor', 'tertiary', 'minor and tertiary']).toContain(d.road); expect(d.dirt).toBeGreaterThan(65); expect(drive.unsealed).toBe(true);
  expect(drive.check).toContain(d.dirt === 100 ? 'Unsealed all the way' : d.unsaid ? `about ${d.unsaid}%` : `${d.dirt}% of it is unsealed`);
  // both ends are near Adelaide
  for (const p of [d.from, d.to]) expect(haversine(ADELAIDE, p)).toBeLessThan(85_000);
  expect(legEstimate(ADELAIDE, d.from).min).toBeLessThanOrEqual(90);
  // its real shape: as long as we say, and every point of it on the road
  expect(Math.abs(length(line) - d.km)).toBeLessThan(1); for (const p of [d.from, ...d.via, d.to]) expect(off(p, line)).toBeLessThan(150);
  // where it was read, and when
  expect(drive.source!.url).toMatch(/^https:\/\/www\.openstreetmap\.org\/#map=/); expect(drive.checked).toBe(ROADS_READ);
  const [z, lat, lon] = drive.source!.url.split('=')[1].split('/').map(Number), b = bboxOf(line); expect(z).toBe(14); expect(lon).toBeGreaterThan(b.minLon - 0.01); expect(lon).toBeLessThan(b.maxLon + 0.01); expect(lat).toBeGreaterThan(b.minLat - 0.01); expect(lat).toBeLessThan(b.maxLat + 0.01);
  // the short warning the page makes of it says what we know, and no more
  expect(stopWarning(['Unsealed road.', drive.check])!.text).toBe('Unsealed road');
  // the words: check first, again after rain, and nobody is told to speed, or to stop on a road
  expect(drive.check).toMatch(/check conditions/); expect(drive.check).toMatch(/after rain/); if (!d.driven) expect(drive.unseen).toMatch(/^We haven’t driven this one yet\. .*steep or rough.*ordinary car is fine\.$/); else expect(drive.unseen).toBeUndefined();
  expect(`${d.why} ${drive.check}`).not.toMatch(/\b(fast|speed|flat out|race|drift|slide|pull over|park on|stop on)\b/i); expect(d.why).toMatch(/\.$/); expect(d.why.length).toBeLessThanOrEqual(85);
});
test('the copy of the map that was read is written down', () => { expect(ROADS_MAP).toMatch(/^2026-12-\d\d$/); expect(ROADS_TILES).toContain(ROADS_MAP.replace(/-/g, '')); expect(dirtLine('scenic:not-one')).toBeNull(); });
