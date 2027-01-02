/**
 * Two phones and the backup, each with its own copy of one thing (a walk, a pin, a note on a drive): what it is now.
 * Nothing here talks to anybody; services/keepOnline.ts does.
 */
export type Value = string | number | null | Value[] | { [k: string]: Value };
export type Fields = Record<string, Value>;

const imul = Math.imul; // looked up once: this runs over every letter
/** Short for a long text: enough to tell whether it changed. */
function mark(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = imul(a ^ c, 2654435761); b = imul(b ^ c, 1597334677); }
  a = imul(a ^ (a >>> 16), 2246822507) ^ imul(b ^ (b >>> 13), 3266489909);
  b = imul(b ^ (b >>> 16), 2246822507) ^ imul(a ^ (a >>> 13), 3266489909);
  return `#${s.length}:${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
}
const LONG = 120;
/** What this phone remembers of the copy online: each part, or for a long text (a walk's line) only its mark. */
export const remembered = (f: Fields): Fields => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'string' && v.length > LONG ? mark(v) : v]));
// as it is written down, whatever order the server gives the parts of a thing back in
const text = (v: Value | undefined): string => (v == null ? 'null' : Array.isArray(v) ? `[${v.map(text).join()}]` : typeof v === 'object' ? `{${Object.keys(v).filter((k) => v[k] != null).sort().map((k) => `${JSON.stringify(k)}:${text(v[k])}`).join()}}` : JSON.stringify(v));
export const same = (a: Value | undefined, b: Value | undefined) => text(a) === text(b);
const like = (v: Value | undefined, was: Value | undefined) => same(typeof v === 'string' && v.length > LONG ? mark(v) : v, was);
/** Has this phone changed it since? Only the parts this version of the app knows are looked at. */
export const changedSince = (mine: Fields, was: Fields) => Object.keys(mine).some((k) => !like(mine[k], was[k]));

const empty = (v: Value | undefined) => v == null || v === '' || (Array.isArray(v) && !v.length);
const NOTE_MAX = 20_000;
/** Lists of photos: what either added stays, what either took off goes. */
const nameOf = (x: Value) => (x && typeof x === 'object' && !Array.isArray(x) && typeof x.f === 'string' ? x.f : text(x));
function lists(m: Value[], t: Value[], w: Value[] | null): Value[] {
  const was = new Set((w ?? []).map(nameOf)), mine = new Set(m.map(nameOf)), theirs = new Set(t.map(nameOf));
  return [...m.filter((x) => theirs.has(nameOf(x)) || !was.has(nameOf(x))), ...t.filter((x) => !mine.has(nameOf(x)) && !was.has(nameOf(x)))];
}
/**
 * `was`: what the copy online was when this phone last saw it; null if it never did. A part changed in one place only is taken from
 * there. Changed in both: two notes are both kept, and of anything else this phone's, which was changed without knowing of the other.
 * Empty here never empties what is there unless it was emptied here on purpose. Parts only a newer version knows stay as they are.
 */
export function settle(mine: Fields, theirs: Fields, was: Fields | null): Fields {
  const out: Fields = { ...theirs };
  const at = (f: Fields) => (typeof f.updated_at === 'number' ? f.updated_at : 0), newer = !!was || at(mine) > at(theirs);
  for (const k of Object.keys(mine)) {
    const m = mine[k] ?? null, t = theirs[k] ?? null, w = was ? was[k] ?? null : null;
    // whoever knows what the drive was for, knows (1). Of one that was deleted and came back (2), only who said so since
    if (k === 'unsure') out[k] = m === 2 || t === 2 ? (w !== 2 || (m === 2 && t === 2) ? 2 : null) : m && t ? 1 : null;
    else if (same(m, t)) out[k] = m;
    else if (Array.isArray(m) || Array.isArray(t)) out[k] = lists((m as Value[]) ?? [], (t as Value[]) ?? [], was ? (w as Value[]) ?? [] : null);
    else if (was && like(t, w)) out[k] = m;
    else if (was && like(m, w)) out[k] = t;
    else if (empty(t)) out[k] = m;
    else if (empty(m)) out[k] = t;
    else if (k === 'note' && typeof m === 'string' && typeof t === 'string') out[k] = t.includes(m) ? t : m.includes(t) ? m : `${t}\n\n${m}`.length <= NOTE_MAX ? `${t}\n\n${m}` : m;
    else if (k === 'updated_at' || k === 'created_at') out[k] = k === 'updated_at' ? Math.max(Number(m), Number(t)) : Math.min(Number(m), Number(t));
    else out[k] = newer ? m : t;
  }
  return out;
}

/**
 * Roads driven only for work, a square of the map in one thing: each road piece is a part of it, written as one line. Changed on two
 * phones, a piece has the earlier first date, the later last one and the larger count. `had` is
 * what of it was online when this phone last looked. Nothing is taken out: another phone's drive can have that road too, and only the
 * server knows all drives (it takes out what no drive has any more, as a drive is deleted).
 */
export function settleRoads(mine: Fields, theirs: Fields, had: Fields): Fields {
  const out: Fields = {};
  for (const [k, t] of Object.entries(theirs)) {
    if (!(k in mine)) { out[k] = t; continue; }
    const m = mine[k], w = had[k];
    out[k] = same(m, t) || like(t, w) ? m : like(m, w) ? t : roadText(both(roadOf(m), roadOf(t)));
  }
  for (const k of Object.keys(mine)) if (!(k in theirs)) out[k] = mine[k];
  return out;
}
/** Names last: they can hold anything. */
export const ROAD = ['way_id', 'seq', 'lon1', 'lat1', 'lon2', 'lat2', 'len', 'unsealed', 'first_at', 'last_at', 'times', 'highway', 'name'];
export const roadText = (r: Record<string, any>): string => ROAD.map((c) => r[c] ?? '').join('|');
export function roadOf(v: Value): Record<string, any> {
  const l = String(v).split('|'), at = ROAD.length - 1;
  return Object.fromEntries(ROAD.map((c, i) => [c, i === at ? l.slice(at).join('|') || null : !l[i] ? null : i < at - 1 ? Number(l[i]) : l[i]]));
}
const both = (m: Record<string, any>, t: Record<string, any>) => ({ ...t, first_at: m.first_at && t.first_at ? Math.min(m.first_at, t.first_at) : m.first_at || t.first_at, last_at: Math.max(m.last_at ?? 0, t.last_at ?? 0), times: Math.max(m.times ?? 1, t.times ?? 1) });
