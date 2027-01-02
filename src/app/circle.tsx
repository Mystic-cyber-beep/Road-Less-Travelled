import { Camera, CameraRef, Layer, Map } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MapSource } from '../components/MapSource';
import { LittleScene } from '../components/LittleScene';
import { BIG, Chips, Go, Sky, usePage } from '../components/PosterPage';
import { areaShape, metresWide } from '../components/SmallSteps';
import { useReduceMotion } from '../components/TripMap';
import { IconButton, T } from '../components/ui';
import { REACH, areaWords, extentOf } from '../core/circle';
import type { LonLat } from '../core/geo';
import { ring } from '../core/smallWalks';
import { viewOf } from '../core/tripStory';
import { NIGHT } from '../core/posterMap';
import { Circles, circles } from '../services/smallSteps';
import { useApp } from '../state/store';
import { deviceLocale, unitsAreMiles } from '../theme';
import { MapCredit } from '../components/Sky';

/** Your circle: the ground you've covered, from the first few steps, growing a week or a month at a time. */
export default function YourCircle() {
  const poster = usePage(), c0 = poster, insets = useSafeAreaInsets(), still = useReduceMotion();
  const { width, height } = useWindowDimensions(), wide = width > height;
  const version = useApp((s) => s.dataVersion);
  const [data, setData] = useState<Circles | null>(null), [what, setWhat] = useState<'walk' | 'all'>('walk');
  const [at, setAt] = useState<number | null>(null), [playing, setPlaying] = useState(false), [head, setHead] = useState(230), [foot, setFoot] = useState(180);
  const cam = useRef<CameraRef>(null);
  useFocusEffect(useCallback(() => { let on = true; circles().then((c) => { if (!on) return; setData(c); setWhat((w) => (w === 'walk' && !c.walk.stages.length && c.all ? 'all' : w)); }).catch(() => {}); return () => { on = false; setPlaying(false); }; }, [version]));
  const c = data ? (what === 'all' && data.all ? data.all : data.walk) : null, last = Math.max(0, (c?.stages.length ?? 1) - 1), s = Math.min(at ?? last, last);
  useEffect(() => { if (!playing) return; const id = setTimeout(() => { if (s >= last) { setPlaying(false); setAt(null); } else setAt(s + 1); }, 1300); return () => clearTimeout(id); }, [playing, s, last]);

  const top = wide ? 90 : head, under = wide ? 30 : foot, room = { width: wide ? width - 360 : width, height: Math.max(120, height - under - top) };
  const view = useMemo(() => {
    if (!c?.stages.length) return null;
    const first = c.patches.find((p) => p.area && p.stage <= s), pts = extentOf(c, s); // and room for the words above it
    const v = viewOf(first?.area && pts.length < 8 ? ring(first.area, 2) : pts, room, 48, 18.5);
    if (!v) return null;
    const px = 360 / (512 * 2 ** v.zoom), down = (under - top) / 2;
    return { zoom: v.zoom, center: [v.center[0] + (wide ? 180 : 0) * px, v.center[1] - down * px * Math.cos((v.center[1] * Math.PI) / 180)] as LonLat };
  }, [c, s, room.width, room.height, under, top]);
  useEffect(() => { if (view) { if (still) cam.current?.jumpTo(view); else cam.current?.easeTo({ ...view, duration: 900, easing: 'ease' }); } }, [view, still]);
  const shapes = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: (c?.patches ?? []).flatMap((p): GeoJSON.Feature[] => p.area ? areaShape(p.area, { s: p.stage })
    : p.line!.length > 1 ? [{ type: 'Feature', properties: { s: p.stage }, geometry: { type: 'LineString', coordinates: p.line! } }] : []) }), [c]);

  const back = <IconButton icon="arrow-back" label="Back" size={52} bg={c0.panel} color={c0.ink} onPress={() => router.back()} style={{ position: 'absolute', left: insets.left + 14, top: insets.top + 10 }} />;
  const pad = { paddingHorizontal: 20, paddingTop: insets.top + 76 }, sky = c0.look.skyText;
  if (!data) return <View style={{ flex: 1, backgroundColor: c0.look.land }}><Sky width={width} height={300} />{back}</View>;
  if (!c?.stages.length || !view) return (
    <View style={{ flex: 1, backgroundColor: c0.look.land }}>
      <LittleScene width={width} height={height} marker="walk" color={c0.line} horizon={0.5} feet={0.9} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, gap: 8, ...pad }}>
        <T color={sky} style={{ ...BIG, fontSize: 54, lineHeight: 54 }}>Your circle.</T>
        <T color={sky} style={{ fontSize: 18, lineHeight: 26, fontWeight: '600' }}>It starts with a walk of any size. A few laps of a garden is a good circle.</T>
      </View>
      {back}
    </View>
  );
  const when = (from: number, long = true) => { const d = new Date(from); return c.by === 'month' ? d.toLocaleDateString(deviceLocale(), { month: 'long', year: 'numeric' }) : `${long ? 'Week of ' : ''}${d.toLocaleDateString(deviceLocale(), { day: 'numeric', month: 'long' })}`; };
  const size = areaWords(c.stages[s].area, unitsAreMiles()), started = areaWords(c.stages[0].area, unitsAreMiles()), lat = view.center[1];
  const metres = what === 'walk' ? REACH.walk * 2 : REACH.drive * 2, now = ['==', ['get', 's'], s], then = ['<', ['get', 's'], s], poly = ['==', ['geometry-type'], 'Polygon'], line = ['==', ['geometry-type'], 'LineString'];
  const layers = (id: string, when: any[], color: string) => [
    <Layer key={`${id}a`} id={`circle-${id}-area`} type="fill" filter={['all', when, poly] as any} paint={{ 'fill-color': color, 'fill-opacity': 0.06, 'fill-antialias': false }} />,
    <Layer key={`${id}l`} id={`circle-${id}-line`} type="line" filter={['all', when, line] as any} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': color, 'line-opacity': 0.5, 'line-width': metresWide(metres, lat, 6) }} />,
  ];
  return (
    <View style={{ flex: 1, backgroundColor: c0.look.land }}>
      <View style={{ flex: 1 }} accessible accessibilityRole="image" accessibilityLabel={`Map of the ground you’ve covered up to ${when(c.stages[s].from)}: ${size}.`}>
        <Map style={{ flex: 1 }} mapStyle={poster.mapStyle} onDidFailLoadingMap={poster.onMapFail} logo={false} attribution={false} compass={false} scaleBar={false} touchRotate={false} touchPitch={false}>
          <Camera ref={cam} initialViewState={view} />
          <MapSource id="circle" data={shapes}>{[...layers('then', then, c0.look.id === 'gulf' ? c0.look.sea : c0.look === NIGHT ? NIGHT.toExplore : c0.look.id === 'dark' ? '#6FB79D' : c0.look.text), ...layers('now', now, c0.line)]}</MapSource>
        </Map><MapCredit left bottom={foot + 4} />
      </View>
      <Sky width={width} height={head + (wide ? 40 : 100)} />
      <View onLayout={(e) => setHead(Math.round(e.nativeEvent.layout.height))} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, gap: 6, ...pad, ...(wide ? { paddingTop: insets.top + 12, paddingLeft: insets.left + 84 } : {}) }}>
        <T cap={1.25} color={sky} style={{ ...BIG, fontSize: wide || width < 350 ? 34 : 46, lineHeight: wide || width < 350 ? 37 : 47 }}>{size[0].toUpperCase() + size.slice(1)}.</T>
        <T color={sky} style={{ fontSize: 17, lineHeight: 23, fontWeight: '700' }} cap={1.35}>{s !== last ? when(c.stages[s].from) : last ? `Your circle. It started at ${started}, ${c.by === 'month' ? `in ${when(c.stages[0].from)}` : `in the week of ${when(c.stages[0].from, false)}`}.` : 'Your circle, so far.'}</T>
      </View>
      {back}
      <View onLayout={(e) => setFoot(Math.round(e.nativeEvent.layout.height))} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingBottom: insets.bottom + 14, gap: 10, ...(wide ? { left: undefined, width: 360 } : {}) }}>
        {data.all && data.walk.stages.length ? <Chips list={[['walk', 'On foot', 'walk'], ['all', 'With drives', 'car-sport']] as const} value={what} onPick={(k) => { setPlaying(false); setAt(null); setWhat(k); }} /> : null}
        {last ? <Go title={playing ? 'Pause' : 'Watch it grow'} icon={playing ? 'pause' : 'play'} onPress={() => { if (playing) setPlaying(false); else { if (s >= last) setAt(0); setPlaying(true); } }} /> : null}
        <View style={{ alignSelf: 'flex-start', backgroundColor: c0.panel, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 }}><T variant="small" cap={1.25} color={c0.ink}>Only you see this. Trips the phone didn’t record aren’t in it.</T></View>
      </View>
    </View>
  );
}
