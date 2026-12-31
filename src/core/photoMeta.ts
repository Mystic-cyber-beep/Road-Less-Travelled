/**
 * What a picture file says about itself besides the picture: where it was taken, when, with what camera. This takes all
 * of that out without touching the picture, and is also how the app checks a file before it may leave the phone.
 * Pure: bytes in, bytes out. JPEG and PNG only; for any other kind the answer is null, which means "can't tell", never "fine".
 */
const ascii = (b: Uint8Array, at: number, s: string) => { for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false; return true; };
function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
/** Which way up it is, the one detail kept: without it a photo could lie on its side. 1 is the ordinary way. */
function wayUp(seg: Uint8Array): number {
  const t = 10, le = seg[t] === 0x49, n16 = (i: number) => (le ? seg[i] | (seg[i + 1] << 8) : (seg[i] << 8) | seg[i + 1]), n32 = (i: number) => (le ? n16(i) + n16(i + 2) * 65536 : n16(i) * 65536 + n16(i + 2));
  if (seg.length < t + 14) return 1;
  const ifd = t + n32(t + 4), many = ifd + 2 <= seg.length ? n16(ifd) : 0;
  for (let i = 0; i < many && ifd + 2 + (i + 1) * 12 <= seg.length; i++) { const e = ifd + 2 + i * 12; if (n16(e) === 0x0112) { const v = n16(e + 8); return v >= 2 && v <= 8 ? v : 1; } }
  return 1;
}
/** A details block holding nothing but which way up. */
const onlyWayUp = (v: number) => new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, v, 0, 0, 0, 0, 0, 0]);

/** Of the extras only these are needed to show it: the plain header, the colours, and how the colours were packed. */
const needed = (b: Uint8Array, i: number, m: number, long: number) => ((m < 0xe0 || m > 0xef) && m !== 0xfe)
  || (m === 0xe0 && ascii(b, i + 4, 'JFIF\0') && long <= 18) || (m === 0xe2 && ascii(b, i + 4, 'ICC_PROFILE')) || (m === 0xee && ascii(b, i + 4, 'Adobe') && long <= 16);
/**
 * From a JPEG's beginning (up to the picture itself) and its last two bytes: no details in front, and it stops where a
 * picture stops. Quick, for the thousands of photos the app redrew itself; what is sent is always gone through whole.
 */
export function startsPlain(b: Uint8Array): boolean {
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return false;
  for (let i = 2; i + 4 < b.length;) {
    const m = b[i + 1], long = 2 + ((b[i + 2] << 8) | b[i + 3]);
    if (b[i] !== 0xff || m < 0xc0 || !needed(b, i, m, long)) return false;
    if (m === 0xda) return true;
    i += long;
  }
  return false;
}
function jpeg(b: Uint8Array): Uint8Array | null {
  const keep: Uint8Array[] = [];
  let i = 2, up = 1, turned = false, drawn = false;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd9) { // the end of the picture: anything after it (a short video, a second picture with its own details) goes
      if (!drawn) return null;
      return join([new Uint8Array([0xff, 0xd8]), ...(turned && up > 1 ? [onlyWayUp(up)] : []), ...keep, new Uint8Array([0xff, 0xd9])]);
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (i + 4 > b.length) return null;
    const end = i + 2 + ((b[i + 2] << 8) | b[i + 3]);
    if (end > b.length || end < i + 4) return null;
    const seg = b.subarray(i, end);
    if (m === 0xe1 && ascii(b, i + 4, 'Exif') && !turned) { up = wayUp(seg); turned = true; }
    if (needed(b, i, m, seg.length)) keep.push(seg);
    i = end;
    if (m === 0xda) { // the picture itself, up to the next marker
      const from = i;
      while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && b[i + 1] !== 0xff && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++;
      if (i + 1 >= b.length) return null; // cut short
      keep.push(b.subarray(from, i)); drawn = true;
    }
  }
  return null;
}
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], CHUNKS = ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'pHYs', 'sBIT', 'bKGD'];
function png(b: Uint8Array): Uint8Array | null {
  const keep = [b.subarray(0, 8)];
  for (let i = 8; i + 12 <= b.length;) {
    const end = i + 12 + ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3], kind = String.fromCharCode(...b.subarray(i + 4, i + 8));
    if (end > b.length) return null;
    if (CHUNKS.includes(kind)) keep.push(b.subarray(i, end));
    if (kind === 'IEND') return join(keep);
    i = end;
  }
  return null;
}
/** The same picture with nothing said about it. Null when it isn't a kind this can be sure of. */
export function withoutDetails(b: Uint8Array): Uint8Array | null {
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) return jpeg(b);
  return PNG.every((x, i) => b[i] === x) ? png(b) : null;
}
/** Certain to say nothing about where it was taken: taking the details out changes nothing. */
export function saysNothing(b: Uint8Array): boolean {
  const c = withoutDetails(b);
  return !!c && c.length === b.length && c.every((x, i) => x === b[i]);
}
