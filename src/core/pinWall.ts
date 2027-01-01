import { LonLat, haversine } from './geo';
import { Board, BoardEntry, Pin } from './pins';

/** Tall, short, square: the same pin always has the same shape, so the wall doesn't jump about when one is added. */
const SHAPES = [1.42, 1.0, 1.62, 1.18, 0.86, 1.3];
export function shapeOf(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SHAPES[h % SHAPES.length];
}

/** Two (or three) columns, each new pin going to the shorter one: order is kept from top to bottom.
 *  `kept` remembers which one each landed in: it stays there when its shape is learned or more go up. */
export function wallColumns<P extends { id: string }>(pins: P[], cols: number, extra = 0.3, tall: (p: P) => number = (p) => shapeOf(p.id), kept?: Map<string, number>): { pin: P; ratio: number }[][] {
  const out = Array.from({ length: cols }, () => ({ h: 0, list: [] as { pin: P; ratio: number }[] }));
  for (const pin of pins) {
    const c = out[kept?.get(pin.id) ?? -1] ?? out.reduce((a, b) => (b.h < a.h - 0.01 ? b : a));
    kept?.set(pin.id, out.indexOf(c));
    const ratio = tall(pin);
    c.list.push({ pin, ratio }); c.h += ratio + extra;
  }
  return out.map((c) => c.list);
}

/** Your pins, closest first. Places you've been go last: this is for finding somewhere to go now. */
export function closest(pins: Pin[], here: LonLat): { pin: Pin; m: number }[] {
  return pins.map((pin) => ({ pin, m: haversine(here, pin.place.lonlat) }))
    .sort((a, b) => Number(!!a.pin.visitedAt) - Number(!!b.pin.visitedAt) || a.m - b.m);
}

/** The pins a map of what is near you shows: the nearest few within a day's drive. None that close: null, and it shows them all. */
export function around(pins: Pin[], here: LonLat, most = 6, reach = 150_000): LonLat[] | null {
  const near = pins.map((p) => ({ at: p.place.lonlat, m: haversine(here, p.place.lonlat) })).filter((x) => x.m <= reach).sort((a, b) => a.m - b.m).slice(0, most);
  return near.length ? [here, ...near.map((x) => x.at)] : null;
}

/**
 * The same places with the ones that only have a map kept apart, by bringing a photo up from a little further down:
 * `reach` is how far it may look, so the order you asked for (closest first) hardly changes.
 */
export function spreadMaps<P>(pins: P[], hasPhoto: (p: P) => boolean, reach: number): P[] {
  const left: { p: P; photo: boolean }[] = pins.map((p) => ({ p, photo: hasPhoto(p) })), out: P[] = [];
  let map = false;
  while (left.length) {
    const i: number = map && !left[0].photo ? left.slice(0, reach + 1).findIndex((x) => x.photo) : 0;
    const x = left.splice(Math.max(0, i), 1)[0];
    out.push(x.p); map = !x.photo;
  }
  return out;
}

/** Whether a print is on the screen or within two screens of it. Further away than that its picture is put down, so a long wall doesn't keep every photo in memory. */
export const nearScreen = (print: { y: number; h: number }, screen: { y: number; h: number }): boolean =>
  !screen.h || (print.y + print.h > screen.y - screen.h * 2 && print.y < screen.y + screen.h * 3);

/** The same for one tall picture under the other, where a whole page of them is put up at once: before it is known where each of them is, only the first few have a picture. */
export const FIRST_UP = 3;
export const pictureUp = (i: number, at: { y: number; h: number } | null, screen: { y: number; h: number }): boolean => (at && screen.h ? nearScreen(at, screen) : i < FIRST_UP);

// ——— the front of My Pins: every board, small ———
/** The one for pins that are on no board. Never a real board's id: those are made by the phone. */
export const LOOSE = 'loose';
export interface SmallBoard { id: string; name: string; pins: Pin[]; cover?: string | null }
/** Newest on the board first. */
const byAdded = (a: BoardEntry, b: BoardEntry) => b.addedAt - a.addedAt;
/** Pins on no board at all, newest first. */
export function loosePins(s: { pins: Pin[]; entries: BoardEntry[]; boards: Board[] }): Pin[] {
  const real = new Set(s.boards.map((b) => b.id)), on = new Set(s.entries.filter((e) => real.has(e.boardId)).map((e) => e.pinId));
  return s.pins.filter((p) => !on.has(p.id)).sort((a, b) => b.createdAt - a.createdAt);
}
/** Every board in the order given, also an empty one, then one for what is on none of them. A pin on two boards is on both. Every pin is on one of these, always. */
export function smallBoards(s: { pins: Pin[]; entries: BoardEntry[]; boards: Board[] }, boards: Board[] = s.boards): SmallBoard[] {
  const pin = new Map(s.pins.map((p) => [p.id, p])), on = new Map<string, BoardEntry[]>();
  for (const e of s.entries) { const l = on.get(e.boardId); if (l) l.push(e); else on.set(e.boardId, [e]); }
  const loose = loosePins(s);
  return [...boards.map((b) => ({ id: b.id, name: b.name, cover: b.coverPinId, pins: (on.get(b.id) ?? []).sort(byAdded).flatMap((e) => pin.get(e.pinId) ?? []) })), ...(loose.length ? [{ id: LOOSE, name: 'Not on a board yet', pins: loose }] : [])];
}
/** The few that are seen on a small board: its cover first, then the newest that have a photo, then the newest of the rest. */
export function onSmall(b: Pick<SmallBoard, 'pins' | 'cover'>, photo: (p: Pin) => boolean, most = 4): Pin[] {
  const out = b.pins.filter((p) => p.id === b.cover).slice(0, 1);
  for (const p of b.pins) { if (out.length >= most) break; if (!out.includes(p) && photo(p)) out.push(p); }
  for (const p of b.pins) { if (out.length >= most) break; if (!out.includes(p)) out.push(p); }
  return out;
}
