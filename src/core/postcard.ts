import { LonLat } from './geo';

/**
 * "Let's go": the postcard somebody sends to say "come with me". Everything here is pure: the words,
 * the days, the credit a photo's licence asks for, how big the lettering can be, and the little map
 * stamp. The card is drawn on one 1500-wide sheet, so what is on the screen is what is sent.
 *
 * The stamp shows the PLACE, never where the sender is, and only for a public place: a typed plan
 * ("Round the block") or somebody's own saved spot gets a drawn stamp, since it could be home.
 */
export const CARD_W = 1500;
export const PHOTO = { x: 36, y: 36, w: 1428, h: 954 } as const;
export const STAMP = { w: 250, h: 304 } as const;

// ───────────────────────── days
export interface DayChoice { key: string; label: string; date: Date | null }
const DAY = 86_400_000;
const atDay = (d: Date, add = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add);
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysAway = (d: Date, now: Date) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY);
const weekday = (d: Date, locale?: string) => d.toLocaleDateString(locale, { weekday: 'long' });

/** Today, tomorrow, the coming weekend and "someday"; any other day comes from `moreDays`. */
export function dayChoices(now: Date, locale?: string): DayChoice[] {
  const out: DayChoice[] = [{ key: dayKey(now), label: 'Today', date: atDay(now) }, { key: dayKey(atDay(now, 1)), label: 'Tomorrow', date: atDay(now, 1) }];
  for (let i = 2; i < 7; i++) { const d = atDay(now, i); if (d.getDay() === 6 || d.getDay() === 0) out.push({ key: dayKey(d), label: weekday(d, locale), date: d }); }
  return [...out, { key: 'someday', label: 'Someday', date: null }];
}
export const moreDays = (now: Date, n = 90): Date[] => Array.from({ length: n }, (_, i) => atDay(now, i));

/** "today", "tomorrow", "Saturday", and from a week away the date too, so the card can't mean two Saturdays. */
export function dayWords(d: Date | null, now: Date, locale?: string): string {
  if (!d) return 'someday soon';
  const n = daysAway(d, now);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n > 1 && n < 7) return weekday(d, locale);
  return d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
}
/** The handwritten line: "Maya, Saturday!" The names are only what was typed, and are kept nowhere. */
export function handLine(names: string, d: Date | null, now: Date, locale?: string): string {
  const who = names.replace(/\s+/g, ' ').trim().replace(/[,!.]+$/, '');
  const when = dayWords(d, now, locale);
  return `${who ? `${who}, ${when}` : when[0].toUpperCase() + when.slice(1)}!`;
}
/** "Great Ocean Road (B100), Torquay to Allansford" → "Great Ocean Road": what fits in big letters. */
export const cardName = (name: string) => (name.replace(/\s*\([^)]*\)/g, '').split(/,\s|\s[–—]\s|:\s/)[0].replace(/[?!.\s]+$/, '').trim() || name.trim()).slice(0, 48);

export type SceneId = 'road' | 'street' | 'lake' | 'park' | 'coffee';

// ───────────────────────── the postmark
/** "Sat", "12 Dec", "2026": the day in three short lines, in the phone's own order and language. */
export function markDay(day: number | Date, locale?: string, monthOnly = false): [string, string, string] {
  const d = new Date(day), f = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(locale, o);
  if (monthOnly) return ['', f({ month: 'short' }), String(d.getFullYear())];
  return [f({ weekday: 'short' }), f({ day: 'numeric', month: 'short' }), String(d.getFullYear())];
}
/** The town's letters round the top of the postmark (centre 0, 0). Null when they can't be set one by one: too long, or joined-up script. */
export function ringLetters(town: string, r: number, size: number): { ch: string; x: number; y: number; turn: number }[] | null {
  const s = town.trim();
  if (!s || /[^\u0020-\u024f\u0370-\u052f\u2019]/.test(s)) return null;
  const gap = size * 0.09, total = textWidth(s, 'big', size) + gap * (s.length - 1);
  if (total / r > Math.PI * 1.15) return null;
  let at = -total / 2;
  return [...s].map((ch) => {
    const w = textWidth(ch, 'big', size), a = (at + w / 2) / r;
    at += w + gap;
    return { ch, x: +(Math.sin(a) * r).toFixed(2), y: +(-Math.cos(a) * r).toFixed(2), turn: +((a * 180) / Math.PI).toFixed(2) };
  });
}

// ───────────────────────── lettering (widths of the two bundled fonts, hundredths of the size, from space to ~)
const W = {
  big: [26,32,47,72,61,84,73,27,39,39,57,63,27,43,26,54,67,42,61,60,66,60,63,55,64,63,26,26,63,63,63,51,85,74,71,63,73,64,58,68,74,30,57,74,57,81,73,72,64,72,71,62,62,73,70,85,73,71,63,40,54,40,63,50,40,58,59,57,59,57,38,59,61,30,30,58,31,90,61,57,59,59,44,51,40,61,59,77,62,59,57,39,32,39,63],
  hand: [24,21,24,56,45,60,56,12,33,33,36,45,20,33,20,33,45,45,45,45,45,43,47,45,45,44,20,20,45,45,45,37,64,51,52,48,59,53,47,49,57,41,31,51,43,73,62,50,47,49,54,49,46,48,49,72,52,50,52,33,33,33,45,45,35,45,44,36,40,33,30,36,47,20,21,37,18,57,46,36,38,38,36,35,33,37,33,52,34,34,31,33,33,33,45],
} as const;
export function textWidth(s: string, font: keyof typeof W, size: number): number {
  let w = 0;
  for (const ch of s.normalize('NFD')) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x300 && c < 0x370) continue; // an accent sits on its letter
    w += W[font][c - 32] ?? (c > 0x2e80 ? 105 : 72); // scripts these fonts don't have: the phone's own letters, allowed plenty
  }
  return (w * size) / 100;
}
/** The biggest size the name fits at: on one line if that is still big, else on two. */
export function fitName(text: string, width: number, max = 196): { lines: string[]; size: number } {
  const at = (lines: string[], top: number) => Math.min(top, ...lines.map((l) => (width * 100) / Math.max(1, textWidth(l, 'big', 100))));
  const one = at([text], max), words = text.split(' ');
  if (one >= 128 || words.length < 2) return { lines: [text], size: Math.floor(one) };
  let best = { lines: [text], size: one };
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')], size = at(lines, 168);
    if (size > best.size * (best.lines.length === 1 ? 1.15 : 1)) best = { lines, size };
  }
  return { ...best, size: Math.floor(best.size) };
}
export const fitHand = (text: string, width: number, max = 112) => Math.floor(Math.min(max, (width * 100) / Math.max(1, textWidth(text, 'hand', 100))));

// ───────────────────────── the photo's credit
/** The licence's own page, from its name ("CC BY-SA 3.0 AU"). Null for public domain, which asks for nothing. */
export function licencePage(credit: string): { name: string; url: string; share: boolean } | null {
  const m = /\bCC[ -]BY(-SA)?[ -](\d\.\d)(?: ([a-z]{2,3})\b(?!\w))?/i.exec(credit);
  if (!m) return null;
  const port = m[3] && /^[A-Z]{2,3}$/.test(m[3]) && m[3] !== 'VIA' ? m[3].toLowerCase() : null;
  return { name: `CC BY${m[1] ? '-SA' : ''} ${m[2]}${port ? ` ${port.toUpperCase()}` : ''}`, url: `creativecommons.org/licenses/by${m[1] ? '-sa' : ''}/${m[2]}${port ? `/${port}` : ''}`, share: !!m[1] };
}
/** Who made the map on a stamp: the map squares' makers and the map data's. */
export const MAP_CREDIT = 'Map © OpenMapTiles, OpenStreetMap';
export interface CardPhoto { credit?: string | null }
/**
 * What is printed along the bottom of the card. The licences ask for the author, the licence and where to
 * read it, and to say it was changed; a "share alike" photo passes its licence on to the card made from it.
 */
export function cardCredit(photo: CardPhoto | null, o: { map: boolean; drawing: boolean }): string {
  const out: string[] = [];
  if (photo?.credit) {
    const l = licencePage(photo.credit), c = photo.credit.replace(/\s*·\s*resized/i, '').replace(/\s*·\s*/g, ', ').replace(/[.\s]+$/, '');
    out.push(`${c} (cropped, words added).`);
    if (l) out.push(l.share ? `This card has the same licence: ${l.url}.` : `Licence: ${l.url}.`);
  } else if (o.drawing) out.push('A drawing, not a photo of the place.');
  if (o.map) out.push(MAP_CREDIT.replace(/ /g, '\u00a0'));
  return out.join(' ');
}
/** Every word of it, on as many lines as it takes: a credit is never cut short. (Measured in the bold, which is wider.) */
export function wrapWords(s: string, width: number, size: number): string[] {
  const fits = (x: string) => textWidth(x, 'big', size) <= width;
  const out: string[] = [];
  let line = '';
  for (let w of s.split(/[ \n\t]+/).filter(Boolean)) {
    while (!fits(w)) { if (line) { out.push(line); line = ''; } let n = w.length - 1; while (n > 1 && !fits(w.slice(0, n))) n--; out.push(w.slice(0, n)); w = w.slice(n); }
    if (line && !fits(`${line} ${w}`)) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  if (line) out.push(line);
  return out;
}
export const CREDIT = { size: 31, line: 39, width: PHOTO.w - 6 } as const;
export const cardHeight = (creditLines: number) => PHOTO.y + PHOTO.h + (creditLines ? 26 + creditLines * CREDIT.line + 18 : PHOTO.y);

/** The punched edge of a postage stamp: `n` holes along the top, with a flat of paper between each. */
export function stampEdge(w: number, h: number, n = 9): string {
  const f = (x: number) => +x.toFixed(2), m = Math.round((n * h) / w);
  const side = (len: number, count: number, x: number, y: number) => {
    const step = len / count, r = step * 0.3, gap = (step - r * 2) / 2, go = (d: number) => `${f(x * d)} ${f(y * d)}`;
    return ` l${go(gap)} a${f(r)} ${f(r)} 0 0 0 ${go(r * 2)} l${go(gap)}`.repeat(count);
  };
  return `M0 0${side(w, n, 1, 0)}${side(h, m, 0, 1)}${side(w, n, -1, 0)}${side(h, m, 0, -1)}Z`;
}

// ───────────────────────── the map stamp: a real map, drawn in the card's own colours
/** In map squares at zoom `z`: the window the stamp shows (x and y are fractions of a square). */
export type MapSize = { readonly w: number; readonly h: number; /** move the place this much of the height above the middle, clear of words along the bottom */ readonly lift?: number };
export interface StampView { z: number; x: number; y: number; w: number; h: number }
const mx = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
const my = (lat: number, z: number) => { const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z; };

/** A spot in the middle of its coast or hills, or the whole of a drive with room round it. */
export function stampView(points: LonLat[], size: MapSize = STAMP): StampView {
  const ratio = size.h / size.w;
  for (let z = 10; ; z--) {
    const xs = points.map((p) => mx(p[0], z)), ys = points.map((p) => my(p[1], z));
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const w = Math.max(0.5, (x1 - x0) * 1.45, ((y1 - y0) * 1.45) / ratio);
    if (w <= 1 || z <= 1) return { z, w, h: w * ratio, x: (x0 + x1 - w) / 2, y: (y0 + y1 - w * ratio) / 2 + (size.lift ?? 0) * w * ratio };
  }
}
export const stampTiles = (v: StampView): [number, number][] => {
  const out: [number, number][] = [], n = 2 ** v.z;
  for (let y = Math.max(0, Math.floor(v.y)); y <= Math.min(n - 1, Math.floor(v.y + v.h)); y++) for (let x = Math.floor(v.x); x <= Math.floor(v.x + v.w); x++) out.push([x, y]);
  return out;
};
export const onStamp = (v: StampView, p: LonLat, size: MapSize = STAMP): [number, number] => [+(((mx(p[0], v.z) - v.x) / v.w) * size.w).toFixed(1), +(((my(p[1], v.z) - v.y) / v.h) * size.h).toFixed(1)];

export interface StampMap { water: string; wood: string; roads: string; big: string }
export const EMPTY_MAP: StampMap = { water: '', wood: '', roads: '', big: '' };

/** Just enough of the vector-tile format (Mapbox Vector Tile 2) to read shapes and one word about each. */
export class Reader {
  i: number;
  constructor(readonly b: Uint8Array, start = 0, readonly end = b.length) { this.i = start; }
  int(): number { let r = 0, m = 1; for (;;) { if (this.i >= this.end) throw new Error('short tile'); const c = this.b[this.i++]; r += (c & 127) * m; if (c < 128) return r; m *= 128; } }
  /** the next field: its number and wire type */
  field(): [number, number] { const k = this.int(); return [Math.floor(k / 8), k & 7]; }
  sub(): Reader { const n = this.int(), r = new Reader(this.b, this.i, Math.min(this.end, this.i + n)); this.i += n; return r; }
  skip(type: number) { if (type === 0) this.int(); else if (type === 1) this.i += 8; else if (type === 2) { const n = this.int(); this.i += n; } else if (type === 5) this.i += 4; else throw new Error('bad tile'); }
  get more() { return this.i < this.end; }
}
/** Latin letters are all the class names use, so no text decoder is needed. */
const words = (r: Reader) => { let s = ''; while (r.more) s += String.fromCharCode(r.b[r.i++]); return s; };
export const zig = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2);

function layer(r: Reader, wanted: (name: string) => boolean, each: (name: string, cls: string, kind: number, geom: number[], extent: number) => void) {
  let name = '', extent = 4096;
  const keys: string[] = [], values: string[] = [], feats: Reader[] = [];
  while (r.more) {
    const [f, t] = r.field();
    if (f === 1) { name = words(r.sub()); if (!wanted(name)) return; } else if (f === 2) feats.push(r.sub()); else if (f === 3) keys.push(words(r.sub()));
    else if (f === 4) { const v = r.sub(); let s = ''; while (v.more) { const [vf, vt] = v.field(); if (vf === 1) s = words(v.sub()); else v.skip(vt); } values.push(s); } else if (f === 5) extent = r.int(); else r.skip(t);
  }
  const at = keys.indexOf('class');
  for (const q of feats) {
    let kind = 0, cls = '', geom: number[] = [];
    while (q.more) {
      const [f, t] = q.field();
      if (f === 2) { const g = q.sub(); while (g.more) { const k = g.int(), v = g.int(); if (k === at) cls = values[v] ?? ''; } } else if (f === 3) kind = q.int();
      else if (f === 4) { const g = q.sub(); while (g.more) geom.push(g.int()); } else q.skip(t);
    }
    each(name, cls, kind, geom, extent);
  }
}
/** One map square's water, woods and main roads as drawing paths on the stamp. */
export function drawTile(bytes: Uint8Array, tile: [number, number], v: StampView, size: MapSize = STAMP): StampMap {
  const out: Record<keyof StampMap, string[]> = { water: [], wood: [], roads: [], big: [] };
  const kx = size.w / v.w, ky = size.h / v.h;
  const r = new Reader(bytes);
  while (r.more) {
    const [f, t] = r.field();
    if (f !== 3) { r.skip(t); continue; }
    layer(r.sub(), (n) => n === 'water' || n === 'landcover' || n === 'transportation', (name, cls, kind, g, extent) => {
      const to: keyof StampMap | null = name === 'water' ? 'water' : name === 'landcover' ? (cls === 'wood' ? 'wood' : null) : kind !== 2 ? null : /^(motorway|trunk|primary)$/.test(cls) ? 'big' : /^(secondary|tertiary)$/.test(cls) ? 'roads' : null;
      if (!to || (name !== 'transportation' && kind !== 3)) return;
      const d: string[] = [];
      let x = 0, y = 0, px = NaN, py = NaN, inside = false, off = [true, true, true, true];
      for (let i = 0; i < g.length;) {
        const cmd = g[i] & 7, n = g[i] >> 3; i++;
        if (cmd === 7) { d.push('Z'); continue; }
        for (let j = 0; j < n; j++) {
          x += zig(g[i++]); y += zig(g[i++]);
          const X = Math.round((tile[0] + x / extent - v.x) * kx), Y = Math.round((tile[1] + y / extent - v.y) * ky);
          off = [off[0] && X < 0, off[1] && X > size.w, off[2] && Y < 0, off[3] && Y > size.h]; inside = true;
          if (cmd === 1) d.push(`M${X} ${Y}`); else if (X !== px || Y !== py) d.push(`L${X} ${Y}`);
          px = X; py = Y;
        }
      }
      if (inside && !off.some(Boolean)) out[to].push(d.join('')); // wholly to one side of the stamp: not drawn
    });
  }
  return { water: out.water.join(''), wood: out.wood.join(''), roads: out.roads.join(''), big: out.big.join('') };
}
export const joinMaps = (xs: StampMap[]): StampMap => xs.reduce((a, b) => ({ water: a.water + b.water, wood: a.wood + b.wood, roads: a.roads + b.roads, big: a.big + b.big }), EMPTY_MAP);

/**
 * Roughly where: the half-degree squares (some 50 km) the points are in, never the points themselves. A map of
 * this has no pin and no line, and is the same map for everywhere in that square.
 */
export function wideBox(points: LonLat[]): LonLat[] {
  const lo = (i: 0 | 1) => Math.floor(Math.min(...points.map((p) => p[i])) * 2) / 2, hi = (i: 0 | 1) => Math.floor(Math.max(...points.map((p) => p[i])) * 2) / 2 + 0.5;
  return [[lo(0), lo(1)], [hi(0), hi(1)]];
}

/** A drive as a soft line through the towns it passes: a picture of the way, not directions. */
export function softLine(pts: [number, number][]): string {
  if (pts.length < 2) return '';
  const f = (n: number) => +n.toFixed(1);
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], e = pts[Math.min(pts.length - 1, i + 2)];
    d += ` C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${c[0]} ${c[1]}`;
  }
  return d;
}

/** A picture whose photo never got drawn is far too small for its size: caught before anyone is sent it. */
export const looksBlank = (base64: string, hasPhoto: boolean) => base64.length < (hasPhoto ? 260_000 : 8_000);
