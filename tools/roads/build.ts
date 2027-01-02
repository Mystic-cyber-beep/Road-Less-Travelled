#!/usr/bin/env -S npx tsx
/**
 * Cuts the roads of an OpenStreetMap extract into the app's own small squares (src/core/roadSquares.ts says how
 * they look). Uses the app's own reading of a road, so a square holds what a road server's answer would have given.
 *
 *   tools/roads/make.sh south-australia.osm.pbf out sa 129,-38.1,141,-26        (does the osmium part, then this)
 *   npx tsx tools/roads/build.ts adelaide.ndjson out --date 2026-12-30 --area 138.4,-35.7,138.9,-34.7
 *
 * Input: .opl (OpenStreetMap's own text form, with positions on ways: make.sh), or .ndjson, one
 * element to a line as a road server gives them. "-" reads .opl from another program. The area is made smaller to whole
 * 10 km squares; the input must reach a little past it. The same input and date always give the same files, byte for byte.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as readline from 'node:readline';
import { createHash } from 'node:crypto';
import { gzipSync, strToU8 } from 'fflate';
import { compactWay } from '../../src/core/roads';
import type { Way } from '../../src/core/roads';
import type { BBox } from '../../src/core/geo';
import { addRules, footWay, noRules, readRules } from '../../src/core/wayGraph';
import type { LongRule, Rules, TurnRule } from '../../src/core/wayGraph';
import { BIG_ROADS, CREDIT, FORMAT, FileFacts, Index, KINDS, LICENCE, Latest, MID_ROADS, MOST_BYTES, MOST_RAW, SQUARES_PER_DEG, SquareKind, covers, degreeOf, packSquare, squareBox, squaresOf } from '../../src/core/roadSquares';

const text = (s: string) => s.replace(/%([0-9a-f]+)%/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
/** One line of .opl, as the element a road server would have sent. Nodes are left out: their places are on the ways. */
export function readOpl(line: string): any | null {
  if (line[0] !== 'w' && line[0] !== 'r' && line[0] !== 'n') return null;
  if (line[0] === 'n' && !line.includes('barrier=')) return null;
  const f = line.split(' '), of = (c: string) => f.slice(1).find((x) => x[0] === c)?.slice(1) ?? '', tags: Record<string, string> = {};
  for (const t of of('T').split(',')) { const i = t.indexOf('='); if (i > 0) tags[text(t.slice(0, i))] = text(t.slice(i + 1)); }
  const id = Number(f[0].slice(1));
  if (of('d') === 'D') return null;
  if (line[0] === 'n') return tags.barrier ? { type: 'node', id, tags } : null;
  if (line[0] === 'r') return { type: 'relation', id, tags, members: of('M').split(',').filter(Boolean).map((m) => { const i = m.indexOf('@'); return { type: m[0] === 'n' ? 'node' : m[0] === 'w' ? 'way' : 'relation', ref: Number(m.slice(1, i)), role: text(m.slice(i + 1)) }; }) };
  const nodes: number[] = [], geometry: { lon: number; lat: number }[] = [];
  for (const n of of('N').split(',')) { const m = /^n(-?\d+)x(-?[\d.]+)y(-?[\d.]+)$/.exec(n); if (m) { nodes.push(+m[1]); geometry.push({ lon: +m[2], lat: +m[3] }); } }
  return { type: 'way', id, nodes, geometry, tags };
}

export async function build(o: { lines: AsyncIterable<string>; opl: boolean; out: string; date: string; area: BBox; name?: string; source?: string }) {
  if (!/^\d{4}-\d\d-\d\d$/.test(o.date)) throw new Error('--date is the day the map data is from, like 2026-12-30');
  const { minLon, minLat, maxLon, maxLat } = o.area, area: BBox = { minLon: Math.ceil(minLon * 10 - 1e-9) / 10, minLat: Math.ceil(minLat * 10 - 1e-9) / 10, maxLon: Math.floor(maxLon * 10 + 1e-9) / 10, maxLat: Math.floor(maxLat * 10 + 1e-9) / 10 };
  if (!(area.minLon < area.maxLon && area.minLat < area.maxLat)) throw new Error('--area is west,south,east,north and at least one 10 km square');
  const squares = Object.fromEntries(KINDS.map((k) => [k, new Map<string, Way[]>()])) as Record<SquareKind, Map<string, Way[]>>, rules = noRules(), had = new Set<string>();
  const mid = new RegExp(MID_ROADS), big = new RegExp(BIG_ROADS), said = { roads: 0, paths: 0, turns: 0, barriers: 0, broken: 0 };
  const put = (kind: SquareKind, w: Way) => { for (const k of squaresOf(kind, w.c)) { if (!covers(area, squareBox(kind, k))) continue; const l = squares[kind].get(k); if (l) l.push(w); else squares[kind].set(k, [w]); } };
  for await (const line of o.lines) {
    if (!line) continue;
    const e = o.opl ? readOpl(line) : JSON.parse(line);
    if (e?.type === 'relation' || e?.type === 'node') { const r = readRules({ elements: [e] }); said.turns += r.turns.length + (r.long?.length ?? 0); said.barriers += (r.shut?.length ?? 0) + (r.gates?.length ?? 0); addRules(rules, r, had); continue; }
    if (e?.type !== 'way' || !e.tags?.highway) continue;
    if (!e.nodes?.length || e.nodes.length !== e.geometry?.length) { said.broken++; continue; }
    const road = compactWay({ id: e.id, nodes: e.nodes, geometry: e.geometry.map((g: any) => [g.lon, g.lat]), tags: e.tags });
    if (road) { said.roads++; put('full', road); if (mid.test(road.h)) put('mid', road); if (big.test(road.h)) put('big', road); }
    // the same paths the app asks a road server for
    const path = /^(private|no)$/.test(e.tags.access ?? '') ? null : footWay(e);
    if (path) { said.paths++; put('foot', path); }
  }
  if (!squares.full.size) throw new Error('No roads were read: nothing was made');
  const set = `${o.name ?? 'roads'}-${o.date}`, dir = path.join(o.out, `v${FORMAT}`, set), index = new Map<string, Index>();
  fs.rmSync(dir, { recursive: true, force: true });
  // looked up by road, not searched for each square
  const turns = new Map<number, TurnRule[]>(), long = new Map<number, LongRule[]>(), stops = { shut: new Set(rules.shut), gates: new Set(rules.gates) };
  for (const t of rules.turns) turns.set(t.from, [...(turns.get(t.from) ?? []), t]);
  for (const l of rules.long ?? []) for (const w of new Set([l.from, ...l.through])) long.set(w, [...(long.get(w) ?? []), l]);
  const rulesOf = (ways: Way[]): Rules => ({ turns: ways.flatMap((w) => turns.get(w.id) ?? []), round: [], long: [...new Set(ways.flatMap((w) => long.get(w.id) ?? []))], shut: ways.flatMap((w) => w.n.filter((n) => stops.shut.has(n))), gates: ways.flatMap((w) => w.n.filter((n) => stops.gates.has(n))) });
  const write = (rel: string, raw: string): FileFacts => {
    const bytes = strToU8(raw), zip = gzipSync(bytes, { level: 9, mtime: 0 }), file = path.join(dir, rel);
    if (zip.length > MOST_BYTES || bytes.length > MOST_RAW) throw new Error(`${rel} is too big (${zip.length} bytes): the app would refuse it`);
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, zip);
    return [zip.length, bytes.length, createHash('sha256').update(zip).digest('hex')];
  };
  const size: Record<string, { files: number; bytes: number; raw: number; biggest: number }> = {}, byName = (a: string, b: string) => (a < b ? -1 : 1);
  const count = (k: string, f: FileFacts) => { const s = (size[k] ??= { files: 0, bytes: 0, raw: 0, biggest: 0 }); s.files++; s.bytes += f[0]; s.raw += f[1]; s.biggest = Math.max(s.biggest, f[0]); };
  for (const kind of KINDS) for (const k of [...squares[kind].keys()].sort(byName)) {
    const ways = squares[kind].get(k)!, f = write(`${kind}/${k}.rsq`, packSquare(kind, k, o.date, { ways, rules: kind === 'foot' ? noRules() : rulesOf(ways) }));
    const d = degreeOf(kind, k), i = index.get(d) ?? { full: {}, foot: {}, mid: {}, big: {} }; i[kind][k] = f; index.set(d, i); count(kind, f);
  }
  const latest: Latest & { source?: string } = { format: FORMAT, set, date: o.date, area, credit: CREDIT, licence: LICENCE, ...(o.source ? { source: o.source } : {}), index: {} };
  for (const d of [...index.keys()].sort(byName)) { const f = write(`i/${d}.rsq`, JSON.stringify(index.get(d))); latest.index[d] = f; count('index', f); }
  fs.writeFileSync(path.join(o.out, `v${FORMAT}`, 'latest.json'), JSON.stringify(latest) + '\n');
  const whole = createHash('sha256').update(JSON.stringify(latest)).digest('hex');
  return { set, area, said, size, whole };
}

async function main() {
  const [from, out] = process.argv.slice(2), opt = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const a = (opt('area') ?? '').split(',').map(Number), date = opt('date') ?? '';
  if (!from || !out || a.length !== 4 || a.some((x) => !Number.isFinite(x))) { console.error('build.ts <roads.opl | roads.ndjson | -> <folder> --date YYYY-MM-DD --area west,south,east,north [--name sa] [--source "…"]'); process.exit(2); }
  const began = Date.now(), input = from === '-' ? process.stdin : fs.createReadStream(from);
  const r = await build({ lines: readline.createInterface({ input, crlfDelay: Infinity }), opl: from === '-' || from.endsWith('.opl'), out, date, area: { minLon: a[0], minLat: a[1], maxLon: a[2], maxLat: a[3] }, name: opt('name'), source: opt('source') });
  const all = Object.values(r.size), mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;
  console.log(`${r.set}: ${r.said.roads} roads, ${r.said.paths} paths, ${r.said.turns} banned turns, ${r.said.barriers} bollards and gates, ${r.said.broken} left out as broken; ${Math.round((Date.now() - began) / 1000)} s, ${Math.round(process.memoryUsage().rss / 1e6)} MB of memory`);
  for (const [k, s] of Object.entries(r.size)) console.log(`  ${k.padEnd(6)} ${String(s.files).padStart(7)} files  ${mb(s.bytes).padStart(9)}  (${mb(s.raw)} unpacked), biggest ${Math.round(s.biggest / 1000)} kB, average ${(s.bytes / s.files / 1000).toFixed(1)} kB`);
  console.log(`  all    ${String(all.reduce((n, s) => n + s.files, 0)).padStart(7)} files  ${mb(all.reduce((n, s) => n + s.bytes, 0)).padStart(9)}\n  checksum of the whole set ${r.whole}`);
  fs.writeFileSync(path.join(out, 'built.json'), JSON.stringify(r, null, 2) + '\n');
}
if (process.argv[1]?.endsWith('build.ts')) main().catch((e) => { console.error(e); process.exit(1); });
