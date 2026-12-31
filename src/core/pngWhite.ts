import { unzlibSync, zlibSync } from 'fflate';
import { crc32 } from './zipStore';

const HEAD = [137, 80, 78, 71, 13, 10, 26, 10], PARTS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };
/**
 * A PNG as the phone's own picture tool writes one, put on white: a see-through logo saved straight to a JPEG comes
 * out black. A new PNG with nothing see-through in it, or null when it isn't one we can read. Pure.
 */
export function onWhite(b: Uint8Array, side: number): Uint8Array | null {
  try {
    if (HEAD.some((x, i) => b[i] !== x)) return null;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), data: Uint8Array[] = [];
    let w = 0, h = 0, deep = 0, kind = 0;
    for (let at = 8; at + 12 <= b.length;) {
      const n = v.getUint32(at), name = String.fromCharCode(...b.subarray(at + 4, at + 8)), body = b.subarray(at + 8, at + 8 + n);
      if (body.length !== n) return null;
      if (name === 'IHDR') { w = v.getUint32(at + 8); h = v.getUint32(at + 12); deep = body[8]; kind = body[9]; if (body[12]) return null; }
      if (name === 'tRNS') return null; // one colour stands for clear: the phone's tool never writes that
      if (name === 'IDAT') data.push(body);
      if (name === 'IEND') break;
      at += 12 + n;
    }
    const parts = PARTS[kind], size = deep / 8, step = parts * size;
    if (!parts || (deep !== 8 && deep !== 16) || !w || !h || w > side || h > side) return null;
    const packed = new Uint8Array(data.reduce((t, x) => t + x.length, 0)); let i = 0;
    for (const x of data) { packed.set(x, i); i += x.length; }
    const row = w * step, raw = unzlibSync(packed, { out: new Uint8Array(h * (row + 1)) }), out = new Uint8Array(h * (w * 3 + 1));
    if (raw.length !== h * (row + 1)) return null;
    for (let y = 0; y < h; y++) {
      const from = y * (row + 1) + 1, up = from - row - 1, f = raw[from - 1];
      if (f > 4) return null;
      for (let x = 0; f && x < row; x++) {
        const a = x >= step ? raw[from + x - step] : 0, o = y ? raw[up + x] : 0, c = y && x >= step ? raw[up + x - step] : 0, p = a + o - c, pa = Math.abs(p - a), po = Math.abs(p - o), pc = Math.abs(p - c);
        raw[from + x] += f === 1 ? a : f === 2 ? o : f === 3 ? (a + o) >> 1 : pa <= po && pa <= pc ? a : po <= pc ? o : c;
      }
      for (let x = 0; x < w; x++) {
        const s = from + x * step, grey = parts < 3, clear = parts === 2 || parts === 4 ? raw[s + (parts - 1) * size] / 255 : 1;
        for (let k = 0; k < 3; k++) out[y * (w * 3 + 1) + 1 + x * 3 + k] = Math.round(raw[s + (grey ? 0 : k * size)] * clear + 255 * (1 - clear));
      }
    }
    const chunk = (name: string, body: Uint8Array) => { const c = new Uint8Array(body.length + 12), d = new DataView(c.buffer); d.setUint32(0, body.length); for (let k = 0; k < 4; k++) c[4 + k] = name.charCodeAt(k); c.set(body, 8); d.setUint32(8 + body.length, crc32(c.subarray(4, 8 + body.length)) >>> 0); return c; };
    const ihdr = new Uint8Array(13), d = new DataView(ihdr.buffer); d.setUint32(0, w); d.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 2;
    const all = [Uint8Array.from(HEAD), chunk('IHDR', ihdr), chunk('IDAT', zlibSync(out)), chunk('IEND', new Uint8Array(0))], png = new Uint8Array(all.reduce((t, x) => t + x.length, 0)); i = 0;
    for (const x of all) { png.set(x, i); i += x.length; }
    return png;
  } catch { return null; }
}
