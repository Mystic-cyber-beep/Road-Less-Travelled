/** A saved line keeps only its bends, so a straight road is one long step there, as a gap would be. With its recorded positions it is a road, and loses what the holes cover and what is left up to a mark. */
import * as fs from 'fs';
import * as path from 'path';
import * as vm from 'vm';
import { LonLat, haversine, projectToSegment, simplify } from '../geo';
import { HIDE_M, cutOut, holes, longStraight } from '../tripCard';
import { hideZone } from '../hidden';
import { HIDE } from './helpers';

const lengthOf = (l: LonLat[]) => l.slice(1).reduce((n, p, i) => n + haversine(l[i], p), 0), whole = (ls: LonLat[][]) => ls.reduce((n, l) => n + lengthOf(l), 0);
const near = (ls: LonLat[][], p: LonLat) => Math.min(Infinity, ...ls.flatMap((l) => l.slice(1).map((b, i) => projectToSegment(p, l[i], b).dist)));
/** Every 20 m along these corners, and no further than `metres`. */
function along(corners: LonLat[], metres = Infinity): LonLat[] {
  const out = [corners[0]]; let left = metres;
  for (let i = 1; i < corners.length && left > 0; i++) {
    const [a, b] = [corners[i - 1], corners[i]], m = haversine(a, b), n = Math.ceil(m / 20);
    for (let k = 1; k <= n && (k * m) / n <= left; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    left -= m;
  }
  return out;
}
const ends = (l: LonLat[], secret = HIDE) => holes({ secret, ends: [l[0], l[l.length - 1]] });

test('a straight side that runs into a hole keeps the rest of itself, and only when it was recorded', () => {
  const a: LonLat = [-143.13, -29.98], l = along([a, [a[0], a[1] + 0.03], [a[0] + 0.012, a[1] + 0.03], [a[0] + 0.012, a[1]], [-143.1279246, a[1]]]);
  const all = cutOut([l], ends(l)), saved = cutOut([simplify(l, 4)], ends(l));
  expect(simplify(l, 4)).toHaveLength(5);
  expect(whole(all)).toBeGreaterThan(1000); expect(saved).toEqual([]); // the corners alone can't say it was a road
  for (const p of [l[0], l[l.length - 1]]) expect(near(all, p)).toBeGreaterThan(HIDE_M);
});
test('what is hidden is the same, however few points the saved line has', () => {
  for (let i = 0; i < 40; i++) {
    const a: LonLat = [138.5 + i * 0.0137, -34.9 - i * 0.0113], l = along([a, [a[0], a[1] + 0.012], [a[0] + 0.012, a[1] + 0.012], [a[0] + 0.015, a[1] - 0.001 * i / 4]]), home: LonLat = [a[0] + 0.006, a[1] + 0.012];
    const hs = holes({ secret: HIDE, ends: [l[0], l[l.length - 1]], own: i % 2 ? [home] : [] }), out = cutOut([simplify(l, 4)], hs, 0), every = cutOut([l], hs, 0);
    for (const p of [l[0], l[l.length - 1], ...(i % 2 ? [home] : [])]) expect(near(out, p)).toBeGreaterThan(HIDE_M);
    for (const p of out.flat()) expect(near(every, p)).toBeLessThan(60);
  }
});
test('from the line alone a long straight may be a gap, and is asked about; a bend or a short step isn’t', () => {
  expect(longStraight([[[138.6, -34.9], [138.6, -34.92]]])).toBe(true);
  expect(longStraight([[[138.6, -34.9], [138.6, -34.9026]], [[138.6, -35], [138.6, -35.0026]]])).toBe(false);
});

const FLOWS = path.resolve(__dirname, '../../../tools/live-test/flows'), flow = fs.readFileSync(path.join(FLOWS, '27-light-up.yaml'), 'utf8');
test('walkthrough 27 drives far enough away for a postcard, whatever the time of day, wherever Finish lands and whichever number the phone has', () => {
  const from = Number(/driven>=(\d+)/.exec(flow)![1]), to = Number(/driven<=(\d+)/.exec(flow)![1]);
  let corners: LonLat[] = [], least = Infinity;
  for (let m = 0; m < 1440; m += 3) { const number = m.toString(16).padStart(4, 'a').repeat(8); // the made-up streets stand wherever it is the middle of the day (services/unlitPractice.ts), and the holes lie differently at each
    const lon = Math.round((Math.round(Math.max(-172, Math.min(172, (12 - m / 60) * 15)) * 20) / 20 + 0.0202) * 500) / 500;
    vm.runInNewContext(fs.readFileSync(path.join(FLOWS, 'lit.js'), 'utf8'), { WHAT: 'drive', output: { lat: -29.98, lon }, console, json: JSON.parse, http: { post: (_: string, o: { body: string }) => { corners = JSON.parse(o.body).line; return { ok: true }; } } });
    for (let at = from; at <= to; at += 100) { const l = along(corners, at); expect(haversine(l[0], l[l.length - 1])).toBeLessThan(400); least = Math.min(least, whole(cutOut([l], ends(l, number)))); }
  }
  expect(least).toBeGreaterThan(1000);
});
