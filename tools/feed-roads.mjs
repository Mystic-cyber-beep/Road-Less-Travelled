/**
 * Real road lines for the Feed's test posts, taken from the same OpenFreeMap tiles the app's map draws
 * (road data © OpenStreetMap contributors, ODbL). Each is the shortest way by public road through the points given,
 * so what is drawn over a photo is the road itself, never a drawn-in guess.
 * A place with only `to` gets the last stretch in: the shortest way by public road from a bigger road about 2 km out, on the
 * side Adelaide is (or `from`), to the road nearest the place (`past`: the
 * bigger road that runs by it, for a park with houses round it). It fails, and is left out, when no such road is there.
 *   node tools/feed-roads.mjs [id ...]   → src/data/feedRoads.json (with ids, only those are made again; the rest are kept)
 *   TILES=<folder> keeps the squares it has fetched, so trying again asks nobody for them twice
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { decode, fetchTile } from './vt.mjs';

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
  'osm:r582138': { to: [138.49987, -35.07326] }, // Hallett Cove
  'osm:w29222325': { to: [138.46611, -35.14909] }, // Port Noarlunga jetty
  'osm:n383963968': { to: [138.34283, -35.53108] }, // Ingalalla Falls
  'osm:w59064715': { to: [138.47338, -35.2031] }, // Ochre Point
  'osm:r552044': { to: [138.48817, -35.1658] }, // Onkaparinga River
  'osm:n2973918752': { to: [138.46838, -35.21322] }, // Maslin Beach
  'osm:r1345441': { to: [138.73621, -34.83249], past: true }, // Anstey Hill
  'osm:w29222096': { to: [138.51318, -35.01746] }, // Brighton Beach
  'osm:r541798': { to: [136.89565, -35.22691] }, // Innes
  'osm:n432482333': { to: [138.58659, -31.40457] }, // Bunyeroo Valley
  'osm:r9095868': { to: [138.49333, -34.92169] }, // Henley Beach
  'osm:w63946082': { to: [138.13051, -35.84073] }, // Cape Willoughby
  'osm:r548703': { to: [140.25552, -37.73278] }, // Canunda
  'osm:w268882815': { to: [138.4997, -35.63584], out: 2.1 }, // Waitpinga
};
const ADELAIDE = [138.6, -34.93], MAIN = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
const USE = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'busway', 'path']);

const tx = (lon) => ((lon + 180) / 360) * 2 ** Z;
const ty = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z;
const lon = (x) => (x / 2 ** Z) * 360 - 180, lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** Z))) * 180) / Math.PI;
const metres = (a, b) => { const r = Math.PI / 180, k = Math.cos(((a[1] + b[1]) / 2) * r); return 6371000 * r * Math.hypot((b[0] - a[0]) * k, b[1] - a[1]); };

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
  for (const { type, props, parts } of decode(buf, ['transportation'])) {
    if (type !== 2 || !USE.has(props.class) || props.access === 'no' || props.access === 'private') continue;
    for (const line of parts) for (const part of cut(line)) out.push({ cls: props.class, line: part.map(([a, b]) => [lon(X + a), lat(Y + b)]) });
  }
  return out;
}

const cache = new Map();
const tile = (x, y) => { const k = `${x}/${y}`; if (!cache.has(k)) cache.set(k, roads(square(x, y), x, y)); return cache.get(k); };
const KEEP = process.env.TILES;
function square(x, y) {
  const f = KEEP && `${KEEP}/${Z}-${x}-${y}`; if (f && existsSync(f)) return readFileSync(f);
  const b = fetchTile(Z, x, y); if (f) { mkdirSync(KEEP, { recursive: true }); writeFileSync(f, b); } return b;
}

function solve({ way, walk, to, from = ADELAIDE, out: reach = 1.1, past }) {
  const span = to ? reach : 0.6; way ??= [to];
  const xs = way.map((p) => tx(p[0])), ys = way.map((p) => ty(p[1]));
  const nodes = new Map(), pts = [], adj = [], ends = [], onMain = new Set(), grid = {}, cell = (p) => [Math.floor(p[0] / 1e-3), Math.floor(p[1] / 1e-3)];
  // points within about 3 m are the same junction (tile edges don't quite meet)
  const id = (p) => { const k = 3e-5, a = Math.round(p[0] / k), b = Math.round(p[1] / k); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const n = nodes.get(`${a + i},${b + j}`); if (n != null) return n; } nodes.set(`${a},${b}`, pts.length); pts.push(p); adj.push([]); return pts.length - 1; };
  for (let x = Math.floor(Math.min(...xs) - span); x <= Math.floor(Math.max(...xs) + span); x++) for (let y = Math.floor(Math.min(...ys) - span); y <= Math.floor(Math.max(...ys) + span); y++)
    for (const { line, cls } of tile(x, y)) { if (cls === 'path' && !walk) continue; ends.push(line[0], line[line.length - 1]); for (let i = 1; i < line.length; i++) { const a = id(line[i - 1]), b = id(line[i]); if (a === b) continue; if (MAIN.has(cls)) onMain.add(a).add(b); const d = metres(line[i - 1], line[i]) * (walk ? (cls === 'path' ? 0.8 : 1.3) : cls === 'service' ? 3 : cls === 'minor' ? (to ? 2 : 1.25) : 1); adj[a].push([b, d]); adj[b].push([a, d]); const c = cell(line[i - 1]), e = cell(line[i]); for (let u = Math.min(c[0], e[0]); u <= Math.max(c[0], e[0]); u++) for (let w = Math.min(c[1], e[1]); w <= Math.max(c[1], e[1]); w++) (grid[`${u},${w}`] ??= []).push([a, b]); } }
  // a side road's end can touch the middle of a longer line without sharing a point: join them (within 8 m)
  for (const p of ends) { const n = id(p), c = cell(p); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [a, b] of grid[`${c[0] + i},${c[1] + j}`] ?? []) {
    if (a === n || b === n) continue; const A = pts[a], B = pts[b], k = Math.cos((p[1] * Math.PI) / 180), X = (B[0] - A[0]) * k, Y = B[1] - A[1], u = Math.max(0, Math.min(1, (((p[0] - A[0]) * k) * X + (p[1] - A[1]) * Y) / (X * X + Y * Y)));
    if (metres(p, [A[0] + (B[0] - A[0]) * u, A[1] + Y * u]) > 8) continue; for (const m of [a, b]) { const d = metres(p, pts[m]); adj[n].push([m, d]); adj[m].push([n, d]); } } }
  // only roads that join up with the rest
  const comp = new Int32Array(pts.length).fill(-1), size = []; for (let i = 0; i < pts.length; i++) if (comp[i] < 0) { const st = [i]; comp[i] = size.length; let n = 0; while (st.length) { const x = st.pop(); n++; for (const [m] of adj[x]) if (comp[m] < 0) { comp[m] = size.length; st.push(m); } } size.push(n); }
  const main = size.indexOf(Math.max(...size));
  const near = (p) => pts.reduce((m, q, i) => { const d = metres(p, q); return d < m[1] && comp[i] === main && (!past || onMain.has(i)) ? [i, d] : m; }, [-1, 1e9]);
  let out = [];
  const search = (s, e) => {
    const dist = new Map([[s, 0]]), prev = new Map(), done = new Set(), q = [[0, s]];
    const push = (x) => { q.push(x); let i = q.length - 1; while (i) { const u = (i - 1) >> 1; if (q[u][0] <= q[i][0]) break; [q[u], q[i]] = [q[i], q[u]]; i = u; } };
    const pop = () => { const r = q[0], l = q.pop(); if (q.length) { q[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= q.length) break; if (c + 1 < q.length && q[c + 1][0] < q[c][0]) c++; if (q[i][0] <= q[c][0]) break; [q[c], q[i]] = [q[i], q[c]]; i = c; } } return r; };
    while (q.length) { const [d, n] = pop(); if (done.has(n)) continue; done.add(n); if (n === e) break; for (const [m, l] of adj[n]) if (d + l < (dist.get(m) ?? 1e12)) { dist.set(m, d + l); prev.set(m, n); push([d + l, m]); } }
    return { dist, prev };
  };
  const back = (prev, e) => { const leg = []; for (let n = e; n !== undefined; n = prev.get(n)) leg.unshift(pts[n]); return leg; };
  if (to) {
    const [s, off] = near(to); console.log('   ends off by', Math.round(off), 'm'); if (off > 850) throw new Error('no road near enough');
    const { dist, prev } = search(s, -1), long = new Map(), len = (n) => { let d = long.get(n); if (d == null) { const p = prev.get(n); long.set(n, (d = p === undefined ? 0 : len(p) + metres(pts[p], pts[n]))); } return d; };
    const ways = [...dist.keys()].sort((a, b) => dist.get(a) - dist.get(b)).filter((n) => { const d = len(n); return d > 1700 && d < 3200; }), big = ways.filter((n) => onMain.has(n)), start = (big.length ? big : ways).reduce((m, n) => { const d = metres(pts[n], from); return d < m[1] ? [n, d] : m; }, [-1, 1e12])[0];
    if (start < 0) throw new Error('no road in');
    out = back(prev, start).reverse();
  }
  for (let w = 1; w < way.length; w++) {
    const [s, ds] = near(way[w - 1]), [e, de] = near(way[w]);
    const { dist, prev } = search(s, e);
    if (!dist.has(e)) throw new Error('no way through');
    const leg = back(prev, e);
    console.log('   ends off by', Math.round(ds), Math.round(de), 'm');
    out = out.length ? [...out, ...leg.slice(1)] : leg;
  }
  // a point a little off the road makes a short there-and-back: leave it out
  const seen = new Map(), clean = [];
  for (const p of out) { const k = p.join(); if (seen.has(k)) { for (const q of clean.splice(seen.get(k) + 1)) seen.delete(q.join()); } else { seen.set(k, clean.length); clean.push(p); } }
  return clean;
}
function simplify(l, tol) { if (l.length < 3) return l; let m = 0, k = 0; const [a, b] = [l[0], l[l.length - 1]], c = Math.cos((a[1] * Math.PI) / 180); for (let i = 1; i < l.length - 1; i++) { const x = (l[i][0] - a[0]) * c, y = l[i][1] - a[1], X = (b[0] - a[0]) * c, Y = b[1] - a[1], u = Math.max(0, Math.min(1, (x * X + y * Y) / (X * X + Y * Y || 1))), d = Math.hypot(x - u * X, y - u * Y) * 111320; if (d > m) { m = d; k = i; } } return m > tol ? [...simplify(l.slice(0, k + 1), tol).slice(0, -1), ...simplify(l.slice(k), tol)] : [a, b]; }

const FILE = new URL('../src/data/feedRoads.json', import.meta.url), only = process.argv.slice(2), had = only.length ? JSON.parse(readFileSync(FILE, 'utf8')) : {}, out = {};
for (const [key, road] of Object.entries(ROADS)) {
  if (only.length && !only.includes(key)) { if (had[key]) out[key] = had[key]; continue; }
  const { pin, walk } = road;
  console.log(key);
  try {
    const l = solve(road), km = l.reduce((s, p, i) => (i ? s + metres(l[i - 1], p) : 0), 0) / 1000;
    const s = simplify(l, km > 12 ? 14 : 5);
    out[key] = { km: Math.round(km * 10) / 10, line: s.map((p) => p.map((n) => Math.round(n * 1e5) / 1e5)), ...(pin ? { pin } : {}), ...(walk ? { walk } : {}) };
    console.log('  ', km.toFixed(1), 'km', l.length, '→', s.length, 'points');
  } catch (e) { console.log('   FAILED', e.message); }
}
writeFileSync(FILE, JSON.stringify(out));
