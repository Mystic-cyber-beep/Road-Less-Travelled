/**
 * What order the Feed goes in. It should feel like flicking through something good: a big photo, a drive, a set,
 * a few words, a row of places near you, never the same shape twice running and never the same place twice.
 * Everything in it is a real place. No screens in here, so it can all be tested.
 */
export type Shape = 'photo' | 'drive' | 'words' | 'set' | 'near' | 'memory' | 'end' | 'done' | 'stamps';
export interface MixPost { id: string; placeId: string; shape: 'photo' | 'drive' | 'words' }
export interface MixPlace { id: string; photos: number; near: boolean }
export type MixItem =
  | { key: string; shape: 'photo' | 'drive' | 'words'; post: string }
  | { key: string; shape: 'photo' | 'set'; place: string }
  | { key: string; shape: 'near'; places: string[] }
  | { key: string; shape: 'memory' | 'end' | 'done' | 'stamps' };

const RHYTHM: Shape[] = ['photo', 'drive', 'near', 'set', 'words', 'photo', 'drive', 'photo', 'photo', 'set', 'words', 'photo', 'drive', 'photo'];

/** People's posts in the order given (newest first), with real places in between: near ones and far ones in turn. */
export function mixFeed({ posts, places, memory, max = 80 }: { posts: MixPost[]; places: MixPlace[]; memory?: boolean; max?: number }): MixItem[] {
  const out: MixItem[] = [], used = new Set<string>(posts.map((p) => p.placeId));
  const left = [...posts];
  const pool = places.filter((p) => !used.has(p.id));
  let far = false, row = false;
  const take = (ok: (p: MixPlace) => boolean = () => true): MixPlace | null => {
    const fits = (p: MixPlace) => !used.has(p.id) && ok(p);
    // the turn goes to near, then far; whoever has nothing left gives it away
    const p = pool.find((x) => fits(x) && x.near !== far) ?? pool.find(fits) ?? null;
    if (p) { used.add(p.id); far = !far; }
    return p;
  };
  const post = (shape: MixPost['shape']) => { const i = left.findIndex((p) => p.shape === shape); return i < 0 ? null : left.splice(i, 1)[0]; };
  const last = () => out[out.length - 1]?.shape;
  const add = (x: MixItem) => { out.push(x); if (memory && out.length === 1) out.push({ key: 'memory', shape: 'memory' }); };
  let turn = 0, idle = 0;
  while (out.length < max && idle < RHYTHM.length) {
    const want = RHYTHM[turn++ % RHYTHM.length], before = out.length;
    if (want === 'photo' || want === 'drive' || want === 'words') {
      // people first, every other big photo a place of its own, so both last the whole way down
      const mine = want === 'photo' && out.length && turn % 2 === 0 ? null : post(want);
      if (mine) add({ key: `p:${mine.id}`, shape: want, post: mine.id });
      else if (want === 'photo') { const p = take(); if (p) add({ key: `g:${p.id}`, shape: 'photo', place: p.id }); else { const q = post('photo'); if (q) add({ key: `p:${q.id}`, shape: 'photo', post: q.id }); } }
    } else if (want === 'set') { const p = take((x) => x.photos > 2); if (p) add({ key: `s:${p.id}`, shape: 'set', place: p.id }); }
    else if (want === 'near' && !row) { const xs: MixPlace[] = []; for (const p of pool) if (p.near && !used.has(p.id) && xs.length < 8) { used.add(p.id); xs.push(p); } if (xs.length > 2) { row = true; add({ key: 'near', shape: 'near', places: xs.map((x) => x.id) }); } else xs.forEach((x) => used.delete(x.id)); }
    idle = out.length > before ? 0 : idle + 1;
  }
  if (out.length) out.push({ key: 'end', shape: 'end' });
  return out;
}

/**
 * Today's post: a handful of cards, the same all day. What people sent in the last two days first (two at most), then
 * places whose photo makes you want to go: ones within reach, before any others. Then it honestly ends.
 */
export function todaysPost({ posts, places, n = 5 }: { posts: (MixPost & { fresh: boolean })[]; places: (MixPlace & { good: boolean })[]; n?: number }): MixItem[] {
  const mail = posts.filter((p) => p.fresh && p.shape !== 'words').slice(0, 2), sent = new Set(posts.map((p) => p.placeId));
  const good = places.filter((p) => p.good && !sent.has(p.id)), go = [...good.filter((p) => p.near), ...good.filter((p) => !p.near)].slice(0, n - mail.length);
  const out: MixItem[] = [];
  while (mail.length || go.length) {
    const m = mail.shift(); if (m) out.push({ key: `p:${m.id}`, shape: m.shape, post: m.id });
    for (const g of go.splice(0, 2)) out.push({ key: `g:${g.id}`, shape: 'photo', place: g.id });
  }
  return out;
}

/** A different order every day (and on every refresh), the same all day: real places taking turns, nothing invented. */
export function shuffled<T>(xs: T[], seed: number): T[] {
  const a = [...xs]; let s = (seed * 2654435761) >>> 0 || 1;
  for (let i = a.length - 1; i > 0; i--) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Trips that began on this day of the year, in an earlier year; or, before there are any, exactly a month ago. */
export function onThisDay<J extends { started_at: number }>(trips: J[], now: Date): { trip: J; label: string } | null {
  const day = (x: Date) => `${x.getMonth()}-${x.getDate()}`;
  const by = [...trips].sort((a, b) => b.started_at - a.started_at);
  const year = by.find((j) => { const d = new Date(j.started_at); return d.getFullYear() < now.getFullYear() && day(d) === day(now); });
  if (year) { const n = now.getFullYear() - new Date(year.started_at).getFullYear(); return { trip: year, label: n === 1 ? 'A year ago today' : `${n} years ago today` }; }
  const back = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
  const month = back.getDate() === now.getDate() ? by.find((j) => { const d = new Date(j.started_at); return d.getFullYear() === back.getFullYear() && day(d) === day(back); }) : null;
  return month ? { trip: month, label: 'A month ago today' } : null;
}

/** The grid in Explore: rows of three squares, broken by a big one with two beside it, on alternating sides. */
export type GridRow<T> = { key: string; kind: 'three' | 'left' | 'right'; cells: T[] };
export function gridRows<T extends { id: string }>(xs: T[]): GridRow<T>[] {
  const rows: GridRow<T>[] = [];
  for (let i = 0, n = 0; i < xs.length; i += 3, n++) { const cells = xs.slice(i, i + 3); rows.push({ key: cells[0].id, kind: cells.length < 3 || n % 2 ? 'three' : n % 4 ? 'right' : 'left', cells }); }
  return rows;
}
