import { LonLat, bearing, compassWord, haversine, lerp, projectToSegment } from './geo';
import type { DriveTurn, SharedDrive } from './sharedDrive';

/**
 * Following somebody's drive: where along that exact line they are. It is never worked out anew and no road is chosen for them. Where the line
 * crosses itself, or uses a road twice, only what comes next counts, so a crossing never throws them to another part of it.
 */
export interface Seg { a: LonLat; b: LonLat; /** metres along at `a`, gaps not counted */ from: number; len: number; part: number; way: number }
export interface Way { segs: Seg[]; /** where each piece begins and ends, in metres along */ parts: { from: number; to: number }[]; total: number; turns: DriveTurn[] }
export function wayOf(d: Pick<SharedDrive, 'parts' | 'turns'>): Way {
  const segs: Seg[] = [], parts: Way['parts'] = [];
  let m = 0;
  d.parts.forEach((l, part) => {
    const from = m;
    for (let i = 1; i < l.length; i++) { const len = haversine(l[i - 1], l[i]); if (len < 0.01) continue; segs.push({ a: l[i - 1], b: l[i], from: m, len, part, way: bearing(l[i - 1], l[i]) }); m += len; }
    parts.push({ from, to: m });
  });
  return { segs, parts, total: m, turns: d.turns };
}
/** The stretch that so many metres along is on: the later of two that meet there. */
function segAt(w: Way, along: number): number { let lo = 0, hi = w.segs.length - 1; while (lo < hi) { const k = (lo + hi + 1) >> 1; if (w.segs[k].from <= along) lo = k; else hi = k - 1; } return lo; }
export const pointAt = (w: Way, along: number): LonLat => { const s = w.segs[segAt(w, along)]; return lerp(s.a, s.b, Math.max(0, Math.min(1, (along - s.from) / s.len))); };
/** The way still to come (or already done), for drawing: each piece by itself. */
export function between(w: Way, from: number, to: number): LonLat[][] {
  const out: LonLat[][] = [];
  for (const [k, p] of w.parts.entries()) {
    const a = Math.max(from, p.from), b = Math.min(to, p.to);
    if (b - a < 1) continue;
    const l: LonLat[] = [];
    for (let i = segAt(w, a); i < w.segs.length && w.segs[i].from < b; i++) { const s = w.segs[i]; if (s.part !== k) continue; if (!l.length) l.push(lerp(s.a, s.b, Math.max(0, (a - s.from) / s.len))); l.push(s.from + s.len > b ? lerp(s.a, s.b, (b - s.from) / s.len) : s.b); }
    if (l.length > 1) out.push(l);
  }
  return out;
}

export interface Fix { lonlat: LonLat; acc: number | null; heading: number | null; speed: number | null }
export interface Following {
  /** `to`: on their way to where they join it. `gap`: a piece was left out here, and they are on their way to the next */
  phase: 'to' | 'on' | 'off' | 'gap' | 'done';
  /** how far along they are, or where they join it next */
  along: number;
  /** positions one after another that were away from it, or back on it */
  away: number; back: { along: number; n: number } | null;
  last: LonLat | null;
}
const turnedBy = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
const AWAY = 3, AGAIN = 2;
/** How far from the line still counts as on it: the line may be up to 25 m out itself (sharedDrive.ts, FITS). */
const wide = (f: Fix) => Math.max(45, Math.min(75, (f.acc ?? 20) + 35));

/**
 * Where to join it: its beginning, unless they are plainly nearer to some of its first half, or to any of it when it comes back to where it
 * began. What is left is then still most of a drive.
 */
export function joinAt(w: Way, here: LonLat | null, loop: boolean): number {
  if (!here) return 0;
  const start = haversine(here, w.segs[0].a);
  let best = Infinity, along = 0;
  for (const s of w.segs) { if (!loop && s.from > w.total / 2) break; const p = projectToSegment(here, s.a, s.b); if (p.dist < best - 15) { best = p.dist; along = s.from + p.t * s.len; } }
  return start > 300 && best < start * 0.6 ? along : 0;
}
export const startFollowing = (along: number): Following => ({ phase: 'to', along, away: 0, back: null, last: null });

/** The nearest place on it between two distances along, going their way when that is known. */
function nearestOn(w: Way, f: Fix, from: number, to: number, heading: number | null, cost = (_along: number) => 0): { along: number; dist: number } | null {
  let best: { along: number; dist: number } | null = null, least = Infinity;
  for (let i = segAt(w, Math.max(0, from)); i < w.segs.length && w.segs[i].from <= to; i++) {
    const s = w.segs[i];
    if (heading != null && turnedBy(heading, s.way) > 60) continue;
    const p = projectToSegment(f.lonlat, s.a, s.b), along = s.from + p.t * s.len;
    if (along < from || along > to) continue;
    const c = p.dist + cost(along);
    if (c < least) { least = c; best = { along, dist: p.dist }; }
  }
  return best;
}
/** One more position. Poor ones change nothing. */
export function stepFollow(w: Way, s: Following, f: Fix): Following {
  if ((f.acc ?? 0) > 80 || s.phase === 'done') return s;
  const moved = s.last ? haversine(s.last, f.lonlat) : 0, tol = wide(f);
  // which way they go: the phone's own word at speed, else from the last position when that is far enough away
  const heading = f.heading != null && (f.speed ?? 0) > 2.5 ? f.heading : moved > 15 ? bearing(s.last!, f.lonlat) : null;
  const last = moved > 15 || !s.last ? f.lonlat : s.last, next = { ...s, last };
  if (s.phase === 'on') {
    const part = w.parts.find((p) => s.along < p.to) ?? w.parts[w.parts.length - 1];
    // what comes next, and no further than they can have gone: a later part of it that passes here isn't where they are
    const hit = nearestOn(w, f, s.along - 80, Math.min(part.to, s.along + 200 + moved * 2), null, (a) => Math.abs(a - s.along - moved) * 0.04);
    if (hit && hit.dist <= tol && !(hit.along < s.along - 40 && moved > 25)) {
      const along = Math.max(s.along, hit.along), at = { ...next, along, away: 0, back: null };
      if (along < part.to - 40) return at;
      const k = w.parts.indexOf(part);
      return k === w.parts.length - 1 ? { ...at, phase: 'done', along: w.total } : { ...at, phase: 'gap', along: w.parts[k + 1].from };
    }
    return s.away + 1 < AWAY ? { ...next, away: s.away + 1 } : { ...next, phase: 'off', away: 0, back: null };
  }
  // not on it: on again once two positions in a row are on it and go its way, first where it comes next
  const from = s.phase === 'to' ? 0 : Math.max((w.parts.find((p) => s.along < p.to) ?? w.parts[0]).from, s.along - 150);
  const hit = firstOn(w, f, from, tol, heading), had = s.back;
  if (!hit) return { ...next, back: null };
  if (had && hit.along > had.along - 20 && hit.along < had.along + moved * 2 + 200 && (moved > 8 || had.n > AGAIN)) return had.n + 1 >= AGAIN && heading != null ? { ...next, phase: 'on', along: hit.along, away: 0, back: null } : { ...next, back: { along: hit.along, n: had.n + 1 } };
  return { ...next, back: { along: hit.along, n: 1 } };
}
function firstOn(w: Way, f: Fix, from: number, tol: number, heading: number | null) {
  for (let i = segAt(w, from); i < w.segs.length; i++) {
    const s = w.segs[i], p = projectToSegment(f.lonlat, s.a, s.b), along = s.from + p.t * s.len;
    if (p.dist > tol || along < from || (heading != null && turnedBy(heading, s.way) > 60)) continue;
    // the nearest of it just here, not only the first bit within reach
    return nearestOn(w, f, along, along + 150, heading);
  }
  return null;
}

export interface FollowView {
  phase: Following['phase']; /** metres still to go */ left: number;
  /** the next turn, when it can be told and isn't far */
  turn: { in: number; turn: DriveTurn['turn']; road: string } | null;
  /** off it: where it is nearest from here, of what is still to come */
  back: { at: LonLat; away: number; word: string; /** on it, but going the other way */ round: boolean } | null;
}
export const TURN_FROM = 2500;
export function viewFollow(w: Way, s: Following, here: LonLat | null, heading: number | null = null): FollowView {
  const left = Math.max(0, w.total - s.along), t = s.phase === 'on' ? w.turns.find((x) => x.turn !== 'start' && x.at > s.along + 5) : null;
  const view: FollowView = { phase: s.phase, left, turn: t && t.at - s.along <= TURN_FROM ? { in: t.at - s.along, turn: t.turn, road: t.road } : null, back: null };
  if (!here || s.phase === 'on' || s.phase === 'done') return view;
  let at = pointAt(w, s.along), away = haversine(here, at);
  if (s.phase === 'off') { const n = nearestOn(w, { lonlat: here, acc: 10, heading: null, speed: null }, Math.max(0, s.along - 100), Math.min(w.total, s.along + 8000), null, (a) => Math.max(0, a - s.along) * 0.1); if (n) { at = pointAt(w, n.along); away = n.dist; } }
  const seg = w.segs[segAt(w, s.along)];
  return { ...view, back: { at, away, word: compassWord(bearing(here, at)), round: s.phase === 'off' && away < 40 && heading != null && turnedBy(heading, seg.way) > 120 } };
}
