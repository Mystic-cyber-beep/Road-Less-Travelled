import type { PostRegion } from './postRegions';
import { LonLat } from './geo';

/** The few words a post shows in the Feed, and the shape of its road on a photo. No screens in here, so it can all be tested. */

/** The story without the "Test post:" label it is stored with: the line under the photo says the person is made up. */
export const storyOf = (caption: string) => {
  const s = caption.replace(/^Test post(?: \([^)]*\))?:\s*/i, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
/** "Maya (test)" → "Maya": the line under the photo says she is made up. Phones that tried the first test Feed still call them Explorer A and B. */
export const personOf = (name: string) => { const n = name.replace(/\s*\(test\)$/i, ''); return n === 'Explorer A' ? 'Maya' : n === 'Explorer B' ? 'Tom' : n; };
/** The first sentence: one line on the photo, the rest when it is tapped. */
export const firstLine = (caption: string) => { const s = storyOf(caption), m = /^.{14,}?[.!?](?=\s|$)/.exec(s); return m ? m[0] : s; };
/** "First Falls, Morialta Conservation Park" → the big words, and the rest for the smaller line. */
export function splitName(name: string): [string, string] { const i = name.indexOf(', '); return i < 0 ? [name, ''] : [name.slice(0, i), name.slice(i + 2)]; }

/** Where it is, without saying the place's own name twice: "Fleurieu Peninsula, South Australia". */
export function whereOf(place: string, r: PostRegion | null | undefined): string {
  if (!r) return '';
  const parts = [r.destination ?? r.locality, r.admin?.name ?? r.countryName, ...(r.admin && r.country !== 'AU' ? [r.countryName] : [])];
  return parts.filter((x, i): x is string => !!x && x !== place && parts.indexOf(x) === i).join(', ');
}

/** Big type that still fits: a short name is huge, a long one steps down, and no word is ever wider than the screen. */
export function nameSize(name: string, width: number): number {
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length));
  const base = name.length <= 16 ? 66 : name.length <= 26 ? 54 : 42;
  return Math.round(Math.min(base * Math.min(1, width / 370), width / (longest * 0.6))); // a bold letter is about 0.6 as wide as the type is tall
}

export interface FittedLine { points: { x: number; y: number }[]; /** how far along each point is, 0 to 1, always growing */ at: number[]; length: number; d: string }

/** A road's real shape, north up, as big as fits in a box. Null when there is no line to draw. */
export function fitLine(line: LonLat[], w: number, h: number, pad = 18): FittedLine | null {
  if (line.length < 2) return null;
  const k = Math.cos((line[0][1] * Math.PI) / 180);
  const xs = line.map((p) => p[0] * k), ys = line.map((p) => -p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), dx = Math.max(...xs) - x0, dy = Math.max(...ys) - y0;
  if (!(dx > 0 || dy > 0)) return null;
  const s = Math.min((w - pad * 2) / Math.max(dx, 1e-9), (h - pad * 2) / Math.max(dy, 1e-9));
  const ox = (w - dx * s) / 2, oy = (h - dy * s) / 2;
  const points: { x: number; y: number }[] = [], run: number[] = [];
  let length = 0;
  xs.forEach((x, i) => {
    const p = { x: Math.round((ox + (x - x0) * s) * 10) / 10, y: Math.round((oy + (ys[i] - y0) * s) * 10) / 10 };
    const last = points[points.length - 1];
    const step = last ? Math.hypot(p.x - last.x, p.y - last.y) : 0;
    if (last && step < 0.8) return; // closer than a pixel: nothing to see, and an animation needs each point further on
    length += step; points.push(p); run.push(length);
  });
  if (points.length < 2) return null;
  return { points, length, at: run.map((r) => r / length), d: points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('') };
}

/** Where to point a map so a road fits in a box on the screen, and where one place on it then is, in points. */
export function mapView(line: LonLat[], pin: LonLat, w: number, h: number, pad: { top: number; bottom: number; side: number }): { center: LonLat; zoom: number; x: number; y: number } {
  const X = (lon: number) => (lon + 180) / 360, Y = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
  const all = [...line, pin], xs = all.map((p) => X(p[0])), ys = all.map((p) => Y(p[1]));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const boxW = Math.max(60, w - pad.side * 2), boxH = Math.max(60, h - pad.top - pad.bottom);
  // a single point has no size: close enough to see its streets, no closer
  const zoom = Math.min(14.2, Math.log2(Math.min(boxW / Math.max(x1 - x0, 1e-9), boxH / Math.max(y1 - y0, 1e-9)) / 512));
  const s = 512 * 2 ** zoom, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 - (pad.top - pad.bottom) / 2 / s;
  return { center: [cx * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) * 180) / Math.PI], zoom, x: w / 2 + (X(pin[0]) - cx) * s, y: h / 2 + (Y(pin[1]) - cy) * s };
}
