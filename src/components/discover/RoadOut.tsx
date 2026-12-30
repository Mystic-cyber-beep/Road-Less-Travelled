import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import type { Pick } from '../../services/discoverPicks';
import { directionsTo } from '../../services/placeActions';
import { useTheme } from '../../theme';
import { PinButton } from '../PinButton';
import { Go, Quiet, Sky, usePage } from '../PosterPage';
import { usePanelBottom } from '../tabBar';
import { SquareButton, T } from '../ui';
import { Credit, DRIVES_WHERE, Photo, PhotoFill, WAYS, Way, Words, drivesPhoto, minWords, openPlace } from './parts';

const GUTTER = 58, MID = 30;

/**
 * Direction A, "The road out". One place, today, as big as the phone. Then a road runs down the page: the further you
 * scroll the further you go, each place hanging off it at the number of minutes it takes, and the other ways in are
 * stops along it. It never leads with a place that has no good photo; with none at all it starts at the road.
 */
export function RoadOut({ top, rest, more, onAll, unlit, onFailed }: { top: Pick | null; rest: Pick[]; more: () => void; onAll: () => void; /** today's unlit road, when there is one: the steps team's card */ unlit?: ReactNode; onFailed: (id: string) => void }) {
  const c = usePage(), { width, height } = useWindowDimensions(), insets = useSafeAreaInsets();
  const bottom = usePanelBottom(), drives = drivesPhoto(), far = rest.slice(0, 11);
  return (
    <View style={{ backgroundColor: c.look.land }}>
      <View style={{ backgroundColor: c.panel }}>
        <View style={{ height: top ? height - bottom - 12 : undefined }}>
        <View style={{ paddingTop: insets.top + 6, overflow: 'hidden', backgroundColor: c.look.sky[2] }}>
          <Sky width={width} height={insets.top + 66} fade={false} />
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 12, paddingBottom: 8, gap: 10 }}>
            <Words size={31} cap={1.1} color={c.look.skyText} style={{ flex: 1 }}>{top ? (top.dark ? 'Here, tomorrow?' : 'How about here?') : 'Which way today?'}</Words>
            <SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={more} />
          </View>
        </View>
        {top ? <Lead p={top} onFailed={() => onFailed(top.place.id)} /> : null}
        </View>
      </View>
      <View style={{ paddingTop: 26 }}>
        <Leg flip={false}>
          <View style={{ paddingRight: 16 }}>
          <Words size={26} color={c.look.text}>{far.length ? 'Keep scrolling, keep driving' : 'Start right here'}</Words>
          {far.length ? <T color={c.look.text} style={{ marginTop: 3 }}>The further down, the further out. None of these are on your map yet.</T> : null}
          </View>
        </Leg>
        {unlit ? <Leg flip>{unlit}</Leg> : null}
        <Leg flip><Sign way={WAYS.street} /></Leg>
        {far.map((p, i) => (
          <React.Fragment key={p.place.id}>
            <Leg flip={i % 2 === 1} stop><Stop p={p} width={width - GUTTER} tall={i % 3 === 0} onFailed={() => onFailed(p.place.id)} /></Leg>
            {i === 1 ? <Leg flip={false}><Sign way={WAYS.long} /></Leg> : null}
            {i === 4 ? <Leg flip><DrivesStop width={width - GUTTER} photo={drives} /></Leg> : null}
          </React.Fragment>
        ))}
        {far.length < 2 ? <Leg flip={false}><Sign way={WAYS.long} /></Leg> : null}
        {far.length < 5 ? <Leg flip><DrivesStop width={width - GUTTER} photo={drives} /></Leg> : null}
        <Leg flip={false} end><Sign way={WAYS.plan} /></Leg>
        <View style={{ paddingHorizontal: 18, paddingTop: 6 }}><AllButton onPress={onAll} /></View>
      </View>
    </View>
  );
}

export function AllButton({ onPress }: { onPress: () => void }) {
  const c = usePage();
  return (
    <Pressable testID="discover-browse" onPress={onPress} accessibilityRole="button" accessibilityLabel="See everything near you" style={({ pressed }) => ({ minHeight: 62, borderRadius: 18, borderWidth: 3, borderColor: c.look.text, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, opacity: pressed ? 0.7 : 1 })}>
      <Words size={20} color={c.look.text}>See everything near you</Words>
    </Pressable>
  );
}

/** The first screen: the words take what they need, the photo has all the rest, and the button always stands clear of the bar. */
function Lead({ p, onFailed }: { p: Pick; onFailed: () => void }) {
  const c = usePage(), t = useTheme(), { fontScale, height } = useWindowDimensions(), name = p.place.name ?? '', tight = height / fontScale < 640;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}><PhotoFill photo={p.photo} onPress={() => openPlace(p, 'photo')} label={`Photo of ${name}. Open ${name}`} onFailed={onFailed} /></View>
      <View style={{ paddingHorizontal: 18, paddingTop: 1 }}>
        <Credit photo={p.photo} />
        <Words cap={1.15} size={tight ? 26 : name.length > 24 ? 29 : name.length > 15 ? 33 : 42 style={{ marginTop: 5 }}>{name}</Words>
        <T cap={1.35} color={t.accentText} style={{ fontWeight: '800', fontSize: 17, lineHeight: 23, marginTop: 3 }}>{tight ? `${p.when}.` : `${p.when}. ${p.today ?? ''}`.trim()}</T>
        <T cap={1.35} style={{ fontSize: 17, lineHeight: 23, marginTop: 4, marginBottom: 12 }} color={c.ink}>{p.why}</T>
        <Go title="Take me there" icon={p.foot ? 'walk' : 'navigate'} onPress={() => directionsTo(p.place, false, !!p.foot)} hint="Opens directions in your maps app" />
      </View>
    </View>
  );
}

/** One stretch of the road, as long as what is beside it. It always leaves in the middle, so the next one carries on. */
function Leg({ children, flip, stop, end }: { children: ReactNode; flip: boolean; stop?: boolean; end?: boolean }) {
  const c = usePage(), [h, setH] = useState(0), s = flip ? -1 : 1, to = end ? Math.min(h, 34) : h;
  const d = end ? `M${MID} -2 L${MID} ${to}` : `M${MID} -1 C${MID} ${h * 0.14}, ${MID + 13 * s} ${h * 0.14}, ${MID + 13 * s} ${h * 0.29} C${MID + 13 * s} ${h * 0.5}, ${MID - 13 * s} ${h * 0.5}, ${MID - 13 * s} ${h * 0.71} C${MID - 13 * s} ${h * 0.86}, ${MID} ${h * 0.86}, ${MID} ${h + 1}`;
  return (
    <View onLayout={(e) => setH(Math.round(e.nativeEvent.layout.height))} style={{ paddingLeft: GUTTER, paddingBottom: 34 }}>
      {h ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Svg width={GUTTER} height={h}>
            <Path d={d} stroke={c.look.travelEdge} strokeWidth={15} fill="none" strokeLinecap={end ? 'round' : 'butt'} />
            <Path d={d} stroke={c.look.travel.driving} strokeWidth={9} fill="none" strokeLinecap={end ? 'round' : 'butt'} />
          </Svg>
          {stop || end ? <View style={{ position: 'absolute', left: MID - 13, top: 4, width: 26, height: 26, borderRadius: 13, borderWidth: 7, borderColor: c.look.travel.driving, backgroundColor: c.look.travelEdge }} /> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

function Stop({ p, width, tall, onFailed }: { p: Pick; width: number; tall: boolean; onFailed: () => void }) {
  const c = usePage(), t = useTheme(), name = p.place.name ?? '', ink = c.look.text;
  return (
    <View>
      <Words size={30} color={ink} style={{ marginBottom: 8 }}>{minWords(p)}</Words>
      <Photo photo={p.photo} height={Math.round(width * (tall ? 1.05 : 0.72))} onPress={() => openPlace(p, 'photo')} label={`Photo of ${name}. Open ${name}`} onFailed={onFailed} style={{ borderTopLeftRadius: 20, borderBottomLeftRadius: 20 }} ink={ink} />
      <View style={{ paddingRight: 14, paddingTop: 6 }}>
        <Words size={24} color={ink}>{name}</Words>
        <T color={ink} style={{ marginTop: 3 }}>{p.why}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ marginLeft: -10 }}><Quiet title="Take me there" ink={t.accentText} label={`Take me there: ${name}`} onPress={() => directionsTo(p.place, false, !!p.foot)} /></View>
          <PinButton compact onLight source={{ kind: 'place', place: p.place }} />
        </View>
      </View>
    </View>
  );
}

function Sign({ way }: { way: Way }) {
  const c = usePage();
  return (
    <Pressable testID={way.id} onPress={way.go} accessibilityRole="button" accessibilityLabel={`${way.title}. ${way.sub}`} style={({ pressed }) => ({ marginRight: 16, borderRadius: 20, backgroundColor: c.panel, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14, opacity: pressed ? 0.85 : 1 })}>
      <Ionicons name={way.icon} size={32} color={useTheme().accentText} />
      <View style={{ flex: 1 }}><Words size={22}>{way.title}</Words><T color={c.ink} style={{ marginTop: 2 }}>{way.sub}</T></View>
      <Ionicons name="chevron-forward" size={22} color={c.ink} />
    </Pressable>
  );
}
function DrivesStop({ width, photo }: { width: number; photo: ReturnType<typeof drivesPhoto> }) {
  const c = usePage(), w = WAYS.drives;
  if (!photo) return <Sign way={w} />;
  return (
    <Pressable testID={w.id} onPress={w.go} accessibilityRole="button" accessibilityLabel={`${w.title}. ${w.sub}`} style={({ pressed }) => ({ marginRight: 16, borderRadius: 20, overflow: 'hidden', backgroundColor: c.panel, opacity: pressed ? 0.88 : 1 })}>
      <Photo photo={photo} height={Math.round(width * 0.62)} label="Green cliffs above the sea at Rapid Bay" credit={false} />
      <View style={{ padding: 16, paddingTop: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}><Words size={24}>{w.title}</Words><T color={c.ink} style={{ marginTop: 2 }}>{w.sub}</T>
          <T cap={1.4} color={c.ink} style={{ fontSize: 11.5, lineHeight: 15, opacity: 0.78, marginTop: 6 }}>{`${photo.short} · ${DRIVES_WHERE}`}</T></View>
        <Ionicons name="chevron-forward" size={22} color={c.ink} />
      </View>
    </Pressable>
  );
}
