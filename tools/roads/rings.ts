/**
 * For trying directions on roads taken from map tiles, which don't say what is a roundabout: marks the ones that have
 * the shape of one. Never used for the app's own squares; OpenStreetMap itself says it properly.
 *   npx tsx tools/roads/rings.ts roads.ndjson out.ndjson [right]      ("right": where people drive on the right)
 * A roundabout: one-way pieces that lead into each other round and back to the start, 25 to 400 m, turning the same way
 * all the time. A box of two crossing divided roads isn't one: its turns are square corners at the joins, and its roads
 * have names (small roundabouts are drawn so roughly in tiles that they have corners too).
 */
import * as fs from 'node:fs';
import { LonLat, bearing, haversine } from '../../src/core/geo';

const turn = (a: number, b: number) => ((((b - a) % 360) + 540) % 360) - 180;
export function rings(ways: any[], right = false): Map<number, boolean> {
  interface P { id: number; len: number; from: number; to: number; bend: number; a: number; b: number; back: boolean; plain: boolean }
  const out = new Map<number, boolean>(), by = new Map<number, P[]>(), all: P[] = [], side = right ? -1 : 1;
  for (const e of ways) {
    if (e.type !== 'way' || !e.geometry || !e.tags || /^(motorway|path|track|service)/.test(e.tags.highway)) continue;
    const ow = e.tags.oneway === '-1' ? -1 : /^(yes|1|true)$/.test(e.tags.oneway ?? '') ? 1 : 0;
    // the tiles often leave out that a roundabout is one way, but then it has no street's name either
    if (!ow && e.tags.name && !/Roundabout$/.test(e.tags.name)) continue;
    for (const back of ow === 1 ? [false] : ow === -1 ? [true] : [false, true]) {
      const c: LonLat[] = e.geometry.map((g: any) => [g.lon, g.lat]), n: number[] = [...e.nodes];
      if (back) { c.reverse(); n.reverse(); }
      let len = 0, bend = 0;
      for (let i = 1; i < c.length; i++) { len += haversine(c[i - 1], c[i]); if (i > 1) bend += turn(bearing(c[i - 2], c[i - 1]), bearing(c[i - 1], c[i])); }
      if (len > 400 || c.length < 2) continue;
      if (n[0] === n[n.length - 1]) { bend += turn(bearing(c[c.length - 2], c[c.length - 1]), bearing(c[0], c[1])); if (len > 25 && Math.abs(bend * side - 360) < 20 && c.length > 5) out.set(e.id, back); continue; }
      const p = { id: e.id, len, from: n[0], to: n[n.length - 1], bend, a: bearing(c[0], c[1]), b: bearing(c[c.length - 2], c[c.length - 1]), back, plain: !e.tags.name || /Roundabout$/.test(e.tags.name) };
      all.push(p); by.set(p.from, [...(by.get(p.from) ?? []), p]);
    }
  }
  for (const s of all) {
    if (out.has(s.id)) continue;
    const path = [s]; let len = s.len, bend = s.bend, at = s, ok = false;
    while (path.length < 14 && len < 400) {
      // the piece that keeps going round the tightest without a square corner
      const next = (by.get(at.to) ?? []).filter((p) => p.id !== at.id).map((p) => ({ p, t: turn(at.b, p.a) })).filter((x) => x.t * side > -12 && Math.abs(x.t) < (at.plain && x.p.plain ? 100 : 55)).sort((x, y) => y.t * side - x.t * side)[0];
      if (!next) break;
      bend += next.t;
      if (next.p === s) { ok = true; break; }
      if (path.includes(next.p)) break;
      path.push(next.p); len += next.p.len; bend += next.p.bend; at = next.p;
    }
    if (ok && len > 25 && len < 400 && Math.abs(bend * side - 360) < 25) for (const p of path) out.set(p.id, p.back);
  }
  return out;
}
if (process.argv[1]?.endsWith('rings.ts')) {
  const [from, to, way] = process.argv.slice(2), all = fs.readFileSync(from, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), r = rings(all, way === 'right');
  for (const e of all) { if (!r.has(e.id)) continue; e.tags = { ...e.tags, junction: 'roundabout', oneway: 'yes' }; if (r.get(e.id)) { e.nodes.reverse(); e.geometry.reverse(); } }
  fs.writeFileSync(to, all.map((e) => JSON.stringify(e)).join('\n') + '\n');
  console.log(`${r.size} pieces of roundabout in ${all.length}`);
}
