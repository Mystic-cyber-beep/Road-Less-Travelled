import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ReactNode, memo, useMemo, useState } from 'react';
import { LayoutChangeEvent, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { MAP_BY, shortCredit, signFor } from '../../core/bigFeed';
import { LonLat, haversine } from '../../core/geo';
import { isSecret, townOf } from '../../core/postWords';
import type { Pin } from '../../core/pins';
import { WAY, frameOf, useFrameMap, useSpotLook } from '../../services/placeMaps';
import type { Lead } from '../../services/leads';
import { goWords, shapeOf } from '../../services/feedShape';
import { GalleryPhoto } from '../../services/placeGallery';
import { Spot, publicSpot, sharedLine, useStamp, wideSpot } from '../../services/stamp';
import { useApp } from '../../state/store';
import { usePanelTheme } from '../nightPanels';
import { CREDIT, fmtKm, radius, useTheme } from '../../theme';
import { Avatar } from '../Avatar';
import { Actions, CardDo, Paper, placeOf, usePage } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { SpotMap } from '../PinPicture';
import { PostWords } from '../PostWords';
import { asWall } from '../PinWall';
import { MapArt, StampArt, stampLook } from '../PostcardArt';
import { BarIcon, TopBar } from '../ScrollFeed';
import { Button, T } from '../ui';
import { PlaceRow } from './RoadPost';
import { CloseWithPage } from '../CloseWithPage';

/** Pieces the road Feed and its My Pins are made of (config/feedLook.ts). */
export const firstName = (s: Lead) => s.name.split(',')[0];
const lead = (size: number, line: number) => ({ fontSize: size, lineHeight: line });

/** A small map of the last of the road there, or of the spot itself where no road is known. The line is the road's own, every bend of it: nothing is drawn from a guess. */
export function MapStrip({ s, w, h }: { s: Lead; w: number; h: number }) {
  const place = placeOf(s), known = s.road && !s.post ? s.road.line : null, spot = useMemo(() => (s.road ? sharedLine(s.road.line) : null) ?? (place ? publicSpot(place) : null), [s.key]);
  return <SpotArt spot={spot} line={known} w={w} h={h} label={s.road ? `The road to ${s.name}` : `Map of ${s.name}`} />;
}
function SpotArt({ spot, line, w, h, label }: { spot: Spot | null; line?: LonLat[] | null; w: number; h: number; label: string }) {
  const t = usePanelTheme(), size = useMemo(() => ({ w: 720, h: Math.round((720 * h) / w) }), [w, h]), got = useStamp(spot, size), look = stampLook(useApp((s) => s.palette));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: w, height: h, overflow: 'hidden', backgroundColor: t.header }}>
      {got && spot ? <Svg width={w} height={h} viewBox={`0 0 ${size.w} ${size.h}`}><MapArt look={look} size={size} stamp={{ ...got, spot: line ?? spot.at, line: spot.show === 'line' }} /></Svg> : null}
    </View>
  );
}
/** The big map on an opened place: the app's own detailed one, with the road on it bend for bend, or the pin. The small drawn one until it is there. */
export function BigMap({ s, w, h }: { s: Lead; w: number; h: number }) {
  const place = placeOf(s)!, line = s.road?.line ?? null, f = useMemo(() => (line ? frameOf(line, w, h, 46) : null), [s.key, w, h]), look = useNightLook(), way = WAY[look];
  const map = useFrameMap(f ?? { center: place.lonlat, zoom: 12.6 }, w, h, look);
  if (!line) return <View accessible accessibilityRole="image" accessibilityLabel={`Map of ${s.name}`}><SpotMap pin={asWall(place)} width={w} height={h} /></View>;
  if (!map || !f) return <MapStrip s={s} w={w} h={h} />;
  return <View accessible accessibilityRole="image" accessibilityLabel={`The road to ${s.name}`} style={{ width: w, height: h, overflow: 'hidden' }}><Image source={{ uri: map }} style={{ width: w, height: h }} contentFit="cover" /><Ways lines={[line]} at={f.at} w={w} h={h} color={way.line} edge={way.edge} glow={look !== 'gulf' && look !== 'red'} wide={5.5} /></View>;
}
/** By night a map is dark, whatever the app's colours, and the roads on it glow. */
const useNightLook = useSpotLook;
function Ways({ lines, at, w, h, color, edge, wide, glow }: { lines: LonLat[][]; at: (p: LonLat) => [number, number]; w: number; h: number; color: string; edge: string; wide: number; glow?: boolean }) {
  const drawn: [string, number, number][] = glow ? [[color, wide + 13, 0.14], [color, wide + 6, 0.26], [color, wide, 1], ['#FFF3CF', wide * 0.38, 1]] : [[edge, wide + 4, 1], [color, wide, 1]];
  const d = useMemo(() => lines.map((l) => l.map((p, i) => { const [x, y] = at(p); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('')).join(''), [lines, at]);
  return <View style={{ position: 'absolute' }}><Svg width={w} height={h}>{drawn.map(([c, n, o]) => <Path key={n} d={d} stroke={c} strokeWidth={n} strokeOpacity={o} fill="none" strokeLinecap="round" strokeLinejoin="round" />)}</Svg></View>;
}
/** A pin with no photo of its own: the map of the very spot, as detailed as the app has, and a stamp showing which part of the country it is in. */
export function SpotPrint({ pin, w, h }: { pin: Pin; w: number; h: number }) {
  const at = pin.place.lonlat, area = useMemo(() => wideSpot([at]), [pin.id]), got = useStamp(area), look = stampLook(useApp((s) => s.palette)), sw = Math.round(Math.min(92, w * 0.24));
  return (
    <View style={{ width: w, height: h }}>
      <SpotMap pin={pin} width={w} height={h} />
      {got ? <View style={{ position: 'absolute', right: 10, top: 10, transform: [{ rotate: '4deg' }] }}><Svg width={sw} height={Math.round(sw * 1.18)} viewBox="-26 -26 302 356"><StampArt look={look} stamp={{ ...got, spot: [at] }} /></Svg></View> : null}
    </View>
  );
}
/** The app's one main button. When a place is closed, that is said there instead. */
export function TakeMe({ name, m, at, from, shut, go, quiet, pill, near }: { /** a secret spot: only to the town they named */ near?: boolean; /** one of a list: only the first of them is yellow */ quiet?: boolean; /** beside other buttons, only as wide as its words */ pill?: boolean; name: string; m: number | null; at?: LonLat; from?: LonLat | null; shut?: string | null; go: () => void }) {
  const t = usePanelTheme(), { width } = useWindowDimensions(), far = goWords(m, at, from), slim = !!pill && width < 400; // narrower, its words alone, so it is beside the others on every post
  if (shut) return <T cap={1.7} color={t.accentText} style={{ ...lead(17, 22), fontWeight: '800', paddingVertical: pill ? 6 : 14 }}>{shut}</T>;
  return <Button title={near ? 'Take me nearby' : 'Take me there'} icon={slim ? undefined : 'navigate'} kind={quiet ? 'secondary' : 'cta'} size={pill ? 'md' : 'lg'} style={slim ? { paddingHorizontal: width < 360 ? 10 : 14 } : undefined} onPress={go} label={`${near ? 'Take me nearby' : 'Take me there'}: ${name}${far ? `, ${far}` : ''}`} hint="Directions in your maps app" />;
}
export const MapBy = ({ p }: { p: Paper }) => <T cap={1.5} color={p.soft} style={CREDIT.map}>{MAP_BY}</T>;

/** A real person's post: who, when (never closer than the month), and who can see it. */
export function Whose({ s, p }: { s: Lead; p: Paper }) {
  const x = s.who; if (!x) return null;
  return (
    <View accessible accessibilityLabel={[x.name, x.when, x.seenBy].filter(Boolean).join('. ')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Avatar mine={x.kind === 'you'} name={x.name} emoji={x.emoji} color={x.color} size={34} />
      <View style={{ flex: 1 }}>
        <T cap={1.6} color={p.ink} style={{ ...lead(15.5, 18), fontWeight: '800' }}>{x.name}</T>
        <T cap={1.6} color={p.soft} style={lead(13.5, 17)}>{[x.when, x.seenBy].filter(Boolean).join('. ')}</T>
      </View>
    </View>
  );
}
/** Who took it, small. The licence and the photo's own page are one press away. */
export function By({ s, g, p }: { s: Lead; g?: GalleryPhoto; p: Paper }) {
  if (!g || s.who) return null; // a person's own photo: their name is on the post already
  const c = shortCredit(g.short, g.credit);
  return (
    <Pressable onPress={() => router.push({ pathname: '/place-photos', params: { p: JSON.stringify(placeOf(s)) } })} accessibilityRole="button" accessibilityLabel={`${g.credit}. Photo details`} hitSlop={{ top: 2, bottom: 14 }} style={{ alignSelf: 'flex-start', paddingVertical: 2 }}>
      <T cap={1.6} color={p.soft} style={CREDIT.photo}>{c.more ? c.text.replace('© ', 'Photo: ') : c.text}</T>
    </Pressable>
  );
}
/** The name once, and why you'd go, or all of what the person who posted it wrote. */
export function Why({ s, p, size = 27 }: { s: Lead; p: Paper; size?: number }) {
  return (
    <View style={{ gap: 2 }}>
      <T variant="display" cap={1.4} color={p.ink} style={lead(size, Math.round(size * 1.14))}>{s.name}</T>
      {s.who ? <PostWords words={s.note ?? ''} w={0} p={p} all /> : s.why ? <T cap={1.7} color={p.ink} style={size > 22 ? lead(17.5, 24) : lead(15.5, 21)}>{s.why}</T> : null}
    </View>
  );
}
/** Everywhere your own trips have been, on the real map and seen by nobody else. */
export const RoadsMap = memo(function RoadsMap({ lines, w, h }: { lines: LonLat[][]; w: number; h: number }) {
  const t = usePanelTheme(), f = useMemo(() => frameOf(lines.flat(), w, h, 34), [lines, w, h]), look = useNightLook(), map = useFrameMap(f, w, h, look), way = WAY[look];
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="A map of every road you have been on" style={{ width: w, height: h, overflow: 'hidden', backgroundColor: t.header }}>
      {map ? <><Image source={{ uri: map }} style={{ width: w, height: h }} contentFit="cover" /><Ways lines={lines} at={f.at} w={w} h={h} color={way.line} edge={way.edge} glow={look !== 'gulf' && look !== 'red'} wide={look !== 'gulf' && look !== 'red' ? 3.5 : 4.5} /></> : null}
    </View>
  );
});
/**
 * The first post fits above the floating bar, buttons and all: its photo takes whatever height is left. `measure` goes on each
 * thing that is on that first screen but never on one with the photo in it: a height told a moment late would then be taken from the
 * photo's new one, and the photo could go on changing size for ever. `more` is the fixed space round the thing.
 */
export function useFirstScreen(clear: number, guess: number, known = 0) {
  const [own, setBox] = useState(0), box = known || own, [parts, setParts] = useState<Record<string, number>>({}), rest = Object.values(parts).reduce((a, b) => a + b, 0), insets = useSafeAreaInsets();
  const h = Math.round(Math.max(box && box < 700 ? 112 : 140, box && rest ? box - clear - rest : guess));
  return {
    h, /** the same, once the title has gone up out of the way */ tall: Math.round(h + (parts.top ?? 0) - insets.top), onBox: (e: LayoutChangeEvent) => setBox(Math.round(e.nativeEvent.layout.height)),
    measure: (id: string, more = 0) => (e: LayoutChangeEvent) => { const n = Math.ceil(e.nativeEvent.layout.height + more); setParts((o) => (Math.abs((o[id] ?? 0) - n) < 2 ? o : { ...o, [id]: n })); },
  };
}
/** A place, opened: the same order as on the road, with the map under it. The way there stays at the bottom. */
export function OpenLead({ s, all, on, still, note, road, onClose, onOpen }: { s: Lead; all: Lead[]; on: CardDo; still: boolean; note?: ReactNode; /** about the road there, under its map: "You’ve been down this road" */ road?: string | null; onClose: () => void; onOpen: (s: Lead) => void }) {
  const t = usePanelTheme(), p = usePage(), { width, height } = useWindowDimensions(), w = Math.min(width, 640), pw = w - 32, insets = useSafeAreaInsets();
  const g = s.photos[0], place = placeOf(s), ph = Math.round(Math.min(height * 0.56, pw / Math.min(1.5, shapeOf(g)))), round = { borderRadius: radius.photo, overflow: 'hidden' } as const;
  const near = useMemo(() => (place ? all.filter((x) => x.key !== s.key).map((x) => ({ x, d: haversine(place.lonlat, placeOf(x)!.lonlat) })).filter((x) => x.d < 60_000).sort((a, b) => a.d - b.d).slice(0, 3) : []), [s.key, all]);
  return (
    <Modal visible animationType={still ? 'none' : 'slide'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <CloseWithPage onClose={onClose} />
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar title=""><BarIcon icon="close" label="Close" onPress={onClose} /></TopBar>
        <ScrollView testID="open-lead" style={{ width: w, alignSelf: 'center' }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28, gap: 14 }}>
          <View style={round}><FeedPhoto photo={g} place={place} name={s.name} width={pw} height={ph} still={still} /></View>
          <View style={{ gap: 8 }}><Why s={s} p={p} size={24} />{goWords(s.m, s.spot, s.from) ? <T cap={1.6} color={p.soft} style={lead(16, 21)}>{`${signFor(s.m, false, s.spot, s.from)}`}</T> : null}{s.who ? <Whose s={s} p={p} /> : <By s={s} g={g} p={p} />}</View>
          <Actions s={s} on={on} still={still} p={p} more />
          {s.photos.slice(1, 4).map((x) => <View key={x.key} style={{ gap: 5 }}><View style={round}><FeedPhoto photo={x} place={place} name={s.name} width={pw} height={Math.round(pw / Math.min(1.6, Math.max(1, shapeOf(x))))} still={still} /></View><By s={s} g={x} p={p} /></View>)}
          {place && isSecret(place) ? <View style={{ gap: 5, paddingTop: 12 }}><T variant="display" cap={1.4}>It’s a secret spot</T><T cap={1.6} color={p.ink} style={lead(16, 21)}>{`${s.who?.kind === 'you' ? 'You’ve' : 'They’ve'} only said the closest town: ${townOf({ id: place.id, name: s.name })}.`}</T></View> : place ? <View style={{ gap: 5, paddingTop: 12 }}><T variant="display" cap={1.4}>{s.road ? `The last ${fmtKm(s.road.km * 1000, 0)} there` : 'Where it is'}</T><View style={round}><BigMap s={s} w={pw} h={Math.round(pw * 0.86)} /></View>{road ? <T cap={1.6} color={p.ink} style={lead(16, 21)}>{road}</T> : null}<MapBy p={p} /></View> : null}
          {near.length ? <View style={{ gap: 12, paddingTop: 12 }}><T variant="display" cap={1.4}>While you’re out there</T>{near.map(({ x, d }) => <PlaceRow key={x.key} s={x} sub={`${fmtKm(d)} from here`} label={`${x.name}, ${fmtKm(d)} from here`} onPress={() => onOpen(x)} />)}</View> : null}
        </ScrollView>
        <View style={{ backgroundColor: t.bg, borderTopWidth: 1, borderColor: p.rule, paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 10 }}><TakeMe near={!!place && isSecret(place)} name={s.name} m={s.m} at={s.spot} from={s.from} shut={s.shut} go={s.go} /></View>
        {note}
      </View>
    </Modal>
  );
}
