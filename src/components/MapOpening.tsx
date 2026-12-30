import { LinearGradient } from 'expo-linear-gradient';
import { onScreen } from '../core/chase';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bigSize } from '../core/bigType';
import { Cam } from '../core/chase';
import { LonLat } from '../core/geo';
import { Area, Free, OPENING_LEAN, RoadCell, drivingArea, openingCam, standing, unlit, STEM } from '../core/opening';
import { Look } from '../core/posterMap';
import { getDb } from '../data/db';
import { Discovery } from '../services/discoveries';
import { getHere } from '../services/exploreActions';
import { Stem, ownStems, placeStems } from '../services/stems';
import { PhotoStop, photoStops } from '../services/tripStories';
import { mapState } from '../state/mapState';
import { useApp } from '../state/store';
import { useReduceMotion } from './TripMap';
import { BigTitle, T } from './ui';

/** how long the opening view waits to be told where they are */
const SOON_MS = 700;
const TITLE = 'Where haven’t you been?', LINE = 'Glowing roads are yours. Go light up more.', NEW = 'Your first road starts here.';

/** Where the sky ends and the words sit on it: always room for the words, even in large lettering. */
function useSkyRoom() {
  const { width, height, fontScale } = useWindowDimensions(), top = useSafeAreaInsets().top + 74;
  const wide = height < 500, max = wide ? 34 : 56, lines = wide ? 1 : 2, big = Math.min(fontScale, 1.25);
  const words = bigSize(TITLE, width - 40, { max, lines, scale: big }) * big * 1.05 * lines + 34 * Math.min(fontScale, 1.6);
  // the haze below the sky hides the far edge of the map: nothing worth reading or pressing sits in it
  return { top, max, lines, sky: Math.round(Math.max(height * 0.29, top + words + 14)), haze: Math.round(height * 0.09) };
}

/** What the map page opens to: the camera over their own part of the world, and the photos standing in it. Null until it is known, and when `on` is false. */
export function useOpening({ on, frozen, covered }: { on: boolean; /** already on screen: don't move it any more */ frozen: boolean; /** what the button at the bottom covers */ covered: number }): { cam: Cam; free: Free; cells: RoadCell[] } | null {
  const { width, height } = useWindowDimensions(), still = useReduceMotion(), { sky, haze } = useSkyRoom();
  const me = useApp((s) => s.me.id), version = useApp((s) => s.dataVersion);
  const [area, setArea] = useState<Area | null>(null), [cells, setCells] = useState<RoadCell[]>([]), hold = useRef(frozen);
  hold.current = frozen;
  useEffect(() => {
    if (!on || hold.current) return;
    let live = true;
    (async () => {
      const where = getHere({ ask: false }).catch(() => null);
      // squares of about two kilometres, so years of roads come back as a handful of numbers
      const cells = await getDb().then((d) => d.getAllAsync<RoadCell>('SELECT AVG(lon1) AS lon, AVG(lat1) AS lat, SUM(len) AS m FROM explored WHERE user_id = ? GROUP BY ROUND(lon1 * 50), ROUND(lat1 * 50)', me)).catch(() => []);
      const show = (here: LonLat | null) => {
        const near = here ?? mapState.userPos ?? (cells.length || mapState.zoom < 3 ? null : mapState.center);
        if (live && !hold.current) { setCells(cells); setArea(drivingArea(cells, near)); }
      };
      // finding where they are can take half a minute indoors, and the map may be opened long before: it is ready
      // with their own roads after a moment, and moves over if their position turns up while Home still covers it
      let found = false;
      const wait = setTimeout(() => { if (!found) show(null); }, SOON_MS);
      const here = await where;
      found = true; clearTimeout(wait);
      show(here);
    })();
    return () => { live = false; };
  }, [on, me, version]);
  return useMemo(() => {
    if (!on || !area) return null;
    const free = { left: 8, right: width - 8, top: sky + haze, bottom: Math.max(sky + haze + 160, height - covered) };
    return { cam: openingCam(area, { width, height }, free, still ? 0 : OPENING_LEAN), free, cells };
  }, [on, area, cells, width, height, sky, haze, covered, still]);
}

/** The photos standing in a view. `cam` null: none. */
export function useStems(cam: Cam | null, free: Free, pins: Discovery[], /** their roads: one place they haven't reached stands out */ cells?: RoadCell[], /** the map is in use: other places worth going to stand there too */ inUse = false): { stems: Stem[]; onGone: (id: string) => void } {
  const { width, height } = useWindowDimensions(), version = useApp((s) => s.dataVersion);
  const [stops, setStops] = useState<PhotoStop[]>([]), before = useRef<string[]>([]), goal = useRef<string | null>(null);
  // pictures that couldn't be fetched (no reception): others take their place, until the map moves on
  const [missing, setMissing] = useState<ReadonlySet<string>>(NOTHING), onGone = useCallback((id: string) => setMissing((m) => (m.size > 60 ? m : new Set(m).add(id))), []);
  useEffect(() => { let live = true; photoStops().then((s) => { if (live) setStops(s); }, () => {}); return () => { live = false; }; }, [version]);
  const own = useMemo(() => ownStems(pins, stops), [pins, stops]);
  const key = cam ? [cam.center[0].toFixed(3), cam.center[1].toFixed(3), cam.zoom.toFixed(1), Math.round(cam.bearing), cam.pitch, width, height, free.top, free.bottom].join() : '';
  const stems = useMemo(() => {
    if (!cam) { before.current = []; return NONE; }
    const half = (360 / 2 ** cam.zoom) * (Math.max(width, height) / 512) * 1.1, tall = half * Math.cos((cam.center[1] * Math.PI) / 180);
    const places = placeStems([cam.center[0] - half, cam.center[1] - tall, cam.center[0] + half, cam.center[1] + tall]).filter((s) => !missing.has(s.id)), mine = own.slice(0, 40).filter((s) => !missing.has(s.id));
    const size = { width, height };
    if (cells?.length) {
      // the way in: their roads, one place to go next, and at most two of their own photos. Nothing else
      const room = { left: free.left + 34, right: free.right - 34, top: free.top + 30 /* its name stands on top of it */, bottom: free.bottom - 34 }, fits = places.filter((s) => standing([s], cam, size, room).length).slice(0, 80);
      // their own roads are the picture: a photo stands where it covers none of them, if there is such a place
      const at = cells.map((c) => onScreen(cam, height, [c.lon, c.lat]));
      const clear = fits.filter((s) => { const q = onScreen(cam, height, s.lonlat); return !at.some((r) => Math.abs(r.x - q.x) < 52 && r.y < q.y + 6 && r.y > q.y - STEM.photo - STEM.stem - 66); });
      // and it stays the same place for as long as it is in view
      const next = fits.find((s) => s.id === goal.current) ?? unlit(clear, cells) ?? unlit(fits, cells);
      goal.current = next?.id ?? goal.current;
      const got = standing([...(next ? [{ ...next, next: true }] : []), ...mine, ...(inUse ? places.filter((s) => s.id !== next?.id) : [])], cam, size, free, inUse ? [...(next ? [next.id] : []), ...before.current] : [], inUse ? 4 : next ? 3 : 2);
      before.current = got.map((g) => g.id);
      return got;
    }
    const got = standing([...mine, ...places], cam, size, free, before.current);
    before.current = got.map((g) => g.id);
    return got;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, own, missing, cells, inUse]);
  return { stems, onGone };
}
const NONE: Stem[] = [], NOTHING: ReadonlySet<string> = new Set();

/** What stays of the sky once the map is in use: a strip behind the search bar, so it is the same place looking out, not another page. */
export function MapHaze({ look, show }: { look: Look; show: boolean }) {
  const top = useSafeAreaInsets().top, at = useRef(new Animated.Value(show ? 1 : 0)).current, still = useReduceMotion();
  useEffect(() => { const a = Animated.timing(at, { toValue: show ? 1 : 0, duration: still ? 0 : 420, useNativeDriver: true }); a.start(); return () => a.stop(); }, [show]);
  const end = look.sky[2];
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, opacity: at }}>
      <LinearGradient colors={[look.sky[0], look.sky[1], end, `${end}00`]} locations={[0, 0.42, 0.7, 1]} style={{ height: top + 128 }} />
    </Animated.View>
  );
}

/** The near edge of the map melts into the paper under the buttons, so no name is ever half hidden behind one. */
export function MapGround({ look, height }: { look: Look; height: number }) {
  return <LinearGradient pointerEvents="none" colors={[`${look.land}00`, `${look.land}F2`, look.land]} locations={[0, 0.34, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height }} />;
}

/** The painted sky over the far edge of the map, with the big words on it. It slides away as soon as the map is touched. */
export function MapSky({ look, show, driven }: { look: Look; show: boolean; /** they have roads to light up already */ driven: boolean }) {
  const still = useReduceMotion(), room = useSkyRoom();
  const at = useRef(new Animated.Value(show ? 1 : 0)).current, [gone, setGone] = useState(!show);
  useEffect(() => {
    if (show) { setGone(false); at.setValue(1); return; }
    const a = Animated.timing(at, { toValue: 0, duration: still ? 0 : 420, useNativeDriver: true });
    a.start(({ finished }) => { if (finished) setGone(true); });
    return () => a.stop();
  }, [show]);
  if (gone) return null;
  const end = look.sky[2], { haze } = room;
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: room.sky + haze, opacity: at, transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [-room.sky - haze, 0] }) }] }}>
      <LinearGradient colors={[look.sky[0], look.sky[0], look.sky[1], end]} locations={[0, 0.34, 0.68, 1]} style={{ height: room.sky }} />
      <LinearGradient colors={[end, `${end}E0`, `${end}00`]} locations={[0, 0.4, 1]} style={{ height: haze + 1, marginTop: -1 }} />
      <View style={{ position: 'absolute', top: room.top, left: 20, right: 20 }}>
        <BigTitle color={look.skyText} max={room.max} lines={room.lines}>{TITLE}</BigTitle>
        <T cap={1.6} color={look.skyText} style={{ fontWeight: '700' }}>{driven ? LINE : NEW}</T>
      </View>
    </Animated.View>
  );
}
