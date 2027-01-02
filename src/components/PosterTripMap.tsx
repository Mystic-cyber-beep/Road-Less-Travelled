import { Camera, CameraRef, Images, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { Image } from 'expo-image';
import { TRACING, mapFrames } from '../services/trace';
import { LinearGradient } from 'expo-linear-gradient';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, View, useWindowDimensions } from 'react-native';
import { Steering, calmAt, facing, glidePlace, paceNow, replayCar, steer, trailAt } from '../core/calm';
import { Cam, ChasePath, ARRIVE, GLIDE, Moving, behind, calmCam, chaseCam, chaseZoom, glideOf, isSmall, metresPerPx, onScreen, pathOf, photosNear, tickOf, runAt, placeAt, unsureAt, unsureBands, wholeCam } from '../core/chase';
import { LonLat, haversine } from '../core/geo';
import { FIRST_NAME, FIRST_PLACE, FIRST_ROAD, calmNames, mix } from '../core/posterMap';
import { DASH, GOLD, MIDDLE, ONE } from '../core/litMap';
import { useApp } from '../state/store';
import { heldTip, trailPace } from '../core/trailPace';
import { lampMode, linesOf, reached } from '../core/replayLamps';
import { Row, StandingLamp, inSight, passedBy, rowSteps, standAlongSteps, standWholeSteps, viewOfChase } from '../core/standingLamps';
import { allOf, cutOut, paintSteps, paints } from '../core/roadPaint';
import { Item, MODE_INFO, Mode, Play, Speed, Timeline, advance, followZoom, frameAt, onScreenPace, splitAtDateLine, travelOf, viewOf } from '../core/tripStory';
import { useSteps, wayOf } from '../services/longTrip';
import type { Poster } from '../services/posterMap';
import { ReplayLamps } from './ReplayLamps';
import { MapSource } from './MapSource';
import { Mover, StopDot } from './TripMap';
import { MapCredit } from './Sky';

type FC = GeoJSON.FeatureCollection;
const none: FC = { type: 'FeatureCollection', features: [] };
const fc = (features: GeoJSON.Feature[]): FC => (features.length ? { type: 'FeatureCollection', features } : none);
const lines = (l: LonLat[], properties: object): GeoJSON.Feature[] => (l.length > 1 ? splitAtDateLine(l).map((coordinates) => ({ type: 'Feature', properties: { icon: 'rlt-m-prints', ...properties }, geometry: { type: 'LineString', coordinates } })) : []);
const cap = { 'line-cap': 'round', 'line-join': 'round' } as const;
const WALKER = 56, GOLD_AHEAD = '#8A5A14' /* the kerb's brown, let through: gold itself can't be seen so faintly on the pale ground */;

interface Props {
  poster: Poster; /** the map it turns to at sunset or sunrise, if the trip runs through one: made ready beforehand */ next: Poster | null; /** laid over the map while it turns (services/turning.ts) */ veil: Animated.Value; veilColor: string;
  tl: Timeline; index: number; play: Play; speed: Speed; mode: Mode;
  /** playing now (not paused, not at a stop) */
  on: boolean;
  /** the phone asks for less movement: the flat view, moved in steps */
  still: boolean;
  follow: boolean;
  /** the band of sky at the top, and what the buttons cover at the bottom */
  sky: number; bottom: number; under: number;
  onTouched: () => void; onTap: () => void;
}

/**
 * The chase view of a story, on a poster map. The map fills the space under a painted sky, so the middle of
 * the map is where the vehicle sits: the camera is told where to be four times a second and the phone's own
 * map glides between, the vehicle is an ordinary picture that never has to be placed on the map, and only the
 * last stretch of line is redrawn. A gap or a flight has no camera to follow and is shown flat, as before.
 */
export const PosterTripMap = memo(function PosterTripMap(p: Props) {
  const { look } = p.poster, { width, height } = useWindowDimensions();
  const cam = useRef<CameraRef>(null), at = useRef<Moving | null>(null), car = useRef<Steering | null>(null), was = useRef({ pos: -1, index: -1, speed: p.speed, still: p.still, follow: p.follow });
  const box = { width, height: Math.max(160, height - p.sky - p.bottom) };
  // from far out only a few names, so the road and its lamps are what is seen. The same text every time, so the map never starts again
  const calmed = useMemo(() => { const had = new WeakMap<Poster, string>(); return (x: Poster) => { let s = had.get(x); if (!s) had.set(x, (s = calmNames(x.mapStyle, wayOf(p.tl)))); return s; }; }, [p.tl]), mapStyle = calmed(p.poster);
  useEffect(() => { const x = p.next; if (!x) return; const id = setTimeout(() => calmed(x), 2500); return () => clearTimeout(id); }, [p.next, calmed]);
  const item = p.tl.items[p.index] as Item | undefined, move = item?.kind === 'move' && item.pts.length > 1 ? item : null;
  const path = useMemo(() => (move ? pathOf(move) : null), [move]), raw = move ? p.play.pos - move.at : 0;
  const f = frameAt(p.tl, p.play.pos);
  const chase = !!path && !p.still && p.follow, small = !!path && isSmall(path);
  // the chase shows the same road with its jolts smoothed out; the clock and the words stay with what was recorded
  const calm = (x: number) => (path && chase ? calmAt(path, x, p.speed) : x), o = calm(raw), here = path && chase ? placeAt(path, runAt(path, o)) : f?.p ?? null;
  const soon = (ms: number) => (path && p.on ? Math.min(path.item.len, advance(p.tl, p.play, ms * paceNow(p.tl, p.play, p.speed), p.speed).pos - path.item.at) : raw);
  const stepped = useRef(0);
  // where the vehicle is on the screen, and which way it points there: its own way, less the camera's
  const [car2, setCar] = useState({ x: 0, y: 0, turn: 0, jump: true, ms: GLIDE, late: 0 });

  // ——— the camera
  useEffect(() => {
    const w = was.current, joined = !!path && !!at.current && !small && haversine(at.current.center, path.item.pts[0].p) < metresPerPx(at.current.zoom, path.mid[1]) * 160;
    // the next part of the road starting where this one ended, or another speed: the same view, carrying on
    const steady = (w.index === p.index || joined) && w.follow === p.follow && w.still === p.still && p.play.pos >= w.pos && p.play.pos - w.pos < 1600 * p.speed;
    was.current = { pos: p.play.pos, index: p.index, speed: p.speed, still: p.still, follow: p.follow };
    if (!item || !p.follow) return;
    if (!path || p.still) { // flat, and north up: a flight, both ends of a gap, or somebody who asked for less movement
      at.current = null; car.current = null;
      const both = item.kind === 'flight' ? item.line : item.kind === 'gap' ? [item.from, item.to].filter((x): x is LonLat => !!x) : null;
      const v = both ? (steady ? null : viewOf(both, { width: box.width, height: Math.max(160, box.height - 2 * Math.max(0, p.under - 18)) }, 56, 13)) : here && { center: here, zoom: followZoom(item, p.speed) };
      if (!v) return;
      const to = { center: v.center, zoom: v.zoom, bearing: 0, pitch: 0 };
      if (p.still) { if (steady && Date.now() - stepped.current < 3000) return; stepped.current = Date.now(); cam.current?.jumpTo(to); } else cam.current?.easeTo({ ...to, duration: 1200, easing: 'ease' });
      return;
    }
    // aim a moment ahead, along what was really recorded, so the glide never has to wait
    // the end: drift up to see everywhere they went
    const whole = p.play.pos >= p.tl.total && at.current && !small ? wholeCam(p.tl, { width: box.width, height: box.height - p.under }, at.current.bearing) : null;
    if (whole) {
      const b2 = at.current!.bearing, turn = (car.current?.deg ?? b2) - b2; at.current = { ...whole, rate: 0 };
      cam.current?.easeTo({ ...whole, duration: 2600, easing: 'ease' });
      setCar({ ...onScreen(whole, box.height, placeAt(path, path.run[path.run.length - 1])), turn, jump: false, ms: 2600, late: 0 });
      return;
    }
    if (steady && at.current && small) return; // seen whole: the map keeps still
    const run = runAt(path, calm(soon(glideOf(p.speed)))), ms = p.on ? tickOf(p.speed) : 0;
    const next = calmCam(path, run, p.speed, box.width, steady ? at.current : null, ms, (p.tl.stops[p.play.next]?.at ?? p.tl.total) - p.play.pos < 2200 * p.speed), { rate: _, ...c } = next;
    at.current = next;
    const arriving = !steady && w.index >= 0 && w.index !== p.index && p.on;
    car.current = steer(steady ? car.current : null, path, run, c.zoom, p.speed, ms);
    setCar({ ...onScreen(c, box.height, glidePlace(path, run, c.zoom)), turn: car.current.deg - c.bearing, jump: !steady, ms: glideOf(p.speed), late: arriving ? ARRIVE : 0 });
    if (steady) cam.current?.easeTo({ ...c, duration: p.on ? glideOf(p.speed) : 200, easing: 'linear' });
    else if (arriving) cam.current?.easeTo({ ...c, duration: ARRIVE, easing: 'ease' });
    else cam.current?.jumpTo(c);
  }, [p.play, p.index, p.speed, p.on, p.still, p.follow, box.width, box.height]);

  // walkthrough builds only: how many frames a second the map managed while it played
  const meter = useRef(mapFrames('replay')).current;
  useEffect(() => { if (!TRACING || !p.on) return; meter.start(); return meter.stop; }, [p.on]);

  // ——— the lines
  // roads and paths are golden, by day too, as on every other map (Kara: "go with the gold"); after sunset they are lit. A train, a ferry and a flight keep their own colour
  const gilt = !!p.poster.lit, mine = useApp((s) => s.me.color);
  const inkOf = (i: Item) => (onRoads(i) ? GOLD.road : look.travel[travelOf(i.leg.mode, i.leg.role)]), goldOf = (i: Item) => (onRoads(i) ? (gilt ? 1 : 2) : 0); // 1 lit, 2 by day, 0 its own
  const color = item ? inkOf(item) : look.text, foot = move?.leg.mode === 'walk' ? 1 : 0, gold = item ? goldOf(item) : 0;
  const before = useMemo(() => p.tl.items.slice(0, p.index).flatMap((i) => (i.kind === 'gap' ? [] : lines(i.kind === 'flight' ? i.line : pathOf2(i), { color: inkOf(i), gold: goldOf(i), made: i.kind === 'flight' ? 1 : 0, foot: i.leg.mode === 'walk' ? 1 : 0 }))), [p.tl, p.index, look, gilt]);
  // under the wheels, never out in front: where the vehicle is drawn as this step begins is where the clock is (stepMs), however late the step
  const due = path && p.on ? calm(trailAt(p.tl, p.play, p.speed) - path.item.at) : o;
  // the dashes down the middle, once for a road however often they went along it (core/roadPaint.ts)
  const painted = useSteps(() => paintSteps(p.tl), [p.tl], p.tl).is, paintOf = (n: number, i: Item) => (paints(i) ? painted?.get(n) ?? allOf(pathOf(i)) : []);
  const paint = (l: { line: LonLat[] }[], i: Item) => l.flatMap((x) => lines(x.line, { paint: 1, day: gilt ? 0 : 1, color: inkOf(i), gold: 0, made: 2, foot: 0 }));
  const dashed = useMemo(() => p.tl.items.slice(0, p.index).flatMap((i, n) => paint(paintOf(n, i), i)), [p.tl, p.index, painted, look, gilt]);
  // and no sooner than the map has drawn the last of it, or a slow phone would show no trail at all (core/trailPace.ts)
  const pace = useRef(trailPace()).current, given = useRef<{ of: ChasePath | null; tip: number } | null>(null);
  given.current = heldTip(pace, given.current, path, due, !p.on || !path, Date.now());
  const tip = given.current.tip, drawnSome = useCallback(() => pace.frame(Date.now(), false), []), drawnAll = useCallback(() => pace.frame(Date.now(), true), []);
  const b = path ? behind(path, tip) : null, cut = b?.cut ?? 0;
  const cutAt = path && cut ? path.run[path.idx[cut]] : 0;
  const done = useMemo(() => fc([...before, ...(b?.done.length ? lines(b.done, { color, gold, made: 0, foot }) : [])]), [before, cut, color, gold, foot]);
  // drawn over the moving part too: going back along a road, its new gold would cover the dashes that are there already
  const dashes = useMemo(() => fc([...dashed, ...(path && cut ? paint(cutOut(paintOf(p.index, path.item), 0, cutAt), path.item) : [])]), [dashed, path, cut]);
  // the whole way, faintly: the road still to come is a quiet line on the ground, never as strong as what is behind them, and the gold covers it as they go
  const all = useMemo(() => fc(p.tl.items.flatMap((i) => (i.kind === 'gap' ? [] : lines(i.kind === 'flight' ? i.line : pathOf2(i), { color: inkOf(i), gold: goldOf(i), made: i.kind === 'flight' ? 1 : 0, foot: 0 })))), [p.tl, look, gilt]);
  const live = useMemo(() => {
    if (b && path) return fc([...lines(b.live, { color, gold, made: 0, foot }), ...paint(cutOut(paintOf(p.index, path.item), cutAt, runAt(path, tip)), path.item)]);
    if (item?.kind === 'flight' && here) return fc(lines([...item.line.slice(0, Math.floor(((p.play.pos - item.at) / item.len) * (item.line.length - 1)) + 1), here], { color, gold, made: 1, foot: 0 }));
    return none;
  }, [path, tip, item, color, gold, painted]);
  const bands = useMemo(() => (path ? fc(unsureBands(path, tip).flatMap((x) => lines(x.line, { m: x.m }))) : none), [path, cut, Math.floor(tip / (1000 * p.speed))]); // once a second is enough for the shading
  const unsure = path ? unsureAt(path, o) : null;
  const wide = (k: number) => ['interpolate', ['exponential', 2], ['zoom'], 9, ['*', ['get', 'm'], (2 * k) / metresPerPx(9, here?.[1] ?? 0)], 22, ['*', ['get', 'm'], (2 * k) / metresPerPx(22, here?.[1] ?? 0)]] as any;
  // the moving part's edge ends square, so no seam shows where it meets the finished part
  const golden = ['>=', ['get', 'gold'], 1], after = ['==', ['get', 'gold'], 1] as any, byZoom = (...a: unknown[]) => ['interpolate', ['linear'], ['zoom'], ...a] as any, MARKS = ONE.marks, seen = byZoom(MARKS, 0, 14, 1);
  const driven = ['all', golden, ['==', ['get', 'foot'], 0]] as any, walked = ['==', ['get', 'foot'], 1] as any, strolled = ['all', golden, walked] as any, other = ['all', ['==', ['get', 'made'], 0], ['==', ['get', 'gold'], 0]] as any;
  // the street as on the big map (OwnRoads), only never so thin from far out that the way they are watching is lost
  const street = ONE.street;
  // the paint too: most drives are watched from about 14, where the big map's would be a hair. Closer in it is the same
  // at the end a walk is seen from further up, and its footprints are what is left of it: a wider way, pale enough for them to be read
  const endMiddle = byZoom(...[4, 10, 14, 16, 18].flatMap((q, i) => [q, ['case', ['==', ['get', 'foot'], 1], 11, [1.5, 2.6, 4.6, 7.5, 20][i]]]));
  const dash = ONE.paint;
  // by day: the same street with a thin dark kerb instead of the light, and dashes from too far off for the paint on the road, as a drive passed on (DriveMap)
  const daily = ['==', ['get', 'gold'], 2] as any, marks = ['==', ['get', 'made'], 2] as any, dailyMarks = ['all', marks, ['==', ['get', 'day'], 1]] as any;
  const kerbAtEnd = byZoom(...ONE.street(1, ONE.kerb).slice(3).map((v: number, i: number) => (i % 2 ? ['case', ['==', ['get', 'foot'], 1], 19, v] : v)));
  const painting = (id: string) => [
    <Layer key="yd" id={`${id}-day-far`} type="line" beforeId={FIRST_PLACE} maxzoom={14} filter={dailyMarks} layout={cap} paint={{ 'line-color': mine, 'line-opacity': byZoom(MARKS, 1, 14, 0), 'line-width': ONE.far.width, 'line-dasharray': ONE.far.dashes }} />,
    // road paint: line, gap, line, in their own colour; from too far out for it there is only the light
    <Layer key="de" id={`${id}-paint-edge`} type="line" beforeId={FIRST_PLACE} minzoom={MARKS} filter={marks} layout={cap} paint={{ 'line-color': GOLD.edge, 'line-opacity': seen, 'line-width': dash(DASH.edge), 'line-dasharray': [DASH.on / DASH.edge, DASH.off / DASH.edge] }} />,
    <Layer key="d" id={`${id}-paint`} type="line" beforeId={FIRST_PLACE} minzoom={MARKS} filter={marks} layout={cap} paint={{ 'line-color': mine, 'line-opacity': seen, 'line-width': dash(1), 'line-dasharray': [DASH.on, DASH.off] }} />,
  ];
  const strong = (id: string, ends: 'round' | 'butt') => [
    // lamplight on the ground either side of the street
    <Layer key="g" id={`${id}-glow`} type="line" beforeId={FIRST_NAME} filter={after} layout={{ ...cap, 'line-cap': ends }} paint={ONE.glow as any} />,
    <Layer key="c" id={`${id}-casing`} type="line" beforeId={FIRST_PLACE} filter={other} layout={{ ...cap, 'line-cap': ends }} paint={{ 'line-color': look.travelEdge, 'line-width': byZoom(4, 4, 10, 7, 13, 10, 17, 13.5) }} />,
    <Layer key="l" id={`${id}-line`} type="line" beforeId={FIRST_PLACE} filter={other} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-width': byZoom(4, 2.2, 10, 4.2, 13, 6.4, 17, 9) }} />,
    <Layer key="y" id={`${id}-day-kerb`} type="line" beforeId={FIRST_PLACE} filter={daily} layout={{ ...cap, 'line-cap': ends }} paint={{ 'line-color': GOLD.edge, 'line-width': over ? kerbAtEnd : street(1, ONE.kerb) }} />,
    <Layer key="w" id={`${id}-foot-line`} type="line" beforeId={FIRST_PLACE} filter={strolled} layout={cap} paint={{ 'line-color': GOLD.road, 'line-width': over ? 17 : street(0.86) }} />,
    <Layer key="r" id={`${id}-street`} type="line" beforeId={FIRST_PLACE} filter={driven} layout={cap} paint={{ 'line-color': GOLD.road, 'line-width': street(1) }} />,
    <Layer key="m" id={`${id}-middle`} type="line" beforeId={FIRST_PLACE} filter={golden as any} layout={{ ...cap, 'line-cap': ends }} paint={{ ...ONE.middle, 'line-width': over ? endMiddle : street(MIDDLE) }} />,
    ...(ends === 'butt' ? painting(id) : []),
    // on foot: footprints. At the end, seen from further up, they are bigger: what is left of a walk is its footprints
    <Layer key="s" id={`${id}-steps`} type="symbol" beforeId={FIRST_PLACE} minzoom={13} filter={walked}
      layout={{ 'symbol-placement': 'line', 'symbol-spacing': over ? 21 : 30, 'icon-image': ['get', 'icon'] as any, 'icon-size': over ? 1.5 : byZoom(14, 0.5, 15, 0.6, 16, 0.78, 17, 1.2, 18, 1.8), 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }} paint={{ 'icon-opacity': over ? 1 : seen }} />,
    <Layer key="f" id={`${id}-flight`} type="line" beforeId={FIRST_PLACE} filter={['==', ['get', 'made'], 1] as any} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-width': 4, 'line-dasharray': [1, 2.2] }} />,
  ];

  // street lamps where they have been: each pops up as it is passed. Ahead there are only those of a road an earlier part went down. Given to the map again only when one does
  // the next road's are got ready while the gap before it is shown, so they can come up as it is driven
  const coming = path ? null : p.tl.items[p.index + 1], road = path ?? (coming?.kind === 'move' && coming.pts.length > 1 ? pathOf(coming) : null);
  const stood = useRef<{ tl: Timeline; row: Row } | null>(null), row = useSteps(() => road && rowSteps(p.tl, path ? p.index : p.index + 1, road, viewOfChase(road, p.speed, box.width, p.still ? followZoom(road.item, p.speed) : null), { stops: p.tl.stops.flatMap((s) => (s.stop.lonlat ? [s.stop.lonlat] : [])), lines: linesOf(p.tl), was: stood.current?.tl === p.tl ? stood.current.row : null }), [road, p.speed, p.still, box.width, p.tl], road).is;
  useEffect(() => { if (row) stood.current = { tl: p.tl, row }; }, [row]);
  const posts = row?.posts ?? NO_LAMPS;
  const seenFrom = path ? (p.still ? followZoom(path.item, p.speed) : chaseZoom(path, p.speed, box.width)) : 0;
  const lit = path ? reached(posts, runAt(path, tip) - passedBy(seenFrom, metresPerPx(seenFrom, path.mid[1]))) : 0, over = chase && !small && p.play.pos >= p.tl.total;
  const atEnd = useSteps(() => { const w = over ? wholeCam(p.tl, { width: box.width, height: box.height - p.under }, at.current?.bearing ?? 0) : null; return w && standWholeSteps(p.tl, { zoom: w.zoom, pitch: w.pitch, facing: () => w.bearing }, linesOf(p.tl)); }, [over, p.tl], over).is;
  // a gap or a flight is seen flat and from further up: fewer, over all that is in sight
  const flat = useSteps(() => {
    const both = !item || path ? null : item.kind === 'flight' ? item.line : item.kind === 'gap' ? [item.from, item.to].filter((x): x is LonLat => !!x) : null, v = both && viewOf(both, { width: box.width, height: Math.max(160, box.height - 2 * Math.max(0, p.under - 18)) }, 56, 13); if (!v) return null;
    const m = metresPerPx(v.zoom, v.center[1]), e = (box.width * m) / 222_640 / Math.max(0.05, Math.cos((v.center[1] * Math.PI) / 180)), n = (box.height * m) / 221_800;
    return standAlongSteps(p.tl.items.slice(0, p.index).flatMap((i) => (i.kind === 'move' && i.pts.length > 1 && onRoads(i) ? [pathOf(i).line] : [])), v.zoom, [v.center[0] - e, v.center[1] - n, v.center[0] + e, v.center[1] + n]);
  }, [item, path, box.width], item).is;
  // the ones before stay until the next part's are ready, so the road behind is never without
  const stretch = path ? Math.floor(runAt(path, tip) / (metresPerPx(seenFrom, path.mid[1]) * 80)) : 0, kept = useRef<StandingLamp[]>(NO_LAMPS);
  const lamps = useMemo(() => atEnd ?? (path ? (row ? inSight(row, lit, placeAt(path, runAt(path, tip))) : null) : flat) ?? kept.current, [row, lit, atEnd, flat, path, stretch]);
  useEffect(() => { kept.current = lamps; }, [lamps]);

  // ——— what stands on it
  const photos = useMemo(() => (chase ? photosNear(p.tl, p.play.pos) : []), [chase, p.tl, p.index, p.play.stop, p.play.next]);
  const near = (q: LonLat) => !here || !chase || haversine(here, q) < metresPerPx(at.current?.zoom ?? 14, here[1]) * 1600;
  const start = useMemo((): Cam => (path && !p.still ? chaseCam(path, 0, p.speed, box.width, null, 0) : { center: startOf(p.tl), zoom: 11, bearing: 0, pitch: 0 }), []);
  const rider = chase && here && !small, veil = <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: p.veil, backgroundColor: p.veilColor }} />;
  return (
    <View style={{ flex: 1, backgroundColor: look.land }}>
      <LinearGradient colors={look.sky} locations={[0, 0.5, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: p.sky + 2, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: '13%', bottom: -20, width: 70, height: 70, borderRadius: 35, backgroundColor: look.sun }} />{veil}
      </LinearGradient>
      <View style={{ position: 'absolute', top: p.sky, left: 0, right: 0, bottom: p.bottom, overflow: 'hidden' }}>
        <Map style={{ flex: 1 }} mapStyle={mapStyle} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}
          onDidFinishRenderingFrame={drawnSome} onDidFinishRenderingFrameFully={drawnAll} {...(TRACING ? { onWillStartRenderingFrame: meter.frame } : {})} onPress={p.onTap} onRegionWillChange={(e) => { if (e.nativeEvent.userInteraction) p.onTouched(); }}>
          <Camera ref={cam} initialViewState={start} />
          <Images images={STEP_PICS} />
          <MapSource id="trip-unsure" data={bands}><Layer id="trip-unsure-ground" type="line" beforeId={FIRST_ROAD} layout={cap} paint={{ 'line-color': mix(look.land, color, 0.3), 'line-width': wide(1) }} /></MapSource>
          <MapSource id="trip-all" data={all}><Layer id="trip-all-line" type="line" beforeId={FIRST_NAME} filter={['==', ['get', 'made'], 0] as any} layout={cap} paint={{ 'line-color': ['case', ['==', ['get', 'gold'], 0], ['get', 'color'], look.night ? GOLD.road : GOLD_AHEAD] as any, 'line-opacity': 0.5, 'line-width': byZoom(4, 2, 10, 3.4, 14, 5.4, 16, 8, 18, 20) }} />
            <Layer id="trip-all-flight" type="line" beforeId={FIRST_NAME} filter={['==', ['get', 'made'], 1] as any} layout={cap} paint={{ 'line-color': ['get', 'color'] as any, 'line-opacity': 0.5, 'line-width': 3.5, 'line-dasharray': [1, 2.2] }} /></MapSource>
          <MapSource id="trip-played" data={done}>{strong('trip-played', 'round')}</MapSource>
          <MapSource id="trip-now" data={live}>{strong('trip-now', 'butt')}</MapSource>
          <MapSource id="trip-paint" data={dashes}>{painting('trip-done')}</MapSource>
          {/* after the lines, so they stand in front of them; whoever is travelling is in front of everything */}
          <ReplayLamps id="trip-lamps" lamps={lamps} night={look.night} still={p.still || pace.slow()} />
          {p.tl.stops.map((s, i) => (!s.stop.lonlat || !near(s.stop.lonlat) ? null : photos.includes(i)
            ? <Marker key={`photo-${i}`} id={`trip-photo-${i}`} lngLat={s.stop.lonlat} anchor="bottom"><Standing n={i + 1} uri={s.stop.media.find((m) => m.kind === 'photo' && m.uri != null && !m.missing)!.uri!} rim={look.night ? look.text : '#FFFFFF'} /></Marker>
            : <Marker key={`stop-${i}`} id={`trip-stop-${i}`} lngLat={s.stop.lonlat} anchor="center"><StopDot n={i + 1} on={p.play.stop === i} /></Marker>))}
          {here && !chase ? <Marker id="trip-me" lngLat={here} anchor="center"><Mover mode={p.mode} size={p.mode === 'walk' ? undefined : replayCar(p.speed, false)} heading={facing(path, raw, p.speed, f!.heading)} walking={!!f?.moving && p.on && !p.still} /></Marker> : null}
        </Map><MapCredit left bottom={p.under + 6} />
        {/* the far edge of the map melts into the sky */}
        <LinearGradient pointerEvents="none" colors={[look.sky[2], `${look.sky[2]}B3`, `${look.sky[2]}00`]} locations={[0, 0.3, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: Math.round(box.height * 0.2) }} />
        {/* turning from day to dusk: over the map, under whoever is travelling */}
        {veil}
        {rider ? (
          <Drift x={car2.x} y={car2.y} ms={car2.ms} late={car2.late} jump={car2.jump || (!p.on && car2.ms <= GLIDE)} box={box}>
            <Rider speed={p.speed} mode={p.mode} glide={p.on && !car2.jump ? car2.ms : 0} heading={car2.turn} walking={!!f?.moving && p.on} doubt={unsure ? unsure / metresPerPx(at.current?.zoom ?? 16, here![1]) : 0} lean={0.5} tint={color} />
          </Drift>
        ) : null}
        {chase && small && path && here ? <SmallWalk path={path} o={o} ahead={calm(soon(glideOf(p.speed)))} box={box} speed={p.speed} mode={p.mode} heading={facing(path, raw, p.speed, f!.heading)} walking={!!f?.moving && p.on} unsure={unsure} tint={color} /> : null}
      </View>
    </View>
  );
});

const STEP_PICS = { 'rlt-m-prints': require('../../assets/markers/prints.png') as number };
const startOf = (tl: Timeline): LonLat => { const i = tl.items.find((x) => x.kind !== 'gap'); return i?.kind === 'move' ? i.pts[0].p : i?.kind === 'flight' ? i.line[0] : tl.stops.find((s) => s.stop.lonlat)?.stop.lonlat ?? [138.6, -34.9]; };
const pathOf2 = (i: Item): LonLat[] => (i.kind !== 'move' ? [] : i.pts.length > 1 ? pathOf(i).line : i.pts.map((x) => x.p));
const NO_LAMPS: StandingLamp[] = [];
const onRoads = (i: Item) => i.kind !== 'gap' && i.kind !== 'flight' && lampMode(i.leg.mode);

/** Whoever is travelling, with the ground they might really be on when the phone wasn't sure. */
function Rider({ speed, mode, heading, walking, doubt, lean, tint, glide = 0 }: { glide?: number; speed: Speed; mode: Mode; heading: number | null; walking: boolean; doubt: number; lean: number; tint: string }) {
  const size = mode === 'walk' ? WALKER : replayCar(speed), r = Math.min(190, doubt);
  return (
    <View style={{ width: 0, height: 0, alignItems: 'center', justifyContent: 'center' }}>
      {r > 12 ? <View style={{ position: 'absolute', width: r * 2, height: r * 2, borderRadius: r, backgroundColor: `${tint}33`, borderWidth: 2, borderColor: `${tint}AA`, transform: [{ scaleY: lean }] }} /> : null}
      <View style={{ position: 'absolute' }}>{mode === 'walk' || !MODE_INFO[mode].sprite || heading == null ? <Mover mode={mode} heading={heading} walking={walking} size={size} lean={(Math.acos(lean) * 180) / Math.PI} /> : <Turning mode={mode} heading={heading} size={size} glide={glide} />}</View>
    </View>
  );
}

/** The map's own "ease", so whoever is on it moves with it. */
const EASE = Easing.bezier(0.25, 0.1, 0.25, 1);
/** Slide a number to its next value over one step, by the phone itself, so nothing waits for the app. */
function useSlide(to: number, jump: boolean, duration = GLIDE) {
  const v = useRef(new Animated.Value(to)).current;
  useEffect(() => {
    if (jump) { v.setValue(to); return; }
    const a = Animated.timing(v, { toValue: to, duration, easing: duration <= GLIDE ? Easing.linear : EASE, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [to, jump, duration]);
  return v;
}
/** The vehicle's own place on the screen: near the middle, and always on its true line. */
function Drift({ late, x, y, ms, jump, box, children }: { /** the view is still on its way: seen once it is there */ late: number; x: number; y: number; ms: number; jump: boolean; box: { width: number; height: number }; children: React.ReactNode }) {
  const translateX = useSlide(x, jump, ms), translateY = useSlide(y, jump, ms), seen = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!late) { seen.setValue(1); return; }
    seen.setValue(0);
    const a = Animated.timing(seen, { toValue: 1, delay: late - 120, duration: 120, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [late]);
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', left: box.width / 2, top: box.height / 2, opacity: seen, transform: [{ translateX }, { translateY }] }}>{children}</Animated.View>;
}
/** The vehicle, swinging round instead of ticking round: the two nearest of its sixteen pictures, one fading into the other. */
function Turning({ mode, heading, size, glide }: { mode: Mode; heading: number; size: number; glide: number }) {
  const v = useSlide(heading, !glide, glide || GLIDE), k = Math.floor(heading / 22.5), f = heading / 22.5 - k;
  const pic = (n: number, opacity: number) => <View style={{ position: 'absolute', opacity, transform: [{ rotate: `${-n * 22.5}deg` }] }}><Mover mode={mode} heading={n * 22.5} size={size} /></View>;
  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate: v.interpolate({ inputRange: [-3600, 3600], outputRange: ['-3600deg', '3600deg'] }) }] }}>
      {pic(k, 1)}{pic(k + 1, f)}
    </Animated.View>
  );
}

/** A short walk seen whole. The map stands still, so the phone can slide the walker along by itself, smoothly. */
function SmallWalk({ path, o, ahead, box, speed, mode, heading, walking, unsure, tint }: { path: ChasePath; o: number; ahead: number; box: { width: number; height: number }; speed: Speed; mode: Mode; heading: number | null; walking: boolean; unsure: number | null; tint: string }) {
  const cam = useMemo(() => chaseCam(path, 0, speed, box.width, null, 0), [path, speed, box.width]);
  const place = (x: number) => onScreen(cam, box.height, placeAt(path, runAt(path, x)));
  const xy = useRef(new Animated.ValueXY(place(o))).current, last = useRef(o);
  useEffect(() => {
    const jump = o < last.current - speed || o - last.current > 1600 * speed; last.current = o;
    if (jump) xy.setValue(place(o));
    const a = Animated.timing(xy, { toValue: place(ahead), duration: ahead > o ? glideOf(speed) : 80, easing: Easing.linear, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [o, ahead, cam, box.height]);
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: box.width / 2, top: box.height / 2, transform: [{ translateX: xy.x }, { translateY: xy.y }] }}>
      <Rider speed={speed} mode={mode} heading={heading} walking={walking} doubt={unsure ? unsure / metresPerPx(cam.zoom, cam.center[1]) : 0} lean={0.67} tint={tint} />
    </Animated.View>
  );
}

/** A photo standing on its spot, upright whichever way the map is turned. */
const Standing = memo(function Standing({ n, uri, rim }: { n: number; uri: string | number; rim: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <StopDot n={n} on={false} />; // no picture to show: the number, not an empty circle
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: rim, overflow: 'hidden', backgroundColor: rim }}><Image source={uri} style={{ flex: 1 }} contentFit="cover" onError={() => setFailed(true)} /></View>
      <View style={{ width: 5, height: 26, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: rim }} />
    </View>
  );
});
