/**
 * An ordinary .zip, written and read a piece at a time, so a library of thousands of photos never has to
 * fit in memory. Photos are already compressed, so nothing is squeezed again. Written here rather than
 * with fflate because that one stops at 4 GB and has to hunt for where each stored photo ends.
 */
export interface Handle {
  readBytes(n: number): Promise<Uint8Array>;
  writeBytes(b: Uint8Array): Promise<void>;
  offset: number | null;
  close(): void;
}
export const CHUNK = 256 * 1024;
const U32 = 0xffffffff;

const TABLE = Int32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
export function crc32(b: Uint8Array, crc = 0): number {
  let c = ~crc;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

/** Little-endian numbers, each given with its width in bytes. */
function pack(...xs: [value: number, bytes: 2 | 4 | 8][]): Uint8Array {
  const out = new Uint8Array(xs.reduce((n, [, w]) => n + w, 0)), v = new DataView(out.buffer);
  let at = 0;
  for (const [x, w] of xs) {
    if (w === 2) v.setUint16(at, x, true);
    else { v.setUint32(at, x % 2 ** 32, true); if (w === 8) v.setUint32(at + 4, Math.floor(x / 2 ** 32), true); }
    at += w;
  }
  return out;
}
/** names here are always plain letters, digits, dots, dashes and slashes */
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 127);
const join = (...bs: Uint8Array[]) => { const o = new Uint8Array(bs.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of bs) { o.set(b, at); at += b.length; } return o; };
function dosTime(ms: number): [number, number] {
  const d = new Date(ms);
  return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];
}

/** `limits`: for tests, when to switch to the big form of the format (over 4 GB, or 65,535 files). */
export class ZipWriter {
  private index: Uint8Array[] = [];
  private at = 0;
  private stamp: [number, number];
  constructor(private h: Handle, now = Date.now(), private limits = { bytes: U32, files: 0xffff }) { this.stamp = dosTime(now); }
  private async put(b: Uint8Array) { await this.h.writeBytes(b); this.at += b.length; }

  /**
   * One file, from whatever pieces `body` hands over. If it breaks off, what was written is marked as
   * damaged (its check doesn't match, and it isn't listed), and the zip carries on: false.
   */
  async add(name: string, body: (put: (piece: Uint8Array) => Promise<void>) => Promise<void>): Promise<boolean> {
    const n = ascii(name), start = this.at, [time, date] = this.stamp;
    const fields = (crc: number, size: number): [number, 2 | 4 | 8][] => [[0, 2], [0, 2], [time, 2], [date, 2], [crc, 4], [size, 4], [size, 4], [n.length, 2], [0, 2]];
    const local = (crc: number, size: number) => join(pack([0x04034b50, 4], [20, 2], ...fields(crc, size)), n);
    await this.put(local(0, 0));
    let crc = 0, size = 0, ok = true, full: unknown = null;
    try {
      await body(async (b) => {
        try { await this.put(b); } catch (e) { full = e; throw e; } // the zip itself can't be written: that ends everything
        crc = crc32(b, crc); size += b.length;
      });
    } catch { ok = false; }
    if (full) throw full;
    const end = this.at;
    this.h.offset = start;
    await this.h.writeBytes(local(ok ? crc : ~crc >>> 0, size));
    this.h.offset = end;
    if (!ok) return false;
    const far = start >= this.limits.bytes;
    this.index.push(join(
      pack([0x02014b50, 4], [far ? 45 : 20, 2], [far ? 45 : 20, 2], ...fields(crc, size).slice(0, -1), [far ? 12 : 0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [far ? U32 : start, 4]),
      n, far ? pack([1, 2], [8, 2], [start, 8]) : new Uint8Array(0)));
    return true;
  }

  /** The list of contents, without which it isn't a zip. */
  async finish() {
    const start = this.at, count = this.index.length;
    for (let i = 0; i < count; i += 500) await this.put(join(...this.index.slice(i, i + 500)));
    const size = this.at - start, far = start >= this.limits.bytes || count >= this.limits.files, end = this.at;
    if (far) await this.put(join(
      pack([0x06064b50, 4], [44, 8], [45, 2], [45, 2], [0, 4], [0, 4], [count, 8], [count, 8], [size, 8], [start, 8]),
      pack([0x07064b50, 4], [0, 4], [end, 8], [1, 4])));
    await this.put(pack([0x06054b50, 4], [0, 2], [0, 2], [far ? 0xffff : count, 2], [far ? 0xffff : count, 2], [far ? U32 : size, 4], [far ? U32 : start, 4], [0, 2]));
  }
}

export interface Entry { name: string; size: number; crc: number }
/** Reads a zip made above from front to back, so it works from a file that is still being fetched, or is cut short. */
export class ZipReader {
  private at = 0;
  private left = 0;
  constructor(private h: Handle) {}
  private async take(n: number): Promise<Uint8Array | null> {
    const got: Uint8Array[] = [];
    let have = 0;
    while (have < n) {
      const b = await this.h.readBytes(n - have);
      if (!b.length) return null;
      got.push(b); have += b.length; this.at += b.length;
    }
    return got.length === 1 ? got[0] : join(...got);
  }
  /** The next file; 'end' after the last; 'cut' if the zip stops short or isn't one of ours. */
  async next(): Promise<Entry | 'end' | 'cut'> {
    if (this.left && !(await this.skip())) return 'cut';
    const h = await this.take(4);
    if (!h) return 'cut';
    const sig = new DataView(h.buffer, h.byteOffset).getUint32(0, true);
    if (sig === 0x02014b50 || sig === 0x06054b50) return 'end';
    const rest = sig === 0x04034b50 ? await this.take(26) : null;
    if (!rest) return 'cut';
    const v = new DataView(rest.buffer, rest.byteOffset);
    const flags = v.getUint16(2, true), method = v.getUint16(4, true), size = v.getUint32(14, true), extra = v.getUint16(24, true);
    if (flags & 8 || method || size !== v.getUint32(18, true)) return 'cut'; // packed again by something else
    const name = await this.take(v.getUint16(22, true));
    if (!name || (extra && !(await this.take(extra)))) return 'cut';
    this.left = size;
    return { name: String.fromCharCode(...name), size, crc: v.getUint32(10, true) };
  }
  private async skip(): Promise<boolean> {
    const to = this.at + this.left;
    try { this.h.offset = to; this.at = to; this.left = 0; return true; } catch { /* can only be read in order */ }
    while (this.left) { const b = await this.take(Math.min(CHUNK, this.left)); if (!b) return false; this.left -= b.length; }
    return true;
  }
  /** Hands over the current file's contents. False if it's cut short or damaged. */
  async read(e: Entry, put: (piece: Uint8Array) => Promise<void>): Promise<boolean> {
    let crc = 0;
    while (this.left) {
      const b = await this.take(Math.min(CHUNK, this.left));
      if (!b) { this.left = 0; return false; }
      this.left -= b.length;
      crc = crc32(b, crc);
      await put(b);
    }
    return crc === e.crc;
  }
}
