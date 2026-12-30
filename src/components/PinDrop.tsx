import { Camera, CameraRef, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedPost } from '../core/communityPosts';
import { mapView } from '../core/feedWords';
import { feedRoad } from '../services/feedRoads';
import { MAP_STYLES, MAP_STYLE_FALLBACK, ON_PHOTO, Theme, useTheme } from '../theme';
import { FeedPhoto } from './FeedPhoto';
import { PostActions, PostDo } from './FeedParts';
import { MapSource } from './MapSource';
import { useTabClearance } from './tabBar';

const RING = 132, RIM = 7;
/** How long the photo waits for its map before going anyway (no reception: the road is still drawn, on plain ground). */
const WAIT = 1800;
/** The map a post opens on, all in one place: swap the style and the road's colours here. */
const postMap = (t: Theme) => ({ style: t.dark ? MAP_STYLES.dark : MAP_STYLES.light, line: t.cta, edge: ON_PHOTO.ink, ground: t.cardAlt });

/**
 * The photo shrinks into a round pin on its own map, with its real road. Tap the pin (or the map button again) and it
 * opens back out. The only map in the Feed: made when it's asked for, gone when it's closed.
 */
export function PinDrop({ post, width: w, height: h, still, pinned, on, onClosed, closing }: { post: FeedPost; width: number; height: number; still: boolean; pinned: boolean; on: PostDo; onClosed: () => void; closing: boolean }) {
  const t = useTheme(), m = postMap(t);
  const insets = useSafeAreaInsets();
  const clear = useTabClearance();
  const road = useMemo(() => feedRoad(post), [post.id]);
  const pin = road?.pin ?? post.place.lonlat;
  const view = useMemo(() => mapView(road?.line ?? [pin], pin, w, h, { top: insets.top + RING * 0.6 + 20, bottom: clear + 120 + RING * 0.4, side: RING * 0.6 }), [road, pin, w, h, insets.top, clear]);
  const cam = useRef<CameraRef>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [landed, setLanded] = useState(false); // the pin now belongs to the map, and moves with it
  const go = useRef(new Animated.Value(0)).current;

  useEffect(() => { const x = setTimeout(() => setReady(true), WAIT); return () => clearTimeout(x); }, []);
  useEffect(() => {
    if (!ready || closing) return;
    if (still) { go.setValue(1); setLanded(true); return; }
    const run = Animated.timing(go, { toValue: 1, duration: 850, easing: Easing.bezier(0.65, 0, 0.15, 1), useNativeDriver: true });
    run.start(({ finished }) => { if (finished) setTimeout(() => setLanded(true), 60); });
    return () => run.stop();
  }, [go, still, ready]);
  useEffect(() => {
    if (!closing) return;
    if (still) { onClosed(); return; }
    cam.current?.jumpTo({ center: view.center, zoom: view.zoom }); // wherever the map was moved to, the pin opens from its place
    setLanded(false);
    Animated.timing(go, { toValue: 0, duration: 620, delay: 60, easing: Easing.bezier(0.5, 0, 0.2, 1), useNativeDriver: true }).start(() => onClosed());
  }, [closing]);
  const back = useCallback(() => { on.map(null); return true; }, [on]);
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', back); return () => s.remove(); }, [back]);

  // a circle big enough to cover the screen from the pin, that shrinks to the pin; the photo inside is held still against
  // it, so it looks cut away rather than squashed, and only at the end draws in to fit
  const D = 2 * Math.ceil(Math.hypot(Math.max(view.x, w - view.x), Math.max(view.y, h - view.y)));
  const steps = Array.from({ length: 25 }, (_, i) => i / 24), end = RING / D, fit = Math.max(RING / w, RING / h);
  const outer = (u: number) => end ** u; // even to the eye all the way down
  const photo = (u: number) => 1 + (fit - 1) * Math.max(0, (u - 0.35) / 0.65) ** 1.4;
  const scale = go.interpolate({ inputRange: steps, outputRange: steps.map(outer) });
  const hold = go.interpolate({ inputRange: steps, outputRange: steps.map((u) => photo(u) / outer(u)) });
  // the photo's own middle ends in the middle of the pin
  const shift = (from: number) => go.interpolate({ inputRange: steps, outputRange: steps.map((u) => (from * (1 - Math.max(0, (u - 0.35) / 0.65))) / outer(u)) });
  const data = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: road ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: road.line } }] : [] }), [road]);
  const cap = { 'line-cap': 'round', 'line-join': 'round' } as const;
  const face = { width: RING, height: RING, borderRadius: RING / 2, borderWidth: RIM, borderColor: ON_PHOTO.paper, overflow: 'hidden' as const, backgroundColor: ON_PHOTO.paper };
  const small = <View style={face}><View style={{ position: 'absolute', left: -RIM + (RING - w * fit) / 2, top: -RIM + (RING - h * fit) / 2 }}><FeedPhoto post={post} width={Math.round(w * fit)} height={Math.round(h * fit)} still /></View></View>;
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: m.ground, overflow: 'hidden' }} accessibilityViewIsModal>
      <Map style={{ flex: 1 }} mapStyle={failed ? MAP_STYLE_FALLBACK : m.style} logo={false} attribution attributionPosition={{ bottom: clear + 4, left: 14 }} compass={false} scaleBar={false} touchPitch={false} touchRotate={false} onDidFinishRenderingMapFully={() => setReady(true)} onDidFailLoadingMap={() => setFailed(true)}>
        <Camera ref={cam} initialViewState={{ center: view.center, zoom: view.zoom }} />
        <MapSource id="post-road" data={data}>
          <Layer id="post-road-edge" type="line" layout={cap} paint={{ 'line-color': m.edge, 'line-opacity': 0.85, 'line-width': 12 }} />
          <Layer id="post-road-line" type="line" layout={cap} paint={{ 'line-color': m.line, 'line-width': 7 }} />
        </MapSource>
        {landed ? <Marker id="post-pin" lngLat={pin} anchor="center"><Pressable onPress={back} accessibilityRole="button" accessibilityLabel={`${post.place.name}. Back to the photo`}>{small}</Pressable></Marker> : null}
      </Map>
      {landed ? null : (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: view.x - D / 2, top: view.y - D / 2, width: D, height: D, borderRadius: D / 2, overflow: 'hidden', backgroundColor: ON_PHOTO.paper, transform: [{ scale }] }}>
          <Animated.View style={{ position: 'absolute', left: D / 2 - w / 2, top: D / 2 - h / 2, transform: [{ translateX: shift(w / 2 - view.x) }, { translateY: shift(h / 2 - view.y) }, { scale: hold }] }}>
            <FeedPhoto post={post} width={w} height={h} still />
          </Animated.View>
          <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: D / 2, borderWidth: (RIM * D) / RING, borderColor: ON_PHOTO.paper, opacity: go.interpolate({ inputRange: [0, 0.72, 0.92, 1], outputRange: [0, 0, 1, 1] }) }} />
        </Animated.View>
      )}
      <View style={{ position: 'absolute', left: 20, right: 20, bottom: clear + 44 }}><PostActions post={post} pinned={pinned} mapOpen on={on} /></View>
    </View>
  );
}
