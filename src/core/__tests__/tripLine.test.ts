import { LonLat, haversine } from '../geo';
import { PIECE, recent, tripLine } from '../tripLine';
import { behind, fadingTrail } from '../vehicleMarkers';

const M = 1 / 111_195, at = (i: number, step = 14): LonLat => [138.7 + 0.004 * Math.sin(i / 40), -34.9 + i * step * M];
const drive = (n: number, step = 14) => Array.from({ length: n }, (_, i) => at(i, step));
const line = (text: string): LonLat[] => { const f = JSON.parse(text).features; expect(f.length).toBeLessThan(2); return f[0]?.geometry.coordinates ?? []; };
/** both pieces, which must meet at exactly one point */
const joined = (d: { older: string; newest: string }) => { const a = line(d.older), b = line(d.newest); if (!a.length) return b; if (b.length) expect(b[0]).toEqual(a[a.length - 1]); return [...a, ...b.slice(1)]; };

test('together the two pieces are the very line there was before, at every length and height, with one shared point and no gap', () => {
  const all = drive(700), l = tripLine();
  for (let n = 0; n <= 700; n += 7) for (const [body, more] of [[20, 0], [20, 450], [200, 300], [3000, 0]]) expect(joined(l.draw('a', all.slice(0, n), body, more))).toEqual(behind(all.slice(0, n), body, more));
});
test('slow walking, standing about, and a long jump over a gap are drawn as before too', () => {
  const l = tripLine(), walk = drive(400, 1.5), jump = [...drive(300), ...drive(200).map(([x, y]): LonLat => [x + 0.3, y])], stood = [...drive(200), ...Array.from({ length: 300 }, () => at(199))];
  for (const t of [walk, jump, stood]) for (let n = 2; n <= t.length; n += 11) expect(joined(l.draw(`w${t.length}`, t.slice(0, n), 25, 200))).toEqual(behind(t.slice(0, n), 25, 200));
});
test('what is handed over for a new position doesn’t grow with the drive: the older piece is the same one, untouched', () => {
  const all = drive(14_400), l = tripLine(); let changed = 0, was = '', longest = 0;
  for (let n = 14_000; n <= 14_400; n++) { const d = l.draw('a', all.slice(0, n), 25, 450); if (was && d.older !== was) changed++; was = d.older; longest = Math.max(longest, line(d.newest).length); }
  expect(changed).toBeLessThanOrEqual(4); expect(longest).toBeLessThan(PIECE + 50);
});
test('a second look at the same positions does nothing at all', () => { const all = drive(500), l = tripLine(), a = l.draw('a', all, 25, 0); expect(l.draw('a', all, 25, 0)).toBe(a); });
test('points put right from what was saved are drawn right; and if none has really changed, nothing is handed over again', () => {
  const all = drive(900), l = tripLine(), a = l.draw('a', all, 25, 0), same = all.map((p): LonLat => [p[0], p[1]]), b = l.draw('a', same, 25, 0); expect(b.older).toBe(a.older);
  const fixed = same.map((p, i): LonLat => (i === 130 ? [p[0] + 0.0001, p[1]] : [p[0], p[1]])); // read again: every point is a new one 
  expect(joined(l.draw('a', fixed, 25, 0))).toEqual(behind(fixed, 25, 0));
  const fewer = fixed.filter((_, i) => i % 3).map((p): LonLat => [p[0], p[1]]); expect(joined(l.draw('a', fewer, 25, 0))).toEqual(behind(fewer, 25, 0));
});
test('another trip starts from nothing', () => { const l = tripLine(); l.draw('a', drive(900), 25, 0); const b = drive(300, 9); expect(joined(l.draw('b', b, 25, 0))).toEqual(behind(b, 25, 0)); expect(joined(l.draw('b', [], 25, 0))).toEqual([]); });
test('the trail behind you is the same from only the last stretch, however long the drive', () => {
  const all = drive(5000); for (const m of [30, 120, 450]) { const r = recent(all, 150 + m); expect(r.length).toBeLessThan(80); expect(fadingTrail(behind(r, 60), m)).toEqual(fadingTrail(behind(all, 60), m)); }
  expect(recent(drive(3), 9999)).toHaveLength(3); expect(haversine(recent(all, 100)[0], all[4999])).toBeGreaterThan(100);
});
test('on the map: two pieces that keep their ids, drawn again only for the trip’s own changes, and not while the app is away', () => {
  const s: string = require('fs').readFileSync(require('path').join(__dirname, '../../components/MapPeople.tsx'), 'utf8'), t = s.slice(s.indexOf('export function TrackLine'), s.indexOf('export function MeMarker'));
  expect(t.match(/<MapSource id="[^"]+"/g)).toEqual(['<MapSource id="rlt-track"', '<MapSource id="rlt-track-now"']); expect(t).toContain('id="rlt-track-line"'); expect(t).toContain('id="rlt-track-now-line"');
  expect(s).not.toMatch(/useApp\(\(s\) => s\.recording\)/); expect(s).toMatch(/!front/);
});
