import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { LonLat, haversine } from '../core/geo';
import { nearScreen, wallColumns } from '../core/pinWall';
import { Pin, pinAsPlace, pinLabel, placeKindOf, sourcePlace } from '../core/pins';
import { PLACE_KINDS, Place } from '../core/places';
import { useBeenDays } from '../services/beenDays';
import { closureFor } from '../services/closures';
import { directionsTo } from '../services/placeActions';
import { usePlaceMap } from '../services/placeMaps';
import { useOpenAgain } from '../services/openAgain';
import { usePinCovers } from '../services/pinCovers';
import { WallScroll } from '../services/wallScroll';
import { learnPinShape, pinShape, usePinShapes } from '../services/pinShapes';
import { cardShadow, fmtDate, fmtKm, useTheme } from '../theme';
import { PinButton } from './PinButton';
import { PinPicture, usePinPhoto } from './PinPicture';
import { Postcard } from './Postcard';
import { INK, PAPER_WHITE } from './PostcardArt';
import { T } from './ui';

/** The print's white edge, and the ink on it: paper is white in every look, light or dark. */
const EDGE = 5, SOFT = '#5F4A40', TEAL = '#0A6A75', RED = '#A32B16';

/**
 * A wall of prints in two columns (three on a wide screen), each photo whole and in its own shape, with nothing on it.
 * On the white strip below: its name, how far it is, and one button (go there, or save it). Press the print to open it.
 */
export function PinWall({ pins, width, here, onOpen, toSave, scroll }: { /** where the page is scrolled to: prints far from the screen then put their picture down. For any wall that can be long */ scroll?: WallScroll; pins: Pin[]; width: number; here: LonLat | null; onOpen: (p: Pin) => void; /** places you haven't saved yet: the button saves */ toSave?: boolean }) {
  const { fontScale } = useWindowDimensions(), ready = usePinShapes(), covers = usePinCovers();
  const cols = width >= 640 ? 3 : 2, gap = 8, col = Math.floor((width - gap * (cols - 1)) / cols);
  // which column a print is in is settled once: one that turns out taller only pushes down what is under it
  const columns = useMemo(() => wallColumns(pins, cols, (82 * Math.min(fontScale, 1.6)) / col, (p) => 1 / pinShape(p, !!covers[p.id] || !!p.photo)), [pins, cols, col, fontScale, ready]);
  const days = useBeenDays(pins), again = useOpenAgain(pins, !toSave);
  const top = useRef(0);
  if (!ready) return null;
  return (
    <View onLayout={(e) => { top.current = e.nativeEvent.layout.y; scroll?.tell(); }} style={{ flexDirection: 'row', gap, alignItems: 'flex-start' }}>
      {columns.map((list, i) => (
        <View key={i} style={{ width: col, gap: 12 }}>
          {list.map(({ pin }) => <Tile key={pin.id} scroll={scroll} top={top} pin={pin} width={col} here={here} onOpen={onOpen} toSave={toSave} own={!!covers[pin.id]} again={again.has(pin.id)} day={days[pin.id] ?? null} />)}
        </View>
      ))}
    </View>
  );
}

const Tile = React.memo(function Tile({ pin, width, here, onOpen, day, toSave, again, own, scroll, top }: { scroll?: WallScroll; top: React.RefObject<number>; pin: Pin; width: number; here: LonLat | null; onOpen: (p: Pin) => void; toSave?: boolean; again?: boolean; own: boolean; day: number | null }) {
  const t = useTheme(), name = pinLabel(pin), w = width - EDGE * 2, [, measured] = useState(0);
  const h = Math.round(w / pinShape(pin, own || !!pin.photo)), place = pinAsPlace(pin);
  // how far down its column it is, once it has been laid out; until then it counts as near
  const at = useRef<{ y: number; h: number } | null>(null);
  const near = useSyncExternalStore(useCallback((f: () => void) => scroll?.listen(f) ?? (() => {}), [scroll]),
    () => !scroll || !at.current || nearScreen({ y: scroll.box + top.current + at.current.y, h: at.current.h }, scroll.screen));
  const far = here ? `${fmtKm(haversine(here, pin.place.lonlat))} away` : PLACE_KINDS[placeKindOf(pin.place.kind)].label;
  const shut = closureFor(place), been = pin.visitedAt ? `Been there${day ? `, ${fmtDate(day)}` : ''}` : null;
  const state = shut ? shut.label : again ? 'Open again' : null;
  const small = { fontSize: 14, lineHeight: 18 }, big = useWindowDimensions().fontScale > 1.4; // large text gets the whole width, so no name breaks inside a word
  return (
    <View onLayout={scroll ? (e) => { const { y, height } = e.nativeEvent.layout; at.current = { y, h: height }; scroll.tell(); } : undefined} style={{ padding: EDGE, paddingBottom: 0, borderRadius: 3, backgroundColor: PAPER_WHITE, ...cardShadow(t) }}>
      <Pressable onPress={() => onOpen(pin)} accessibilityRole="button" accessibilityLabel={[name, far, been, state].filter(Boolean).join(', ')} style={({ pressed }) => pressed && { opacity: 0.85 }}>
        {!near ? <View style={{ width: w, height: h, borderRadius: 1, backgroundColor: t.header }} /> : <PinPicture pin={pin} width={w} height={h} rounded={1} onSize={(a, b) => { if (learnPinShape(pin, a, b)) measured((n) => n + 1); }} />}
      </Pressable>
      <View style={{ flexDirection: big ? 'column' : 'row', alignItems: big ? 'flex-end' : 'center', minHeight: 56, paddingLeft: big ? 2 : 4 }}>
        <Pressable onPress={() => onOpen(pin)} accessible={false} importantForAccessibility="no-hide-descendants" style={big ? { alignSelf: 'stretch', paddingTop: 7 } : { flex: 1, paddingVertical: 7 }}>
          <T cap={1.4} color={INK} style={{ fontSize: 15.5, lineHeight: 19, fontWeight: '800' }}>{name}</T>
          {state ? <T cap={1.6} color={shut ? RED : TEAL} style={{ ...small, fontWeight: '800' }}>{state}</T> : null}
          {been ? <T cap={1.6} color={TEAL} style={{ ...small, fontWeight: '800' }}>{been}</T> : null}
          <T cap={1.6} color={SOFT} style={small}>{far}</T>
        </Pressable>
        {toSave ? <PinButton compact source={{ kind: 'place', place }} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: 'transparent' }} ink={INK} />
          : shut?.hold ? null : (
            <Pressable onPress={() => directionsTo(place)} accessibilityRole="button" accessibilityLabel={`Take me there: ${name}`} style={({ pressed }) => [{ width: 48, height: 48, marginRight: -4, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.5 }]}>
              <Ionicons name="navigate" size={21} color={TEAL} />
            </Pressable>
          )}
      </View>
    </View>
  );
});

/** A place as a print: its photo, or else a piece of map of the very spot, with a white edge and nothing written on the picture. */
export function Print({ pin, name, width, ratio, words, day, photo: own, creditElsewhere }: { pin: Pin; name: string; width: number; ratio: number; words: string; day?: number | null; photo?: { source: number | { uri: string }; credit: string } | null; creditElsewhere?: boolean }) {
  const found = usePinPhoto(pin), photo = own ?? found, [failed, setFailed] = useState(false), map = usePlaceMap(photo && !failed ? null : pin.place.lonlat);
  const pic = photo && !failed ? { src: photo.source, credit: photo.credit } : map ? { src: { uri: map }, credit: '© OpenMapTiles © OpenStreetMap' } : null;
  return <Postcard inButton creditElsewhere={creditElsewhere} name={name} width={width} ratio={ratio} town={words} photo={pic} onPhotoFailed={() => { if (photo) setFailed(true); }} day={day} mark={pin.visitedAt ? 'been' : null} />;
}

/** The little maps are made from OpenStreetMap; who took each photo is on the pin itself, one press away. */
export function Credit() {
  return <T variant="small" center style={{ fontSize: 12, lineHeight: 17, marginTop: 4 }}>Only you see your pins. Open one to see who took its photo. Maps: OpenFreeMap © OpenMapTiles, data from OpenStreetMap</T>;
}

/** Any place as something the wall can show, before anybody has saved it. */
export const asWall = (place: Place): Pin => ({ id: place.id, place: sourcePlace({ kind: 'place', place }), origin: 'place', createdAt: 0 } as Pin);
