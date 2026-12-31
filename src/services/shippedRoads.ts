import { gunzipSync, strFromU8 } from 'fflate';
import { SHIPPED_ROADS } from '../config/shippedRoads';
import { HEAD, LIST, NEXT, PackKind, PackList, SQUARES, headingOf, holds, readList } from '../core/roadPack';
import { RoadSquare, unpacking } from '../core/roadSquares';
import { gently } from '../core/slices';
import { breather } from './roadData';

/**
 * Reads the road map that comes with the app, a square at a time and only the squares a route needs. Nothing is asked of
 * anyone, nothing is written to the app's own records, and roads a road server gave more recently are used instead
 * (services/phoneRoutes.ts). Anything wrong with the file is the same as having none.
 */
interface Open { uri: string; list: PackList; /** where the squares begin */ from: number }
let test: string | null | undefined, opened: Promise<Open | null> | null = null;
/** Tests only: this file on the computer, or null for none. */
export function useRoadsIn(path: string | null) { test = path; opened = null; }

const files = () => require('expo-file-system') as typeof import('expo-file-system');
async function bytes(uri: string, parts: [from: number, bytes: number][]): Promise<Uint8Array[]> {
  const { File, FileMode } = files(), h = new File(uri).open(FileMode.ReadOnly), out: Uint8Array[] = [];
  try { for (const [from, n] of parts) { h.offset = from; const b = await h.readBytes(n); if (b.length !== n) throw new Error('cut short'); out.push(b); } } finally { h.close(); }
  return out;
}
/** Where the file is. Android keeps it inside the app, where it can't be gone into part way: there it is copied out once. */
async function place(): Promise<string | null> {
  if (test !== undefined) return test === null ? null : `file://${test}`;
  if (SHIPPED_ROADS == null) return null;
  const { Image } = require('react-native') as typeof import('react-native'), Files = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  const uri = Image.resolveAssetSource(SHIPPED_ROADS)?.uri ?? '';
  if (uri.startsWith('file:')) return uri;
  if (!uri || uri.startsWith('http')) return null; // only while developing: nothing is ever downloaded here
  const folder = `${Files.cacheDirectory}roads/`;
  await Files.makeDirectoryAsync(folder, { intermediates: true }).catch(() => {});
  // named by what is in it, so a newer app never reads an older app's copy
  const head = await Files.readAsStringAsync(uri, { encoding: Files.EncodingType.Base64, position: 0, length: 60 }), b = Uint8Array.from(atob(head), (c) => c.charCodeAt(0)), v = new DataView(b.buffer), name = `${headingOf(b, LIST)}-${v.getUint32(14, true).toString(16)}.zip`, to = folder + name;
  if (!(await Files.getInfoAsync(to)).exists) {
    for (const old of await Files.readDirectoryAsync(folder).catch(() => [])) await Files.deleteAsync(folder + old, { idempotent: true });
    await Files.copyAsync({ from: uri, to: `${to}.part` }); await Files.moveAsync({ from: `${to}.part`, to }); // whole, or not there
  }
  return to;
}
const open = (): Promise<Open | null> => (opened ??= (async () => {
  try {
    const uri = await place();
    if (!uri) return null;
    const [h] = await bytes(uri, [[0, HEAD]]), n = headingOf(h, LIST), [text, next] = await bytes(uri, [[HEAD, n], [HEAD + n, NEXT]]);
    const list = readList(JSON.parse(strFromU8(text)), headingOf(next, SQUARES));
    return list && { uri, list, from: HEAD + n + NEXT };
  } catch { return null; }
})());

export interface Shipped { /** when its map data is from (ms) */ at: number; /** it has the banned turns too */ turns: boolean; has(kind: PackKind, key: string): boolean; /** these squares, in turn. `Damaged` if one can't be read, and from then on it's as if no roads came with the app */ read(kind: PackKind, keys: string[], got: (key: string, s: RoadSquare) => Promise<void>): Promise<void> }
export class Damaged extends Error {}
/** The roads that came with the app, or null when there are none. */
export async function shippedRoads(): Promise<Shipped | null> {
  const o = await open();
  if (!o || !(o.list.area.full || o.list.area.big)) return null;
  return {
    at: Date.parse(o.list.date), turns: o.list.turns, has: (kind, key) => holds(o.list, kind, key),
    async read(kind, keys, got) {
      const rest = breather();
      for (const key of keys) {
        const f = o.list.at[kind][key];
        let s: RoadSquare = { ways: [], rules: { turns: [], round: [] } }; // inside, and not listed: no roads there
        if (f) try { const [b] = await bytes(o.uri, [[o.from + f[0], f[1]]]); const raw = gunzipSync(b, { out: new Uint8Array(f[2]) }); await rest(); s = (await gently(unpacking(kind, key, strFromU8(raw)), rest))!; } catch { opened = Promise.resolve(null); throw new Damaged('The roads that came with the app can’t be read'); }
        await got(key, s);
      }
    },
  };
}
/** The day the map that came with the app is from, for saying so. */
export const shippedDate = async (): Promise<number | null> => (await shippedRoads())?.at ?? null;
