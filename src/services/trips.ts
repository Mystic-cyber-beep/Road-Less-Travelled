import { useCallback, useEffect, useMemo, useState } from 'react';
import { SHOW } from '../config/release';
import { NOTHING, Stay, TripExtras, freeDays, newFriend, tripPlan } from '../core/bigTrip';
import { DaysPlan } from '../core/boardDays';
import { LonLat, haversine, simplifySteps } from '../core/geo';
import type { Board } from '../core/pins';
import { inSteps } from './pauses';
import { foldName } from '../core/placeMatch';
import type { StoryLeg } from '../core/tripStory';
import { getDb, getDbBeside, inTransaction, kvGet, kvSet, uuid } from '../data/db';
import { TRIP_V12 } from '../data/tripTables';
import { bumpData, useApp } from '../state/store';
import { planBoardDays } from './boardDays';
import { CatalogueEntry, catalogue, searchCatalogue } from './catalogue';
import { PinsState, addDay, assignToDay, boardPins, loadPins } from './pins';
import { listTrips, makeTrip } from './tripStories';

/**
 * A trip is ONE thing: a board (services/pins.ts: its places, days and dates) with a story (services/tripStories.ts: how they
 * travelled, what was recorded, photos, the replay). Here is what neither had: where they are staying, who is coming, and whose idea
 * a pin was. A friend is a name written on this phone, not an account; nobody is told anything until the person sends it themselves.
 */
let schema: Promise<void> | null = null;
async function db() {
  const d = await getDb();
  if (!schema) schema = (await getDbBeside()).execAsync(TRIP_V12).catch((e) => { schema = null; throw e; });
  await schema;
  return d;
}

// ——— is this board a trip? ———
/** Every board that has been made a trip. */
export function useTripIds(): Set<string> {
  const v = useApp((s) => s.dataVersion), [ids, setIds] = useState<Set<string>>(() => new Set());
  useEffect(() => { let on = true; if (SHOW.trips) listTrips().then((r) => { if (on) setIds(new Set(r.map((x) => x.board.id))); }, () => {}); return () => { on = false; }; }, [v]);
  return ids;
}
/** It has dates, days, or has been made one. "Want to go" never is. */
export const isTrip = (b: Board, s: Pick<PinsState, 'days'>, trips: Set<string>): boolean => SHOW.trips && b.system !== 'wish' && (trips.has(b.id) || b.startsAt != null || s.days.some((d) => d.boardId === b.id));
/** Make an ordinary board a trip, or open one that has dates or days and was never opened as one. Nothing on it changes. */
export const startTrip = (boardId: string) => makeTrip(boardId);

// ——— who, whose idea, and where they stay ———
const stayOf = (r: any): Stay => ({ id: r.id, name: r.name, lonlat: r.lon == null || r.lat == null ? null : [r.lon, r.lat], from: r.starts_at, to: r.ends_at, note: r.note });
export async function loadExtras(boardId: string): Promise<TripExtras> {
  const d = await db();
  const [people, ideas, stays] = [await d.getAllAsync<any>('SELECT id, name, color FROM trip_people WHERE board_id = ? ORDER BY created_at, rowid', boardId), await d.getAllAsync<any>('SELECT pin_id, person_id FROM trip_ideas WHERE board_id = ?', boardId),
    await d.getAllAsync<any>('SELECT * FROM trip_stays WHERE board_id = ? ORDER BY starts_at IS NULL, starts_at, created_at', boardId)];
  return { people: people.map((p) => ({ id: p.id, name: p.name, color: p.color })), by: Object.fromEntries(ideas.map((r) => [r.pin_id, r.person_id])), stays: stays.map(stayOf) };
}
export function useExtras(boardId: string | null | undefined): TripExtras & { ready: boolean } {
  const v = useApp((s) => s.dataVersion), [x, setX] = useState<TripExtras & { ready: boolean }>({ ...NOTHING, ready: false });
  useEffect(() => { let on = true; if (boardId) loadExtras(boardId).then((e) => { if (on) setX({ ...e, ready: true }); }, () => {}); return () => { on = false; }; }, [boardId, v]);
  return x;
}
/** Write down who is coming. False: the name was empty, or is there already. */
export async function addFriend(boardId: string, name: string): Promise<boolean> {
  const f = newFriend((await loadExtras(boardId)).people, name, uuid());
  if (!f) return false;
  await (await db()).runAsync('INSERT INTO trip_people (id, board_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)', f.id, boardId, f.name, f.color, Date.now());
  bumpData();
  return true;
}
/** Their pins stay on the board, as yours. */
export async function dropFriend(boardId: string, id: string): Promise<void> {
  const d = await db();
  await inTransaction(async () => { await d.runAsync('DELETE FROM trip_ideas WHERE board_id = ? AND person_id = ?', boardId, id); await d.runAsync('DELETE FROM trip_people WHERE board_id = ? AND id = ?', boardId, id); });
  bumpData();
}
export async function saidBy(boardId: string, pinId: string, personId: string | null): Promise<void> {
  const d = await db();
  if (personId) await d.runAsync('INSERT OR REPLACE INTO trip_ideas (board_id, pin_id, person_id) VALUES (?, ?, ?)', boardId, pinId, personId);
  else await d.runAsync('DELETE FROM trip_ideas WHERE board_id = ? AND pin_id = ?', boardId, pinId);
  bumpData();
}
/** Private: it is on the trip's own page and nowhere else, and in no notice, widget, postcard or photo's words. */
export async function saveStay(boardId: string, s: Omit<Stay, 'id'>, id?: string): Promise<string> {
  const d = await db(), now = Date.now(), key = id ?? uuid(), name = s.name.trim().slice(0, 80) || 'Somewhere to stay', to = s.from != null && s.to != null && s.to < s.from ? s.from : s.to;
  if (id) await d.runAsync('UPDATE trip_stays SET name = ?, lon = ?, lat = ?, starts_at = ?, ends_at = ?, note = ?, updated_at = ? WHERE id = ?', name, s.lonlat?.[0] ?? null, s.lonlat?.[1] ?? null, s.from, to, s.note?.trim() || null, now, id);
  else await d.runAsync('INSERT INTO trip_stays (id, board_id, name, lon, lat, starts_at, ends_at, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', key, boardId, name, s.lonlat?.[0] ?? null, s.lonlat?.[1] ?? null, s.from, to, s.note?.trim() || null, now, now);
  bumpData();
  return key;
}
export async function removeStay(id: string): Promise<void> { await (await db()).runAsync('DELETE FROM trip_stays WHERE id = ?', id); bumpData(); }
/** The board is gone, and these with it. */
export async function forgetExtras(boardId: string): Promise<void> {
  const d = await db();
  await inTransaction(async () => { for (const t of ['trip_ideas', 'trip_people', 'trip_stays']) await d.runAsync(`DELETE FROM ${t} WHERE board_id = ?`, boardId); });
}

// ——— the person's own backup file ———
export interface ExtraRows { stays?: any[]; people?: any[]; ideas?: any[] }
export async function exportExtras(): Promise<ExtraRows> {
  const d = await db();
  return { stays: await d.getAllAsync('SELECT * FROM trip_stays'), people: await d.getAllAsync('SELECT * FROM trip_people'), ideas: await d.getAllAsync('SELECT * FROM trip_ideas') };
}
/** Additive: what is on this phone already stays as it is. After the boards and pins, whose ids here `boardFor` and `pinFor` give. */
export async function restoreExtras(x: ExtraRows, boardFor: (id: string) => string | null, pinFor: (id: string) => string | null): Promise<void> {
  const d = await db(), num = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? v : null), now = Date.now();
  await inTransaction(async () => {
    for (const r of x.stays ?? []) { const b = r?.id && typeof r.name === 'string' ? boardFor(String(r.board_id)) : null; if (b) await d.runAsync('INSERT OR IGNORE INTO trip_stays (id, board_id, name, lon, lat, starts_at, ends_at, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', String(r.id), b, r.name, num(r.lon), num(r.lat), num(r.starts_at), num(r.ends_at), r.note == null ? null : String(r.note), num(r.created_at) ?? now, num(r.updated_at) ?? now); }
    for (const r of x.people ?? []) { const b = r?.id && typeof r.name === 'string' && /^#[0-9A-F]{6}$/i.test(r.color) ? boardFor(String(r.board_id)) : null; if (b) await d.runAsync('INSERT OR IGNORE INTO trip_people (id, board_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)', String(r.id), b, r.name.slice(0, 24), r.color, num(r.created_at) ?? now); }
    for (const r of x.ideas ?? []) { const b = r?.person_id ? boardFor(String(r.board_id)) : null, p = b && pinFor(String(r.pin_id)); if (b && p) await d.runAsync('INSERT OR IGNORE INTO trip_ideas (board_id, pin_id, person_id) VALUES (?, ?, ?)', b, p, String(r.person_id)); }
  });
}

// ——— places for a trip, and its days ———
const plain = (n: string) => n.replace(/ \((pilot|picks)\)$/, '');
/** The places the app knows for a trip's name ("Kangaroo Island"), those with a photo and the hand-picked ones first. None for a name it doesn't know. */
export function ideasFor(name: string): { region: string; near: LonLat; places: CatalogueEntry[] } | null {
  const want = foldName(name).trim();
  if (want.length < 3) return null;
  const c = catalogue(), regions = c.regions.filter((r) => { const n = foldName(plain(r.name)); return n === want || want.includes(n) || (want.length > 4 && n.startsWith(want)); }), ids = new Set(regions.map((r) => r.id));
  let places = c.places.filter((p) => ids.has(p.region));
  if (!places.length) { const one = searchCatalogue({ text: name }, 1)[0]; if (!one) return null; places = searchCatalogue({ near: one.lonlat }, 40).filter((p) => (p.distance ?? 1e9) < 60_000); }
  const rank = (p: CatalogueEntry) => (p.photo ? 0 : 2) + (p.id.startsWith('pick:') ? 0 : 1);
  places = [...places].sort((a, b) => rank(a) - rank(b));
  return { region: regions[0] ? plain(regions[0].name) : name.trim(), near: [places.reduce((s, p) => s + p.lonlat[0], 0) / places.length, places.reduce((s, p) => s + p.lonlat[1], 0) / places.length], places };
}

const HOURS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
/** Put a place on the trip's day `i`, making the days up to it when the board hasn't got them yet. Null: on no day. */
export async function putOnDay(boardId: string, pinId: string, i: number | null): Promise<void> {
  if (i == null) return assignToDay(boardId, pinId, null);
  const own = () => loadPins().then((s) => s.days.filter((d) => d.boardId === boardId).sort((a, b) => a.ord - b.ord));
  let days = await own();
  while (days.length <= i) { await addDay(boardId, `Day ${days.length + 1}`); days = await own(); }
  await assignToDay(boardId, pinId, days[i].id);
}
/**
 * Share the places that are on no day out over the trip's days, with the splitting the boards always had (core/boardDays.ts) and the
 * shortest days that fit them all. Staying in one place, each day goes out from there and back; otherwise it moves on each day. A day
 * somebody has filled is left as they made it, and a day they fly on stays free. Returns how many places were put on a day.
 */
export async function makeDays(boardId: string, legs: StoryLeg[], stays: Stay[], here: LonLat | null): Promise<number> {
  const s = await loadPins(), board = s.boards.find((b) => b.id === boardId);
  if (!board) return 0;
  const plan = tripPlan(board, s.days, s.entries, boardPins(s, boardId), legs, stays), pins = plan.pins;
  if (!pins.length) return 0;
  const open = freeDays(plan.days).filter((i) => !plan.days[i].pins.length), room = open.length || (plan.days.length ? 0 : 14);
  const slots = open.length ? open : Array.from({ length: room || 1 }, (_, i) => plan.days.length + i);
  const base = stays.filter((x) => x.lonlat).length === 1 ? stays.find((x) => x.lonlat)! : null, first = base ? null : stays.find((x) => x.lonlat) ?? null;
  const close = (from: LonLat) => [...pins].sort((a, b) => haversine(from, a.place.lonlat) - haversine(from, b.place.lonlat))[0], begin = here && haversine(here, close(here).place.lonlat) < 500_000 ? close(here) : pins[pins.length - 1];
  const start = base ?? first ? { from: (base ?? first)!.lonlat!, name: (base ?? first)!.name } : board.start ? { from: board.start.lonlat, name: board.start.name } : { from: begin.place.lonlat, name: begin.place.name };
  let best: DaysPlan | null = null, placed = 0;
  for (const h of HOURS) {
    const p = await planBoardDays(boardId, { minutes: h * 60, mode: base ? 'base' : 'roadtrip', maxDays: Math.min(14, slots.length), start, pinIds: pins.map((x) => x.id) });
    const n = p?.days.reduce((m, d) => m + d.pinIds.length, 0) ?? 0;
    if (n > placed) { best = p; placed = n; }
    if (n >= pins.length) break;
  }
  const full = (best?.days ?? []).filter((d) => d.pinIds.length);
  for (const [k, d] of full.entries()) for (const id of d.pinIds) await putOnDay(boardId, id, slots[k]);
  return placed;
}

// ——— the whole way, on real roads ———
export type Leg = [LonLat, LonLat];
const WAYS = 'trip:ways', KEPT = 80;
const keyOf = ([a, b]: Leg) => [a, b].map((p) => p.map((n) => n.toFixed(4)).join()).join('|');
/** A leg shorter than this is the same car park. */
const STILL = 150;
export interface Way { /** a line for each leg: the roads, or null while they aren't known */ lines: (LonLat[] | null)[]; looking: boolean; /** metres and seconds of the legs that are known */ metres: number; seconds: number; known: number }
interface Kept { line: LonLat[]; m: number; s: number }
/** The roads for each leg, one after the other, worked out on the phone and kept. What can't be found stays null: it is then drawn as dots, never as a road. */
export function useWay(legs: Leg[], /** only what is known already: nothing is asked for */ kept = false): Way & { again: () => void } {
  const key = legs.map(keyOf).join('/'), [got, setGot] = useState<Record<string, Kept>>({}), [looking, setLooking] = useState(true), [go, setGo] = useState(0), version = useApp((s) => (kept ? s.dataVersion : 0));
  useEffect(() => {
    const stop = new AbortController(); let on = true, found = false;
    (async () => {
      setLooking(true);
      const saved = await kvGet<Record<string, Kept>>(WAYS, {});
      if (on) setGot({ ...saved });
      if (kept) return;
      for (const l of legs) {
        const k = keyOf(l); if (saved[k] || haversine(l[0], l[1]) < STILL) continue;
        try {
          const { getRoute } = require('./routing') as typeof import('./routing'), { phoneProvider } = require('./phoneRoutes') as typeof import('./phoneRoutes');
          const r = await getRoute({ from: l[0], to: l[1] }, stop.signal, phoneProvider);
          saved[k] = { line: (await inSteps('measuring a trip', simplifySteps(r.line, 12)))!, m: Math.round(r.distance), s: Math.round(r.duration) }; found = true;
        } catch { if (!on) return; continue; }
        if (!on) return;
        setGot({ ...saved });
        const all = Object.entries(saved); await kvSet(WAYS, Object.fromEntries(all.slice(-KEPT)));
      }
    })().catch(() => {}).finally(() => { if (on) setLooking(false); if (found) bumpData(); }); // the trip's own page shows them too
    return () => { on = false; stop.abort(); };
  }, [key, go, kept, version]);
  const again = useCallback(() => setGo((n) => n + 1), []);
  return useMemo(() => {
    const has = legs.map((l) => got[keyOf(l)] ?? null);
    return { lines: legs.map((l, i) => has[i]?.line ?? (haversine(l[0], l[1]) < STILL ? [l[0], l[1]] : null)), looking, metres: has.reduce((n, x) => n + (x?.m ?? 0), 0), seconds: has.reduce((n, x) => n + (x?.s ?? 0), 0), known: has.filter(Boolean).length, again };
  }, [key, got, looking]);
}
