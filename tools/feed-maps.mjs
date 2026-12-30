/**
 * The little poster map behind each of the Feed's drives and walks: coast, water, woods and the bigger roads around it,
 * as plain shapes (© OpenStreetMap contributors, ODbL, via OpenFreeMap), so a list can draw it without a live map.
 *   node tools/feed-maps.mjs   → src/data/feedMaps.json   (run tools/feed-roads.mjs first)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { decode, fetchTile } from './vt.mjs';

const W = 400, H = 400;
const roads = JSON.parse(readFileSync(new URL('../src/data/feedRoads.json', import.meta.url)));
const out = {};
for (const [key, { line, pin }] of Object.entries(roads)) {
  const X = (p) => (p[0] + 180) / 360, Y = (p) => (1 - Math.asinh(Math.tan((p[1] * Math.PI) / 180)) / Math.PI) / 2;
  const all = pin ? [...line, pin] : line, xs = all.map(X), ys = all.map(Y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min(270 / (x1 - x0), 215 / (y1 - y0)), ox = W / 2 - ((x0 + x1) / 2) * s, oy = 158 - ((y0 + y1) / 2) * s;
  // the road sits above the middle: the place's name goes along the bottom
  // the zoom whose tiles are about the size of the picture
  const z = Math.min(14, Math.max(6, Math.round(Math.log2(s / 420)))), n = 2 ** z;
  const shapes = { sea: '', wood: '', big: '', small: '' };
  const path = (pts, close, min) => {
    let d = '', last = null, any = false;
    pts.forEach((p, i) => { const q = [Math.round(p[0]), Math.round(p[1])]; if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < min && i < pts.length - 1) return; if (last) any = true; d += `${last ? 'L' : 'M'}${q[0]} ${q[1]}`; last = q; });
    return any ? d + (close ? 'Z' : '') : '';
  };
  const seen = (pts) => { const a = pts.map((p) => p[0]), b = pts.map((p) => p[1]); return Math.max(...a) > -5 && Math.min(...a) < W + 5 && Math.max(...b) > -5 && Math.min(...b) < H + 5 ? Math.max(Math.max(...a) - Math.min(...a), Math.max(...b) - Math.min(...b)) : 0; };
  for (let tx = Math.floor((-ox / s) * n); tx <= Math.floor(((W - ox) / s) * n); tx++) for (let ty = Math.floor((-oy / s) * n); ty <= Math.floor(((H - oy) / s) * n); ty++) {
    for (const f of decode(fetchTile(z, tx, ty), ['water', 'landcover', 'transportation'])) {
      const to = f.parts.map((l) => l.map(([a, b]) => [((tx + a) / n) * s + ox, ((ty + b) / n) * s + oy]));
      for (const l of to) {
        const size = seen(l); if (!size) continue;
        if (f.layer === 'water' && size > 6) shapes.sea += path(l, true, 2.2);
        else if (f.layer === 'landcover' && f.props.class === 'wood' && size > 12) shapes.wood += path(l, true, 4);
        else if (f.layer === 'transportation' && /^(motorway|trunk|primary|secondary)$/.test(f.props.class)) shapes.big += path(l, false, 2.5);
        else if (f.layer === 'transportation' && /^(tertiary|minor)$/.test(f.props.class) && size > 14) shapes.small += path(l, false, 3.5);
      }
    }
  }
  const road = line.map((p) => [Math.round((X(p) * s + ox) * 10) / 10, Math.round((Y(p) * s + oy) * 10) / 10]);
  const at = pin ?? line[line.length - 1];
  out[key] = { ...shapes, road, pin: [Math.round(X(at) * s + ox), Math.round(Y(at) * s + oy)] };
  console.log(key, 'z' + z, JSON.stringify(out[key]).length);
}
writeFileSync(new URL('../src/data/feedMaps.json', import.meta.url), JSON.stringify(out));
