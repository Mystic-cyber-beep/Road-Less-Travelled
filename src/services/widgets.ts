import * as FileSystem from 'expo-file-system/legacy';
import * as Location from 'expo-location';
import { AppState, Platform } from 'react-native';
import { Breath, fitRadius, MiniMapBaseRoad, MiniMapRoad, renderMiniMapAsync, toBase64Async } from '../core/miniMap';
import { MAIN_CLASSES, tileKeyFor, Way } from '../core/roads';
import { LonLat, haversine } from '../core/geo';
import { getDb, latestPoint, kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { deviceLocale, fmtKm, setUnits } from '../theme';
import type { RoadWidgetProps } from '../widgets/types';
import { isAutoActive } from './autoTrack';
import { during, notePhase } from './diagnostics';
import { MapPref, mapIsNight } from './mapStyle';
import { waysIn } from './roadData';
import { accountTimes, onAccountChange } from '../state/accountChange';

/**
 * Keeps the home-screen widgets up to date: status, distance, controls and the mini map.
 * Cheap updates (status, distance) happen often. The maps are a lot of work for a phone (minutes, with a
 * week of driving in a city), so they are never drawn while a trip is being recorded or while the app is open:
 * that held up presses on Finish (Samsung, 30 Dec 2026). They are drawn when the app is left, and given up at
 * once if it is opened again or a trip starts; what was finished is kept, and the rest is drawn next time.
 */
let timer: ReturnType<typeof setTimeout> | null = null;
let wantMap = false;
let lastMapAt = 0;
/** Maps somebody asked for while they couldn't be drawn. */
let owed = false;
/** Something on the maps changed since a half-finished set was begun. */
let startOver = false;
class NotNow extends Error {}
/** The maps on the home screen show where the one before has been: gone at once, and drawn again when the app is left. */
onAccountChange(() => { mapsNow = null; begun = null; idea = null; lastMapAt = 0; updateWidgetsSoon(0, true); });
const mapsMayBeDrawn = () => !store.get().recording && AppState.currentState !== 'active' && AppState.currentState !== 'inactive';

export function updateWidgetsSoon(delayMs = 1500, redrawMap = false) {
  if (process.env.JEST_WORKER_ID) return; // automated tests call widgetProps directly
  wantMap = wantMap || redrawMap;
  if (redrawMap) startOver = true;
  // the app has been left, which is when the widget is looked at: Android may not run this app's timers again for a
  // while, or at all once a trip has ended. (Starting up, 4 s, does wait.)
  if (AppState.currentState === 'background' && delayMs < 4000) return refreshNow(false);
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    const map = wantMap;
    wantMap = false;
    updateWidgets(map).catch((e) => noteStatus(`update failed: ${String(e?.message ?? e)}`));
  }, delayMs);
  (timer as any).unref?.();
}

let progressAt = 0;
/** While recording: fixes arrive every few seconds, but the widgets only need the distance now and then. */
export function updateWidgetsProgress() {
  if (Date.now() - progressAt < 60_000) return;
  progressAt = Date.now();
  updateWidgetsSoon();
}

export function refreshWidgetsOnLeave() {
  if (process.env.JEST_WORKER_ID) return;
  refreshNow(Date.now() - lastMapAt > 15 * 60_000);
}
function refreshNow(redraw: boolean) {
  if (timer) { clearTimeout(timer); timer = null; }
  const map = wantMap || redraw;
  wantMap = false;
  updateWidgets(map).catch((e) => noteStatus(`update failed: ${String(e?.message ?? e)}`));
}

let moduleError: string | null = null;
function widgetsModule(): typeof import('../widgets') | null {
  try {
    return require('../widgets');
  } catch (e: any) {
    moduleError = String(e?.message ?? e);
    return null;
  }
}

export interface WidgetStatus { at: number; error: string | null }
/** The last widget update and what went wrong, if anything (shown on the help screen). */
async function noteStatus(error: string | null) {
  await kvSet('widgetStatus', { at: Date.now(), error } satisfies WidgetStatus).catch(() => {});
}
export const widgetStatus = () => kvGet<WidgetStatus | null>('widgetStatus', null);

/** `asked`: somebody pressed Refresh, so the maps are drawn with the app open (never during a trip). */
export async function updateWidgets(redrawMap = false, asked = false) {
  const w = widgetsModule();
  if (!w) {
    if (Platform.OS === 'android' || Platform.OS === 'ios') await noteStatus(`widgets unavailable: ${moduleError}`);
    return; // no widgets on this platform
  }
  const dir = await widgetFolder(w.widgetsDirectory);
  // Background tasks can run before bootstrap(): pick up the saved km/miles choice.
  setUnits((await kvGet<{ units?: 'auto' | 'km' | 'mi' }>('settings', {})).units ?? 'auto');
  // remembered across launches, so opening the app doesn't redraw maps that are still fresh
  if (!lastMapAt) lastMapAt = await kvGet<number>('widgetMapAt', 0);
  const stale = Date.now() - lastMapAt > 6 * 3600_000;
  if (AppState.currentState !== 'active') await require('./tracking').measureUnwatched().catch(() => {});
  let maps = await kvGet<WidgetMaps | null>('widgetMaps', null);
  if (maps && !maps.lightSquare) maps = null; // drawn by an older version
  mapsNow = dir ? maps : null;
  if (!dir) {
    // No shared folder for images: still update the text and buttons, just without a map.
    mapError = 'no folder for widget images';
    maps = null;
  } else if (redrawMap || owed || stale || !maps) {
    const whose = accountTimes(), allowed = () => whose === accountTimes() && (asked ? !store.get().recording : mapsMayBeDrawn());
    owed = true;
    if (redrawMap && drawing) startOver = true;
    // one set at a time: on a slow phone they used to pile up, a new one every minute
    if (allowed() && !drawing) {
      drawing = true;
      try {
        await tell(w, dir); // first what is true now: the maps can take minutes, and a saved trip kept its Stop all that time
        const t0 = Date.now();
        mapsNow = await during('widget maps', () => drawMaps(dir, allowed));
        owed = startOver; // something changed while they were being drawn: once more, next time
        lastMapAt = Date.now();
        await kvSet('widgetMapAt', lastMapAt).catch(() => {});
        notePhase('widget maps drawn', Date.now() - t0);
        mapError = null;
      } catch (e: any) {
        // keep the previous map; remember why, for the help screen
        if (!(e instanceof NotNow)) { owed = false; mapError = `map: ${String(e?.message ?? e)}`; lastMapAt = Date.now(); await kvSet('widgetMapAt', lastMapAt).catch(() => {}); }
      } finally { drawing = false; }
    }
  }
  await tell(w, dir);
  await noteStatus(mapError);
}
let mapError: string | null = null, drawing = false;
/** The newest finished set of maps: an update that began before it was drawn must not bring back the older, deleted one. */
let mapsNow: WidgetMaps | null = null;
async function tell(w: typeof import('../widgets'), dir: string | null) {
  const badge = Platform.OS === 'ios' && dir ? await ensureBadge(dir) : null;
  const props = await widgetProps(() => mapsNow);
  w.updateRoadWidgets({ ...props, badge }); // nothing is waited for between reading the trip and saying it
}

/**
 * The folder the widgets read images from. expo-widgets reports it, but on Android that value can
 * come back empty; it is always the app's files folder + "ExpoWidgets", which the app can create.
 * (On iPhone it must be the shared app-group folder, so there's no fallback there.)
 */
async function widgetFolder(reported: string | null | undefined): Promise<string | null> {
  let dir = reported || (Platform.OS === 'android' && FileSystem.documentDirectory ? `${FileSystem.documentDirectory}ExpoWidgets/` : null);
  if (!dir) return null;
  if (!dir.endsWith('/')) dir += '/';
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  return dir;
}

/** iPhone widgets can only show images from the shared folder: put the road badge there once. */
async function ensureBadge(dir: string): Promise<string | null> {
  const file = `${dir.endsWith('/') ? dir : `${dir}/`}road-badge-v1.png`;
  try {
    const info = await FileSystem.getInfoAsync(file);
    if (!info.exists) {
      const { BADGE_PNG_BASE64 } = require('../widgets/badgeData');
      await FileSystem.writeAsStringAsync(file, BADGE_PNG_BASE64, { encoding: FileSystem.EncodingType.Base64 });
    }
    return file;
  } catch {
    return null;
  }
}

type WidgetMaps = { light: string; dark: string; lightSquare: string; darkSquare: string };

/**
 * A widget shows one picture while the phone is light and another while it is dark. With maps set to always
 * day or always night (services/mapStyle.ts), both are the same picture. On Automatic it follows the phone,
 * as the rest of the widget does.
 */
export const widgetMaps = (m: WidgetMaps | null, pref: MapPref) => ({
  mapLight: (mapIsNight(pref, false) ? m?.dark : m?.light) ?? null,
  mapDark: (mapIsNight(pref, true) ? m?.dark : m?.light) ?? null,
  mapLightSquare: (mapIsNight(pref, false) ? m?.darkSquare : m?.lightSquare) ?? null,
  mapDarkSquare: (mapIsNight(pref, true) ? m?.darkSquare : m?.lightSquare) ?? null,
});

export async function widgetProps(given: WidgetMaps | null | (() => WidgetMaps | null)): Promise<RoadWidgetProps> {
  const db = await getDb();
  const mine = await db.getFirstAsync<{ m: number }>('SELECT COALESCE(SUM(len), 0) AS m FROM explored WHERE user_id = ?', store.get().me.id);
  let on: boolean, next: Awaited<ReturnType<typeof ideaFor>>;
  do next = await ideaFor((on = !!store.get().recording)); while (on !== !!store.get().recording); // it began or ended meanwhile
  // The trip is read last, after everything that is waited for. Two updates can overlap (Pause, then Finish): read
  // first, the slower one could end by saying Stop about a trip that was over.
  const s = store.get(), rec = s.recording, auto = s.autoTrack, maps = typeof given === 'function' ? given() : given;
  const autoOn = isAutoActive(auto);
  const secondary = !auto.enabled ? '' : autoOn ? 'Pause' : 'Resume';
  const secondaryUrl = autoOn ? 'roadlesstravelled://track?action=pause' : 'roadlesstravelled://track?action=resume';
  const base = {
    badge: null as string | null,
    secondary,
    secondaryUrl,
    ...widgetMaps(maps, s.mapPref),
    explored: fmtKm(mine?.m ?? 0),
    ...next,
    autoLine: !auto.enabled ? '' : autoOn ? 'Auto on · ready' : auto.pausedUntil
      ? `Auto paused until ${new Date(auto.pausedUntil).toLocaleTimeString(deviceLocale(), { hour: 'numeric', minute: '2-digit' })}` : 'Auto paused',
  };
  const stop = { action: 'Stop', actionUrl: 'roadlesstravelled://track?action=stop' };
  const start = { action: 'Start', actionUrl: 'roadlesstravelled://track?action=start' };

  // short texts: they have to fit a 1×1 widget
  if (rec?.auto?.phase === 'checking') {
    return { ...base, ...stop, mode: 'checking', headline: 'Moving…', status: 'Checking', sub: 'checking for a drive' };
  }
  if (rec) {
    const paused = rec.state === 'paused';
    return {
      ...base,
      ...stop,
      mode: 'recording',
      headline: paused ? 'Paused' : fmtKm(s.live.distance),
      status: paused ? 'Paused' : 'Recording',
      sub: rec.auto ? 'this drive · auto' : 'this drive',
    };
  }
  const explored = fmtKm(mine?.m ?? 0);
  if (auto.enabled && !autoOn) return { ...base, ...start, mode: 'paused', headline: explored, status: 'Auto paused', sub: 'explored' };
  if (autoOn) return { ...base, ...start, mode: 'auto', headline: explored, status: 'Auto on', sub: 'explored' };
  return { ...base, ...start, mode: 'idle', headline: explored, status: 'Ready', sub: 'explored' };
}

let idea: { at: number; v: Awaited<ReturnType<typeof whereNext>> } | null = null;
/** Choosing the idea looks through every place nearby. No widget shows one during a trip, so it isn't chosen then. */
async function ideaFor(recording: boolean) {
  if (recording) return idea?.v ?? { idea: 'Find a new road', ideaSub: 'Wander shows new roads', ideaUrl: 'roadlesstravelled://' };
  idea = { at: Date.now(), v: await whereNext() };
  return idea.v;
}

/**
 * "Where to next?" for the large widget, from what's on the phone (no GPS, no network): the next
 * step of an adventure you started, else the closest place on your list, else a place nearby.
 */
export async function whereNext(): Promise<{ idea: string; ideaSub: string; ideaUrl: string }> {
  const s = store.get();
  const db = await getDb();
  try {
    const { listChallenges, activitySince } = require('./challenges') as typeof import('./challenges');
    const { stepDone, stepLabel, stepValue } = require('../core/challenges') as typeof import('../core/challenges');
    const c = (await listChallenges()).find((x) => x.kind !== 'family' && !x.completed_at && !x.ended && !(x.ends_at && x.ends_at < Date.now()));
    if (c) {
      const a = await activitySince(c.started_at, c.ends_at ?? undefined);
      const step = c.spec.steps.find((st) => !stepDone(st, a));
      if (step) {
        const km = (k: number) => fmtKm(k * 1000, 0);
        const v = stepValue(step, a);
        return { idea: stepLabel(step, km), ideaSub: `${c.spec.title} · ${step.kind.endsWith('_km') ? km(v) : Math.floor(v)} of ${step.kind.endsWith('_km') ? km(step.goal) : step.goal}`, ideaUrl: 'roadlesstravelled://adventures' };
      }
    }
  } catch {}
  const p = await latestPoint(s.me.id);
  const here: LonLat | null = s.live.track.length ? s.live.track[s.live.track.length - 1] : p ? [p.lon, p.lat] : null;
  // your own list first (what you chose stays yours), but an old entry today's rules reject, such as
  // a building once mapped as a lookout ("Grange Hall, 1898"), isn't put forward on the widget
  const { BUILDING_NAME_RULE } = require('../core/places') as typeof import('../core/places');
  const { isShut } = require('./closures') as typeof import('./closures');
  const wish = (await db.getAllAsync<{ title: string; category: string; lon: number; lat: number }>('SELECT title, category, lon, lat FROM discoveries WHERE user_id = ? AND wish = 1', s.me.id))
    // nor is one that is closed for now: it keeps its place on the list, and comes back here when it opens
    .filter((w) => !(w.category === 'lookout' && BUILDING_NAME_RULE.test(w.title)) && !isShut({ id: `wish:${w.title}`, name: w.title, lonlat: [w.lon, w.lat] }));
  if (wish.length) {
    const best = here ? wish.map((w) => ({ ...w, d: haversine(here, [w.lon, w.lat]) })).sort((a, b) => a.d - b.d)[0] : { ...wish[0], d: NaN };
    return { idea: best.title, ideaSub: Number.isFinite(best.d) ? `On your list · ${fmtKm(best.d, 0)} away` : 'On your list', ideaUrl: 'roadlesstravelled://discoveries' };
  }
  if (here) {
    try {
      const { nearestPlaces, cachedPlaces, boxAround, warmFromCache } = require('./places') as typeof import('./places');
      await warmFromCache(boxAround(here, 40)); // the widget may be drawn in the background, before any map was opened
      const { isSuggestable, genericName } = require('../core/places') as typeof import('../core/places');
      const { suitability, pickNext } = require('../core/quality') as typeof import('../core/quality');
      const { curatedPhoto } = require('./placeGallery') as typeof import('./placeGallery');
      const near = nearestPlaces(cachedPlaces(boxAround(here, 40)), here, 300);
      const day = Math.floor(Date.now() / 86_400_000);
      // the same recommendation gate as the app: verified or type-confirmed only, never a reported place
      const { isRecommendable } = require('./recommend') as typeof import('./recommend');
      await (require('./placeReports') as typeof import('./placeReports')).loadReports().catch(() => []);
      const pick = pickNext(near, (p) => (isRecommendable(p) ? suitability(p, !!curatedPhoto(p), isSuggestable, genericName) : -Infinity), day);
      if (pick) return { idea: pick.name!, ideaSub: `${fmtKm(pick.distance, 0)} away · tap for more ideas`, ideaUrl: 'roadlesstravelled://discoveries' };
    } catch {}
    return { idea: 'Find a new road', ideaSub: 'Wander shows new roads', ideaUrl: 'roadlesstravelled://' };
  }
  return { idea: 'Drive a new road', ideaSub: 'Wander shows them in amber', ideaUrl: 'roadlesstravelled://' };
}

/** Draw the mini maps (wide and square, light and dark) into the folder the widgets can read. */
let begun: { at: number; out: WidgetMaps; done: Set<string> } | null = null;
async function drawMaps(dir: string, allowed: () => boolean): Promise<WidgetMaps> {
  const breathe: Breath = async () => {
    if (!allowed()) throw new NotNow();
    // Android stops timers while the app is behind another, so there the phone is asked something small instead
    if (AppState.currentState === 'active') await new Promise((res) => setTimeout(res, 0));
    else await FileSystem.getInfoAsync(dir).catch(() => {});
    if (!allowed()) throw new NotNow();
  };
  // given up part-way a moment ago: what was drawn then is still right
  if (begun && (startOver || Date.now() - begun.at > 30 * 60_000)) {
    for (const f of begun.done) await FileSystem.deleteAsync(f, { idempotent: true }).catch(() => {});
    begun = null;
  }
  startOver = false;
  const s = store.get();
  const db = await getDb();
  // centre: where you are now, else the end of your latest drive, else your latest road,
  // else the phone's last known position (no GPS is switched on for this)
  let here: LonLat | null = s.live.track.length ? s.live.track[s.live.track.length - 1] : null;
  if (!here) {
    const p = await latestPoint(s.me.id);
    if (p) here = [p.lon, p.lat];
  }
  let center = here;
  if (!center) {
    const e = await db.getFirstAsync<{ lon1: number; lat1: number }>('SELECT lon1, lat1 FROM explored WHERE user_id = ? ORDER BY last_at DESC LIMIT 1', s.me.id);
    if (e) center = [e.lon1, e.lat1];
  }
  if (!center) {
    const last = await Location.getLastKnownPositionAsync().catch(() => null);
    if (last) center = here = [last.coords.longitude, last.coords.latitude];
  }
  // nothing known yet: an empty landscape (the widget says to go for a drive)
  if (!center) center = [138.6, -34.93];

  // your roads and the family's shared roads nearby (≤ 12 km)
  const dLat = 12_000 / 111_320;
  const dLon = dLat / Math.max(0.2, Math.cos((center[1] * Math.PI) / 180));
  const colors = new Map<string, string>([[s.me.id, s.me.color]]);
  for (const m of s.members) if (m.sharing) colors.set(m.userId, m.color);
  const ids = [...colors.keys()];
  const rows = await db.getAllAsync<{ user_id: string; lon1: number; lat1: number; lon2: number; lat2: number }>(
    `SELECT user_id, lon1, lat1, lon2, lat2 FROM explored
     WHERE lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ? AND user_id IN (${ids.map(() => '?').join(',')})
     LIMIT 20000`,
    center[1] - dLat, center[1] + dLat, center[0] - dLon, center[0] + dLon, ...ids,
  );
  const roads: MiniMapRoad[] = rows.map((r) => ({ a: [r.lon1, r.lat1], b: [r.lon2, r.lat2], color: colors.get(r.user_id)!, mine: r.user_id === s.me.id }));
  // a little tighter than "fit everything", so the roads fill the widget
  const radiusM = fitRadius(center, roads.filter((r) => r.mine)) * 0.9;
  const base = await baseRoads(center, radiusM * 2.2, breathe);

  const folder = dir.endsWith('/') ? dir : `${dir}/`;
  const stamp = Date.now();
  begun ??= { at: stamp, done: new Set(), out: {
    light: `${folder}map-light-${stamp}.png`,
    dark: `${folder}map-dark-${stamp}.png`,
    lightSquare: `${folder}map-light-sq-${stamp}.png`,
    darkSquare: `${folder}map-dark-sq-${stamp}.png`,
  } };
  const { out, done } = begun;
  // wide for 4×2-type widgets (~360×170), square for taller ones and iPhone large; drawn at 2×
  const shapes = [
    { w: 720, h: 340, light: out.light, dark: out.dark },
    { w: 560, h: 560, light: out.lightSquare, dark: out.darkSquare },
  ];
  for (const shape of shapes) {
    for (const dark of [false, true]) {
      const file = dark ? shape.dark : shape.light;
      if (done.has(file)) continue;
      const png = await renderMiniMapAsync({ width: shape.w, height: shape.h, center, radiusM, roads, base, here, dark, scale: 2 }, 12, breathe);
      await FileSystem.writeAsStringAsync(file, await toBase64Async(png, breathe), { encoding: FileSystem.EncodingType.Base64 });
      done.add(file);
    }
  }
  // remove older maps (new names make the widgets reload the image)
  const old = await kvGet<Partial<WidgetMaps> | null>('widgetMaps', null);
  await kvSet('widgetMaps', out);
  begun = null;
  for (const f of Object.values(old ?? {})) if (f) await FileSystem.deleteAsync(f, { idempotent: true }).catch(() => {});
  return out;
}

/** Roads around `center` from the local road cache (never downloads), for map context. */
async function baseRoads(center: LonLat, halfM: number, breathe: Breath): Promise<MiniMapBaseRoad[]> {
  const db = await getDb();
  const dLat = halfM / 111_320;
  const dLon = dLat / Math.max(0.2, Math.cos((center[1] * Math.PI) / 180));
  const keys = new Set<string>();
  const step = 0.05;
  for (let lon = center[0] - dLon; lon <= center[0] + dLon + step; lon += step)
    for (let lat = center[1] - dLat; lat <= center[1] + dLat + step; lat += step)
      keys.add(tileKeyFor(Math.min(lon, center[0] + dLon), Math.min(lat, center[1] + dLat)));
  const list = [...keys].slice(0, 36);
  if (!list.length) return [];
  const major = new Set(MAIN_CLASSES.slice(0, 5).concat(['motorway_link', 'trunk_link', 'primary_link']));
  const out: MiniMapBaseRoad[] = [];
  for (const key of list) {
    await breathe();
    const r = await db.getFirstAsync<{ data: string }>('SELECT data FROM road_tiles WHERE key = ?', key); // one at a time: together they are tens of megabytes
    if (!r) continue;
    let ways: Way[];
    try {
      ways = await waysIn(r.data);
    } catch {
      continue;
    }
    for (const w of ways) {
      if (w.c.length < 2) continue;
      const inView = w.c.some((p) => Math.abs(p[0] - center[0]) <= dLon && Math.abs(p[1] - center[1]) <= dLat);
      if (inView) out.push({ pts: w.c, major: major.has(w.h) });
    }
  }
  return out;
}
