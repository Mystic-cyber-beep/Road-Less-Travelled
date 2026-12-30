import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { PAPER } from '../core/bigType';
import { LonLat, haversine } from '../core/geo';
import { postcards, wallColumns } from '../core/pinWall';
import { Pin, pinAsPlace, pinLabel, placeKindOf, sourcePlace } from '../core/pins';
import { PLACE_KINDS, Place } from '../core/places';
import { useBeenDays } from '../services/beenDays';
import { closureFor } from '../services/closures';
import { directionsTo } from '../services/placeActions';
import { usePlaceMap } from '../services/placeMaps';
import { useOpenAgain } from '../services/openAgain';
import { fmtDate, fmtKm, useTheme } from '../theme';
import { PinButton } from './PinButton';
import { PinPicture, usePinPhoto } from './PinPicture';
import { Postcard } from './Postcard';
import { Postmark } from './PostPaper';
import { T } from './ui';

/**
 * A wall of places, in two columns of different heights (three on a wide screen), with a postcard
 * here and there. A place you've been has a postmark. Press one to open it, or its arrow
 * to go there. The only words are its name and how far it is; who took the photo is on the opened pin.
 */
export function PinWall({ pins, width, here, onOpen, toSave }: { pins: Pin[]; width: number; here: LonLat | null; onOpen: (p: Pin) => void; /** places you haven't saved yet: each is a print with a bookmark on its corner */ toSave?: boolean }) {
  const { fontScale } = useWindowDimensions();
  const cols = width >= 640 ? 3 : 2, gap = 10, col = Math.floor((width - gap * (cols - 1)) / cols);
  const columns = useMemo(() => wallColumns(pins, cols, (60 * Math.min(fontScale, 1.6)) / col), [pins, cols, col, fontScale]);
  const cards = useMemo(() => (toSave ? new Set(pins.map((p) => p.id)) : postcards(pins)), [pins, toSave]), days = useBeenDays(pins), again = useOpenAgain(pins, !toSave);
  return (
    <View style={{ flexDirection: 'row', gap, alignItems: 'flex-start' }}>
      {columns.map((list, i) => (
        <View key={i} style={{ width: col, gap: 16 }}>
          {list.map(({ pin, ratio }) => <Tile key={pin.id} pin={pin} width={col} height={Math.round(col * ratio)} here={here} onOpen={onOpen} card={cards.has(pin.id)} toSave={toSave} again={again.has(pin.id)} day={days[pin.id] ?? null} />)}
        </View>
      ))}
    </View>
  );
}

const Tile = React.memo(function Tile({ pin, width, height, here, onOpen, card, day, toSave, again }: { again?: boolean; toSave?: boolean; pin: Pin; width: number; height: number; here: LonLat | null; onOpen: (p: Pin) => void; card: boolean; day: number | null }) {
  const t = useTheme(), name = pinLabel(pin), pad = card ? 6 : 0;
  const far = here ? `${fmtKm(haversine(here, pin.place.lonlat))} away` : PLACE_KINDS[placeKindOf(pin.place.kind)].label;
  const been = pin.visitedAt ? `, you’ve been${day ? `, ${fmtDate(day)}` : ''}` : '';
  // under the photo, across its edge: people's pictures are left clean
  const mark = pin.visitedAt ? <View style={{ marginTop: -16 }}><Postmark at={day} size={50} /></View> : null;
  const shut = closureFor(pinAsPlace(pin));
  // closed, partly closed, or open again: said in the words below, never over the picture
  const state = shut ? shut.label : again ? 'Open again' : null;
  return (
    <View>
      <Pressable onPress={() => onOpen(pin)} accessibilityRole="button" accessibilityLabel={`${name}, ${far}${been}${state ? `, ${state.toLowerCase()}` : ''}`}
        style={({ pressed }) => pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] }}>
        {card ? (
          <PinCard pin={pin} name={name} width={width} ratio={(height - pad) / (width - pad * 2)} far={state ? `${state}, ${far}` : far} day={day} />
        ) : (
          <>
            <PinPicture pin={pin} width={width} height={height} />
            <View style={{ paddingHorizontal: 4, paddingTop: 7, flexDirection: 'row', gap: 4 }}><View style={{ flex: 1 }}>
              <T cap={1.6} numberOfLines={2} style={{ fontSize: 16, lineHeight: 20, fontWeight: '800' }}>{name}</T>
              {state ? <T cap={1.6} numberOfLines={1} color={shut ? t.danger : t.primary} style={{ fontSize: 14, lineHeight: 19, fontWeight: '800' }}>{state}</T> : null}
              <T cap={1.6} variant="small" numberOfLines={1}>{far}</T>
            </View>{mark}</View>
          </>
        )}
      </Pressable>
      {toSave ? <PinButton compact onLight source={{ kind: 'place', place: pinAsPlace(pin) }} style={{ position: 'absolute', right: 6 + pad, top: height - 54, width: 48, height: 48, borderRadius: 24, elevation: 6 }} /> : (
      <Pressable onPress={() => directionsTo(pinAsPlace(pin))} accessibilityRole="button" accessibilityLabel={`Take me there: ${name}`}
        style={({ pressed }) => [{ position: 'absolute', right: 6 + pad, top: height - 54, width: 48, height: 48, borderRadius: 24, backgroundColor: PAPER.bg, alignItems: 'center', justifyContent: 'center', elevation: card ? 6 : 0 }, pressed && { opacity: 0.8 }]}>
        <Ionicons name="navigate" size={21} color={PAPER.ink} />
      </Pressable>
      )}
    </View>
  );
});

/** One of the few that are real postcards. Who took its photo is on the opened pin. */
const PinCard = ({ pin, name, width, ratio, far, day }: { pin: Pin; name: string; width: number; ratio: number; far: string; day: number | null }) =>
  <Print pin={pin} name={name} width={width} ratio={ratio} words={far} day={day} creditElsewhere />;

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
