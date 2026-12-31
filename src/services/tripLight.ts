import * as Location from 'expo-location';
import { AppState } from 'react-native';
import { LonLat, decodePolyline, haversine, simplifySteps } from '../core/geo';
import { A_FEW, Steps } from '../core/bySteps';
import { FAST, movingUntil } from '../core/moving';
import { softArea } from '../core/smallWalks';
import { Scene, aroundSteps, flat, plainSteps } from '../core/unlit';
import { newMetres } from '../core/newRoad';
import { SOON, farOf, onFoot, outingsOf } from '../core/oneOuting';
import { TripRow, figureOf, mayShow, worthACard } from '../core/tripCard';
import { fmtKm } from '../core/units';
import { getDb, kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { inSteps } from './pauses';
import { cachedTileKeys, loadNetwork, tilesAround, yieldToUI } from './roadData';

/**
 * A trip's own light-up, once it is over: the way they went, drawn from what is on this phone and shown only to them. It says
 * where they went, which is known as soon as it is saved; it says nothing about which roads were new.
 */
export interface TripLight {
  ids: string[]; /** the longest of them */ main: string; end: number; name: string; scene: Scene;
  /** the one line under it */ says: string;
  /** the trip that could be its postcard */ card: string | null;
  /** it was part of an outing with more to it */ more: boolean;
  /** its roads haven't been worked out yet, and why */ wait: 'saving' | 'reception' | null;
  /** the streets round about: in the picture, given up because they took too long (or went wrong), or none on this phone to draw. Not known while it waits */ streets?: 'there' | 'given up' | 'none';
}

/** What the map was showing when Finish was pressed, so the first showing needs nothing read again while the trip is being worked through. */
let just: { id: string; line: LonLat[]; walk: boolean } | null = null;

/** Where the recording has a hole it stays a hole: no line is drawn across it. */
function* parts(line: LonLat[], walk: boolean): Steps<LonLat[][]> {
  const out: LonLat[][] = [[]];
  for (let i = 0; i < line.length; i++) { if (i % A_FEW === 0) yield; if (i && haversine(line[i - 1], line[i]) > (walk ? 150 : 600)) out.push([]); out[out.length - 1].push(line[i]); }
  return out.filter((l) => l.length > 1);
}
const atLeast = (l: LonLat[], m: number) => { for (let i = 1; i < l.length && m > 0; i++) m -= haversine(l[i - 1], l[i]); return m <= 0; };
/** Long enough to be a road on a picture. A few steps round a garden have a page of their own, which draws no exact path. */
export const canLight = (line: LonLat[], walk: boolean) => line.length > 3 && atLeast(line, walk ? 120 : 300) && !(walk && softArea(line));

/** Finish was pressed: should its light-up open? Only for somebody looking at the app, and never while the car is moving. */
export function lightNow(id: string, line: LonLat[], walk: boolean): boolean {
  const l = store.get().live;
  if (AppState.currentState !== 'active' || (!walk && Date.now() < movingUntil(l.fastAt, l.lastFixAt)) || !canLight(line, walk)) return false;
  just = { id, line, walk };
  return true;
}

/**
 * Are they going along right now, recorded or not? Asked only when a light-up is about to open by itself. From the phone's own last
 * positions: one that says it is fast, or two that are apart. It never asks for permission; when it can't be known, it isn't moving.
 */
export async function goingAlong(gap = 1500): Promise<boolean> {
  try {
    if (!(await Location.getForegroundPermissionsAsync()).granted) return false;
    const where = () => Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false }), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
    const a = await where();
    if (!a) return false;
    if ((a.coords.speed ?? 0) > FAST) return true;
    await new Promise((r) => setTimeout(r, gap));
    const b = await where(), secs = b ? (b.timestamp - a.timestamp) / 1000 : 0;
    if (!b || secs <= 0) return false;
    const far = haversine([a.coords.longitude, a.coords.latitude], [b.coords.longitude, b.coords.latitude]);
    return (b.coords.speed ?? 0) > FAST || (far > Math.max(10, b.coords.accuracy ?? 0) && far / secs > FAST);
  } catch { return false; }
}

type Row = TripRow & { id: string; title: string | null; route: string | null; started_at: number; role: string | null; photos: string | null; error: string | null };
const COLS = 'id, status, activity, purpose, distance_m, new_m, ended_at, title, route, started_at, role, photos, error';
/** The outing a trip is part of: there, a walk, and home again (core/oneOuting.ts). */
const outingWith = (rows: Row[], id: string) => outingsOf(rows).find((o) => o.some((j) => j.id === id)) ?? [];
const photosOf = (j: Row) => { try { return (JSON.parse(j.photos || '[]') as { local?: string }[]).filter((p) => p.local).length; } catch { return 0; } };

/** Every line without what can't be seen anyway. After hours of driving that is far the longest part, and it comes just as Save has been pressed: once, and with places to stop. */
function* thinSteps(lines: LonLat[][], walk: boolean): Steps<{ walk: boolean; line: LonLat[]; off: number }[]> {
  const off = walk ? 3 : 6, out: { walk: boolean; line: LonLat[]; off: number }[] = [];
  for (const l of lines) for (const x of l === just?.line ? yield* parts(l, walk) : [l]) out.push({ walk, line: yield* simplifySteps(x, off), off });
  return out;
}
let thinned = new Map<string, Promise<{ walk: boolean; line: LonLat[]; off: number }[] | null>>();

/** One trip, or with `whole` everything of the outing it was part of (a work trip is never part of one here). */
export async function tripLight(id: string, whole = false): Promise<TripLight | null> {
  const db = await getDb(), me = store.get().me.id, day = 24 * 3600_000;
  const j = await db.getFirstAsync<Row>(`SELECT ${COLS} FROM journeys WHERE id = ? AND user_id = ?`, id, me);
  if (!j?.ended_at) return null;
  const near = await db.getAllAsync<Row>(`SELECT ${COLS} FROM journeys WHERE user_id = ? AND ended_at IS NOT NULL AND started_at BETWEEN ? AND ?`, me, j.started_at - day, j.started_at + day);
  const all = outingWith(near, id).filter(mayShow), trips = whole && all.length > 1 ? all : [j], many = trips.length > 1;
  const legs = trips.map((t) => ({ t, walk: onFoot(t), lines: linesOf(t.id, t.route) })).filter((l) => l.lines.length);
  if (!legs.some((l) => canLight(l.lines.flat(), l.walk))) return null;
  // the page looks again at every save: what it has thinned already is kept, for the trips it is showing
  const keyOf = (l: (typeof legs)[number]) => `${l.t.id} ${l.walk} ${l.t.route ?? just?.line.length}`, kept = new Map(legs.map((l) => [keyOf(l), thinned.get(keyOf(l)) ?? inSteps('measuring a trip', thinSteps(l.lines, l.walk))]));
  thinned = kept;
  const lean = (await Promise.all(kept.values())).flatMap((x) => x!);
  if (!lean.length) return null;
  const thin = (await inSteps('measuring a trip', plainSteps(lean, 80)))!;
  const here = thin[0].line[0], runs = thin.map((l) => l.line.map((p) => flat(here, p))), walk = legs.every((l) => l.walk), scene: Scene = { mode: walk ? 'walk' : 'drive', here, road: [], dim: [], lit: [], runs, foot: thin.map((l) => l.walk) };
  const waiting = trips.filter((t) => t.status !== 'complete'), ready = !waiting.length;
  const cards = trips.filter((t) => worthACard(t, photosOf(t))).sort((a, b) => newMetres(b) - newMetres(a)), main = [...trips].sort((a, b) => b.distance_m - a.distance_m)[0];
  let says = '';
  if (ready && many) { // as the day's own page puts it
    const far = farOf(trips);
    says = `${[far.driven >= 50 ? `${fmtKm(far.driven)} driven` : '', far.walked >= 50 ? `${fmtKm(far.walked)} walked` : ''].filter(Boolean).join(', ')}.`;
  } else if (ready) {
    const first = !walk ? await db.getFirstAsync<{ n: number; at: number | null }>("SELECT COUNT(*) AS n, MIN(started_at) AS at FROM journeys WHERE user_id = ? AND status = 'complete' AND COALESCE(activity, 'drive') != 'walk' AND started_at < ?", me, j.started_at) : null;
    // the number the trip's page and its postcard have, from the same place (core/tripCard.ts)
    const f = figureOf(j, j.role === 'passenger', { drives: first?.n ?? 0, days: first?.at ? (j.started_at - first.at) / 86_400_000 : 0 });
    says = f ? `${f.figure} ${f.tail.replace('I’d', 'you’d')}.` : `${fmtKm(j.distance_m)}. Good to be out there.`;
  }
  return {
    ids: trips.map((t) => t.id), main: main.id, end: Math.max(...trips.map((t) => t.ended_at!)), name: many ? 'One outing' : j.title?.trim() || (walk ? 'Your walk' : 'Your drive'), scene, says,
    card: cards[0]?.id ?? null, more: !many && all.length > 1, wait: ready ? null : waiting.some((t) => t.error) ? 'reception' : 'saving',
  };
}
/** The saved route; before there is one, the line as the map had it, all in one. */
function linesOf(id: string, route: string | null): LonLat[][] {
  let lines: LonLat[][] = [];
  try { lines = route ? (JSON.parse(route) as string[]).map((e) => decodePolyline(e)).filter((l) => l.length > 1) : []; } catch { /* as if there were none */ }
  return !lines.length && just?.id === id && just.line.length > 1 ? [just.line] : lines;
}

// ───────────────────────────────────────────── once each

/** As components/PostcardOffer.tsx keeps it: the end of the last trip asked about. */
const POSTCARD_ASKED = 'postcard:asked';
const KEY = 'tripLight', FOR = 48 * 3600_000;
let saving: Promise<unknown> = Promise.resolve();
/**
 * The last outing, if it is over and none of it has been watched: trips that saved themselves, or whose roads came after the page was
 * closed. Drive, walk and drive home is one: it plays once, never three times. It is over when they are back where it began, or
 * when nothing new has started for half an hour. Only the last one, only for two days, and never work: that isn't anyone's adventure.
 * Gives back its last trip.
 */
export async function lightDue(now = Date.now()): Promise<string | null> {
  if (store.get().recording) return null;
  const rows = await (await getDb()).getAllAsync<Row>(`SELECT ${COLS} FROM journeys WHERE user_id = ? AND ended_at IS NOT NULL AND ended_at > ? ORDER BY started_at DESC LIMIT 20`, store.get().me.id, now - FOR);
  const o = outingsOf(rows).pop(), last = o?.[o.length - 1];
  if (!o || !last || last.ended_at! > now + 60_000 || o.some((t) => t.status !== 'complete')) return null;
  const own = o.filter(mayShow), seen = (await kvGet<{ seen?: string[] }>(KEY, {})).seen ?? [];
  if (!own.length || o.some((t) => seen.includes(t.id))) return null;
  const legs = own.map((t) => linesOf(t.id, t.route));
  if (!own.some((t, i) => canLight(legs[i].flat(), onFoot(t)))) return null;
  const a = linesOf(o[0].id, o[0].route)[0]?.[0], z = linesOf(last.id, last.route).flat().pop(); // never pop the line itself: it may be the map's own
  const home = !!a && !!z && haversine(a, z) < 300 && !(o.length === 1 && onFoot(last)); // round and back on foot may be from the car
  return home || now - last.ended_at! > SOON ? own[own.length - 1].id : null;
}
/** It has begun to play. Its page leads to the postcard, so that isn't asked about again on Home. */
export const lightSeen = (t: TripLight) => (saving = saving.catch(() => {}).then(async () => {
  const seen = (await kvGet<{ seen?: string[] }>(KEY, {})).seen ?? [];
  await kvSet(KEY, { seen: [...seen.filter((x) => !t.ids.includes(x)), ...t.ids].slice(-40) });
  await kvSet(POSTCARD_ASKED, Math.max(t.end, await kvGet<number>(POSTCARD_ASKED, 0)));
}));
/** Is there really something to put on its postcard, once its ends and their home are left out? Asked when the light-up is over: it reads other trips too. */
export async function hasPostcard(t: TripLight): Promise<boolean> {
  if (!t.card) return false;
  const c = await (require('./tripCard') as typeof import('./tripCard')).tripCard(t.card);
  return !!c && (c.way.length > 0 || c.photos.length > 0);
}
/** The streets round about, faintly, if it was a small enough trip and this phone has them. `over`: nobody is waiting for them any more. */
async function streetsRound(x: TripLight, over: () => boolean): Promise<Scene | null> {
  const pts = x.scene.runs!.flat(), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  if (Math.max(w, h) > 6000) return null;
  const east = 111_320 * Math.cos((x.scene.here[1] * Math.PI) / 180), mid: LonLat = [x.scene.here[0] + (Math.max(...xs) + Math.min(...xs)) / 2 / east, x.scene.here[1] + (Math.max(...ys) + Math.min(...ys)) / 2 / 110_900];
  const keys = tilesAround(mid, Math.max(w, h) / 2 + 300), have = [...(await cachedTileKeys(keys))];
  if (!have.length || have.length > 6 || over()) return null;
  const net = await loadNetwork(have, over); await yieldToUI();
  if (over()) return null;
  // only the roads that can be in the picture: somebody who has been everywhere has tens of thousands
  const far = Math.max(150, Math.hypot(w, h)) * 3.5 + 500, y = far / 110_900, z = far / east;
  const done = await (await getDb()).getAllAsync<{ piece_id: string }>('SELECT piece_id FROM explored WHERE user_id = ? AND lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ?', store.get().me.id, mid[1] - y, mid[1] + y, mid[0] - z, mid[0] + z);
  await yieldToUI();
  const streets = over() ? null : await inSteps('building the road map', aroundSteps(net, x.scene, new Set(done.map((r) => r.piece_id))), over);
  return streets && { ...x.scene, ...streets };
}

/**
 * A trip's light-up as its page shows it (app/lit/[id].tsx). `look` whenever something has been saved: while the trip is being worked
 * out it is shown waiting, as often as that changes. Finished, it is shown once, with its streets if they come within `soon`, and that is
 * the end of it: the lamps begin then, and the picture doesn't change while they do. Streets that didn't come in time are let go: at most a square
 * already being read is read to its end, a little at a time.
 */
export function watchTripLight(id: string, whole: boolean, show: (t: TripLight | null) => void, soon = 2500) {
  let on = true, found = false, asked = 0;
  return {
    look: async (): Promise<void> => {
      if (found) return;
      const mine = ++asked, t = await tripLight(id, whole).catch(() => null);
      if (!on || found || mine !== asked) return;
      if (!t || t.wait) return show(t);
      found = true;
      let late = false, clock: ReturnType<typeof setTimeout> | undefined;
      const scene = await Promise.race([streetsRound(t, () => late || !on).catch(() => { late = true; return null; }), new Promise<null>((r) => { clock = setTimeout(() => { late = true; r(null); }, soon); })]);
      clearTimeout(clock);
      if (on) show({ ...t, scene: scene ?? t.scene, streets: scene ? 'there' : late ? 'given up' : 'none' });
    },
    stop: () => { on = false; },
  };
}
