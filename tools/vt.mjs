/** The little of the vector tile format the Feed's tools need, and fetching a tile. No dependencies. */
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';

export const get = (u) => execFileSync('curl', ['-sfL', '--compressed', '-m', '40', u], { maxBuffer: 1 << 26 });
let url;
export function fetchTile(z, x, y) {
  url ??= JSON.parse(get('https://tiles.openfreemap.org/planet')).tiles[0];
  const b = get(url.replace('{z}', z).replace('{x}', x).replace('{y}', y));
  return b[0] === 0x1f ? gunzipSync(b) : b;
}
function* fields(b) {
  let i = 0;
  const v = () => { let r = 0, m = 1, x; do { x = b[i++]; r += (x & 127) * m; m *= 128; } while (x > 127); return r; };
  while (i < b.length) { const k = v(), t = k & 7; if (t === 2) { const n = v(); yield [k >> 3, b.subarray(i, i += n)]; } else if (t === 0) yield [k >> 3, v()]; else if (t === 5) { yield [k >> 3, b.subarray(i, i += 4)]; } else { yield [k >> 3, b.subarray(i, i += 8)]; } }
}
const packed = (b) => { const o = []; let i = 0; while (i < b.length) { let r = 0, m = 1, x; do { x = b[i++]; r += (x & 127) * m; m *= 128; } while (x > 127); o.push(r); } return o; };
/** Every feature of the named layers: { layer, type (2 line, 3 area), props, parts: lines in tile units, 0 to 1 }. */
export function decode(buf, layers) {
  const out = [];
  for (const [n, layer] of fields(buf)) {
    if (n !== 3) continue;
    const keys = [], vals = [], feats = []; let name = '', extent = 4096;
    for (const [f, v] of fields(layer)) {
      if (f === 1) name = v.toString(); else if (f === 2) feats.push(v); else if (f === 3) keys.push(v.toString()); else if (f === 5) extent = v;
      else if (f === 4) { let s = null; for (const [q, w] of fields(v)) s = q === 1 ? w.toString() : w; vals.push(s); }
    }
    if (!layers.includes(name)) continue;
    for (const f of feats) {
      let tags = [], geom = [], type = 0;
      for (const [q, w] of fields(f)) { if (q === 2) tags = packed(w); else if (q === 3) type = w; else if (q === 4) geom = packed(w); }
      const props = {}; for (let i = 0; i < tags.length; i += 2) props[keys[tags[i]]] = vals[tags[i + 1]];
      const parts = []; let i = 0, x = 0, y = 0, line = null; const z = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);
      while (i < geom.length) { const c = geom[i] & 7, k = geom[i++] >> 3; if (c === 7) continue; for (let j = 0; j < k; j++) { x += z(geom[i++]); y += z(geom[i++]); if (c === 1) { line = []; parts.push(line); } line.push([x / extent, y / extent]); } }
      out.push({ layer: name, type, props, parts });
    }
  }
  return out;
}
