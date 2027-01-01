import { LonLat, haversine } from '../geo';
import { OVERLAP_MS, PIECE, REACH_M, REACH_PAUSED_M, recent, tripLine as make, upToThem } from '../tripLine';
import { behind, fadingTrail } from '../vehicleMarkers';

const M = 1 / 111_195, at = (i: number, step = 14): LonLat => [138.7 + 0.004 * Math.sin(i / 40), -34.9 + i * step * M];
const drive = (n: number, step = 14) => Array.from({ length: n }, (_, i) => at(i, step));
const line = (text: string): LonLat[] => { const f = JSON.parse(text).features; expect(f.length).toBeLessThan(2); return f[0]?.geometry.coordinates ?? []; };
/** both pieces as one: the newest begins on the older one, at its end or (for a moment after a stretch has changed sides) a little before it */
const joined = (d: { older: string; newest: string }) => {
  const a = line(d.older), b = line(d.newest); if (!a.length || !b.length) return a.length ? a : b;
  const i = a.findIndex((p) => p[0] === b[0][0] && p[1] === b[0][1]); expect(i).toBeGreaterThanOrEqual(0); expect(b.slice(0, a.length - i)).toEqual(a.slice(i)); return [...a.slice(0, i), ...b];
};
let clock = 0; const tripLine = () => { const l = make(() => clock); return { draw: (...a: Parameters<typeof l.draw>) => { clock += 1000; return l.draw(...a); } }; };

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
  expect(changed).toBeLessThanOrEqual(4); expect(longest).toBeLessThan(2 * PIECE + 50);
});
test('a stretch changing sides never leaves a hole, whichever piece the map has ready first; and a few seconds later they only just meet', () => {
  const all = drive(2000), l = tripLine(); let was = l.draw('a', all.slice(0, 300), 25, 300), changes = 0, wide = 0;
  const from = (t: string) => all.findIndex((p) => p[0] === line(t)[0]?.[0] && p[1] === line(t)[0]?.[1]), to = (t: string) => { const c = line(t), e = c[c.length - 1]; return e ? all.findIndex((p) => p[0] === e[0] && p[1] === e[1]) : 0; };
  for (let n = 301; n < 2000; n++) {
    const now = l.draw('a', all.slice(0, n), 25, 300);
    expect(from(now.newest)).toBeLessThanOrEqual(to(was.older)); expect(from(was.newest)).toBeLessThanOrEqual(to(now.older)); // new with old, and old with new
    if (now.older !== was.older) changes++; if (from(now.newest) < to(now.older)) wide++; was = now;
  }
  expect(changes).toBeGreaterThan(10); expect(wide).toBeGreaterThanOrEqual(changes); expect(wide).toBeLessThanOrEqual(changes * (OVERLAP_MS / 1000 + 1));
});
test('back from hours away: no hole then either', () => {
  const all = drive(9000), l = tripLine(), was = l.draw('a', all.slice(0, 500), 25, 300), now = l.draw('a', all, 25, 300), e = line(was.older);
  expect(line(now.newest)[0]).toEqual(e[e.length - 1]); expect(line(l.draw('a', [...all, at(9000)], 25, 300).newest).length).toBeGreaterThan(0); clock += 10_000; expect(line(l.draw('a', [...all, at(9000), at(9001)], 25, 300).newest).length).toBeLessThan(PIECE + 50);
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
test('no trip under way: none of its layers is shown, for a map pays for an empty one too', () => {
  const s: string = require('fs').readFileSync(require('path').join(__dirname, '../../components/MapPeople.tsx'), 'utf8'), t = s.slice(s.indexOf('export function TrackLine'), s.indexOf('export function MeMarker'));
  expect(t).toMatch(/some && on \? 'visible' : 'none'/); expect([...t.matchAll(/<Layer [^>]*layout=\{(\w+)[^>]*>/g)].map((m) => m[1]).filter((x) => !['cap', 'line', 'prints'].includes(x))).toEqual([]);
});
describe('the light comes right up to them (the trip’s line stops a whole step behind, however close the map)', () => {
  const end = (l: LonLat[]) => l[l.length - 1], from = (a: LonLat, b: LonLat, k: number): LonLat => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  test('all along each slide to a new position, drive or walk: it begins where the line stops, ends at them, and is never past them', () => {
    for (const step of [3, 9, 14, 32, 60, 110]) {
      const all = drive(40, step);
      for (let n = 2; n <= 40; n++) for (let k = 1; k <= 11; k++) {
        const track = all.slice(0, n), them = from(all[n - 2], all[n - 1], k / 11), x = upToThem(track, them, REACH_M), line = behind(track, 0);
        expect(haversine(end(x.way), them)).toBeLessThan(0.2); expect(haversine(x.way[0], end(line) ?? track[0])).toBeLessThan(0.2);
        expect(haversine(x.way[0], end(x.way))).toBeLessThanOrEqual(haversine(x.way[0], them) + 0.2);
        expect(x.gold.slice(-x.way.length)).toEqual(x.way); if (n > 2) expect(x.gold[0]).toBe(track[n - 3]);
      }
    }
  });
  test('further than the last point kept (one is kept every few metres): on to them while recording; paused, no further than such a step', () => {
    const t = drive(20, 9), them = at(20, 9), far = at(40, 9);
    expect(end(upToThem(t, them, REACH_M).way)).toEqual(them); expect(end(upToThem(t, them, REACH_PAUSED_M).way)).toEqual(them);
    expect(end(upToThem(t, far, REACH_PAUSED_M).way)).toEqual(t[19]); // gone on with the recording paused: only what was recorded
    expect(end(upToThem(t, at(200, 9), REACH_M).way)).toEqual(t[19]); expect(end(upToThem(t, them, 0).way)).toEqual(t[19]); // carried off, or a position too unsure to be recorded
  });
  test('standing still it stays; after a gap in the recording only its last stretch is added; with no line yet, nothing', () => {
    const t = drive(20, 30); expect(end(upToThem(t, t[19], REACH_M).way)).toEqual(t[19]);
    const same = [...t, t[19]]; expect(end(upToThem(same, t[19], REACH_M).gold.length ? upToThem(same, t[19], REACH_M).gold : behind(same, 0))).toEqual(t[19]);
    const jump = [...t, at(300, 30)], x = upToThem(jump, end(jump), REACH_M); expect(haversine(x.way[0], end(x.way))).toBeCloseTo(120, 0); expect(x.way[0]).toEqual(end(behind(jump, 0)));
    expect(upToThem([], t[0], REACH_M)).toEqual({ way: [], gold: [] }); expect(upToThem([t[0]], t[1], REACH_M)).toEqual({ way: [], gold: [] });
    expect(upToThem(t, t[17], REACH_M).way).toEqual([]); // they are still behind where the line stops: nothing in front of them
  });
  test('on the map it is part of what already moves with them, drawn beneath them, and a new position costs no more redraws', () => {
    const s: string = require('fs').readFileSync(require('path').join(__dirname, '../../components/MapPeople.tsx'), 'utf8'), me = s.slice(s.indexOf('<MapSource id="rlt-me" '), s.indexOf('/** Everyone sharing'));
    for (const [id, under] of [['light', '"rlt-track-gold"'], ['gold', '"rlt-track-middle"'], ['middle', '{UNDER_NAMES}'], ['line', '{UNDER_PLACES}']]) expect(me).toContain(`<Layer id="rlt-me-way-${id}" beforeId=${under} type="line" filter={isPart('${id === 'gold' ? 'gold' : 'way'}')} layout={cap}`);
    expect(s).toContain('useGlide(at, still, way ? 11 : 12)'); // 11 and the newly recorded point: the 12 there were
    for (const id of ['far', 'disc']) expect(me).toMatch(new RegExp(`id="rlt-me-${id}"[^>]*isPart\\('me'\\)`)); // a round mark would be drawn at every point of the line
    expect(s).toMatch(/track \?\? \[\], 0, more\)/); expect(s).toContain('closes ? 0 : BODY * metresPerPoint(eye.zoom, lat)'); // by day it is puffs, footsteps or the line itself that go on up to them, and no hole between
    expect(s).toContain("const end = lit ? 'way' : left && eye.zoom >= 13 ? 'steps' : 'red'"); for (const p of ['red', 'steps']) expect(me).toContain(`filter={isPart('${p}')}`);
  });
});

/** The map puts a layer just under the one it names, and keeps it waiting until that one is there (MLRNMapView.waitForLayer, on both phones). */
test('the trail is stacked the same whichever of its two pieces a phone puts up first', () => {
  const src: string = require('fs').readFileSync(require('path').join(__dirname, '../../components/MapPeople.tsx'), 'utf8'), all = [...src.matchAll(/<Layer id="(rlt-track[^"]*)" beforeId=(?:"([^"]+)"|\{(\w+)\})/g)].map((m) => ({ id: m[1], under: m[2] ?? m[3] }));
  const old = all.filter((l) => !l.id.startsWith('rlt-track-now')), now = all.filter((l) => l.id.startsWith('rlt-track-now'));
  const stack = (given: typeof all) => {
    const up = ['UNDER_NAMES', 'UNDER_PLACES'], waits = new Map<string, typeof all>();
    const put = (l: (typeof all)[number]) => {
      const i = up.indexOf(l.under);
      if (i < 0) { waits.set(l.under, [...(waits.get(l.under) ?? []), l]); return; }
      up.splice(i, 0, l.id); const w = waits.get(l.id) ?? []; waits.delete(l.id); w.forEach(put);
    };
    given.forEach(put); expect(waits.size).toBe(0); return up;
  };
  const a = stack([...old, ...now]), b = stack([...now, ...old]), over = (x: string, y: string) => expect(a.indexOf(x)).toBeGreaterThan(a.indexOf(y));
  const lines = (x: string[]) => x.filter((id) => !/-(line|prints)$/.test(id)); // these are never over one another
  expect(lines(b)).toEqual(lines(a)); expect(all).toHaveLength(14);
  for (const red of ['rlt-track-red', 'rlt-track-now-red']) for (const strip of ['rlt-track-strip', 'rlt-track-now-strip']) over(red, strip);
  for (const g of ['rlt-track-gold', 'rlt-track-now-gold']) { over('rlt-track-middle', g); over('rlt-track-now-middle', g); over(g, 'rlt-track-light'); over(g, 'rlt-track-now-light'); }
});
