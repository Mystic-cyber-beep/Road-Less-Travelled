/**
 * For trying directions on roads taken from map tiles, which don't say what is a roundabout: marks the ones that have
 * the shape of one. Never used for the app's own squares; OpenStreetMap itself says it properly.
 *   npx tsx tools/roads/rings.ts roads.ndjson out.ndjson [right]      ("right": where people drive on the right)
 * A roundabout: the shortest way round from a piece of road back to itself, under 220 m, nearly a circle (not the square
 * box where two divided roads cross), with some of it having no street's name, and nothing one way against it.
 */
import * as fs from 'node:fs';

interface Piece { way: any; from: number; to: number; /** first and last point within the way */ i: number; j: number; len: number }
export function rings(ways: any[], right = false): { ways: any[]; count: number } {
  const roads = ways.filter((e) => e.type === 'way' && e.geometry && e.tags && !/^(motorway|motorway_link|path|track|service)$/.test(e.tags.highway)), use = new Map<number, number>();
  for (const e of roads) e.nodes.forEach((n: number, i: number) => use.set(n, (use.get(n) ?? 0) + (i && i < e.nodes.length - 1 ? 1 : 2)));
  const kx = 111_320 * Math.cos((roads[0].geometry[0].lat * Math.PI) / 180), ky = 110_600, far = (a: any, b: any) => Math.hypot((a.lon - b.lon) * kx, (a.lat - b.lat) * ky);
  const P: Piece[] = [], at = new Map<number, { k: number; to: number }[]>(), put = (n: number, x: { k: number; to: number }) => { const l = at.get(n); if (l) l.push(x); else at.set(n, [x]); };
  for (const way of roads) for (let i = 0, j = 1, len = 0; j < way.nodes.length; j++) {
    len += far(way.geometry[j - 1], way.geometry[j]);
    if (j < way.nodes.length - 1 && use.get(way.nodes[j])! < 2) continue;
    if (len < 220) { put(way.nodes[i], { k: P.length, to: way.nodes[j] }); put(way.nodes[j], { k: P.length, to: way.nodes[i] }); P.push({ way, from: way.nodes[i], to: way.nodes[j], i, j, len }); }
    i = j; len = 0;
  }
  const mark = new Map<number, boolean>(); // piece → drawn against the way round
  let count = 0;
  P.forEach((p, k) => {
    if (mark.has(k) || p.len > 90) return;
    // the shortest way from its end back to its start
    const best = new Map<number, number>([[p.to, p.len]]), came = new Map<number, { k: number; from: number }>(), todo: number[] = p.from === p.to ? [] : [p.to];
    while (todo.length) { todo.sort((a, b) => best.get(b)! - best.get(a)!); const u = todo.pop()!; if (u === p.from) break; for (const x of at.get(u) ?? []) { const d = best.get(u)! + P[x.k].len; if (x.k !== k && d < 220 && d < (best.get(x.to) ?? Infinity)) { best.set(x.to, d); came.set(x.to, { k: x.k, from: u }); todo.push(x.to); } } }
    if (p.from !== p.to && !came.has(p.from)) return;
    const loop: { k: number; back: boolean }[] = [];
    for (let n = p.from; n !== p.to;) { const c = came.get(n)!; loop.unshift({ k: c.k, back: P[c.k].from !== c.from }); n = c.from; }
    loop.unshift({ k, back: false });
    const line = loop.flatMap(({ k: q, back }) => { const g = P[q].way.geometry.slice(P[q].i, P[q].j + 1); return (back ? g.reverse() : g).slice(1); });
    let area = 0, len = 0; line.forEach((b: any, i: number) => { const a = line[(i || line.length) - 1]; area += (a.lon * kx) * (b.lat * ky) - (b.lon * kx) * (a.lat * ky); len += far(a, b); });
    const turned = area > 0 !== right; // drawn anticlockwise where it should be clockwise, or the other way about
    if (len < 22 || line.length < 6 || (2 * Math.PI * Math.abs(area)) / (len * len) < 0.82) return;
    const named = loop.filter((x) => P[x.k].way.tags.name && !/Roundabout$/.test(P[x.k].way.tags.name)).length;
    if (named === loop.length) return;
    if (loop.some((x) => { const o = P[x.k].way.tags.oneway, ow = o === '-1' ? -1 : /^(yes|1|true)$/.test(o ?? '') ? 1 : 0; return ow && (ow === 1) !== (x.back === turned); })) return;
    count++; for (const x of loop) mark.set(x.k, x.back !== turned);
  });
  // the pieces that are part of one become roads of their own
  let id = ways.reduce((m, e) => Math.max(m, e.id ?? 0), 0);
  const cut = new Map<any, { i: number; j: number; back: boolean }[]>();
  for (const [k, back] of mark) cut.set(P[k].way, [...(cut.get(P[k].way) ?? []), { i: P[k].i, j: P[k].j, back }]);
  const out = ways.flatMap((e) => {
    const l = cut.get(e)?.sort((a, b) => a.i - b.i), parts: any[] = [];
    if (!l) return [e];
    const part = (i: number, j: number, more?: boolean) => { if (j <= i) return; const nodes = e.nodes.slice(i, j + 1), geometry = e.geometry.slice(i, j + 1); if (more) { nodes.reverse(); geometry.reverse(); } parts.push({ ...e, id: parts.length ? ++id : e.id, nodes, geometry, tags: more === undefined ? e.tags : { ...e.tags, junction: 'roundabout', oneway: 'yes' } }); };
    let from = 0;
    for (const x of l) { part(from, x.i); part(x.i, x.j, x.back); from = x.j; }
    part(from, e.nodes.length - 1);
    return parts;
  });
  return { ways: out, count };
}
if (process.argv[1]?.endsWith('rings.ts')) {
  const [from, to, way] = process.argv.slice(2), r = rings(fs.readFileSync(from, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), way === 'right');
  fs.writeFileSync(to, r.ways.map((e) => JSON.stringify(e)).join('\n') + '\n');
  console.log(`${r.count} roundabouts, by their shape`);
}
