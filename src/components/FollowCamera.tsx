import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { LocationManager, useCurrentPosition } from '@maplibre/maplibre-react-native';
import { LonLat, haversine } from '../core/geo';
import { Motion, courseOfTrack, metresPerPoint, stepMotion } from '../core/vehicleMarkers';
import { store } from '../state/store';

/** As long as the car takes to slide to its next place (MapPeople.tsx useGlide), so the two go together. */
export const STEP_MS = 840;
/** Further than this from where the map is (and than a screen or so, from high up), it goes there at once: no flight over the land between. */
const FAR_M = 3000, FAR_PT = 1000;
/** Standing still, a phone's position wanders a little: that isn't followed. */
const WANDER_M = 15;
export interface FollowMove { center: LonLat; /** the way they are going; not said until it is known */ bearing?: number; duration: number }

/**
 * The map following somebody, moved by us with each new position: to where they are, turned the way they are going, from whatever
 * height it is at. The phone's own following isn't used. It turns the map north at every position that doesn't say which way (Android,
 * also standing still), and it ends at the first slide of a finger. At most one movement for each position, none while standing still (so nothing is
 * drawn and it costs no battery), and none while nobody is looking at it: after that it is put right at once, without a flight.
 */
export function FollowCamera({ at: mapAt, zoom, held, move, turned, again, shown, still, pressed = 0 }: {
  /** where the map is now */ at(): LonLat; zoom(): number; /** a hand is on the map: it is theirs until it is off */ held(): boolean; move(m: FollowMove): void;
  /** the way they are going, when it changes */ turned?(way: number | null): void; /** the map is the page being looked at */ shown: boolean; /** less movement asked for: the car doesn't slide, so neither does the map */ still: boolean;
  /** anything new here puts the map right again (the fingers have just left it) */ again: number;
  /** how often "Follow my location" was pressed */ pressed?: number;
}) {
  const pos = useCurrentPosition(), motion = useRef<Motion | null>(null), last = useRef<{ at: LonLat; way: number | null } | null>(null);
  const go = useRef((_: 'next' | 'again' | 'back') => {}), first = useRef(true), old = useRef<typeof pos>(undefined);
  // Pressed: the map has just been taken to where the phone is now. What the map library still holds may be from before, and would pull it
  // back; and on Android, if Location was off when it asked, it only overhears what others ask for. So it asks again (nothing extra is left running).
  useEffect(() => {
    if (!pressed) return;
    const look = (p: NonNullable<typeof pos>) => { old.current = p; };
    LocationManager.addListener(look); LocationManager.removeListener(look); // it says what it holds at once
    if (Platform.OS === 'android') { LocationManager.stop(); LocationManager.start(); }
  }, [pressed]);
  go.current = (why) => {
    const track = store.get().recording ? store.get().live.track : [], c = pos === old.current ? undefined : pos?.coords;
    const at: LonLat | null = c ? [c.longitude, c.latitude] : track.length ? track[track.length - 1] : null, way = motion.current?.heading ?? courseOfTrack(track);
    if (!at || held() || !shown || AppState.currentState !== 'active') return;
    const was = last.current;
    if (why === 'next' && was && was.way === way && haversine(was.at, at) < (motion.current && !motion.current.moving ? WANDER_M : 1)) return;
    const jumps = still || why === 'back' || haversine(mapAt(), at) > Math.max(FAR_M, FAR_PT * metresPerPoint(zoom(), at[1])) || (!!was && Math.abs(was.at[0] - at[0]) + Math.abs(was.at[1] - at[1]) > 0.003); // (the last as the car itself does)
    last.current = { at, way }; turned?.(way);
    move({ center: at, ...(way == null ? {} : { bearing: way }), duration: jumps ? 0 : STEP_MS });
  };
  useEffect(() => {
    const c = pos?.coords;
    if (c) motion.current = stepMotion(motion.current, { t: pos.timestamp, lat: c.latitude, lon: c.longitude, speed: c.speed ?? null, heading: c.heading ?? null, acc: c.accuracy ?? null });
    go.current('next');
  }, [pos]);
  useEffect(() => { if (!first.current) go.current('again'); }, [again]);
  useEffect(() => { if (!first.current && shown) go.current('back'); first.current = false; }, [shown]);
  useEffect(() => { const s = AppState.addEventListener('change', (x) => { if (x === 'active') go.current('back'); }); return () => s.remove(); }, []);
  return null;
}
