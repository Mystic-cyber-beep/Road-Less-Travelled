/** A small picture that came in a file from somebody else: checked byte by byte, never trusted by its name. Pure. */
export interface Jpeg { bytes: Uint8Array; w: number; h: number; /** 1 grey, 3 colour */ parts: 1 | 3 }

export const toBase64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode(...b.subarray(i, i + 4096)); return btoa(s); };
export function fromBase64(s: string): Uint8Array | null {
  if (!s || s.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  try { const t = atob(s), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out; } catch { return null; }
}

/**
 * Only what draws the picture: where it was taken, comments, colour profiles, and anything tacked on after its end are
 * left out. Null when it isn't a whole JPEG no bigger than `side` each way.
 */
export function cleanJpeg(b: Uint8Array, side: number): Jpeg | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const keep: Uint8Array[] = [b.subarray(0, 2)];
  let at = 2, w = 0, h = 0, parts = 0, drawn = false;
  while (at + 1 < b.length) {
    if (b[at] !== 0xff) return null;
    const m = b[at + 1];
    if (m === 0xff) { at++; continue; } // padding
    if (m === 0xd9) {
      if (!drawn || !w) return null;
      keep.push(b.subarray(at, at + 2));
      const bytes = new Uint8Array(keep.reduce((t, x) => t + x.length, 0)); let i = 0;
      for (const x of keep) { bytes.set(x, i); i += x.length; }
      return { bytes, w, h, parts: parts as 1 | 3 };
    }
    if (at + 4 > b.length) return null;
    const size = b[at + 2] * 256 + b[at + 3], end = at + 2 + size;
    if (size < 2 || end > b.length) return null;
    const frame = m === 0xc0 || m === 0xc1 || m === 0xc2;
    if (frame) {
      if (w || size < 8 || b[at + 4] !== 8) return null;
      h = b[at + 5] * 256 + b[at + 6]; w = b[at + 7] * 256 + b[at + 8]; parts = b[at + 9];
      if (!w || !h || w > side || h > side || (parts !== 1 && parts !== 3) || size !== 8 + 3 * parts) return null;
    }
    // tables, the frame, scans, and the short Adobe mark that says how its colours are stored; the rest is dropped
    if (frame || m === 0xdb || m === 0xc4 || m === 0xdd || m === 0xda || (m === 0xee && size === 14)) keep.push(b.subarray(at, end));
    else if (!((m >= 0xe0 && m <= 0xef) || m === 0xfe)) return null;
    at = end;
    if (m === 0xda) {
      if (!w) return null;
      const from = at;
      while (at + 1 < b.length && !(b[at] === 0xff && b[at + 1] !== 0 && !(b[at + 1] >= 0xd0 && b[at + 1] <= 0xd7))) at++;
      if (at === from) return null;
      keep.push(b.subarray(from, at)); drawn = true;
    }
  }
  return null;
}
