/**
 * Real road lines for the Feed's test posts, taken from the same OpenFreeMap tiles the app's map draws
 * (road data © OpenStreetMap contributors, ODbL). Each is the shortest way by public road through the points given,
 * so what is drawn over a photo is the road itself, never a drawn-in guess.
 *   node tools/feed-roads.mjs   → src/data/feedRoads.json
 */
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const Z = 14;
// `pin`: where the photo looks out, when that isn't the place's own point. `walk`: paths count too
const ROADS = {
  'scenic:route-31-coastal': { way: [[138.4640, -35.2620], [138.4540, -35.3330]], pin: [138.4540, -35.3330] },
  'scenic:summit-road': { way: [[138.7065, -34.9925], [138.7085, -34.9780], [138.7260, -34.9590]], pin: [138.7085, -34.9780] },
  'scenic:coast-glenelg-seacliff': { way: [[138.5120, -34.9800], [138.5150, -35.0170], [138.5170, -35.0330]], pin: [138.5147, -35.0170] },
  'scenic:nz-catlins': { way: [[169.4692, -46.5596], [169.4080, -46.5930]], pin: [169.4300, -46.5930] },
  'scenic:route-52-hills-seascapes': { way: [[138.1870, -35.5244], [138.2330, -35.5500], [138.3170, -35.4500]], pin: [138.1870, -35.5244] },
  // a place: the last stretch of road in
  'curated:port-willunga': { way: [[138.5530, -35.2720], [138.4635, -35.2610]] },
  'curated:second-valley': { way: [[138.2560, -35.5420], [138.2200, -35.5110]] },
  'curated:morialta-first-falls': { way: [[138.6700, -34.9060], [138.7105, -34.9035]] },
  'osm:w29222191': { way: [[138.4785, -34.8376], [138.4850, -34.8262]], walk: true },
  'osm:r9732447': { way: [[115.2700, -8.5480], [115.2590, -8.5170]] },
  'osm:n4423304495': { way: [[115.1430, -8.2450], [115.1040, -8.2170]] },
  'osm:w460354842': { way: [[115.1750, -8.2960], [115.1560, -8.2770]] },
};
const USE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'busway', 'path']);

const get = (u) => execFileSync('curl', ['-sfL', '--compressed', '-m', '40', u], { maxBuffer: 1 << 26 });
const tiles = JSON.parse(get('https://tiles.openfreemap.org/planet')).tiles[0];
const tx = (lon) => ((lon + 180) / 360) * 2 ** Z;
const ty = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z;
const lon = (x) => (x / 2 ** Z) * 360 - 180, lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** Z))) * 180) / Math.PI;
const metres = (a, b) => { const r = Math.PI / 180, k = Math.cos(((a[1] + b[1]) / 2) * r); return 6371000 * r * Math.hypot((b[0] - a[0]) * k, b[1] - a[1]); };

// ——— the little of the vector tile format this needs ———
function* fields(b) {
  let i = 0;
  const v = () => { let r = 0, m = 1, x; do { x = b[i++]; r += (x & 127) * m; m *= 128; } while (x > 127); return r; };
  while (i < b.length) { const k = v(), t = k & 7; if (t === 2) { const n = v(); yield [k >> 3, b.subarray(i, i += n)]; } else if (t === 0) yield [k >> 3, v()]; else if (t === 5) { yield [k >> 3, b.subarray(i, i += 4)]; } else { yield [k >> 3, b.subarray(i, i += 8)]; } }
}
const packed = (b) => { const o = []; let i = 0; while (i < b.length) { let r = 0, m = 1, x; do { x = b[i++]; r += (x & 127) * m; m *= 128; } while (x > 127); o.push(r); } return o; };
/** Each tile draws a little past its edge: cut exactly at the edge, so the same road meets itself in the next tile. */
function cut(line) {
  const out = []; let cur = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], d = [b[0] - a[0], b[1] - a[1]]; let lo = 0, hi = 1;
    for (const k of [0, 1]) { if (!d[k]) { if (a[k] < 0 || a[k] > 1) hi = -1; } else { const u = -a[k] / d[k], v = (1 - a[k]) / d[k]; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); } }
    if (hi <= lo) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    const at = (u) => [a[0] + d[0] * u, a[1] + d[1] * u];
    if (!cur.length || lo > 0) { if (cur.length > 1) out.push(cur); cur = [at(lo)]; }
    cur.push(at(hi));
    if (hi < 1) { out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
function roads(buf, X, Y) {
  const out = [];
  for (const [n, layer] of fields(buf)) {
    if (n !== 3) continue;
    const keys = [], vals = [], feats = []; let name = '', extent = 4096;
    for (const [f, v] of fields(layer)) {
      if (f === 1) name = v.toString(); else if (f === 2) feats.push(v); else if (f === 3) keys.push(v.toString()); else if (f === 5) extent = v;
      else if (f === 4) { let s = null; for (const [q, w] of fields(v)) s = q === 1 ? w.toString() : w; vals.push(s); }
    }
    if (name !== 'transportation') continue;
    for (const f of feats) {
      let tags = [], geom = [], type = 0;
      for (const [q, w] of fields(f)) { if (q === 2) tags = packed(w); else if (q === 3) type = w; else if (q === 4) geom = packed(w); }
      const p = {}; for (let i = 0; i < tags.length; i += 2) p[keys[tags[i]]] = vals[tags[i + 1]];
      if (type !== 2 || !USE.has(p.class)) continue;
      const raw = []; let i = 0, x = 0, y = 0, line = null; const z = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);
      while (i < geom.length) { const c = geom[i] & 7, k = geom[i++] >> 3; for (let j = 0; j < k; j++) { x += z(geom[i++]); y += z(geom[i++]); if (c === 1) { line = []; raw.push({ line, cls: p.class }); } line.push([x / extent, y / extent]); } }
      for (const { line, cls } of raw) for (const part of cut(line)) out.push({ cls, line: part.map(([a, b]) => [lon(X + a), lat(Y + b)]) });
    }
  }
  return out;
}

const cache = new Map();
const tile = (x, y) => { const k = `${x}/${y}`; if (!cache.has(k)) { let b = get(tiles.replace('{z}', Z).replace('{x}', x).replace('{y}', y)); if (b[0] === 0x1f) b = gunzipSync(b); cache.set(k, roads(b, x, y)); } return cache.get(k); };

function solve(way, walk) {
  const xs = way.map((p) => tx(p[0])), ys = way.map((p) => ty(p[1]));
  const nodes = new Map(), pts = [], adj = [], ends = [], grid = {}, cell = (p) => [Math.floor(p[0] / 1e-3), Math.floor(p[1] / 1e-3)];
  // points within about 3 m are the same junction (tile edges don't quite meet)
  const id = (p) => { const k = 3e-5, a = Math.round(p[0] / k), b = Math.round(p[1] / k); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const n = nodes.get(`${a + i},${b + j}`); if (n != null) return n; } nodes.set(`${a},${b}`, pts.length); pts.push(p); adj.push([]); return pts.length - 1; };
  for (let x = Math.floor(Math.min(...xs) - 0.6); x <= Math.floor(Math.max(...xs) + 0.6); x++) for (let y = Math.floor(Math.min(...ys) - 0.6); y <= Math.floor(Math.max(...ys) + 0.6); y++)
    for (const { line, cls } of tile(x, y)) { if (cls === 'path' && !walk) continue; ends.push(line[0], line[line.length - 1]); for (let i = 1; i < line.length; i++) { const a = id(line[i - 1]), b = id(line[i]); if (a === b) continue; const d = metres(line[i - 1], line[i]) * (walk ? (cls === 'path' ? 0.8 : 1.3) : cls === 'service' ? 3 : cls === 'minor' ? 1.25 : 1); adj[a].push([b, d]); adj[b].push([a, d]); const c = cell(line[i - 1]), e = cell(line[i]); for (let u = Math.min(c[0], e[0]); u <= Math.max(c[0], e[0]); u++) for (let w = Math.min(c[1], e[1]); w <= Math.max(c[1], e[1]); w++) (grid[`${u},${w}`] ??= []).push([a, b]); } }
  // a side road's end can touch the middle of a longer line without sharing a point: join them (within 8 m)
  for (const p of ends) { const n = id(p), c = cell(p); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [a, b] of grid[`${c[0] + i},${c[1] + j}`] ?? []) {
    if (a === n || b === n) continue; const A = pts[a], B = pts[b], k = Math.cos((p[1] * Math.PI) / 180), X = (B[0] - A[0]) * k, Y = B[1] - A[1], u = Math.max(0, Math.min(1, (((p[0] - A[0]) * k) * X + (p[1] - A[1]) * Y) / (X * X + Y * Y)));
    if (metres(p, [A[0] + (B[0] - A[0]) * u, A[1] + Y * u]) > 8) continue; for (const m of [a, b]) { const d = metres(p, pts[m]); adj[n].push([m, d]); adj[m].push([n, d]); } } }
  // only roads that join up with the rest
  const comp = new Int32Array(pts.length).fill(-1), size = []; for (let i = 0; i < pts.length; i++) if (comp[i] < 0) { const st = [i]; comp[i] = size.length; let n = 0; while (st.length) { const x = st.pop(); n++; for (const [m] of adj[x]) if (comp[m] < 0) { comp[m] = size.length; st.push(m); } } size.push(n); }
  const main = size.indexOf(Math.max(...size));
  const near = (p) => pts.reduce((m, q, i) => { const d = metres(p, q); return d < m[1] && comp[i] === main ? [i, d] : m; }, [-1, 1e9]);
  let out = [];
  for (let w = 1; w < way.length; w++) {
    const [s, ds] = near(way[w - 1]), [e, de] = near(way[w]);
    const dist = new Map([[s, 0]]), prev = new Map(), done = new Set(), q = [[0, s]];
    const push = (x) => { q.push(x); let i = q.length - 1; while (i) { const u = (i - 1) >> 1; if (q[u][0] <= q[i][0]) break; [q[u], q[i]] = [q[i], q[u]]; i = u; } };
    const pop = () => { const r = q[0], l = q.pop(); if (q.length) { q[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= q.length) break; if (c + 1 < q.length && q[c + 1][0] < q[c][0]) c++; if (q[i][0] <= q[c][0]) break; [q[c], q[i]] = [q[i], q[c]]; i = c; } } return r; };
    while (q.length) { const [d, n] = pop(); if (done.has(n)) continue; done.add(n); if (n === e) break; for (const [m, l] of adj[n]) if (d + l < (dist.get(m) ?? 1e12)) { dist.set(m, d + l); prev.set(m, n); push([d + l, m]); } }
    if (!dist.has(e)) throw new Error('no way through');
    const leg = []; for (let n = e; n !== undefined; n = prev.get(n)) leg.unshift(pts[n]);
    console.log('   ends off by', Math.round(ds), Math.round(de), 'm');
    out = out.length ? [...out, ...leg.slice(1)] : leg;
  }
  // a point a little off the road makes a short there-and-back: leave it out
  const seen = new Map(), clean = [];
  for (const p of out) { const k = p.join(); if (seen.has(k)) { for (const q of clean.splice(seen.get(k) + 1)) seen.delete(q.join()); } else { seen.set(k, clean.length); clean.push(p); } }
  return clean;
}
function simplify(l, tol) { if (l.length < 3) return l; let m = 0, k = 0; const [a, b] = [l[0], l[l.length - 1]], c = Math.cos((a[1] * Math.PI) / 180); for (let i = 1; i < l.length - 1; i++) { const x = (l[i][0] - a[0]) * c, y = l[i][1] - a[1], X = (b[0] - a[0]) * c, Y = b[1] - a[1], u = Math.max(0, Math.min(1, (x * X + y * Y) / (X * X + Y * Y || 1))), d = Math.hypot(x - u * X, y - u * Y) * 111320; if (d > m) { m = d; k = i; } } return m > tol ? [...simplify(l.slice(0, k + 1), tol).slice(0, -1), ...simplify(l.slice(k), tol)] : [a, b]; }

const out = {};
for (const [key, { way, pin, walk }] of Object.entries(ROADS)) {
  console.log(key);
  try {
    const l = solve(way, walk), km = l.reduce((s, p, i) => (i ? s + metres(l[i - 1], p) : 0), 0) / 1000;
    const s = simplify(l, km > 12 ? 14 : 5);
    out[key] = { km: Math.round(km * 10) / 10, line: s.map((p) => p.map((n) => Math.round(n * 1e5) / 1e5)), ...(pin ? { pin } : {}), ...(walk ? { walk } : {}) };
    console.log('  ', km.toFixed(1), 'km', l.length, '→', s.length, 'points');
  } catch (e) { console.log('   FAILED', e.message); }
}
writeFileSync(new URL('../src/data/feedRoads.json', import.meta.url), JSON.stringify(out));
