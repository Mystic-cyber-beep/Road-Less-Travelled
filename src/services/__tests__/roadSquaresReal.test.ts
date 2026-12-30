import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { BBox, LonLat, bboxIntersects, bboxOf } from '../../core/geo';
import { readOpl } from '../../../tools/roads/build';

/**
 * Our ready-made squares against a road server, on real roads: the same trips, first from one and then from the other.
 * Skipped unless REAL_ROADS names the roads (.ndjson or .opl, several with commas) and REAL_SQUARES the folder
 * tools/roads/build.ts made from the same roads. Both servers are played by these files, so nothing is asked of anyone.
 *   REAL_ROADS=roads.ndjson REAL_SQUARES=out npx jest services/__tests__/roadSquaresReal
 */
process.env.EXPO_PUBLIC_NAVIGATION = '1';
const FILES = process.env.REAL_ROADS, SQUARES = process.env.REAL_SQUARES, OUT = process.env.REAL_OUT, HOST = 'https://roads.example.com/x';
jest.mock('expo-crypto', () => ({ CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, digest: async (_: string, b: Uint8Array) => { const h = require('node:crypto').createHash('sha256').update(b).digest(); return h.buffer.slice(h.byteOffset, h.byteOffset + 32); } }));
jest.mock('expo-router', () => ({ router: { push: () => {} } }));
const P: Record<string, LonLat> = {
  'the city': [138.5999, -34.9285], Unley: [138.607, -34.951], Glenelg: [138.5115, -34.9803], Semaphore: [138.4810, -34.8385], Hahndorf: [138.8077, -35.0291], Salisbury: [138.6420, -34.8000], 'Victor Harbor': [138.6215, -35.5510],
  Willunga: [138.5530, -35.2710], 'Port Lincoln': [135.8590, -34.7230], 'Coffin Bay': [135.4710, -34.6190], 'Port Augusta': [137.7650, -32.4930], Quorn: [138.0410, -32.3460],
};
const TRIPS = [['the city', 'Unley'], ['the city', 'Glenelg'], ['Semaphore', 'the city'], ['the city', 'Hahndorf'], ['Salisbury', 'Glenelg'], ['the city', 'Victor Harbor'], ['Willunga', 'Victor Harbor'], ['Port Lincoln', 'Coffin Bay'], ['Port Augusta', 'Quorn']];
/** An ordinary phone connection, made up: this long for each question there and back, and this much a second in all. */
const TRIP_MS = 120, PER_S = 1_250_000;

(FILES && SQUARES ? test : test.skip)('the same trips from our squares and from a road server', async () => {
  const ways: { e: any; b: BBox; n: number }[] = [], rels: { e: any; from: number }[] = [], byId = new Map<number, BBox>(), had = new Set<string>();
  for (const f of FILES!.split(',')) for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const e = !line ? null : f.endsWith('.opl') ? readOpl(line) : JSON.parse(line);
    if (!e || had.has(`${e.type}${e.id}`)) continue;
    had.add(`${e.type}${e.id}`);
    if (e.type === 'relation') { rels.push({ e, from: e.members.find((m: any) => m.role === 'from')?.ref }); continue; }
    if (!e.tags?.highway || !e.geometry?.length) continue;
    const b = bboxOf(e.geometry.map((g: any) => [g.lon, g.lat])); ways.push({ e, b, n: 0 }); byId.set(e.id, b);
  }
  let n = { overpass: 0, files: 0, bytes: 0, raw: 0 };
  (globalThis as any).fetch = async (url: string, o: any) => {
    const ok = (b: Uint8Array) => ({ ok: true, status: 200, url, headers: { get: () => null }, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) });
    if (url.startsWith(HOST)) { const f = path.join(SQUARES!, url.slice(HOST.length + 1)); n.files++; if (!fs.existsSync(f)) return { ok: false, status: 404, url }; const b = new Uint8Array(fs.readFileSync(f)); n.bytes += b.length; return ok(b); }
    const q = decodeURIComponent(o.body.slice(5)), box = (s: string): BBox => { const x = s.split(',').map(Number); return { minLat: x[0], minLon: x[1], maxLat: x[2], maxLon: x[3] }; };
    const parts = [...q.split('out body geom')[0].matchAll(/way\["highway"(?:~"\^\(|=")([^)"]*)(?:\)\$)?"\](\[[^(]*?\])?((?:\[[^\]]*\])*)\((-[\d.]+,[\d.,-]+)\)/g)].map((m) => ({ kinds: new Set(m[1].split('|')), b: box(m[4]) }));
    const bans = [...q.matchAll(/rel\["type"="restriction"\]\(([-\d.,]+)\)/g)].map((m) => box(m[1]));
    const elements = [...ways.filter((w) => (w.e.tags.highway !== 'service' || (w.e.tags.name && !w.e.tags.service)) && parts.some((p) => p.kinds.has(w.e.tags.highway) && bboxIntersects(w.b, p.b))).map((w) => w.e), ...rels.filter((r) => { const b = byId.get(r.from); return b && bans.some((x) => bboxIntersects(b, x)); }).map((r) => r.e)];
    const s = JSON.stringify(elements); n.overpass++; n.raw += s.length; n.bytes += zlib.gzipSync(s, { level: 6 }).length;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ elements }) };
  };
  const rows: string[] = [], results: object[] = [];
  let differ = 0;
  for (const [a, b] of TRIPS) {
    if (!ways.some((w) => bboxIntersects(w.b, { minLon: P[a][0], maxLon: P[a][0] + 0.01, minLat: P[a][1], maxLat: P[a][1] + 0.01 }))) continue; // not in this file
    const got: any[] = [];
    for (const from of ['server', 'squares']) {
      jest.resetModules(); require('expo-sqlite').__resetAll(); n = { overpass: 0, files: 0, bytes: 0, raw: 0 };
      const sq = require('../roadSquares') as typeof import('../roadSquares'), routing = require('../routing') as typeof import('../routing');
      sq.useSquaresFrom(from === 'squares' ? HOST : null);
      const t = performance.now(), r = await routing.getRoute({ from: P[a], to: P[b] }), work = Math.round(performance.now() - t), rounds = from === 'squares' ? 2 + Math.ceil((n.files - 2) / 6) : 1;
      got.push({ r, ...n, work, model: (rounds * TRIP_MS + (n.bytes / PER_S) * 1000 + work) / 1000 });
    }
    const [s, q] = got, same = JSON.stringify(s.r.line) === JSON.stringify(q.r.line) && JSON.stringify(s.r.steps) === JSON.stringify(q.r.steps);
    if (!same) differ++;
    expect(q.overpass).toBe(0); expect(Math.abs(q.r.duration / s.r.duration - 1)).toBeLessThan(0.03);
    rows.push(`| ${a} to ${b} | ${(q.r.distance / 1000).toFixed(1)} km, ${Math.round(q.r.duration / 60)} min | ${same ? 'the same, turn for turn' : `**different**: ${(s.r.distance / 1000).toFixed(1)} km, ${Math.round(s.r.duration / 60)} min`} | ${q.files} | ${(q.bytes / 1e6).toFixed(2)} MB | ${(s.bytes / 1e6).toFixed(2)} MB | ${(q.work / 1000).toFixed(1)} s | ${q.model.toFixed(1)} s |`);
    results.push({ from: a, to: b, km: +(q.r.distance / 1000).toFixed(1), same, squares: { files: q.files, bytes: q.bytes, work_ms: q.work }, server: { questions: s.overpass, bytes: s.bytes, work_ms: s.work } });
  }
  const table = ['| Trip | From our squares | A road server, on the same map | Files | Download | A server’s, zipped | Work on this computer | Guess at the whole wait |', '|---|---|---|---|---|---|---|---|', ...rows].join('\n');
  process.stdout.write(`${table}\n${differ} different\n`);
  if (OUT) { fs.writeFileSync(`${OUT}.md`, `${table}\n`); fs.writeFileSync(`${OUT}.json`, JSON.stringify(results, null, 2)); }
  expect(rows.length).toBeGreaterThan(2);
}, 900_000);
