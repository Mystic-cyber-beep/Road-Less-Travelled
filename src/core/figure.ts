import type { MarkerId } from './vehicleMarkers';

/**
 * The little person you can be. `who` is a look and nothing more: 'a' has long hair in a ponytail, 'b' short hair.
 * Nobody is asked, and nothing stored or sent says, whether they are a man or a woman. No figure chosen (everyone
 * from before there was a choice): the older single figure, exactly as it was.
 */
export const WHO = ['a', 'b'] as const;
export type Who = (typeof WHO)[number];
/** `skin` and `hair` are places in the lists below; null: the ones that figure comes with. */
export interface Figure { who: Who; skin: number | null; hair: number | null }
export interface Tone { color: string; name: string }
export const SKIN: readonly Tone[] = [{ color: '#F3CDAB', name: 'light' }, { color: '#E2AC82', name: 'warm' }, { color: '#C18759', name: 'golden brown' }, { color: '#8E5B3B', name: 'brown' }, { color: '#5B3827', name: 'deep brown' }];
export const HAIR: readonly Tone[] = [{ color: '#E5C27C', name: 'fair' }, { color: '#B4562C', name: 'red' }, { color: '#774A2D', name: 'brown' }, { color: '#2B1F1B', name: 'black' }, { color: '#CFCBC4', name: 'grey' }];
/** What a screen reader says: how each one looks. */
export const WHO_LABEL: Record<Who, string> = { a: 'Long hair in a ponytail, yellow top', b: 'Short hair, green top' };
const OWN: Record<Who, { skin: number; hair: number }> = { a: { skin: 1, hair: 2 }, b: { skin: 1, hair: 3 } };
export const tonesOf = (f: Figure): { skin: number; hair: number } => ({ skin: f.skin ?? OWN[f.who].skin, hair: f.hair ?? OWN[f.who].hair });

const at = (x: unknown, list: readonly Tone[]): number | null => (Number.isInteger(x) && (x as number) >= 0 && (x as number) < list.length ? (x as number) : null);
/** A saved figure, or null when there is none or this version doesn't know it. */
export function readFigure(x: any): Figure | null {
  return x && WHO.includes(x.who) ? { who: x.who, skin: at(x.skin, SKIN), hair: at(x.hair, HAIR) } : null;
}

/**
 * One word for a person with everything about them, for the map and for people you share with: "pa012" is
 * figure a, the first thing to carry, skin 1, hair 2. (The live server takes 12 small letters and digits.)
 */
export type PersonId = `p${Who}${number}`;
export const CARRY = ['walk', 'walkhat', 'walkumbrella', 'walkdog'] as const satisfies readonly MarkerId[];
export type Carry = (typeof CARRY)[number];
export function personId(f: Figure, carry: Carry): PersonId {
  const t = tonesOf(f);
  return `p${f.who}${CARRY.indexOf(carry)}${t.skin}${t.hair}` as PersonId;
}
export interface Person { who: Who; carry: Carry; skin: number; hair: number }
export function readPerson(x: unknown): Person | null {
  const m = typeof x === 'string' ? /^p([ab])(\d)(\d)(\d)$/.exec(x) : null;
  if (!m || +m[2] >= CARRY.length || +m[3] >= SKIN.length || +m[4] >= HAIR.length) return null;
  return { who: m[1] as Who, carry: CARRY[+m[2]], skin: +m[3], hair: +m[4] };
}
export const isPerson = (x: unknown): x is PersonId => readPerson(x) !== null;

// ───────────────────────── colouring the pictures (made by tools/markers/pack.py)
/** The tones the pictures are drawn in. */
const DRAWN = { skin: '#c98f68', hair: '#8a6444' };
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const rgb = (h: string) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
let table: Uint32Array | null = null;
function crc(b: Uint8Array, from: number, to: number): number {
  if (!table) table = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff;
  for (let i = from; i < to; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export interface Piece { name: string; png: Uint8Array; /** how many of the picture's colours are skin, then hair */ skin: number; hair: number }
/** The pictures in one file: a plain zip with nothing squeezed. */
export function unpack(zip: Uint8Array): Piece[] {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength), out: Piece[] = [];
  for (let i = 0; i + 30 < zip.length && v.getUint32(i, true) === 0x04034b50;) {
    const size = v.getUint32(i + 18, true), n = v.getUint16(i + 26, true), from = i + 30 + n + v.getUint16(i + 28, true);
    const name = String.fromCharCode(...zip.subarray(i + 30, i + 30 + n)), m = /^(.+)\.s(\d+)h(\d+)\.png$/.exec(name);
    if (v.getUint16(i + 8, true) !== 0 || !m) throw new Error('figure_file');
    out.push({ name: m[1], png: zip.slice(from, from + size), skin: +m[2], hair: +m[3] });
    i = from + size;
  }
  return out;
}
/** The same picture with this skin and hair: only its list of colours changes, so shading and edges stay. */
export function paint(p: Piece, skin: number, hair: number): Uint8Array {
  const b = p.png.slice(), v = new DataView(b.buffer);
  let i = 8;
  while (i < b.length && String.fromCharCode(...b.subarray(i + 4, i + 8)) !== 'PLTE') i += 12 + v.getUint32(i);
  if (i >= b.length) throw new Error('figure_picture');
  const n = v.getUint32(i), put = (from: number, count: number, to: string, drawn: string) => {
    const k = rgb(to), d = rgb(drawn);
    for (let c = from; c < from + count; c++) for (let j = 0; j < 3; j++) { const q = i + 8 + c * 3 + j; b[q] = Math.round(255 * Math.min(1, gam(lin(b[q] / 255) * (k[j] / d[j])))); }
  };
  put(0, p.skin, SKIN[skin].color, DRAWN.skin);
  put(p.skin, p.hair, HAIR[hair].color, DRAWN.hair);
  v.setUint32(i + 8 + n, crc(b, i + 4, i + 8 + n));
  return b;
}
