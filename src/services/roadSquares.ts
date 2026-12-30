import { gunzipSync, strFromU8 } from 'fflate';
import { FORMAT, FileFacts, Index, Latest, RoadSquare, SquareKind, covers, degreeOf, factsOk, readLatest, squareBox, unpackSquare } from '../core/roadSquares';
import { ROAD_SQUARES } from '../config/roadSquares';

/**
 * Reads our own ready-made squares of road map, when a build names where they are (config/roadSquares.ts; off today).
 * It only ever gives back a square that is right in every part: the size and checksum the index says, readable, and
 * the one asked for. Anything else is null, and the caller asks the road servers as it does now. It saves nothing
 * itself and never removes anything. Only squares about 5 or 10 km across are asked for, by name: no position.
 */
export const FILE_MS = 8000, ALL_MS = 12_000;
const AT_ONCE = 6, AGAIN_MS = 5 * 60_000, FRESH_MS = 6 * 3600_000, MOST_LATEST = 500_000;
let base = ROAD_SQUARES;
let latest: { at: number; l: Latest } | null = null, asking: Promise<Latest | null> | null = null, badUntil = 0;
const indexes = new Map<string, Promise<Index | null>>();

export const squaresOn = (): boolean => base != null;
/** Tests only: use this address, or null for none. */
export function useSquaresFrom(address: string | null) { base = address; latest = null; asking = null; badUntil = 0; indexes.clear(); }

async function bytesOf(url: string, most: number, by: number): Promise<Uint8Array> {
  const c = new AbortController(), id = setTimeout(() => c.abort(), Math.max(1, Math.min(FILE_MS, by - Date.now())));
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw new Error(`${r.status}`);
    // sent on to somewhere else: not the host that was chosen
    if (r.url && !r.url.startsWith(`${base}/`)) throw new Error('sent elsewhere');
    if (Number(r.headers?.get?.('content-length') ?? 0) > most) throw new Error('too big');
    const b = new Uint8Array(await r.arrayBuffer());
    if (b.length > most) throw new Error('too big');
    return b;
  } finally { clearTimeout(id); }
}
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
async function file(path: string, f: FileFacts, by: number): Promise<string> {
  const b = await bytesOf(`${base}/v${FORMAT}/${path}`, f[0], by), Crypto = require('expo-crypto') as typeof import('expo-crypto');
  if (b.length !== f[0] || hex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, b as Uint8Array<ArrayBuffer>)) !== f[2]) throw new Error('damaged');
  // unpacked into exactly the room the index says it needs, so it can't grow past it
  const raw = gunzipSync(b, { out: new Uint8Array(f[1]) });
  return strFromU8(raw);
}

async function newest(by: number): Promise<Latest | null> {
  if (latest && Date.now() - latest.at < FRESH_MS) return latest.l;
  if (Date.now() < badUntil) return latest?.l ?? null;
  return (asking ??= (async () => {
    try {
      const l = readLatest(JSON.parse(strFromU8(await bytesOf(`${base}/v${FORMAT}/latest.json`, MOST_LATEST, by))));
      if (!l) throw new Error('not one of ours');
      if (latest?.l.set !== l.set) indexes.clear();
      latest = { at: Date.now(), l };
      return l;
    } catch { badUntil = Date.now() + AGAIN_MS; return latest?.l ?? null; } finally { asking = null; }
  })());
}
function indexOf(l: Latest, degree: string, by: number): Promise<Index | null> {
  const had = indexes.get(degree);
  if (had) return had;
  const f = l.index[degree];
  const p = f === undefined ? Promise.resolve<Index>({ full: {}, foot: {}, mid: {}, big: {} }) // a degree with no roads at all
    : !factsOk(f) ? Promise.resolve(null)
      : file(`${l.set}/i/${degree}.rsq`, f, by).then((t) => { const i = JSON.parse(t) as Index; return i.full && i.foot && i.mid && i.big ? i : null; }).catch(() => null);
  indexes.set(degree, p);
  p.then((i) => { if (!i) indexes.delete(degree); });
  if (indexes.size > 12) indexes.delete(indexes.keys().next().value!);
  return p;
}

/** When the squares' map data is from (ms), or null when there are none to be had. */
export async function squaresDate(): Promise<number | null> { const l = base ? await newest(Date.now() + FILE_MS) : null; return l ? Date.parse(l.date) : null; }

/**
 * The squares asked for that we have, each given to `got` as it arrives; the rest are for the road servers. Never
 * throws, and never takes longer than `ALL_MS`: a slow or broken host only costs that much.
 */
export async function getSquares(want: { kind: SquareKind; key: string }[], got: (kind: SquareKind, key: string, s: RoadSquare) => Promise<void>, more: () => boolean = () => true): Promise<void> {
  if (!base || !want.length) return;
  const by = Date.now() + ALL_MS, l = await newest(by).catch(() => null);
  if (!l) return;
  const todo = want.filter((w) => covers(l.area, squareBox(w.kind, w.key)));
  let wrong = 0;
  const one = async () => {
    for (let w = todo.shift(); w && wrong < 3 && Date.now() < by && more(); w = todo.shift()) {
      try {
        const i = await indexOf(l, degreeOf(w.kind, w.key), by);
        if (!i) throw new Error('no index');
        const f = i[w.kind][w.key];
        if (f !== undefined && !factsOk(f)) throw new Error('odd index');
        // inside the area and not listed: no roads there, which is an answer too
        const s = f === undefined ? { ways: [], rules: { turns: [], round: [] } } : unpackSquare(w.kind, w.key, await file(`${l.set}/${w.kind}/${w.key}.rsq`, f, by));
        await got(w.kind, w.key, s);
      } catch { wrong++; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, todo.length) }, one));
}
