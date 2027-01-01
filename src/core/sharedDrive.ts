import { Steps, straight } from './bySteps';
import { LonLat, haversine, simplifySteps } from './geo';
import { Area, outsideSteps } from './hidden';

/**
 * A drive somebody passes on: its name, the way it goes, the turns that could be told, and how much is dirt. The whole of it is inside the
 * link (or a small file), so nothing is put on any server. There is no place in it for a time, a date, a speed, or who drove: what isn't
 * in this shape can't be sent. What comes in was written by anybody at all, so it is only ever read through `openDrive`.
 */
export interface SharedDrive {
  name: string;
  /** the way, in order. Where the person who shared it left some out, one piece ends and the next begins */
  parts: LonLat[][];
  /** percent of it the map marks as dirt: at least that; null when that couldn't be told */
  dirt: number | null;
  turns: DriveTurn[];
}
export type TurnKind = 'start' | 'left' | 'right' | 'sharp-left' | 'sharp-right';
/** `at`: metres along, gaps not counted. `start`: the road it begins on. */
export interface DriveTurn { at: number; turn: TurnKind; road: string }
const KINDS: TurnKind[] = ['start', 'left', 'right', 'sharp-left', 'sharp-right'];

export const DRIVE_RULES = { name: 60, road: 48, parts: 24, points: 6000, turns: 250, /** metres */ least: 500, most: 3_000_000, step: 200_000, /** letters */ code: 24_000 } as const;
/** As long as a link may be and still go through: Telegram takes 4,096 letters in a message, and the words need some of them. */
export const LINK_MOST = 3600;
/** Half a step is at most some 3 m: finer than a phone knows where it is, and it halves the link. */
const SCALE = 25_000;

export const lengthOf = (l: LonLat[]): number => { let m = 0; for (let i = 1; i < l.length; i++) m += haversine(l[i - 1], l[i]); return m; };
export const driveLength = (d: Pick<SharedDrive, 'parts'>): number => d.parts.reduce((m, l) => m + lengthOf(l), 0);
/** It ends about where it begins. */
export const isLoop = (d: Pick<SharedDrive, 'parts'>): boolean => { const a = d.parts[0][0], l = d.parts[d.parts.length - 1], b = l[l.length - 1]; return haversine(a, b) < Math.min(5000, driveLength(d) / 4); };
/** Minutes, to the nearest five, at an easy pace. Worked out from the road alone: how long the person took is never sent. */
export const driveMinutes = (d: Pick<SharedDrive, 'parts' | 'dirt'>): number => { const km = driveLength(d) / 1000, dirt = (d.dirt ?? 0) / 100; return Math.max(5, Math.round(((km * (1 - dirt)) / 55 + (km * dirt) / 40) * 12) * 5); };

/** One line of plain words: no line breaks, nothing unseen, nothing that turns the writing round, and no more than `most` letters. */
export const plain = (s: string, most: number): string => [...s.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, most).join('').trim();

// ───────────────────────── writing it
const utf8 = (s: string): number[] => { const e = unescape(encodeURIComponent(s)); return Array.from(e, (c) => c.charCodeAt(0)); };
const number = (out: number[], n: number) => { let v = Math.max(0, Math.round(n)); while (v > 127) { out.push((v % 128) | 128); v = Math.floor(v / 128); } out.push(v); };
const signed = (out: number[], n: number) => number(out, n < 0 ? -2 * n - 1 : 2 * n);
const words = (out: number[], s: string) => { const b = utf8(s); number(out, b.length); out.push(...b); };
/** So that a link cut short on the way, or with a letter changed, is known for what it is. */
function check(b: ArrayLike<number>, n: number): number { let h = 0x811c9dc5; for (let i = 0; i < n; i++) h = Math.imul(h ^ b[i], 0x01000193); return (h ^ (h >>> 16)) & 0xffff; }
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** The drive as letters a link can hold. */
export function packDrive(d: SharedDrive): string {
  const out: number[] = [1];
  words(out, plain(d.name, DRIVE_RULES.name));
  number(out, d.dirt == null ? 0 : Math.min(100, Math.max(0, Math.round(d.dirt))) + 1);
  number(out, d.parts.length);
  let x = 0, y = 0;
  for (const l of d.parts) {
    number(out, l.length);
    for (const p of l) { const nx = Math.round(p[0] * SCALE), ny = Math.round(p[1] * SCALE); signed(out, nx - x); signed(out, ny - y); x = nx; y = ny; }
  }
  const roads = [...new Set(d.turns.map((t) => plain(t.road, DRIVE_RULES.road)))];
  number(out, roads.length); for (const r of roads) words(out, r);
  number(out, d.turns.length);
  let at = 0;
  for (const t of d.turns) { const m = Math.round(t.at / 10); number(out, m - at); at = m; number(out, KINDS.indexOf(t.turn)); number(out, roads.indexOf(plain(t.road, DRIVE_RULES.road))); }
  const c = check(out, out.length); out.push(c >> 8, c & 255);
  let s = '';
  for (let i = 0; i < out.length; i += 3) { const n = (out[i] << 16) | ((out[i + 1] ?? 0) << 8) | (out[i + 2] ?? 0); s += ABC[n >> 18] + ABC[(n >> 12) & 63] + (i + 1 < out.length ? ABC[(n >> 6) & 63] : '') + (i + 2 < out.length ? ABC[n & 63] : ''); }
  return s;
}

// ───────────────────────── reading it
export type OpenedDrive = { ok: true; drive: SharedDrive; code: string } | { ok: false; why: 'newer' | 'broken' };
/** Anything that isn't exactly a drive is refused whole. Nothing in it is ever run, looked up or fetched. */
export function openDrive(code: string): OpenedDrive {
  const no = { ok: false, why: 'broken' } as const, R = DRIVE_RULES;
  if (typeof code !== 'string' || code.length < 12 || code.length > R.code || !/^[A-Za-z0-9_-]+$/.test(code) || code.length % 4 === 1) return no;
  const b: number[] = [];
  for (let i = 0; i < code.length; i += 4) { const [p, q, r, s] = [0, 1, 2, 3].map((k) => (i + k < code.length ? ABC.indexOf(code[i + k]) : -1)), n = (p << 18) | (q << 12) | (Math.max(0, r) << 6) | Math.max(0, s); b.push((n >> 16) & 255); if (r >= 0) b.push((n >> 8) & 255); if (s >= 0) b.push(n & 255); }
  const end = b.length - 2;
  if (end < 4 || check(b, end) !== ((b[end] << 8) | b[end + 1])) return no;
  if (b[0] !== 1) return { ok: false, why: 'newer' };
  let i = 1;
  const bad = (): never => { throw new Error('not a drive'); };
  const num = (most: number): number => { let v = 0, k = 1; for (let n = 0; n < 5; n++) { if (i >= end) bad(); const c = b[i++]; v += (c & 127) * k; if (c < 128) return v <= most ? v : bad(); k *= 128; } return bad(); };
  const near = (): number => { const v = num(20_000_000); return v % 2 ? -(v + 1) / 2 : v / 2; };
  const text = (most: number): string => { const n = num(most * 4); if (i + n > end) bad(); const raw = b.slice(i, (i += n)); return plain(decodeURIComponent(raw.map((c) => `%${c.toString(16).padStart(2, '0')}`).join('')), most); };
  try {
    const name = text(R.name) || 'A drive', d = num(101), dirt = d ? d - 1 : null, parts: LonLat[][] = [], many = num(R.parts) || bad();
    let x = 0, y = 0, all = 0, metres = 0;
    for (let p = 0; p < many; p++) {
      const n = num(R.points), l: LonLat[] = [];
      if (n < 2 || (all += n) > R.points) bad();
      for (let k = 0; k < n; k++) {
        x += near(); y += near();
        const at: LonLat = [x / SCALE, y / SCALE];
        if (Math.abs(at[0]) > 180 || Math.abs(at[1]) > 85) bad();
        if (k) { const m = haversine(l[k - 1], at); if (m > R.step) bad(); metres += m; }
        l.push(at);
      }
      parts.push(l);
    }
    if (metres < R.least || metres > R.most) bad();
    const roads: string[] = []; for (let n = num(R.turns); n > 0; n--) roads.push(text(R.road));
    const turns: DriveTurn[] = [];
    for (let n = num(R.turns), at = 0; n > 0; n--) { at += num(R.most / 10); const turn = KINDS[num(KINDS.length - 1)], road = roads[num(Math.max(0, roads.length - 1))]; if (at * 10 <= metres + 20 && road) turns.push({ at: at * 10, turn, road }); }
    if (i !== end) bad();
    return { ok: true, drive: { name, parts, dirt, turns }, code };
  } catch { return no; }
}

// ───────────────────────── the link, and finding one in whatever was pasted
/** Just after the #: a browser never sends that part to the web server. */
export const linkOf = (base: string, code: string): string => `${base}#d=${code}`;
/** The drive in a link, a whole message, or the code alone. Null: there is none. A very long text isn't looked through. */
export function codeIn(text: string): string | null {
  if (typeof text !== 'string' || text.length > DRIVE_RULES.code * 2) return null;
  const m = /rlt\/drive\/?[?#](?:d=)([A-Za-z0-9_-]{12,})/.exec(text);
  return m ? m[1] : /^\s*[A-Za-z0-9_-]{40,}\s*$/.test(text) ? text.trim() : null;
}

// ───────────────────────── making it small enough
/** The same way with fewer points: never more than so many metres from where it went. A plainer line can cut a corner through what is hidden, so that is cut out again. */
export function* plainer(parts: LonLat[][], metres: number, hidden: Area): Steps<LonLat[][]> {
  const out: LonLat[][] = [];
  for (const l of parts) for (const x of yield* outsideSteps(yield* simplifySteps(l, metres), hidden)) out.push(x.line.filter((p, i, a) => !i || Math.round(p[0] * SCALE) !== Math.round(a[i - 1][0] * SCALE) || Math.round(p[1] * SCALE) !== Math.round(a[i - 1][1] * SCALE)));
  return out.filter((l) => l.length > 1);
}
export const FITS = [5, 8, 12, 18, 25] as const;
/** What a phone is told and shown is always the line as it will be sent, rounding and all. */
export const asSent = (d: SharedDrive): SharedDrive | null => { const r = openDrive(packDrive(d)); return r.ok ? r.drive : null; };
export const plainerNow = (parts: LonLat[][], metres: number, hidden: Area) => straight(plainer(parts, metres, hidden));
