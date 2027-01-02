import { useSyncExternalStore } from 'react';
import { LonLat, haversine } from '../core/geo';
import { FollowView, Following, Fix, Way, joinAt, startFollowing, stepFollow, viewFollow, wayOf } from '../core/followLine';
import { Watch, movingUntil, newWatch, stepWatch } from '../core/moving';
import { SharedDrive, isLoop } from '../core/sharedDrive';
import { EVERY } from './everyReading';
import { onForget } from '../state/forget';
import { onAccountChange } from '../state/accountChange';

/**
 * The drive being followed on the main map, in memory only. It listens to the phone's position by itself while the app is in front, and to the
 * readings kept for a recording when there is one. It never starts, stops or changes a recording, and asks nobody anything.
 */
export interface FollowNow { id: string; drive: SharedDrive; way: Way; is: Following; view: FollowView; here: LonLat | null; /** the car is moving: nothing on the screen can be pressed */ moving: boolean; problem: string | null }
let now: FollowNow | null = null, watch: Watch = newWatch(), last: { t: number; heading: number | null } | null = null, stopListening: (() => void) | null = null, /** when the last good live position came */ heard = 0;
const subs = new Set<() => void>();
const set = (x: FollowNow | null) => { now = x; subs.forEach((f) => f()); };
export const following = () => now;
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useFollowDrive = () => useSyncExternalStore(subscribe, following, following);

export function followDrive(id: string, drive: SharedDrive, here: LonLat | null): void {
  stopFollowing();
  const way = wayOf(drive), is = startFollowing(joinAt(way, here, isLoop(drive)));
  watch = newWatch(); last = null; heard = 0;
  set({ id, drive, way, is, view: viewFollow(way, is, here), here, moving: false, problem: null });
  listen();
}
export function stopFollowing(): void { stopListening?.(); stopListening = null; if (now) set(null); }
onForget(stopFollowing); onAccountChange(stopFollowing);

function listen() {
  let over = false, sub: { remove(): void } | null = null;
  const L = require('expo-location') as typeof import('expo-location');
  const hear = (l: import('expo-location').LocationObject) => { if (!over) onPosition(l.timestamp, { lonlat: [l.coords.longitude, l.coords.latitude], acc: l.coords.accuracy ?? null, speed: l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : null, heading: l.coords.heading != null && l.coords.heading >= 0 ? l.coords.heading : null }); };
  // nothing that goes wrong here may reach the recording, which is saving these same readings
  const beside = (require('./tracking') as typeof import('./tracking')).onLiveFixes((ls) => { try { for (const l of ls) hear(l); } catch { /* the next one */ } });
  const timer = setInterval(() => { if (now?.moving && Date.now() >= movingUntil(watch.fastAt, last?.t ?? null)) set({ ...now, moving: false }); }, 2000);
  (timer as any).unref?.();
  stopListening = () => { over = true; clearInterval(timer); sub?.remove(); beside(); };
  L.watchPositionAsync({ accuracy: L.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: EVERY, mayShowUserSettingsDialog: false }, hear).then((x) => { if (over) x.remove(); else sub = x; }).catch(() => { if (!over && now) set({ ...now, problem: 'This phone isn’t giving the app its position. Check that location is on and allowed.' }); });
}
/** The same reading can come by both ways: a second time it says nothing. */
export function onPosition(t: number, f: Fix): void {
  if (!now || (last && t <= last.t + 500)) return;
  last = { t, heading: f.heading };
  watch = stepWatch(watch, { t, lat: f.lonlat[1], lon: f.lonlat[0], speed: f.speed, acc: f.acc });
  const good = (f.acc ?? 0) <= 80, here = good ? f.lonlat : now.here;
  // where to join it was worked out from the last place the phone knew, which can be from before they came here: again with the first live
  // one, and when it leaps further than anything drives. Not because they come nearer: then it would change its mind on the way there
  const leap = good && (!heard || !now.here || haversine(now.here, f.lonlat) > 300 + (70 * (t - heard)) / 1000);
  if (good) heard = t;
  const is = stepFollow(now.way, now.is.phase === 'to' && leap ? startFollowing(joinAt(now.way, f.lonlat, isLoop(now.drive))) : now.is, f);
  set({ ...now, is, here, view: viewFollow(now.way, is, here, (f.speed ?? 0) > 2.5 ? f.heading : null), moving: Date.now() < movingUntil(watch.fastAt, t), problem: null });
}
/** Near enough to get onto it without a maps app. */
export const NEAR_M = 400;
export const isNear = (x: Pick<FollowNow, 'view' | 'here'>) => !!x.here && !!x.view.back && haversine(x.here, x.view.back.at) < NEAR_M;
