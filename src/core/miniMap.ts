import { zlibSync } from 'fflate';
import { haversine, LonLat } from './geo';

/**
 * Draws the home-screen widget's little map as a PNG, in plain JavaScript (works in the
 * background on Android and iPhone, no native drawing code): a parchment or forest-night
 * background with faint contour lines, family roads, your roads, and where you are.
 */
export interface MiniMapRoad {
  a: LonLat;
  b: LonLat;
  color: string;
  mine: boolean;
}

export interface MiniMapInput {
  width: number;
  height: number;
  center: LonLat;
  /** half the width of the area shown, in metres (the map zooms in on smaller areas) */
  radiusM: number;
  roads: MiniMapRoad[];
  /** the drive being recorded now */
  track?: LonLat[];
  trackColor?: string;
  here?: LonLat | null;
  dark: boolean;
  /** device pixels per widget point (line widths scale with it) */
  scale?: number;
}

type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

class Canvas {
  px: Uint8ClampedArray;
  constructor(readonly w: number, readonly h: number) {
    this.px = new Uint8ClampedArray(w * h * 4);
  }
  set(x: number, y: number, c: RGB, a = 1) {
    const i = (y * this.w + x) * 4;
    this.px[i] = c[0];
    this.px[i + 1] = c[1];
    this.px[i + 2] = c[2];
    this.px[i + 3] = a * 255;
  }
  blend(x: number, y: number, c: RGB, a: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    const i = (y * this.w + x) * 4;
    const p = this.px;
    p[i] = p[i] + (c[0] - p[i]) * a;
    p[i + 1] = p[i + 1] + (c[1] - p[i + 1]) * a;
    p[i + 2] = p[i + 2] + (c[2] - p[i + 2]) * a;
  }
  /** anti-aliased thick line with round ends */
  line(x1: number, y1: number, x2: number, y2: number, width: number, c: RGB, alpha = 1) {
    const r = width / 2;
    const minX = Math.max(0, Math.floor(Math.min(x1, x2) - r - 1));
    const maxX = Math.min(this.w - 1, Math.ceil(Math.max(x1, x2) + r + 1));
    const minY = Math.max(0, Math.floor(Math.min(y1, y2) - r - 1));
    const maxY = Math.min(this.h - 1, Math.ceil(Math.max(y1, y2) + r + 1));
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1e-9;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5 - x1;
        const py = y + 0.5 - y1;
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / len2));
        const ex = px - t * dx;
        const ey = py - t * dy;
        const d = Math.sqrt(ex * ex + ey * ey);
        const cov = Math.max(0, Math.min(1, r + 0.5 - d));
        if (cov > 0) this.blend(x, y, c, cov * alpha);
      }
    }
  }
  disc(cx: number, cy: number, radius: number, c: RGB, alpha = 1) {
    this.line(cx, cy, cx + 0.01, cy, radius * 2, c, alpha);
  }
}

export function renderMiniMap(input: MiniMapInput): Uint8Array {
  const { width: W, height: H, dark } = input;
  const k = input.scale ?? 2;
  const cv = new Canvas(W, H);

  // ── background: soft gradient with faint contour lines
  const top: RGB = dark ? [24, 36, 30] : [246, 241, 228];
  const bottom: RGB = dark ? [15, 24, 20] : [233, 228, 210];
  const contour: RGB = dark ? [52, 74, 62] : [212, 203, 178];
  for (let y = 0; y < H; y++) {
    const g = mix(top, bottom, y / H);
    for (let x = 0; x < W; x++) {
      const u = x / (90 * k);
      const v = y / (90 * k);
      const f = Math.sin(u * 1.7 + Math.sin(v * 1.3) * 1.6) + Math.cos(v * 1.9 - Math.sin(u * 0.9) * 1.4) + 0.5 * Math.sin((u + v) * 2.3);
      const band = Math.abs(((f * 3) % 1 + 1) % 1 - 0.5); // distance to the nearest contour level
      const line = Math.max(0, 1 - Math.abs(band - 0.5) * 18 * (1 / Math.max(0.6, k / 2)));
      cv.set(x, y, mix(g, contour, line * 0.55));
    }
  }

  // ── projection: metres east/north of the centre → pixels
  const [clon, clat] = input.center;
  const mPerDegLat = 111_320;
  const mPerDegLon = 111_320 * Math.cos((clat * Math.PI) / 180);
  const mPerPx = (input.radiusM * 2) / W;
  const P = (p: LonLat): [number, number] => [
    W / 2 + ((p[0] - clon) * mPerDegLon) / mPerPx,
    H / 2 - ((p[1] - clat) * mPerDegLat) / mPerPx,
  ];
  const visible = (a: [number, number], b: [number, number]) =>
    !(Math.max(a[0], b[0]) < -8 || Math.min(a[0], b[0]) > W + 8 || Math.max(a[1], b[1]) < -8 || Math.min(a[1], b[1]) > H + 8);

  // family first (thinner, softer), then yours on top; outlines before fills so joints are clean
  const bg: RGB = dark ? [20, 30, 25] : [240, 235, 220];
  const layers: { mine: boolean; casing: boolean }[] = [
    { mine: false, casing: false },
    { mine: true, casing: true },
    { mine: true, casing: false },
  ];
  for (const layer of layers) {
    for (const r of input.roads) {
      if (r.mine !== layer.mine) continue;
      const a = P(r.a);
      const b = P(r.b);
      if (!visible(a, b)) continue;
      const c = hexToRgb(r.color);
      if (!layer.mine) cv.line(a[0], a[1], b[0], b[1], 1.6 * k, mix(c, bg, 0.3));
      else if (layer.casing) cv.line(a[0], a[1], b[0], b[1], 3.6 * k, dark ? mix(c, [0, 0, 0], 0.6) : mix(c, [255, 255, 255], 0.6));
      else cv.line(a[0], a[1], b[0], b[1], 2.2 * k, c);
    }
  }

  // the drive in progress: a bold line in the app's green
  if (input.track && input.track.length > 1) {
    const c = hexToRgb(input.trackColor ?? '#2F6B4F');
    for (let i = 1; i < input.track.length; i++) {
      const a = P(input.track[i - 1]);
      const b = P(input.track[i]);
      if (visible(a, b)) cv.line(a[0], a[1], b[0], b[1], 3 * k, c, 1);
    }
  }

  // you are here
  if (input.here) {
    const [x, y] = P(input.here);
    const green: RGB = dark ? [124, 196, 150] : [47, 107, 79];
    cv.disc(x, y, 10 * k, green, 0.2);
    cv.disc(x, y, 5.2 * k, dark ? [14, 22, 18] : [255, 255, 255], 1);
    cv.disc(x, y, 3.6 * k, green, 1);
  }
  return encodePng(W, H, cv.px);
}

/** Pick the area to show: centred on `center`, zoomed to fit the nearby roads (within limits). */
export function fitRadius(center: LonLat, roads: { a: LonLat }[], minM = 1500, maxM = 12_000): number {
  const d = roads.map((r) => haversine(center, r.a)).sort((x, y) => x - y);
  if (!d.length) return minM * 2;
  // show most of the nearby roads, ignoring far outliers
  const near = d[Math.floor((d.length - 1) * 0.85)];
  return Math.max(minM, Math.min(maxM, near * 1.15));
}

// ─────────────────────────────── PNG encoding
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export function encodePng(w: number, h: number, rgba: Uint8ClampedArray): Uint8Array {
  const raw = new Uint8Array((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // no filter
    raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlibSync(raw, { level: 6 })),
    chunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toBase64(bytes: Uint8Array): string {
  let s = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  if (i < bytes.length) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + '=';
  }
  return s;
}
