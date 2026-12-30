import { Camera, CameraRef, Layer, Map } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MapSource } from '../components/MapSource';
import { BIG, Figure, areaShape, metresWide, walkInk } from '../components/SmallSteps';
import { useReduceMotion } from '../components/TripMap';
import { Topo } from '../components/art';
import { Button, IconButton, Row, T } from '../components/ui';
import { REACH, areaWords, extentOf } from '../core/circle';
import { LonLat, simplify } from '../core/geo';
import { ring } from '../core/smallWalks';
import { viewOf } from '../core/tripStory';
import { Circles, circles } from '../services/smallSteps';
import { useApp } from '../state/store';
import { MAP_STYLES, MAP_STYLE_FALLBACK, deviceLocale, unitsAreMiles, useTheme } from '../theme';

/** Your circle: the ground you've covered, from the first few steps, growing a week or a month at a time. */
export default function YourCircle() {
  const t = useTheme(), insets = useSafeAreaInsets(), still = useReduceMotion();
  const { width, height } = useWindowDimensions(), wide = width > height;
  const version = useApp((s) => s.dataVersion);
  const [data, setData] = useState<Circles | null>(null), [what, setWhat] = useState<'walk' | 'all'>('walk');
  const [at, setAt] = useState<number | null>(null), [playing, setPlaying] = useState(false), [panel, setPanel] = useState(300), [failed, setFailed] = useState(false);
  const cam = useRef<CameraRef>(null);
  useFocusEffect(useCallback(() => { circles().then((c) => { setData(c); setWhat((w) => (w === 'walk' && !c.walk.stages.length && c.all ? 'all' : w)); }).catch(() => {}); return () => setPlaying(false); }, [version]));
  const c = data ? (what === 'all' && data.all ? data.all : data.walk) : null, last = Math.max(0, (c?.stages.length ?? 1) - 1), s = Math.min(at ?? last, last);
  useEffect(() => { if (!playing) return; const id = setTimeout(() => { if (s >= last) { setPlaying(false); setAt(null); } else setAt(s + 1); }, 1300); return () => clearTimeout(id); }, [playing, s, last]);

  const side = wide ? width * 0.5 : 0, room = { width: width - side, height: Math.max(140, height - (wide ? 0 : panel) - insets.top - 40) };
  const view = useMemo(() => {
    if (!c?.stages.length) return null;
    const first = c.patches.find((p) => p.area && p.stage <= s), pts = extentOf(c, s);
    const v = viewOf(first?.area && pts.length < 8 ? ring(first.area, 2) : pts, room, 48, 18.5);
    if (!v) return null;
    const px = 360 / (512 * 2 ** v.zoom), down = ((wide ? 0 : panel) - insets.top - 40) / 2;
    return { zoom: v.zoom, center: [v.center[0] + (side / 2) * px, v.center[1] - down * px * Math.cos((v.center[1] * Math.PI) / 180)] as LonLat };
  }, [c, s, room.width, room.height, panel]);
  useEffect(() => { if (view) { if (still) cam.current?.jumpTo(view); else cam.current?.easeTo({ ...view, duration: 900, easing: 'ease' }); } }, [view, still]);
  const shapes = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: (c?.patches ?? []).flatMap((p): GeoJSON.Feature[] => p.area ? areaShape(p.area, { s: p.stage })
    : p.line!.length > 1 ? [{ type: 'Feature', properties: { s: p.stage }, geometry: { type: 'LineString', coordinates: simplify(p.line!, what === 'walk' ? 6 : 15) } }] : []) }), [c, what]);

  const back = <IconButton icon="arrow-back" label="Back" size={52} bg={t.overlay} onPress={() => router.back()} style={{ position: 'absolute', left: insets.left + 12, top: insets.top + 10 }} />;
  if (!data) return <View style={{ flex: 1, backgroundColor: t.header }}>{back}</View>;
  if (!c?.stages.length || !view) return (
    <View style={{ flex: 1, backgroundColor: t.header, justifyContent: 'center', padding: 28, gap: 12 }}>
      <Topo width={width} height={height} seed={17} color={t.headerText} opacity={0.12} />
      <Figure size={120} />
      <T color={t.headerText} style={BIG}>Your circle</T>
      <T color={t.headerText} style={{ fontSize: 18, lineHeight: 26 }}>It starts with a walk of any size. A few laps of a garden is a good circle.</T>
      {back}
    </View>
  );
  const when = (from: number, long = true) => { const d = new Date(from); return c.by === 'month' ? d.toLocaleDateString(deviceLocale(), { month: 'long', year: 'numeric' }) : `${long ? 'Week of ' : ''}${d.toLocaleDateString(deviceLocale(), { day: 'numeric', month: 'long' })}`; };
  const size = areaWords(c.stages[s].area, unitsAreMiles()), started = areaWords(c.stages[0].area, unitsAreMiles()), lat = view.center[1], ink = walkInk(t.dark), fresh = t.dark ? '#FF8A3D' : '#E8541E';
  const metres = what === 'walk' ? REACH.walk * 2 : REACH.drive * 2, now = ['==', ['get', 's'], s], then = ['<', ['get', 's'], s], poly = ['==', ['geometry-type'], 'Polygon'], line = ['==', ['geometry-type'], 'LineString'];
  const layers = (id: string, when: any[], color: string) => [
    <Layer key={`${id}a`} id={`circle-${id}-area`} type="fill" filter={['all', when, poly] as any} paint={{ 'fill-color': color, 'fill-opacity': 0.06, 'fill-antialias': false }} />,
    <Layer key={`${id}l`} id={`circle-${id}-line`} type="line" filter={['all', when, line] as any} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': color, 'line-opacity': 0.5, 'line-width': metresWide(metres, lat, 6) }} />,
  ];
  return (
    <View style={{ flex: 1, backgroundColor: t.header }}>
      <View style={{ flex: 1 }} accessible accessibilityRole="image" accessibilityLabel={`Map of the ground you’ve covered up to ${when(c.stages[s].from)}: ${size}.`}>
        <Map style={{ flex: 1 }} mapStyle={failed ? MAP_STYLE_FALLBACK : t.dark ? MAP_STYLES.dark : MAP_STYLES.light} logo={false} attribution attributionPosition={{ bottom: (wide ? 0 : panel) + 8, left: 8 }} compass={false} scaleBar={false} touchRotate={false} touchPitch={false} onDidFailLoadingMap={() => setFailed(true)}>
          <Camera ref={cam} initialViewState={view} />
          <MapSource id="circle" data={shapes}>{[...layers('then', then, ink), ...layers('now', now, last ? fresh : ink)]}</MapSource>
        </Map>
      </View>
      {back}
      <View onLayout={(e) => setPanel(Math.round(e.nativeEvent.layout.height))}
        style={{ position: 'absolute', bottom: 0, right: 0, left: side, maxHeight: wide ? height : height * 0.62, backgroundColor: t.header, borderTopLeftRadius: 28, borderTopRightRadius: wide ? 0 : 28 }}>
        <ScrollView contentContainerStyle={{ padding: 22, paddingBottom: insets.bottom + 18, gap: 8 }}>
          <T color={t.headerMuted} style={{ fontWeight: '800', fontSize: 16 }}>{s === last ? 'Your circle' : when(c.stages[s].from)}</T>
          <T color={t.headerText} style={BIG}>{size[0].toUpperCase() + size.slice(1)}</T>
          {last ? <T color={t.headerText} style={{ fontSize: 18, lineHeight: 25 }}>{`It started at ${started}, ${c.by === 'month' ? `in ${when(c.stages[0].from)}` : `in the week of ${when(c.stages[0].from, false)}`}. The newest part is orange.`}</T> : null}
          {data.all && data.walk.stages.length ? <Row gap={8} style={{ flexWrap: 'wrap', marginTop: 4 }}>{([['walk', 'On foot'], ['all', 'With drives']] as const).map(([k, l]) => (
            <Pressable key={k} onPress={() => { setPlaying(false); setAt(null); setWhat(k); }} accessibilityRole="radio" accessibilityLabel={l} accessibilityState={{ checked: what === k }}
              style={{ minHeight: 48, paddingHorizontal: 18, borderRadius: 24, justifyContent: 'center', borderWidth: 2, borderColor: what === k ? t.headerText : t.headerText + '40', backgroundColor: what === k ? t.headerText : 'transparent' }}>
              <T style={{ fontWeight: '800' }} color={what === k ? t.header : t.headerText}>{l}</T>
            </Pressable>
          ))}</Row> : null}
          {last ? <Button title={playing ? 'Pause' : 'Watch it grow'} icon={playing ? 'pause' : 'play'} kind="cta" size="xl" style={{ marginTop: 6 }} onPress={() => { if (playing) setPlaying(false); else { if (s >= last) setAt(0); setPlaying(true); } }} /> : null}
          <T variant="small" color={t.headerMuted}>Only you can see this. It shows what this phone recorded; trips it didn’t record aren’t in it.</T>
        </ScrollView>
      </View>
    </View>
  );
}
