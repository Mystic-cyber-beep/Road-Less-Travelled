import * as fs from 'node:fs';
import * as zlib from 'node:zlib';
import { BBox, bboxIntersects, bboxOf } from '../../core/geo';
import { readOpl } from '../../../tools/roads/build';

/** A road server played from a file of real roads (.ndjson or .opl, several with commas), for tests: nothing is asked of anyone. */
export function playServer(files: string) {
  const ways: { e: any; b: BBox }[] = [], rels: { e: any; from: number }[] = [], byId = new Map<number, BBox>(), had = new Set<string>();
  for (const f of files.split(',')) for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const e = !line ? null : f.endsWith('.opl') ? readOpl(line) : JSON.parse(line);
    if (!e || had.has(`${e.type}${e.id}`)) continue;
    had.add(`${e.type}${e.id}`);
    if (e.type === 'relation') { rels.push({ e, from: e.members.find((m: any) => m.role === 'from')?.ref }); continue; }
    if (!e.tags?.highway || !e.geometry?.length) continue;
    const b = bboxOf(e.geometry.map((g: any) => [g.lon, g.lat])); ways.push({ e, b }); byId.set(e.id, b);
  }
  const box = (s: string): BBox => { const x = s.split(',').map(Number); return { minLat: x[0], minLon: x[1], maxLat: x[2], maxLon: x[3] }; };
  return {
    ways,
    /** what it says to a question, as text, and how big that is zipped */
    answer(body: string): { text: string; zipped: number; raw: number } {
      const q = decodeURIComponent(body.slice(5));
      const parts = [...q.split('out body geom')[0].matchAll(/way\["highway"(?:~"\^\(|=")([^)"]*)(?:\)\$)?"\](\[[^(]*?\])?((?:\[[^\]]*\])*)\((-[\d.]+,[\d.,-]+)\)/g)].map((m) => ({ kinds: new Set(m[1].split('|')), b: box(m[4]) }));
      const bans = [...q.matchAll(/rel\["type"="restriction"\]\(([-\d.,]+)\)/g)].map((m) => box(m[1]));
      const elements = [...ways.filter((w) => (w.e.tags.highway !== 'service' || (w.e.tags.name && !w.e.tags.service)) && parts.some((p) => p.kinds.has(w.e.tags.highway) && bboxIntersects(w.b, p.b))).map((w) => w.e), ...rels.filter((r) => { const b = byId.get(r.from); return b && bans.some((x) => bboxIntersects(b, x)); }).map((r) => r.e)];
      const s = JSON.stringify(elements);
      return { text: `{"elements":${s}}`, zipped: zlib.gzipSync(s, { level: 6 }).length, raw: s.length };
    },
  };
}
