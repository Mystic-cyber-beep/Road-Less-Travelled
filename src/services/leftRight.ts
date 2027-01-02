import { useSyncExternalStore } from 'react';
import type { Steps } from '../core/bySteps';
import { LonLat, haversine, lineLength, decodePolyline, bboxOf, expandBBox } from '../core/geo';
import { Call, Dir, Going, callWords, newGoing, step, turnsSteps } from '../core/leftRight';
import { clearSteps } from '../core/lampClear';
import { THEMED_KINDS } from '../core/places';
import type { RoadNetwork } from '../core/roads';
import { OWN, getDb, kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { areaNetwork, cachedTileKeys, missingTiles, tilesAlongTrack, tilesAround } from './roadData';
import { leanTrip } from './longTrip';
import { inSteps } from './pauses';
import { onDriveProgress } from './roadPrefetch';
import { exploredIdSet } from './stats';
import { onLiveFixes } from './tracking';
import { hasWhere, hush as hushVoice, outLoud, voiceToUse } from './voice';

/**
 * "Left, right or straight" while it is on the screen. It listens to the recording that is already running
 * (it never starts another), works on the phone, and says nothing once the screen is left.
 */
const KEY = 'leftRight';
export interface Prefs { /** the app offers a way before junctions */ calls: boolean; dirt: boolean }
interface Kept extends Partial<Prefs> { /** the trips made this way, newest last */ ids?: string[] }
const read = () => kvGet<Kept>(KEY, {});
export const leftRightPrefs = async (): Promise<Prefs> => { const k = await read(); return { calls: k.calls ?? true, dirt: k.dirt ?? false }; };
export const setLeftRightPrefs = async (p: Prefs) => kvSet(KEY, { ...(await read()), ...p });
const remember = async (id: string) => { const k = await read(); if (!k.ids?.includes(id)) await kvSet(KEY, { ...k, ids: [...(k.ids ?? []), id].slice(-300) }); };
export const wasLeftRight = async (id: string) => !!(await read()).ids?.includes(id);

// ───────────────────────── the voice (only in builds that have one)
interface Speech { speak(id: string, text: string, o: Record<string, unknown>): Promise<void> | void; stop(): Promise<void> | void }
const native = <T,>(name: string): T | null => { try { return require('expo-modules-core').requireOptionalNativeModule(name) as T | null; } catch { return null; } };
let speech: Speech | null | undefined;
export const hasVoice = () => hasWhere() || !!(speech === undefined ? (speech = native<Speech>('ExpoSpeech')) : speech);
let n = 0;
/** A calm voice, a little slower than usual. A phone that can't speak changes nothing else. */
function say(text: string) {
  if (!hasVoice()) return;
  const mine = ++n, go = (voice?: string) => speech!.speak(`left-right-${mine}`, text, { language: 'en-AU', rate: 0.92, ...(voice ? { voice } : {}) });
  // in the voice chosen for directions, while the phone has it
  voiceToUse().catch(() => undefined).then(async (v) => { if (mine !== n || outLoud(text, v, 0.92)) return; try { await go(v); } catch (e) { if (!v) throw e; await go(); } }).catch(() => {});
}
const hush = () => { n++; if (hasWhere()) hushVoice(); else if (hasVoice()) Promise.resolve().then(() => speech!.stop()).catch(() => {}); };
/** The screen stays on while this is open, where the phone allows it. */
function awake(on: boolean) { const k = native<{ activate(t: string): Promise<void>; deactivate(t: string): Promise<void> }>('ExpoKeepAwake'); if (k) Promise.resolve().then(() => (on ? k.activate(KEY) : k.deactivate(KEY))).catch(() => {}); }

// ───────────────────────── going
export interface View { journeyId: string | null; call: Call | null; /** metres of road new to them so far (drives) */ newM: number; /** null: not looked yet. false: no road map here, so the app only draws */ roads: boolean | null; calls: boolean }
const OFF: View = { journeyId: null, call: null, newM: 0, roads: null, calls: false };
let view = OFF, g: Going = newGoing(), net: RoadNetwork | null = null, explored: ReadonlySet<string> = new Set(), prefs: Prefs = { calls: false, dirt: false };
let looked: { p: LonLat; at: number; all: boolean } | null = null, looking = false, off: (() => void) | null = null, session = 0;
const subs = new Set<() => void>();
const set = (v: Partial<View>) => { view = { ...view, ...v }; subs.forEach((f) => f()); };
export const leftRightView = () => view;
export const useLeftRight = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, leftRightView, leftRightView);

/** Start listening to the trip being recorded. `mayCall`: someone other than the driver, or a voice, is there to use it. */
export async function beginLeftRight(mayCall: boolean): Promise<void> {
  const rec = store.get().recording;
  if (!rec || view.journeyId === rec.journeyId) return;
  endLeftRight();
  const mine = ++session, id = rec.journeyId;
  set({ ...OFF, journeyId: id });
  off = onLiveFixes((fixes) => { for (const f of fixes) onSpot({ t: f.timestamp, p: [f.coords.longitude, f.coords.latitude], speed: f.coords.speed ?? null, acc: f.coords.accuracy ?? null }); });
  awake(true);
  await remember(id).catch(() => {});
  prefs = await leftRightPrefs().catch(() => prefs);
  const mineSet = await exploredIdSet([store.get().me.id]).catch(() => new Set<string>());
  // the road already covered on this trip (someone came back to the screen): counted, never called
  const pts = await (await getDb()).getAllAsync<{ t: number; lat: number; lon: number; acc: number | null; speed: number | null }>('SELECT t, lat, lon, acc, speed FROM points WHERE journey_id = ? ORDER BY t', id).catch(() => []);
  if (mine !== session) return;
  explored = mineSet;
  if (pts.length) {
    const line = pts.map((p): LonLat => [p.lon, p.lat]);
    const known = await areaNetwork([...await cachedTileKeys(tilesAlongTrack(line))]).catch(() => null);
    if (mine !== session) return;
    // hours of it already: a little at a time, while the trip goes on
    const past = await inSteps('new positions', (function* (): Steps<Going> {
      let past = newGoing();
      for (const [i, p] of pts.entries()) { if (i % 20 === 0) yield; past = step(past, { t: p.t, p: [p.lon, p.lat], speed: p.speed, acc: p.acc }, known, mineSet, { walk: rec.activity === 'walk', dirt: false, calls: false }).g; }
      return past;
    })(), () => mine !== session);
    if (!past) return;
    if (!g.last || g.last.t <= (past.last?.t ?? 0)) g = past;
    else { g = { ...g, newM: g.newM + past.newM }; past.counted.forEach((c) => g.counted.add(c)); }
    set({ newM: g.newM });
    look(line[line.length - 1], mine);
  }
  set({ calls: mayCall && prefs.calls });
}
export function endLeftRight(): void {
  if (!view.journeyId) return;
  session++; off?.(); off = null; hush(); awake(false);
  g = newGoing(); net = null; looked = null; looking = false;
  set(OFF);
}
/** Going home: nothing more is called, the line keeps being drawn. */
export function stopCalls() { hush(); g = { ...g, call: null }; set({ calls: false, call: null }); }

/** The roads around here, if they are on the phone. They are asked for in the usual way when there is reception. */
async function look(p: LonLat, mine: number) {
  if (looking || (looked && haversine(looked.p, p) < 500 && (looked.all || Date.now() - looked.at < 15_000))) return;
  looking = true;
  try {
    const keys = tilesAround(p, 1500), miss = await missingTiles(keys);
    if (miss.length) onDriveProgress(p);
    const n = await areaNetwork(keys.filter((k) => !miss.includes(k)));
    if (mine !== session) return;
    net = n; looked = { p, at: Date.now(), all: !miss.length };
    const roads = n.near(p, 250).length > 0;
    if (roads !== view.roads) set({ roads });
  } catch { looked = { p, at: Date.now(), all: false }; } finally { if (mine === session) looking = false; }
}
function onSpot(f: { t: number; p: LonLat; speed: number | null; acc: number | null }) {
  const rec = store.get().recording;
  if (!rec || rec.journeyId !== view.journeyId || rec.state !== 'recording') return;
  look(f.p, session);
  const r = step(g, f, net, explored, { walk: rec.activity === 'walk', dirt: prefs.dirt, calls: view.calls });
  g = r.g;
  if (g.call !== view.call || Math.abs(g.newM - view.newM) >= 10) set({ call: g.call, newM: g.newM });
  if (r.said) say(callWords(r.said));
}

/** Where this trip set off from. */
export async function setOffFrom(journeyId: string): Promise<LonLat | null> {
  const p = await (await getDb()).getFirstAsync<{ lat: number; lon: number }>(`SELECT lat, lon FROM points WHERE journey_id = ? AND (acc IS NULL OR acc <= 60) AND ${OWN} ORDER BY t LIMIT 1`, journeyId);
  return p ? [p.lon, p.lat] : null;
}

// ───────────────────────── the picture at the end
export interface Shape { id: string; /** saved, and waiting for reception to know its roads */ waiting: boolean; walk: boolean; /** without what can't be seen */ line: LonLat[]; meters: number; turns: { left: number; right: number }; /** null: not worked out yet (no reception) */ newRoads: { name: string | null; dirt: boolean; m: number }[] | null; finds: { name: string; what: 'saved' | 'passed'; lonlat: LonLat }[] }
/** `stopped`: nobody waits for it any more (something newer has been saved, or the page is gone). */
export async function shapeOf(id: string, stopped?: () => boolean): Promise<Shape | null> {
  const db = await getDb();
  const j = await db.getFirstAsync<{ route: string | null; activity: string; status: string; distance_m: number; started_at: number; ended_at: number | null }>('SELECT route, activity, status, distance_m, started_at, ended_at FROM journeys WHERE id = ? AND user_id = ?', id, store.get().me.id);
  if (!j || !j.ended_at) return null;
  let saved: LonLat[][] = [], raw: LonLat[] | null = null;
  try { saved = (JSON.parse(j.route ?? '[]') as string[]).map((e) => decodePolyline(e)); } catch {}
  if (saved.flat().length < 2) raw = (await db.getAllAsync<{ lon: number; lat: number }>(`SELECT lon, lat FROM points WHERE journey_id = ? AND (acc IS NULL OR acc <= 40) AND ${OWN} ORDER BY t`, id)).map((p) => [p.lon, p.lat]);
  const walk = j.activity === 'walk', line = (await leanTrip({ id, walk, route: raw ? null : j.route, lines: raw ? [raw] : saved })).flatMap((l) => l.line);
  // the corners of the saved line; until there is one, of what is drawn
  const turns = await inSteps('measuring a trip', turnsSteps(raw ? line : saved.flat()), stopped);
  if (!turns) return null;
  let newRoads: Shape['newRoads'] = walk ? [] : null;
  if (!walk && j.status === 'complete') {
    const rows = await db.getAllAsync<{ name: string | null; way_id: number; unsealed: number; m: number }>('SELECT name, way_id, MAX(unsealed) AS unsealed, SUM(len) AS m FROM explored WHERE first_journey = ? AND user_id = ? GROUP BY COALESCE(name, way_id) ORDER BY m DESC', id, store.get().me.id);
    newRoads = rows.filter((r) => r.m >= 60).map((r) => ({ name: r.name, dirt: !!r.unsealed, m: r.m })); // less is only the corner of a road
  }
  const finds: Shape['finds'] = (await db.getAllAsync<{ title: string; lat: number; lon: number }>('SELECT title, lat, lon FROM discoveries WHERE user_id = ? AND created_at BETWEEN ? AND ? ORDER BY created_at', store.get().me.id, j.started_at, j.ended_at).catch(() => []))
    .map((d) => ({ name: d.title, what: 'saved' as const, lonlat: [d.lon, d.lat] as LonLat }));
  if (line.length > 1) try {
    const C = require('./catalogue') as typeof import('./catalogue'), b = expandBBox(bboxOf(line), 300); let far: ((p: LonLat) => boolean) | null = null; // from every part of the line at once: a long one passes hundreds of places
    for (const p of C.catalogueIn([b.minLon, b.minLat, b.maxLon, b.maxLat]).filter((x) => C.verified(x) && !THEMED_KINDS.includes(x.kind))) {
      if (finds.length >= 6 || finds.some((f) => f.name === p.name)) continue;
      far ??= await inSteps('measuring a trip', clearSteps([line], 300), stopped);
      if (!far) return null;
      if (!far(p.lonlat)) finds.push({ name: p.name ?? '', what: 'passed', lonlat: p.lonlat });
    }
  } catch {}
  return { id, waiting: j.status === 'pending', walk, line, meters: j.distance_m || lineLength(line), turns, newRoads, finds: finds.filter((f) => f.name) };
}
export type { Call, Dir };
