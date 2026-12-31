import { LinearGradient } from 'expo-linear-gradient';
import { onScreen } from '../core/chase';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bigSize } from '../core/bigType';
import { Cam } from '../core/chase';
import { LonLat } from '../core/geo';
import { sameArea, onTo, Box, Area, Free, MapName, OPENING_LEAN, RoadCell, aside, covered, dotFits, drivingArea, openingCam, standing, standsClear, unlit } from '../core/opening';
import { Look, lookOf } from '../core/posterMap';
import { getDb, kvGet, kvSet } from '../data/db';
import { Discovery } from '../services/discoveries';
import { getHere } from '../services/exploreActions';
import { Stem, ownStems, placeStems } from '../services/stems';
import { PhotoStop, photoStops } from '../services/tripStories';
import { mapState } from '../state/mapState';
import { useApp } from '../state/store';
import { useReduceMotion } from './TripMap';
import { BigFigure, FEET, LittleScene } from './LittleScene';
import { walkerOf } from '../core/vehicleMarkers';
import { useLook } from '../services/mapLook';
import { BigTitle, T } from './ui';

/** how long the opening view waits to be told where they are */
const SOON_MS = 700;
const TITLE = 'Where haven’t you been?', LINE = 'Glowing roads are yours. Go light up more.', SOON = 'Go light up somewhere new.';
/** For somebody brand new: nothing about roads they don't have yet. */
const NEW_TITLE = 'Where to first?', NEW = 'Your first road starts here.';
/** where the view opened last time, kept on this phone only, so the map is over their own roads from the first moment */
const AREA = 'home:area';

/** Where the sky ends and the words sit on it: always room for the words, even in large lettering. */
function useSkyRoom() {
  const { width, height, fontScale } = useWindowDimensions(), top = useSafeAreaInsets().top + 74;
  const wide = height < 500, max = wide ? 34 : 56, lines = height < 720 ? 1 : 2 /* on a short phone the map needs the second line's room */, line = height < 720 ? 1.15 : 1.6, big = Math.min(fontScale, 1.25);
  const words = bigSize(TITLE, width - 40, { max, lines, scale: big }) * big * 1.05 * lines + 34 * Math.min(fontScale, line);
  // the haze below the sky hides the far edge of the map: nothing worth reading or pressing sits in it
  return { top, max, lines, line, sky: Math.round(Math.max(height * 0.29, top + words + 14)), haze: Math.round(height * 0.09) };
}

/** What the map page opens to: the camera over their own part of the world, and the photos standing in it. Null until it is known, and when `on` is false. */
export function useOpening({ on, covered }: { on: boolean; /** what the button at the bottom covers */ covered: number }): { cam: Cam; free: Free; /** null: not known yet */ cells: RoadCell[] | null; /** somebody with no roads yet: where they are */ you: LonLat | null } | 'nowhere' | null {
  const { width, height } = useWindowDimensions(), still = useReduceMotion(), { sky, haze } = useSkyRoom();
  const me = useApp((s) => s.me.id), version = useApp((s) => s.dataVersion);
  const [area, setArea] = useState<Area | null>(null), [cells, setCells] = useState<RoadCell[] | null>(null), [you, setYou] = useState<LonLat | null>(null), [lost, setLost] = useState(false);
  useEffect(() => {
    if (!on) return;
    let live = true;
    (async () => {
      const last = await kvGet<{ user: string; area: Area } | null>(AREA, null).catch(() => null);
      if (live && last?.user === me) setArea((was) => was ?? last.area);
      const where = getHere({ ask: false }).catch(() => null);
      // squares of about two kilometres, so years of roads come back as a handful of numbers
      const cells = await getDb().then((d) => d.getAllAsync<RoadCell>('SELECT AVG(lon1) AS lon, AVG(lat1) AS lat, SUM(len) AS m FROM explored WHERE user_id = ? GROUP BY ROUND(lon1 * 50), ROUND(lat1 * 50)', me)).catch(() => []);
      const show = (here: LonLat | null) => {
        const near = here ?? mapState.userPos ?? (cells.length || mapState.zoom < 3 ? null : mapState.center);
        if (!live) return;
        const next = drivingArea(cells, near);
        setCells(cells); setYou(cells.length ? null : near); setLost(!next);
        if (next && cells.length) kvSet(AREA, { user: me, area: next }).catch(() => {});
        setArea((was) => (was && next && sameArea(was, next) ? was : next));
      };
      // finding where they are can take half a minute indoors, and nobody should wait for it: the map is ready
      // with their own roads after a moment, and moves over only if they turn out to be somewhere else
      let found = false;
      const wait = setTimeout(() => { if (!found) show(null); }, SOON_MS);
      const here = await where;
      found = true; clearTimeout(wait);
      show(here);
    })();
    return () => { live = false; };
  }, [on, me, version]);
  return useMemo(() => {
    if (!on) return null;
    if (!area) return lost ? 'nowhere' : null;
    const free = { left: 8, right: width - 8, top: sky + haze, bottom: Math.max(sky + haze + 90, height - covered) };
    const screen = { width, height }, lean = still ? 0 : OPENING_LEAN, cam = openingCam(area, screen, free, lean);
    // somebody new stands in it: with large text or a short phone the land moves up until their feet are clear of the cards
    const over = you ? onTo(cam, screen, you)[1] + STAND - (height - covered) : 0;
    if (over <= 0) return { cam, free, cells, you };
    const up = { ...free, top: free.top - over, bottom: free.bottom - over };
    return { cam: openingCam(area, screen, up, lean), free: up, cells, you };
  }, [on, area, cells, you, lost, width, height, sky, haze, covered, still]);
}

/** The little card about the place to light up next: big enough for its name, never big enough to be in the way. */
export function nextCard(name: string, scale: number, plain = false) {
  const k = Math.min(Math.max(scale, 1), 1.2), room = Math.max(76, Math.min(128, name.length * 8.2)), lines = name.length * 8.2 > 128 ? 2 : 1;
  return { width: Math.round((plain ? 10 : 62) + room * k + 10), height: Math.round(Math.max(plain ? 0 : 52, (17 * lines + 15) * k + 10)), plain };
}

/** The photos standing in a view. `cam` null: none. None of them stands on `names` or on their roads; until the names are known, none is shown. */
export function useStems(cam: Cam | null, free: Free, pins: Discovery[], /** their roads: one place they haven't reached stands out */ cells: RoadCell[] | null | undefined, /** the towns named on the map now */ names: readonly MapName[] | null, /** the map is in use: other places worth going to stand there too */ inUse = false, /** where their own figure stands, before there are roads */ you: LonLat | null = null): { stems: Stem[]; onGone: (id: string) => void } {
  const { width, height, fontScale } = useWindowDimensions(), version = useApp((s) => s.dataVersion);
  const [stops, setStops] = useState<PhotoStop[]>([]), before = useRef<string[]>([]), goal = useRef<string | null>(null);
  // pictures that couldn't be fetched (no reception): others take their place, until the map moves on
  const [missing, setMissing] = useState<ReadonlySet<string>>(NOTHING), onGone = useCallback((id: string) => setMissing((m) => (m.size > 60 ? m : new Set(m).add(id))), []);
  useEffect(() => { let live = true; photoStops().then((s) => { if (live) setStops(s); }, () => {}); return () => { live = false; }; }, [version]);
  const own = useMemo(() => ownStems(pins, stops), [pins, stops]);
  const key = cam ? [cam.center[0].toFixed(3), cam.center[1].toFixed(3), cam.zoom.toFixed(1), Math.round(cam.bearing), cam.pitch, width, height, free.top, free.bottom].join() : '';
  const stems = useMemo(() => {
    if (!cam || !names || cells === null) { before.current = []; return NONE; }
    const half = (360 / 2 ** cam.zoom) * (Math.max(width, height) / 512) * 1.1, tall = half * Math.cos((cam.center[1] * Math.PI) / 180);
    const size = { width, height }, blocks = [...covered(cells ?? [], names, cam, size), ...(you ? [figureBox(onTo(cam, size, you))] : [])], open = (s: Stem) => !missing.has(s.id) && standsClear(s.lonlat, cam, size, blocks);
    const places = placeStems([cam.center[0] - half, cam.center[1] - tall, cam.center[0] + half, cam.center[1] + tall]), mine = own.slice(0, 40).filter(open);
    if (!cells?.length) {
      const got = standing([...mine, ...places.filter(open)], cam, size, free, before.current);
      before.current = got.map((g) => g.id);
      return got;
    }
    // their roads, one place to go next, and at most two of their own photos on the way in
    let next: Stem | null = null;
    const room = { ...free, top: free.top + (inUse ? 56 : 0) /* clear of the strip of sky */, bottom: free.bottom - (inUse ? 44 /* and of the map's credit */ : 8) };
    const near = unlit(places.filter((s) => !missing.has(s.id) && s.name.length <= 40), cells), held = near.find((s) => s.id === goal.current); // the same place for as long as it can be shown
    for (const [s, plain] of [false, true].flatMap((p) => (held ? [held, ...near] : near).map((s): [Stem, boolean] => [s, p]))) {
      const card = nextCard(s.name, fontScale, plain), spot = aside(s.lonlat, card, cam, size, room, blocks);
      if (spot) { next = { ...s, next: { ...spot, ...card } }; break; }
    }
    if (!next && !inUse) { const s = near.find((x) => dotFits(x.lonlat, cam, size, room, blocks)); if (s) next = { ...s, next: { dx: 1, dy: -1, width: 12, height: 12, dot: true } }; }
    goal.current = next?.id ?? goal.current;
    // the others keep off the card and its line too
    const taken = next ? (([x, y]) => [{ x0: Math.min(x, x + next!.next!.dx + (next!.next!.dx < 0 ? -next!.next!.width : 0)), x1: Math.max(x, x + next!.next!.dx + (next!.next!.dx > 0 ? next!.next!.width : 0)), y0: Math.min(y, y + next!.next!.dy + (next!.next!.dy < 0 ? -next!.next!.height : 0)), y1: Math.max(y, y + next!.next!.dy + (next!.next!.dy > 0 ? next!.next!.height : 0)) }])(((q) => [width / 2 + q.x, height / 2 + q.y])(onScreen(cam, height, next.lonlat))) : [];
    const others = [...mine, ...(inUse ? places.filter((s) => s.id !== next?.id && open(s)) : [])].filter((s) => standsClear(s.lonlat, cam, size, taken));
    const got = standing(others, cam, size, free, inUse ? before.current : [], inUse ? 3 : 2);
    before.current = got.map((g) => g.id);
    return next ? [...got, next] : got;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, own, missing, cells, names, inUse, fontScale, you]);
  return { stems, onGone };
}
const NONE: Stem[] = [], NOTHING: ReadonlySet<string> = new Set();

/** How tall somebody stands on the map before they have any roads. */
const YOU = 112, /** the light at their feet, and a little land under it */ STAND = 18;
const figureBox = ([x, y]: [number, number]): Box => ({ x0: x - YOU * 0.36, x1: x + YOU * 0.36, y0: y - YOU * FEET, y1: y + 16 });
/** Somebody brand new, standing where they are: a first road starts at their feet. */
export function YouHere({ cam, at, look, covered }: { /** what the buttons cover */ covered: number; cam: Cam; at: LonLat; look: Look }) {
  const { width, height } = useWindowDimensions(), me = walkerOf(useLook()), [x, y] = onTo(cam, { width, height }, at), { sky } = useSkyRoom();
  // as tall as the land they stand on lets them be, never up among the words
  const tall = Math.min(YOU, (y - sky - 4) / FEET);
  if (tall < 48 || y + 8 > height - covered) return null; // the largest text on the smallest phone: no room to stand, and half a figure behind a card is worse than none
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: x - tall / 2, top: y - tall * FEET, width: tall, height: tall + 20 }}>
      {[tall * 0.66, tall * 0.41].map((w, i) => <View key={i} style={{ position: 'absolute', left: (tall - w) / 2, top: tall * FEET - w * 0.26, width: w, height: w * 0.52, borderRadius: w, backgroundColor: look.travel.driving, opacity: i ? 0.5 : 0.22 }} />)}
      <BigFigure marker={me === 'dot' ? 'walk' : me} size={tall} steps={4} />
    </View>
  );
}

/** Somebody brand new whose whereabouts nobody knows: standing at the start of a drawn road, until the map has somewhere real to show. */
export function FirstRoad({ bottom }: { /** what the buttons cover */ bottom: number }) {
  const { width, height } = useWindowDimensions(), { sky } = useSkyRoom(), me = walkerOf(useLook()), feet = Math.max(0.5, (height - bottom - 26) / height), horizon = Math.min(feet - 0.12, (sky + 26) / height);
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}><LittleScene width={width} height={height} marker={me === 'dot' ? 'walk' : me} color="" horizon={horizon} feet={feet} lit={false} size={Math.min(width * 0.62, height * (feet - horizon) * 0.95)} /></View>;
}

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

/** Under two lines of title the small line stands on the palest of the sky: on Red Earth's peach that takes dark words. By night that sky stops short of peach. */
const smallInk = (l: Look, low: boolean) => (low && l.id === 'red' && l.sky === lookOf('red').sky ? '#33120A' : l.skyText);

/** The painted sky over the far edge of the map, with the big words on it. It slides away as soon as the map is touched. */
export function MapSky({ look, show, driven, up, bare, dot }: { /** their roads are on the map now */ up: boolean; /** only the words: a drawn scene has its own sky */ bare?: boolean; /** the place to go next, when there is only room on the map for its dot */ dot?: string; look: Look; show: boolean; /** they have roads to light up already */ driven: boolean | null }) {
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
      {bare ? null : <><LinearGradient colors={[look.sky[0], look.sky[0], look.sky[1], end]} locations={[0, 0.34, 0.68, 1]} style={{ height: room.sky }} />
      <LinearGradient colors={[end, `${end}E0`, `${end}00`]} locations={[0, 0.4, 1]} style={{ height: haze + 1, marginTop: -1 }} /></>}
      <View style={{ position: 'absolute', top: room.top, left: 20, right: 20 }}>
        <BigTitle color={look.skyText} max={room.max} lines={room.lines}>{driven === false ? NEW_TITLE : TITLE}</BigTitle>
        <T cap={room.line} color={smallInk(look, room.lines > 1)} style={{ fontWeight: '700' }}>{driven === false ? NEW : !driven || !up ? SOON : dot ? `See the dot? ${dot}. Not\u00A0lit\u00A0yet.` : LINE}</T>
      </View>
    </Animated.View>
  );
}
