import * as FileSystem from 'expo-file-system/legacy';
import { fitRadius, MiniMapRoad, renderMiniMap, toBase64 } from '../core/miniMap';
import { LonLat } from '../core/geo';
import { getDb, kvGet, kvSet } from '../data/db';
import { store } from '../state/store';
import { fmtKm } from '../theme';
import type { RoadWidgetProps } from '../widgets/types';
import { autoTrackLabel, isAutoActive } from './autoTrack';

/**
 * Keeps the home-screen widgets up to date: status, distance, controls and the mini map.
 * Cheap updates (status, distance) happen often; the map is redrawn after a journey is
 * processed, and every couple of minutes while recording.
 */
let timer: ReturnType<typeof setTimeout> | null = null;
let wantMap = false;
let lastMapAt = 0;

export function updateWidgetsSoon(delayMs = 1500, redrawMap = false) {
  wantMap = wantMap || redrawMap;
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    const map = wantMap;
    wantMap = false;
    updateWidgets(map).catch(() => {});
  }, delayMs);
  (timer as any).unref?.();
}

function widgetsModule(): typeof import('../widgets') | null {
  try {
    return require('../widgets');
  } catch {
    return null;
  }
}

export async function updateWidgets(redrawMap = false) {
  const w = widgetsModule();
  const dir = w?.widgetsDirectory;
  if (!w || !dir) return; // no widgets on this platform
  const recording = store.get().recording;
  const stale = Date.now() - lastMapAt > (recording ? 2 * 60_000 : 6 * 3600_000);
  let maps = await kvGet<{ light: string; dark: string } | null>('widgetMaps', null);
  if (redrawMap || stale || !maps) {
    maps = (await drawMaps(dir).catch(() => null)) ?? maps;
    lastMapAt = Date.now();
  }
  w.updateRoadWidgets(await widgetProps(maps));
}

export async function widgetProps(maps: { light: string; dark: string } | null): Promise<RoadWidgetProps> {
  const s = store.get();
  const rec = s.recording;
  const auto = s.autoTrack;
  const db = await getDb();
  const mine = await db.getFirstAsync<{ m: number }>('SELECT COALESCE(SUM(len), 0) AS m FROM explored WHERE user_id = ?', s.me.id);
  const exploredLine = `${fmtKm(mine?.m ?? 0)} explored`;
  const autoOn = isAutoActive(auto);
  const secondary = !auto.enabled ? '' : autoOn ? 'Pause auto' : 'Resume auto';
  const secondaryUrl = autoOn ? 'roadlesstravelled://track?action=pause' : 'roadlesstravelled://track?action=resume';
  const base = { secondary, secondaryUrl, mapLight: maps?.light ?? null, mapDark: maps?.dark ?? null };
  const stop = { action: 'Stop', actionUrl: 'roadlesstravelled://track?action=stop' };
  const start = { action: 'Start', actionUrl: 'roadlesstravelled://track?action=start' };

  if (rec?.auto?.phase === 'checking') {
    return { ...base, ...stop, mode: 'checking', headline: 'On the move', status: 'Checking for a drive…', sub: 'Stops by itself if you’re not driving' };
  }
  if (rec) {
    const distance = rec.state === 'paused' ? 'Paused' : fmtKm(s.live.distance);
    return {
      ...base,
      ...stop,
      mode: 'recording',
      headline: distance,
      status: rec.auto ? 'Recording (automatic)' : 'Recording your drive',
      sub: rec.auto ? 'Ends by itself when you park' : exploredLine,
    };
  }
  if (auto.enabled && !autoOn) return { ...base, ...start, mode: 'paused', headline: fmtKm(mine?.m ?? 0), status: 'Auto-recording paused', sub: autoTrackLabel(auto).replace('Automatic recording paused ', 'Resumes ').replace(/^Resumes until /, 'Resumes ') };
  if (autoOn) return { ...base, ...start, mode: 'auto', headline: fmtKm(mine?.m ?? 0), status: 'Auto-recording on', sub: 'Records by itself when you drive' };
  return { ...base, ...start, mode: 'idle', headline: fmtKm(mine?.m ?? 0), status: 'Ready to explore', sub: 'of roads explored' };
}

/** Draw light and dark mini maps into the folder the widgets can read. */
async function drawMaps(dir: string): Promise<{ light: string; dark: string } | null> {
  const s = store.get();
  const db = await getDb();
  // centre: where you are now, else the end of your latest drive, else your latest road
  let here: LonLat | null = s.live.track.length ? s.live.track[s.live.track.length - 1] : null;
  if (!here) {
    const p = await db.getFirstAsync<{ lon: number; lat: number }>(
      "SELECT p.lon, p.lat FROM points p JOIN journeys j ON j.id = p.journey_id WHERE j.user_id = ? ORDER BY p.t DESC LIMIT 1",
      s.me.id,
    );
    if (p) here = [p.lon, p.lat];
  }
  let center = here;
  if (!center) {
    const e = await db.getFirstAsync<{ lon1: number; lat1: number }>('SELECT lon1, lat1 FROM explored WHERE user_id = ? ORDER BY last_at DESC LIMIT 1', s.me.id);
    if (e) center = [e.lon1, e.lat1];
  }
  if (!center) return null;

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
  const radiusM = fitRadius(center, roads.filter((r) => r.mine));
  const folder = dir.endsWith('/') ? dir : `${dir}/`;
  const stamp = Date.now();
  const out = { light: `${folder}map-light-${stamp}.png`, dark: `${folder}map-dark-${stamp}.png` };
  const track = s.recording ? s.live.track : undefined;
  for (const dark of [false, true]) {
    // 4×2 widget ≈ 340×170 pt; drawn at 2× for sharpness
    const png = renderMiniMap({ width: 680, height: 340, center, radiusM, roads, track, here, dark, scale: 2 });
    await FileSystem.writeAsStringAsync(dark ? out.dark : out.light, toBase64(png), { encoding: FileSystem.EncodingType.Base64 });
  }
  // remove older maps (new names make the widgets reload the image)
  const old = await kvGet<{ light: string; dark: string } | null>('widgetMaps', null);
  await kvSet('widgetMaps', out);
  if (old) for (const f of [old.light, old.dark]) await FileSystem.deleteAsync(f, { idempotent: true }).catch(() => {});
  return out;
}
