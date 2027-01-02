/**
 * Squares made by build.ts, some of them, in the one file that comes with the app (src/core/roadPack.ts).
 *   npx tsx tools/roads/pack.ts <build.ts's folder> <file.zip> --near west,south,east,north
 * Every road, and those that go somewhere, inside `near`; only the main ones everywhere the squares cover.
 * The same squares always make the same file. With no folder ("-"), an empty one: the app then asks the road servers, as before.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { gunzipSync, strFromU8, strToU8, zipSync } from 'fflate';
import { BBox } from '../../src/core/geo';
import { CREDIT, Index, LICENCE, covers, readLatest, squareBox } from '../../src/core/roadSquares';
import { LIST, PACK_FORMAT, PACK_KINDS, PackList, SQUARES } from '../../src/core/roadPack';

export function pack(dir: string | null, near: BBox | null): { file: Uint8Array; list: PackList; sizes: Record<string, [number, number]> } {
  const list: PackList = { format: PACK_FORMAT, date: '2000-01-01', area: { full: null, mid: null, big: null }, turns: false, credit: CREDIT, licence: LICENCE, at: { full: {}, mid: {}, big: {} } };
  const parts: Uint8Array[] = [], sizes: Record<string, [number, number]> = {};
  let at = 0;
  if (dir) {
    const root = path.join(dir, 'v1'), latest = readLatest(JSON.parse(fs.readFileSync(path.join(root, 'latest.json'), 'utf8')));
    if (!latest || !near) throw new Error('no squares there, or no --near');
    // only what is really covered may be promised
    const in2: BBox = { minLon: Math.max(near.minLon, latest.area.minLon), minLat: Math.max(near.minLat, latest.area.minLat), maxLon: Math.min(near.maxLon, latest.area.maxLon), maxLat: Math.min(near.maxLat, latest.area.maxLat) };
    list.date = latest.date; list.area = { full: in2, mid: in2, big: latest.area };
    const index = Object.keys(latest.index).sort().map((d) => JSON.parse(strFromU8(gunzipSync(fs.readFileSync(path.join(root, latest.set, 'i', `${d}.rsq`))))) as Index);
    for (const kind of PACK_KINDS) for (const [k, f] of index.flatMap((i) => Object.entries(i[kind])).sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (!covers(list.area[kind]!, squareBox(kind, k))) continue;
      const b = new Uint8Array(fs.readFileSync(path.join(root, latest.set, kind, `${k}.rsq`)));
      if (b.length !== f[0]) throw new Error(`${kind}/${k} isn't the size its list says`);
      if (!list.turns && kind === 'full') list.turns = JSON.parse(strFromU8(gunzipSync(b))).t.length > 0;
      list.at[kind][k] = [at, b.length, f[1]]; parts.push(b); at += b.length;
      const s = (sizes[kind] ??= [0, 0]); s[0]++; s[1] += b.length;
    }
  }
  const all = new Uint8Array(at); let i = 0;
  for (const p of parts) { all.set(p, i); i += p.length; }
  return { file: zipSync({ [LIST]: strToU8(JSON.stringify(list)), [SQUARES]: all }, { level: 0, mtime: new Date('1990-01-01T00:00:00') }), list, sizes };
}
if (process.argv[1]?.endsWith('pack.ts')) {
  const [dir, out] = process.argv.slice(2), n = process.argv.indexOf('--near'), b = n > 0 ? process.argv[n + 1].split(',').map(Number) : [];
  if (!dir || !out || (dir !== '-' && (b.length !== 4 || b.some((x) => !Number.isFinite(x))))) { console.error('pack.ts <folder | -> <file.zip> --near west,south,east,north'); process.exit(2); }
  const r = pack(dir === '-' ? null : dir, b.length ? { minLon: b[0], minLat: b[1], maxLon: b[2], maxLat: b[3] } : null);
  fs.writeFileSync(out, r.file);
  console.log(`${out}: ${(r.file.length / 1e6).toFixed(1)} MB, map of ${r.list.date}, banned turns ${r.list.turns ? 'inside' : 'NOT inside'}; ${Object.entries(r.sizes).map(([k, [c, s]]) => `${k} ${c} squares ${(s / 1e6).toFixed(1)} MB`).join(', ') || 'empty'}`);
}
