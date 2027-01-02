import { BBox } from './geo';
import { SquareKind, covers, squareBox } from './roadSquares';

/**
 * Many road squares (core/roadSquares.ts) in one file, to come with the app: a plain .zip holding a list (roads.json) and
 * then every square end to end (squares.bin), neither squeezed again. So one square is read by going straight to it,
 * without unpacking or copying the rest. Made by tools/roads/pack.ts. Pure.
 */
export const PACK_FORMAT = 1;
export type PackKind = Exclude<SquareKind, 'foot'>;
export const PACK_KINDS: PackKind[] = ['full', 'mid', 'big'];
export interface PackList {
  format: number;
  /** the day its map data is from */ date: string;
  /** what is inside, for each kind: a square in here that isn't listed has no roads. Null: none of that kind */
  area: Record<PackKind, BBox | null>;
  /** whether the map it was made from had its banned turns */ turns: boolean;
  credit: string; licence: string;
  /** each square: where it starts in squares.bin, its size, and its size unpacked */
  at: Record<PackKind, Record<string, [from: number, bytes: number, raw: number]>>;
}
export const LIST = 'roads.json', SQUARES = 'squares.bin';
/** Enough of the file to find the list: its zip heading, and the one after it. */
export const HEAD = 30 + LIST.length, NEXT = 30 + SQUARES.length;

/** A zip heading at the start of these bytes: how long the thing under it is. An error if it isn't the one expected. */
export function headingOf(b: Uint8Array, name: string): number {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = name.length;
  const ok = b.length >= 30 + n && v.getUint32(0, true) === 0x04034b50 && v.getUint16(8, true) === 0 && v.getUint16(26, true) === n && v.getUint16(28, true) === 0 && String.fromCharCode(...b.subarray(30, 30 + n)) === name;
  if (!ok) throw new Error('not a road pack');
  return v.getUint32(18, true);
}
/** The list, checked: anything odd is as good as no file. `size` is squares.bin's. */
export function readList(json: any, size: number): PackList | null {
  const box = (a: any) => a === null || (a && [a.minLon, a.minLat, a.maxLon, a.maxLat].every(Number.isFinite) && a.minLon < a.maxLon && a.minLat < a.maxLat);
  if (json?.format !== PACK_FORMAT || !/^\d{4}-\d\d-\d\d$/.test(json.date ?? '') || typeof json.turns !== 'boolean' || !json.area || !json.at) return null;
  for (const k of PACK_KINDS) {
    if (!box(json.area[k]) || typeof json.at[k] !== 'object') return null;
    for (const f of Object.values<any>(json.at[k])) if (!Array.isArray(f) || f.length !== 3 || !f.every((n) => Number.isInteger(n) && n >= 0) || f[0] + f[1] > size || f[2] > 16_000_000) return null;
  }
  return json as PackList;
}
export const holds = (l: PackList, kind: PackKind, key: string): boolean => { const a = l.area[kind]; return !!a && covers(a, squareBox(kind, key)); };
