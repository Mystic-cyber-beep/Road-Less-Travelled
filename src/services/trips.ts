import { useEffect, useMemo, useState } from 'react';
import { DAY_MS, Friend, MOST_FRIENDS, NOTHING, Stay, TripExtras, datesFor, freeDays, newFriend, tripPlan } from '../core/bigTrip';
import { DaysPlan } from '../core/boardDays';
import { LonLat, haversine, simplifySteps } from '../core/geo';
import { foldName } from '../core/placeMatch';
import type { Day, JourneyRow } from '../core/journeyDays';
import type { StoryLeg } from '../core/tripStory';
import { dayAt } from '../core/tripTime';
import { getDb, inTransaction, kvGet, uuid } from '../data/db';
import { bumpData, useApp } from '../state/store';
import { planBoardDays } from './boardDays';
import { inSteps } from './pauses';
import { CatalogueEntry, catalogue, searchCatalogue } from './catalogue';
import { addDay, assignToDay, boardPins, createBoard, loadPins, moveInItinerary, updateBoard } from './pins';
import { isShut } from './closures';
import { Board, Pin, pinAsPlace } from '../core/pins';
import { TripStory, beTrip, makeTrip, storyReady } from './tripStories';

/**
 * A trip is ONE thing: a board (services/pins.ts: its places, days and dates) with a story (services/tripStories.ts: how they
 * travelled, what was recorded, photos, the replay). Here is what neither had: where they are staying, who is coming, and whose idea
 * a pin was. A friend is a name written on this phone, not an account; nobody is told anything until the person sends it themselves.
 */
/** Make an ordinary board a trip. Nothing on it changes. */
export const startTrip = (boardId: string) => makeTrip(boardId);

// ——— who, whose idea, and where they stay ———
const stayOf = (r: any): Stay => ({ id: r.id, name: r.name, lonlat: r.lon == null || r.lat == null ? null : [r.lon, r.lat], from: r.starts_at, to: r.ends_at, note: r.note });
export async function loadExtras(boardId: string): Promise<TripExtras> {
  const d = await getDb();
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
  await (await getDb()).runAsync('INSERT INTO trip_people (id, board_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)', f.id, boardId, f.name, f.color, Date.now());
  bumpData();
  return true;
}
/** Their pins stay on the board, as yours. */
export async function dropFriend(boardId: string, id: string): Promise<void> {
  const d = await getDb();
  await inTransaction(async () => { await d.runAsync('DELETE FROM trip_ideas WHERE board_id = ? AND person_id = ?', boardId, id); await d.runAsync('DELETE FROM trip_people WHERE board_id = ? AND id = ?', boardId, id); });
  bumpData();
}
export async function saidBy(boardId: string, pinId: string, personId: string | null): Promise<void> {
  const d = await getDb();
  if (personId) await d.runAsync('INSERT OR REPLACE INTO trip_ideas (board_id, pin_id, person_id) VALUES (?, ?, ?)', boardId, pinId, personId);
  else await d.runAsync('DELETE FROM trip_ideas WHERE board_id = ? AND pin_id = ?', boardId, pinId);
  bumpData();
}
/** Private: it is on the trip's own page and nowhere else, and in no notice, widget, postcard or photo's words. */
export async function saveStay(boardId: string, s: Omit<Stay, 'id'>, id?: string): Promise<string> {
  const d = await getDb(), now = Date.now(), key = id ?? uuid(), name = s.name.trim().slice(0, 80) || 'Somewhere to stay', to = s.from != null && s.to != null && s.to < s.from ? s.from : s.to;
  if (id) await d.runAsync('UPDATE trip_stays SET name = ?, lon = ?, lat = ?, starts_at = ?, ends_at = ?, note = ?, updated_at = ? WHERE id = ?', name, s.lonlat?.[0] ?? null, s.lonlat?.[1] ?? null, s.from, to, s.note?.trim() || null, now, id);
  else await d.runAsync('INSERT INTO trip_stays (id, board_id, name, lon, lat, starts_at, ends_at, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', key, boardId, name, s.lonlat?.[0] ?? null, s.lonlat?.[1] ?? null, s.from, to, s.note?.trim() || null, now, now);
  await inTransaction(() => changeWays(d, boardId, () => null));
  bumpData();
  return key;
}
export async function removeStay(boardId: string, id: string): Promise<void> {
  const d = await getDb();
  await inTransaction(async () => { await d.runAsync('DELETE FROM trip_stays WHERE id = ?', id); await changeWays(d, boardId, () => null); });
  bumpData();
}
/** The trip is gone, and these with it: inside the transaction that takes the rest (tripStories.ts, takeStory). */
export async function forgetExtras(d: Awaited<ReturnType<typeof getDb>>, boardId: string): Promise<void> {
  for (const t of ['trip_ideas', 'trip_people', 'trip_stays']) await d.runAsync(`DELETE FROM ${t} WHERE board_id = ?`, boardId);
  await changeWays(d, boardId, () => null);
}
/** A new trip, or changes to one: its board, its story and its people are saved together or not at all, so trying again never makes a second. Returns its board's id. */
export async function saveTrip(was: Board | null, v: { name: string; region?: string | null; from: number | null; to: number | null; who: Friend[] }): Promise<string> {
  await storyReady();
  const dates = datesFor(was, v.from, v.to), now = Date.now();
  const rest = async (d: Awaited<ReturnType<typeof getDb>>, id: string) => {
    await beTrip(d, id);
    const had = (await d.getAllAsync<{ id: string }>('SELECT id FROM trip_people WHERE board_id = ?', id)).map((r) => r.id);
    for (const p of had) if (!v.who.some((x) => x.id === p)) { await d.runAsync('DELETE FROM trip_ideas WHERE board_id = ? AND person_id = ?', id, p); await d.runAsync('DELETE FROM trip_people WHERE board_id = ? AND id = ?', id, p); }
    for (const [i, p] of v.who.slice(0, MOST_FRIENDS).entries()) if (!had.includes(p.id)) await d.runAsync('INSERT INTO trip_people (id, board_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)', p.id, id, p.name, p.color, now + i);
  };
  let id = was?.id;
  if (id) await updateBoard(id, { name: v.name, ...dates }, rest); else id = (await createBoard({ name: v.name, region: v.region ?? null, ...dates }, rest)).id;
  bumpData();
  return id;
}

// ——— the person's own backup file ———
export interface ExtraRows { stays?: any[]; people?: any[]; ideas?: any[] }
export async function exportExtras(): Promise<ExtraRows> {
  const d = await getDb();
  return { stays: await d.getAllAsync('SELECT * FROM trip_stays'), people: await d.getAllAsync('SELECT * FROM trip_people'), ideas: await d.getAllAsync('SELECT * FROM trip_ideas') };
}
const MOST_STAYS = 100;
/** Additive: what is on this phone already stays as it is. After the boards and pins, whose ids here `boardFor` and `pinFor` give. Held to what the app itself would let in. */
export async function restoreExtras(x: ExtraRows, boardFor: (id: string) => string | null, pinFor: (id: string) => string | null): Promise<void> {
  const d = await getDb(), num = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? v : null), now = Date.now();
  const word = (v: any, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n).trim() : ''), day = (v: any) => { const n = num(v); return n != null && n >= 0 && n < 4_102_444_800_000 ? Math.floor(n / DAY_MS) * DAY_MS : null; };
  const spot = (r: any): LonLat | null => { const lon = num(r.lon), lat = num(r.lat); return lon != null && lat != null && Math.abs(lon) <= 180 && Math.abs(lat) <= 90 ? [lon, lat] : null; };
  const on = async (t: string, b: string) => d.getAllAsync<any>(`SELECT * FROM ${t} WHERE board_id = ?`, b);
  await inTransaction(async () => {
    for (const r of x.stays ?? []) {
      const name = word(r?.name, 80), b = r?.id && name ? boardFor(String(r.board_id)) : null;
      if (!b || (await on('trip_stays', b)).length >= MOST_STAYS) continue;
      const at = spot(r), from = day(r.starts_at), to = day(r.ends_at);
      await d.runAsync('INSERT OR IGNORE INTO trip_stays (id, board_id, name, lon, lat, starts_at, ends_at, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', String(r.id).slice(0, 80), b, name, at?.[0] ?? null, at?.[1] ?? null, from, from != null && to != null && to < from ? from : to, typeof r.note === 'string' ? r.note.slice(0, 1000) : null, num(r.created_at) ?? now, num(r.updated_at) ?? now);
    }
    for (const r of x.people ?? []) {
      const b = r?.id && /^#[0-9A-F]{6}$/i.test(r.color) ? boardFor(String(r.board_id)) : null, f = b ? newFriend(await on('trip_people', b), word(r.name, 24), String(r.id).slice(0, 80)) : null;
      if (b && f) await d.runAsync('INSERT OR IGNORE INTO trip_people (id, board_id, name, color, created_at) VALUES (?, ?, ?, ?, ?)', f.id, b, f.name, r.color, num(r.created_at) ?? now);
    }
    for (const r of x.ideas ?? []) {
      const b = r?.person_id ? boardFor(String(r.board_id)) : null, p = b && pinFor(String(r.pin_id)), who = String(r?.person_id).slice(0, 80);
      if (b && p && (await on('trip_people', b)).some((y) => y.id === who)) await d.runAsync('INSERT OR IGNORE INTO trip_ideas (board_id, pin_id, person_id) VALUES (?, ?, ?)', b, p, who);
    }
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
/** Changes to a trip's days, one after another: two at once would each find a day missing, and each make it. */
let line: Promise<unknown> = Promise.resolve();
const inTurn = <R>(f: () => Promise<R>): Promise<R> => { const run = line.then(f); line = run.catch(() => {}); return run; };
/** Put a place on the trip's day `i`, making the days up to it when the board hasn't got them yet. Null: on no day. */
export const putOnDay = (boardId: string, pinId: string, i: number | null): Promise<void> => inTurn(() => place(boardId, pinId, i));
export const goEarlier = (boardId: string, pinId: string): Promise<void> => inTurn(() => moveInItinerary(boardId, pinId, -1));
/** Places an official page says are closed (services/closures.ts) stay on the board, and aren't put on a day unless the person does it. */
export const shutPins = (pins: Pin[]): Pin[] => pins.filter((p) => isShut(pinAsPlace(p)));
async function place(boardId: string, pinId: string, i: number | null): Promise<void> {
  if (i == null) return assignToDay(boardId, pinId, null);
  const own = () => loadPins().then((s) => s.days.filter((d) => d.boardId === boardId).sort((a, b) => a.ord - b.ord));
  let days = await own();
  while (days.length <= i) { await addDay(boardId, `Day ${days.length + 1}`); days = await own(); }
  await assignToDay(boardId, pinId, days[i].id);
}
/**
 * Share the places that are on no day out over the trip's days, with the splitting the boards always had (core/boardDays.ts) and the
 * shortest days that fit them all. Staying in one place, each day goes out from there and back; otherwise it moves on each day. A day
 * somebody has filled is left as they made it, a day they fly on stays free, and a place that is closed is left out. Returns how many places were put on a day.
 */
export const makeDays = (boardId: string, legs: StoryLeg[], stays: Stay[], here: LonLat | null): Promise<number> => inTurn(() => shareOut(boardId, legs, stays, here));
async function shareOut(boardId: string, legs: StoryLeg[], stays: Stay[], here: LonLat | null): Promise<number> {
  const s = await loadPins(), board = s.boards.find((b) => b.id === boardId);
  if (!board) return 0;
  const plan = tripPlan(board, s.days, s.entries, boardPins(s, boardId), legs, stays), shut = new Set(shutPins(plan.pins)), pins = plan.pins.filter((p) => !shut.has(p));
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
  for (const [k, d] of full.entries()) for (const id of d.pinIds) await place(boardId, id, slots[k]);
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
type Ways = Record<string, Record<string, Kept>>;
const kept = (w: unknown): Ways => (w && typeof w === 'object' && !Object.keys(w).some((k) => k.includes('|')) ? (w as Ways) : {});
/** The ways kept for one trip, changed inside a transaction. They are where it goes, so they go when it does. */
async function changeWays(d: Awaited<ReturnType<typeof getDb>>, boardId: string, f: (had: Record<string, Kept>) => Record<string, Kept> | null): Promise<void> {
  const row = await d.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', WAYS);
  let all: Ways = {}; try { all = kept(row && JSON.parse(row.v)); } catch { /* begun again */ }
  const next = f(all[boardId] ?? {});
  if (!next && !row) return;
  if (next) all[boardId] = next; else delete all[boardId];
  await d.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', WAYS, JSON.stringify(all));
}
/**
 * Look for the road of each leg in the road squares already on this phone. No server is asked for anything about a trip that is being
 * planned, whatever build this is. A leg with a square missing has no road: it is drawn as dots. What is found is kept with the trip.
 */
export async function findWays(boardId: string, legs: Leg[], wanted: () => boolean = () => true): Promise<Record<string, Kept>> {
  const was = kept(await kvGet<unknown>(WAYS, {}))[boardId] ?? {}, now: Record<string, Kept> = {};
  const { keptDrive } = require('./phoneRoutes') as typeof import('./phoneRoutes');
  let news = false;
  for (const l of legs.slice(0, KEPT)) {
    const k = keyOf(l);
    if (was[k]) { now[k] = was[k]; continue; }
    if (haversine(l[0], l[1]) < STILL) continue;
    const r = await keptDrive(l[0], l[1], wanted).catch(() => null);
    if (!wanted()) return now;
    if (r) { now[k] = { line: (await inSteps('measuring a trip', simplifySteps(r.line, 12)))!, m: Math.round(r.distance), s: Math.round(r.duration) }; news = true; }
  }
  const d = await getDb();
  // not for a trip that was taken away meanwhile
  if (news && wanted()) { await inTransaction(async () => { if (await d.getFirstAsync('SELECT board_id FROM trip_stories WHERE board_id = ?', boardId)) await changeWays(d, boardId, () => now); }); bumpData(); }
  return now;
}
/** The roads for each leg. `look`: work out those that aren't known yet, from what is on the phone; otherwise only those kept already. */
export function useWay(boardId: string, legs: Leg[], look = false): Way {
  const key = legs.map(keyOf).join('/'), [got, setGot] = useState<Record<string, Kept>>({}), [looking, setLooking] = useState(true), version = useApp((s) => (look ? 0 : s.dataVersion));
  useEffect(() => {
    let on = true;
    (async () => {
      setLooking(true);
      const had = kept(await kvGet<unknown>(WAYS, {}))[boardId] ?? {};
      if (on) setGot(had);
      if (look && on && legs.length) { const x = await findWays(boardId, legs, () => on); if (on) setGot(x); }
    })().catch(() => {}).finally(() => { if (on) setLooking(false); });
    return () => { on = false; };
  }, [boardId, key, look, version]);
  return useMemo(() => {
    const has = legs.map((l) => got[keyOf(l)] ?? null);
    return { lines: legs.map((l, i) => has[i]?.line ?? (haversine(l[0], l[1]) < STILL ? [l[0], l[1]] : null)), looking, metres: has.reduce((n, x) => n + (x?.m ?? 0), 0), seconds: has.reduce((n, x) => n + (x?.s ?? 0), 0), known: has.filter(Boolean).length };
  }, [key, got, looking]);
}

// ——— the days they went ———
/** What was recorded on this trip, a day at a time where it happened, as Journeys draws a day. Only read: the journeys stay as they are. */
export function useTripDays(story: TripStory): { date: string; day: Day }[] {
  const [days, setDays] = useState<{ date: string; day: Day }[]>([]);
  useEffect(() => { let on = true; tripDays(story).then((x) => { if (on) setDays(x); }, () => {}); return () => { on = false; }; }, [story]);
  return days;
}
export async function tripDays(story: Pick<TripStory, 'legs'>): Promise<{ date: string; day: Day }[]> {
  const d = await getDb(), out = new Map<string, JourneyRow[]>();
  for (const l of story.legs) {
    if (!l.journeyId || l.missing || l.start == null) continue;
    const j = await d.getFirstAsync<JourneyRow>('SELECT id, started_at, ended_at, status, role, distance_m, new_m, repeat_m, title, error, route, places, purpose, note, activity, steps, photos, moving_ms, est_ms FROM journeys WHERE id = ?', l.journeyId);
    if (j) { const k = dayAt(l.start, l.startTz); out.set(k, [...(out.get(k) ?? []), j]); }
  }
  return [...out].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, items]) => {
    items.sort((a, b) => a.started_at - b.started_at);
    return { date, day: { key: `trip:${date}`, start: new Date(items[0].started_at).setHours(0, 0, 0, 0), items } };
  });
}
