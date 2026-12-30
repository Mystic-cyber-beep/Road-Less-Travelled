/**
 * Your picture in the app: a photo of your own, one of the app's emblems, your initials or an emoji.
 * The choice and the photo stay on this phone. (The emoji alone is also what family see, as before.)
 */
export const EMBLEMS = ['peaks', 'road', 'wave', 'gum', 'camp', 'lighthouse', 'compass', 'fern'] as const;
export type EmblemId = (typeof EMBLEMS)[number];
export const EMBLEM_LABEL: Record<EmblemId, string> = {
  peaks: 'Mountain sunrise', road: 'Winding road', wave: 'Ocean wave', gum: 'Gum tree', camp: 'Camp under the stars', lighthouse: 'Lighthouse', compass: 'Compass', fern: 'Fern',
};
export type PictureUse = 'photo' | 'emblem' | 'initials' | 'emoji';
/** `photo` is a file name in the app's own photo folder (never a full address: an iPhone moves the folder on updates) */
export interface Picture { use: PictureUse; emblem?: EmblemId; photo?: string }

/** A saved choice, or null (the emoji, as before) when there is none or it can't be used. */
export function readPicture(x: any): Picture | null {
  if (!x || typeof x !== 'object') return null;
  const photo = typeof x.photo === 'string' && /^me-[\w-]+\.jpg$/.test(x.photo) ? x.photo : undefined;
  const emblem = EMBLEMS.includes(x.emblem) ? (x.emblem as EmblemId) : undefined;
  const use: PictureUse = x.use === 'photo' && photo ? 'photo' : x.use === 'emblem' && emblem ? 'emblem' : x.use === 'initials' ? 'initials' : 'emoji';
  return { use, ...(emblem ? { emblem } : {}), ...(photo ? { photo } : {})};
}

/** "Alex Rivers" → AR, "sam" → S, nothing → ''. */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? '').replace(/\(.*?\)/g, ' ').trim().split(/\s+/).map((w) => w.match(/[\p{L}\p{N}]\p{M}*/u)?.[0] ?? '').filter(Boolean);
  return (words.length > 1 ? words[0] + words[words.length - 1] : words[0] ?? '').toLocaleUpperCase();
}

/** Dark or white writing, whichever reads better on this colour. */
export function inkOn(hex: string): '#1B2620' | '#FFFFFF' {
  const m = /^#?([0-9a-f]{6})/i.exec(hex);
  if (!m) return '#FFFFFF';
  const lin = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / (0.0186 + 0.05) ? '#FFFFFF' : '#1B2620';
}

// ───────────────────────── choosing the part of a photo to keep
export interface Size { width: number; height: number }
/** How the photo sits under a square frame: zoom (1 = just fills it) and how far its middle is moved, in frame widths. */
export interface Framing { zoom: number; x: number; y: number }
export const ZOOM_MAX = 5;
export const CENTRED: Framing = { zoom: 1, x: 0, y: 0 };

/** The photo's size in frame widths. */
export const drawn = (img: Size, zoom: number): Size => { const k = zoom / Math.min(img.width, img.height); return { width: img.width * k, height: img.height * k }; };
/** The nearest framing with no empty edge showing. */
export function settle(img: Size, f: Framing): Framing {
  const zoom = Math.min(ZOOM_MAX, Math.max(1, f.zoom)), d = drawn(img, zoom);
  const mx = Math.max(0, (d.width - 1) / 2), my = Math.max(0, (d.height - 1) / 2);
  return { zoom, x: Math.min(mx, Math.max(-mx, f.x)), y: Math.min(my, Math.max(-my, f.y)) };
}
/** Closer or further, keeping the middle of the frame where it is. */
export const zoomed = (img: Size, f: Framing, by: number): Framing => {
  const zoom = Math.min(ZOOM_MAX, Math.max(1, f.zoom * by)), k = zoom / f.zoom;
  return settle(img, { zoom, x: f.x * k, y: f.y * k });
};
/** The square of the photo inside the frame, in its own pixels. */
export function cropOf(img: Size, framing: Framing): { originX: number; originY: number; width: number; height: number } {
  const f = settle(img, framing), short = Math.min(img.width, img.height), px = short / f.zoom;
  const side = Math.max(1, Math.min(short, Math.round(px)));
  const at = (len: number, move: number) => Math.min(len - side, Math.max(0, Math.round(len / 2 - move * px - side / 2)));
  return { originX: at(img.width, f.x), originY: at(img.height, f.y), width: side, height: side };
}
