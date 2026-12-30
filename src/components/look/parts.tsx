import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { ReactNode, useMemo, useRef, useState } from 'react';
import { Animated, Modal, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { clock, minutes, shortCredit } from '../../core/bigFeed';
import { LonLat, haversine } from '../../core/geo';
import type { Lead } from '../../services/leads';
import { shapeOf } from '../../services/feedShape';
import { GalleryPhoto } from '../../services/placeGallery';
import { Spot, publicSpot, sharedLine, useStamp } from '../../services/stamp';
import { useApp } from '../../state/store';
import { cardShadow, fmtKm, useTheme } from '../../theme';
import { projectRoute } from '../art';
import { Actions, CardDo, Go, Paper, Turn, placeOf, usePage } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { PostcardBack } from '../Postcard';
import { INK, MapArt, PAPER_WHITE, stampLook } from '../PostcardArt';
import { BarIcon, TopBar } from '../ScrollFeed';
import { Button, T } from '../ui';

/** Pieces both of the bolder Feeds are made of (config/feedLook.ts). */
export const firstName = (s: Lead) => s.name.split(',')[0];
const lead = (size: number, line: number) => ({ fontSize: size, lineHeight: line });

/** A real map of the road that leads there, or of the spot itself where no road is known. Nothing is drawn from a guess. */
export function MapStrip({ s, w, h, whole }: { s: Lead; w: number; h: number; whole?: boolean }) {
  const place = placeOf(s), spot = useMemo(() => (s.road ? sharedLine(s.road.line) : null) ?? (place ? publicSpot(place) : null), [s.key]);
  return <SpotArt spot={spot} w={w} h={h} label={s.road && !whole ? `The road to ${s.name}` : `Map of ${s.name}`} />;
}
export function SpotArt({ spot, w, h, label }: { spot: Spot | null; w: number; h: number; label: string }) {
  const t = useTheme(), size = useMemo(() => ({ w: 720, h: Math.round((720 * h) / w) }), [w, h]), got = useStamp(spot, size), look = stampLook(useApp((s) => s.palette), t.dark);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: w, height: h, overflow: 'hidden', backgroundColor: t.header }}>
      {got && spot ? <Svg width={w} height={h} viewBox={`0 0 ${size.w} ${size.h}`}><MapArt look={look} size={size} stamp={{ ...got, spot: spot.at, line: spot.show === 'line' }} /></Svg> : null}
    </View>
  );
}
export const MapBy = ({ p }: { p: Paper }) => <T cap={1.5} color={p.soft} style={lead(12, 16)}>Map © OpenMapTiles, OpenStreetMap</T>;

/** Who took it, small. The licence and the photo's own page are one press away. */
export function By({ s, g, p }: { s: Lead; g?: GalleryPhoto; p: Paper }) {
  if (!g) return null;
  const c = shortCredit(g.short, g.credit);
  return (
    <Pressable onPress={() => router.push({ pathname: '/place-photos', params: { p: JSON.stringify(placeOf(s)) } })} accessibilityRole="button" accessibilityLabel={`${g.credit}. Photo details`} hitSlop={{ top: 14, bottom: 14 }} style={{ alignSelf: 'flex-start', paddingVertical: 2 }}>
      <T cap={1.6} color={p.soft} style={lead(12.5, 17)}>{c.more ? c.text.replace('© ', 'Photo: ') : c.text}</T>
    </Pressable>
  );
}
/** The road there is shown on the post itself: the outing's own line is not. */
export const strip = (s: Lead) => s.road?.what === 'in';
/** Everyone whose photo is showing on a post, once each. */
export const credits = (s: Lead) => (strip(s) || s.photos.length < 3 ? s.photos.slice(0, 1) : s.photos.slice(0, 3)).filter((q, i, xs) => xs.findIndex((y) => y.short === q.short) === i);
/** The name once, and why you'd go. */
export function Why({ s, p, size = 27 }: { s: Lead; p: Paper; size?: number }) {
  return (
    <View style={{ gap: 2 }}>
      <T variant="display" cap={1.4} color={p.ink} style={lead(size, Math.round(size * 1.14))}>{s.name}</T>
      <T cap={1.7} color={p.ink} style={size > 22 ? lead(17.5, 24) : lead(15.5, 21)}>{s.why}</T>
    </View>
  );
}
export const far = (s: Lead) => { const n = minutes(s.m); return n == null ? null : clock(n); };

/** The map after your first day out, and now: your own roads, seen by nobody else. */
export function ThenNow({ m, w, p }: { m: { then: LonLat[][]; now: LonLat[][] }; w: number; p: Paper }) {
  const t = useTheme(), size = Math.floor((w - 10) / 2), { paths } = useMemo(() => projectRoute([...m.then, ...m.now], size, 14), [m, size]), n = m.then.length;
  const one = (label: string, old: string[], fresh: string[]) => (
    <View style={{ width: size, gap: 6 }}>
      <View style={{ width: size, height: size, borderRadius: 6, overflow: 'hidden', backgroundColor: t.cardAlt }}>
        <Svg width={size} height={size}>{old.map((d, i) => <Path key={i} d={d} stroke={t.muted} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}{fresh.map((d, i) => <Path key={`n${i}`} d={d} stroke={t.cta} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}</Svg>
      </View>
      <T cap={1.5} color={p.ink} style={{ ...lead(15.5, 20), fontWeight: '800' }}>{label}</T>
    </View>
  );
  return (
    <Pressable onPress={() => router.dismissTo('/(tabs)')} accessibilityRole="button" accessibilityLabel="Your map after your first day, and now. Opens your map" style={({ pressed }) => [{ width: w, gap: 10 }, pressed && { opacity: 0.8 }]}>
      <View><T variant="display" cap={1.4} color={p.ink}>Look how far you’ve been</T><T cap={1.6} color={p.soft} style={lead(15, 20)}>Your own roads. Only you see this.</T></View>
      <View style={{ flexDirection: 'row', gap: 10 }}>{one('Your first day', paths.slice(0, n), [])}{one('Now', paths.slice(0, n), paths.slice(n))}</View>
    </Pressable>
  );
}
/** Somewhere for your own photo. It is an invitation, not a made-up post. */
export function Yours({ w, p }: { w: number; p: Paper }) {
  return (
    <View style={{ width: w, borderWidth: 2, borderStyle: 'dashed', borderColor: p.act, borderRadius: 6, padding: 20, gap: 12 }}>
      <T variant="display" cap={1.4} color={p.ink}>Been somewhere good?</T>
      <T cap={1.7} color={p.ink} style={lead(17, 23)}>Your photo could be the reason someone goes.</T>
      <Button title="Share a photo" icon="camera-outline" size="lg" onPress={() => router.push('/post-new')} />
    </View>
  );
}
export function Finish({ p, w }: { p: Paper; w: number }) {
  return <View style={{ width: w, paddingVertical: 34 }}><T variant="display" cap={1.4} center color={p.ink} style={lead(30, 35)}>That’s the lot.{'\n'}Go and see one.</T></View>;
}

/** A place, opened: the photo runs down into the map, and the way there stays at the bottom. "Turn over" is an extra. */
export function OpenLead({ s, all, on, still, note, onClose, print, onOpen }: { s: Lead; all: Lead[]; on: CardDo; still: boolean; note?: ReactNode; onClose: () => void; /** as a print on a road rather than edge to edge */ print?: boolean; onOpen: (s: Lead) => void }) {
  const t = useTheme(), p = usePage(), { width, height } = useWindowDimensions(), w = Math.min(width, 640), insets = useSafeAreaInsets(), y = useRef(new Animated.Value(0)).current, [turned, setTurned] = useState(false);
  const g = s.photos[0], place = placeOf(s), pw = print ? w - 42 : w, ph = Math.round(print ? Math.min(height * 0.6, pw / shapeOf(g)) : Math.min(height * 0.56, Math.max(pw / shapeOf(g), pw * 1.1)));
  const near = useMemo(() => (place ? all.filter((x) => x.key !== s.key).map((x) => ({ x, d: haversine(place.lonlat, placeOf(x)!.lonlat) })).sort((a, b) => a.d - b.d).slice(0, 2) : []), [s.key, all]);
  const white: Paper = { ...p, bg: PAPER_WHITE, ink: INK, soft: '#5F4A40' };
  const photo = turned
    ? <PostcardBack name={firstName(s)} width={pw} ratio={0.96} photo={{ src: g.asset ?? g.uri, credit: `Photo: ${g.short.replace(/^© /, '').replace(' · ', ', ')}` }} spot={place ? publicSpot(place) : null} day={null} town={null} mark={null} onTurn={() => setTurned(false)} back={{ line: s.why, text: null, spot: s.road ? sharedLine(s.road.line) : place ? publicSpot(place) : null, facts: [] }} style={{ shadowOpacity: 0, elevation: 0 }} />
    : <FeedPhoto photo={g} place={place} name={s.name} width={pw} height={ph} still={still} />;
  const map = <MapStrip s={s} w={pw} h={Math.round(pw * (print ? 0.8 : 0.92))} />, words = s.road ? `The last ${fmtKm(s.road.km * 1000, 0)} there` : 'Where it is';
  const body = turned ? null : (
    <View style={{ gap: 14 }}>
      <Why s={s} p={print ? white : p} size={30} />
      <By s={s} g={g} p={print ? white : p} />
    </View>
  );
  return (
    <Modal visible animationType={still ? 'none' : 'slide'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar title=""><View style={{ flexDirection: 'row' }}><BarIcon icon="close" label="Close" onPress={onClose} /></View></TopBar>
        <Animated.ScrollView testID="open-lead" style={{ width: w, alignSelf: 'center' }} contentContainerStyle={{ paddingBottom: 24 }} scrollEventThrottle={16} onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })}>
          {print ? (
            <View style={{ paddingHorizontal: 16 }}>
              <View style={{ padding: 5, backgroundColor: PAPER_WHITE, borderRadius: 3, ...cardShadow(t) }}>{photo}<View style={{ padding: 12 }}>{body}</View></View>
              <RoadBit w={w - 32} h={74} />
              <View style={{ padding: 5, backgroundColor: PAPER_WHITE, borderRadius: 3, ...cardShadow(t) }}>{map}<View style={{ padding: 12, paddingTop: 9 }}><T cap={1.6} color={INK} style={{ ...lead(17, 22), fontWeight: '800' }}>{words}</T><MapBy p={white} /></View></View>
            </View>
          ) : (
            <>
              {/* the photo hangs back a little as the page rises over it, so one runs into the other */}
              <Animated.View style={{ transform: [{ translateY: still || turned ? 0 : y.interpolate({ inputRange: [0, ph], outputRange: [0, ph * 0.45], extrapolate: 'clamp' }) }] }}>{photo}</Animated.View>
              <View style={{ backgroundColor: t.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: turned ? 0 : -22, paddingTop: 20 }}>
                <View style={{ paddingHorizontal: 18 }}>{body}</View>
                <View style={{ marginTop: 18 }}>{map}<View style={{ paddingHorizontal: 18, paddingTop: 9 }}><T cap={1.6} color={p.ink} style={{ ...lead(17, 22), fontWeight: '800' }}>{words}</T><MapBy p={p} /></View></View>
              </View>
            </>
          )}
          <View style={{ paddingHorizontal: 18, paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}><Actions s={s} on={on} still={still} p={p} /><Turn turned={turned} name={s.name} onPress={() => setTurned((x) => !x)} p={p} word="Turn over" /></View>
          {near.length ? <T variant="display" cap={1.4} style={{ paddingHorizontal: 18, paddingTop: 26, paddingBottom: 10 }}>While you’re out there</T> : null}
          <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 18 }}>
            {near.map(({ x, d }) => (
              <Pressable key={x.key} onPress={() => onOpen(x)} accessibilityRole="button" accessibilityLabel={`${x.name}, ${fmtKm(d)} from here`} style={{ flex: 1, gap: 5 }}>
                <FeedPhoto photo={x.photos[0]} name={x.name} width={Math.floor((w - 46) / 2)} height={Math.round(((w - 46) / 2) * 1.15)} still={still} />
                <T cap={1.5} style={{ ...lead(16, 20), fontWeight: '800' }}>{firstName(x)}</T><T cap={1.5} color={p.soft} style={lead(14, 18)}>{fmtKm(d)} from here</T>
              </Pressable>
            ))}
          </View>
        </Animated.ScrollView>
        <View style={{ backgroundColor: t.bg, borderTopWidth: 1, borderColor: p.rule, paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 10, flexDirection: 'row' }}><Go s={s} p={p} /></View>
        {note}
      </View>
    </Modal>
  );
}

/** A stretch of the road between two things: from one side to the other, with its white line down the middle. */
export function RoadBit({ w, h, from = 0.5, to = 0.5, dashed, style }: { w: number; h: number; from?: number; to?: number; /** a way you haven't chosen yet */ dashed?: boolean; style?: object }) {
  const t = useTheme(), a = w * from, b = w * to, d = `M${a} -2 C${a} ${h * 0.5} ${b} ${h * 0.5} ${b} ${h + 2}`, tar = t.dark ? '#4A5550' : '#3E3A37';
  return (
    <Svg width={w} height={h} style={style} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      {dashed ? <Path d={d} stroke={t.muted} strokeWidth={5} strokeDasharray="1 14" strokeLinecap="round" fill="none" /> : <><Path d={d} stroke={tar} strokeWidth={30} fill="none" /><Path d={d} stroke="#FFF6DF" strokeWidth={3} strokeDasharray="13 13" fill="none" /></>}
    </Svg>
  );
}
/** A signpost beside the road: how long you've been driving by now. */
export function Sign({ children, side = 'left' }: { children: string; side?: 'left' | 'right' }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: side === 'left' ? 'flex-start' : 'flex-end' }}>
      <View style={{ backgroundColor: t.primary, borderRadius: 7, borderWidth: 2.5, borderColor: '#FFF6DF', paddingHorizontal: 15, paddingVertical: 8, ...cardShadow(t) }}><T variant="display" cap={1.3} color={t.primaryText} header style={lead(23, 27)}>{children}</T></View>
      <View style={{ width: 7, height: 26, backgroundColor: t.muted, marginHorizontal: 34 }} />
    </View>
  );
}
export { Ionicons };
