import { Zlib } from 'fflate';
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

/** A road from the local road cache, drawn faintly underneath (not yet explored). */
export interface MiniMapBaseRoad {
  pts: LonLat[];
  /** motorway … tertiary: drawn a little wider */
  major: boolean;
}

export interface MiniMapInput {
  width: number;
  height: number;
  center: LonLat;
  /** half the width or height of the area shown (whichever is smaller), in metres */
  radiusM: number;
  roads: MiniMapRoad[];
  /** nearby roads not explored yet, for context */
  base?: MiniMapBaseRoad[];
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

/** Light and dark map palettes: warm parchment by day, deep forest at night. */
const PALETTE = {
  light: {
    top: [244, 238, 224] as RGB, bottom: [234, 226, 206] as RGB, contour: [221, 211, 186] as RGB,
    minor: [190, 205, 180] as RGB, major: [166, 188, 158] as RGB, edge: [212, 200, 172] as RGB,
    here: [47, 107, 79] as RGB, halo: [255, 252, 244] as RGB,
  },
  dark: {
    top: [27, 41, 34] as RGB, bottom: [17, 27, 22] as RGB, contour: [38, 56, 47] as RGB,
    minor: [74, 100, 86] as RGB, major: [106, 134, 117] as RGB, edge: [8, 14, 11] as RGB,
    here: [140, 206, 164] as RGB, halo: [14, 22, 18] as RGB,
  },
};

const BACKGROUNDS = new Map<string, Uint8ClampedArray>();

/** Draw the whole map at once (tests, and anywhere blocking briefly is fine). */
export function renderMiniMap(input: MiniMapInput): Uint8Array {
  const it = renderSteps(input);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/**
 * Draw the map a slice at a time, handing control back about every `sliceMs`, so the app stays
 * responsive to taps while widget maps are drawn (a phone's JavaScript is far slower than a
 * computer's: drawing four maps in one go froze the app for many seconds).
 */
export async function renderMiniMapAsync(input: MiniMapInput, sliceMs = 12, breathe: Breath = pause): Promise<Uint8Array> {
  const it = renderSteps(input);
  let t0 = Date.now();
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
    if (Date.now() - t0 >= sliceMs) {
      await breathe();
      t0 = Date.now();
    }
  }
}

/** Hands control back between two slices. It may throw, to give the drawing up. */
export type Breath = () => Promise<unknown>;
const pause: Breath = () => new Promise((res) => setTimeout(res, 0));

function* renderSteps(input: MiniMapInput): Generator<void, Uint8Array, void> {
  const { width: W, height: H, dark } = input;
  const k = input.scale ?? 2;
  const pal = dark ? PALETTE.dark : PALETTE.light;
  const cv = new Canvas(W, H);

  // ── background: soft gradient, faint contour lines, and a gentle vignette towards the edges
  // (the same for every map of this size, so it is drawn once and reused)
  const bgKey = `${W}x${H}:${dark ? 1 : 0}:${k}`;
  const cached = BACKGROUNDS.get(bgKey);
  if (cached) cv.px.set(cached);
  else {
    for (let y = 0; y < H; y++) {
      const g = mix(pal.top, pal.bottom, y / H);
      const vy = (y / H - 0.5) * 2;
      for (let x = 0; x < W; x++) {
        const u = x / (90 * k);
        const v = y / (90 * k);
        const f = Math.sin(u * 1.7 + Math.sin(v * 1.3) * 1.6) + Math.cos(v * 1.9 - Math.sin(u * 0.9) * 1.4) + 0.5 * Math.sin((u + v) * 2.3);
        const band = Math.abs(((f * 3) % 1 + 1) % 1 - 0.5); // distance to the nearest contour level
        const line = Math.max(0, 1 - Math.abs(band - 0.5) * 18 * (1 / Math.max(0.6, k / 2)));
        const vx = (x / W - 0.5) * 2;
        const vig = Math.max(0, Math.sqrt(vx * vx * 0.6 + vy * vy * 0.6) - 0.45) * 0.55;
        cv.set(x, y, mix(mix(g, pal.contour, line * 0.5), pal.edge, Math.min(0.45, vig)));
      }
      yield;
    }
    BACKGROUNDS.set(bgKey, cv.px.slice());
  }

  // ── projection: metres east/north of the centre → pixels
  const [clon, clat] = input.center;
  const mPerDegLat = 111_320;
  const mPerDegLon = 111_320 * Math.cos((clat * Math.PI) / 180);
  const mPerPx = (input.radiusM * 2) / Math.min(W, H);
  const P = (p: LonLat): [number, number] => [
    W / 2 + ((p[0] - clon) * mPerDegLon) / mPerPx,
    H / 2 - ((p[1] - clat) * mPerDegLat) / mPerPx,
  ];
  const visible = (a: [number, number], b: [number, number]) =>
    !(Math.max(a[0], b[0]) < -8 || Math.min(a[0], b[0]) > W + 8 || Math.max(a[1], b[1]) < -8 || Math.min(a[1], b[1]) > H + 8);

  // ── unexplored roads nearby: thin and quiet, so your roads stand out
  // (thinner when zoomed out, where a town's streets would otherwise become a solid block)
  const zoomOut = Math.min(1, Math.max(0.55, 4 / mPerPx));
  for (const major of [false, true]) {
    const w = (major ? 1.5 : 0.9) * k * zoomOut;
    const c = major ? pal.major : pal.minor;
    for (const r of input.base ?? []) {
      if (r.major !== major) continue;
      let prev = P(r.pts[0]);
      for (let i = 1; i < r.pts.length; i++) {
        const cur = P(r.pts[i]);
        // a bend smaller than a dot can't be seen, and a dense town has hundreds of thousands of them
        if (i < r.pts.length - 1 && Math.abs(cur[0] - prev[0]) + Math.abs(cur[1] - prev[1]) < 2) continue;
        if (visible(prev, cur)) cv.line(prev[0], prev[1], cur[0], cur[1], w, c);
        prev = cur;
      }
      yield;
    }
  }

  // family first (thinner, softer), then yours on top; outlines before fills so joints are clean
  const bg = mix(pal.top, pal.bottom, 0.5);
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
      if (!layer.mine) cv.line(a[0], a[1], b[0], b[1], 1.7 * k, mix(c, bg, 0.25));
      else if (layer.casing) cv.line(a[0], a[1], b[0], b[1], 4.2 * k, dark ? mix(c, [0, 0, 0], 0.65) : pal.halo);
      else cv.line(a[0], a[1], b[0], b[1], 2.6 * k, c);
      yield;
    }
  }

  // the drive in progress: a bold line in the app's green
  if (input.track && input.track.length > 1) {
    const c = hexToRgb(input.trackColor ?? (dark ? '#8CCEA4' : '#2F6B4F'));
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < input.track.length; i++) {
        const a = P(input.track[i - 1]);
        const b = P(input.track[i]);
        if (!visible(a, b)) continue;
        if (pass === 0) cv.line(a[0], a[1], b[0], b[1], 5.2 * k, pal.halo, 1);
        else cv.line(a[0], a[1], b[0], b[1], 3.2 * k, c, 1);
        yield;
      }
    }
  }

  // you are here
  if (input.here) {
    const [x, y] = P(input.here);
    cv.disc(x, y, 12 * k, pal.here, 0.16);
    cv.disc(x, y, 5.6 * k, pal.halo, 1);
    cv.disc(x, y, 3.8 * k, pal.here, 1);
  }
  return yield* pngSteps(W, H, cv.px);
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

/** Packing a picture took over half a second in one go on a computer, several on a phone: a band of rows at a time. */
const BAND = 24;
function* pngSteps(w: number, h: number, rgba: Uint8ClampedArray): Generator<void, Uint8Array> {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const row = w * 4, packed: Uint8Array[] = [];
  const zip = new Zlib({ level: 6 }, (part) => { if (part.length) packed.push(part); });
  for (let y = 0; y < h; y += BAND) {
    const n = Math.min(BAND, h - y), raw = new Uint8Array((row + 1) * n); // each row starts with 0: no filter
    for (let i = 0; i < n; i++) raw.set(rgba.subarray((y + i) * row, (y + i + 1) * row), i * (row + 1) + 1);
    zip.push(raw, y + n >= h);
    yield;
  }
  // a picture may hold its data in as many parts as it likes
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr)];
  for (const part of packed) { parts.push(chunk('IDAT', part)); yield; }
  parts.push(chunk('IEND', new Uint8Array(0)));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** The same, a piece at a time. */
export async function toBase64Async(bytes: Uint8Array, breathe: Breath = pause): Promise<string> {
  const PIECE = 12_288; // a multiple of three, so the pieces join up
  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += PIECE) { out.push(toBase64(bytes.subarray(i, i + PIECE))); await breathe(); }
  return out.join('');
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
