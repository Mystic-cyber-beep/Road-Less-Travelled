import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { LonLat } from '../core/geo';
import { EVENING, sunUp, upByClock } from '../core/sun';
import { bounded } from '../core/bounded';
import { kvGet, kvSet } from '../data/db';
import { mapState } from '../state/mapState';
import { store } from '../state/store';

/**
 * Day or night on the main map: night from six in the evening until the sun is up where the phone is, unless they have chosen to have it always by day or always by night. Not by whether the app or the phone is dark. It asks the phone for
 * nothing new: the place is the trip's, the map's, or the last one the phone knew, and with none of them it goes by the clock.
 * Only looked at while the map is mounted, once a minute, and on coming back to the app.
 */
const EVERY = 60_000, WAIT = 20_000;
let up: boolean | null = null, known: LonLat | null = null, asked = false, turning = false, clock: ReturnType<typeof setInterval> | null = null;
const subs = new Set<() => void>(), firsts = new Set<() => Promise<unknown>>();
/** Kept on this phone: what they like, on the main map and in a trip watched again. */
export type MapLight = 'auto' | 'day' | 'night';
const LIGHT = 'map:light', lights = new Set<() => void>();
let light: MapLight = 'auto', lightRead = false;
const tellLight = () => { lights.forEach((f) => f()); lookAtSun(); };
async function readLight() {
  if (lightRead) return;
  lightRead = true;
  try { const v = await kvGet<unknown>(LIGHT, 'auto'); if (v === 'day' || v === 'night') { light = v; tellLight(); } } catch { lightRead = false; }
}
export async function setMapLight(v: MapLight) { lightRead = true; light = v; tellLight(); await kvSet(LIGHT, v); }
const subLight = (f: () => void) => { lights.add(f); return () => { lights.delete(f); }; }, lightNow = () => light;
export const useMapLight = (): MapLight => { readLight(); return useSyncExternalStore(subLight, lightNow, lightNow); };
const where = (): LonLat | null => { const t = store.get().live.track; return t.length ? t[t.length - 1] : mapState.userPos ?? known; };
const isUp = () => { if (light !== 'auto') return light === 'day'; const p = where(), now = new Date(); return now.getHours() >= EVENING ? false : p ? sunUp(p, now) : upByClock(now); };
/** What has to be done before the map turns (a picture of it is laid over it, so that it fades). It never holds the turn up for long. */
export const beforeTurning = (f: () => Promise<unknown>) => { firsts.add(f); return () => { firsts.delete(f); }; };
export async function lookAtSun() {
  if (turning || isUp() === sunIsUp()) return;
  turning = true;
  try { if (AppState.currentState === 'active') await bounded(() => Promise.all([...firsts].map((f) => f().catch(() => {}))), WAIT); } catch {} finally { turning = false; }
  const next = isUp(); // (they may have taken their time)
  if (next !== up) { up = next; subs.forEach((f) => f()); }
}
const sunIsUp = () => (up ??= isUp());
function watch(f: () => void) {
  subs.add(f);
  let sub: { remove(): void } | null = null;
  if (!clock) clock = setInterval(lookAtSun, EVERY);
  sub = AppState.addEventListener('change', (s) => { if (s === 'active') lookAtSun(); });
  if (!asked) { asked = true; (require('./exploreActions') as typeof import('./exploreActions')).lastKnownPlace().then((p) => { known = p; lookAtSun(); }).catch(() => {}); }
  lookAtSun();
  return () => { subs.delete(f); sub?.remove(); if (!subs.size && clock) { clearInterval(clock); clock = null; } };
}
const always = () => () => {}, no = () => false;
/** Is it dark out, for the main map. `on`: false for every other map, which then costs nothing. */
export const useSunDown = (on: boolean): boolean => useSyncExternalStore(on ? watch : always, on ? () => !sunIsUp() : no, no);
