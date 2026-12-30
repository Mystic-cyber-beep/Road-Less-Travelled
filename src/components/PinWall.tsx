import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { PAPER } from '../core/bigType';
import { LonLat, haversine } from '../core/geo';
import { postcards, wallColumns } from '../core/pinWall';
import { Pin, pinAsPlace, pinLabel, placeKindOf, sourcePlace } from '../core/pins';
import { PLACE_KINDS, Place } from '../core/places';
import { useBeenDays } from '../services/beenDays';
import { closureFor } from '../services/closures';
import { directionsTo } from '../services/placeActions';
import { fmtDate, fmtKm } from '../theme';
import { PinButton } from './PinButton';
import { PinPicture } from './PinPicture';
import { CARD, PaperCard, Postmark } from './PostPaper';
import { BigTitle, T } from './ui';

/**
 * A wall of places, in two columns of different heights (three on a wide screen), with a postcard
 * here and there. A place you've been has a postmark. Press one to open it, or its arrow
 * to go there. The only words are its name and how far it is; who took the photo is on the opened pin.
 */
export function PinWall({ pins, width, here, onOpen, toSave }: { pins: Pin[]; width: number; here: LonLat | null; onOpen: (p: Pin) => void; /** places you haven't saved yet: each has a bookmark instead of an arrow, and none is a postcard */ toSave?: boolean }) {
  const { fontScale } = useWindowDimensions();
  const cols = width >= 640 ? 3 : 2, gap = 10, col = Math.floor((width - gap * (cols - 1)) / cols);
  const columns = useMemo(() => wallColumns(pins, cols, (60 * Math.min(fontScale, 1.6)) / col), [pins, cols, col, fontScale]);
  const cards = useMemo(() => (toSave ? new Set<string>() : postcards(pins)), [pins, toSave]), days = useBeenDays(pins);
  return (
    <View style={{ flexDirection: 'row', gap, alignItems: 'flex-start' }}>
      {columns.map((list, i) => (
        <View key={i} style={{ width: col, gap: 16 }}>
          {list.map(({ pin, ratio }) => <Tile key={pin.id} pin={pin} width={col} height={Math.round(col * ratio)} here={here} onOpen={onOpen} card={cards.has(pin.id)} toSave={toSave} day={days[pin.id] ?? null} />)}
        </View>
      ))}
    </View>
  );
}

const Tile = React.memo(function Tile({ pin, width, height, here, onOpen, card, day, toSave }: { toSave?: boolean; pin: Pin; width: number; height: number; here: LonLat | null; onOpen: (p: Pin) => void; card: boolean; day: number | null }) {
  const name = pinLabel(pin), pad = card ? 8 : 0, inner = width - pad * 2, tall = height - pad;
  const far = here ? `${fmtKm(haversine(here, pin.place.lonlat))} away` : PLACE_KINDS[placeKindOf(pin.place.kind)].label;
  const been = pin.visitedAt ? `, you’ve been${day ? `, ${fmtDate(day)}` : ''}` : '';
  // under the photo, across its edge: people's pictures are left clean
  const mark = pin.visitedAt ? <View style={{ marginTop: -16 }}><Postmark at={day} size={50} /></View> : null, words = inner - (mark ? 54 : 0);
  const shut = closureFor(pinAsPlace(pin));
  const picture = (
    <View>
      <PinPicture pin={pin} width={inner} height={tall} rounded={card ? 2 : 18} />
      {shut ? <View style={{ position: 'absolute', left: 8, bottom: 14, right: 60, alignItems: 'flex-start' }}><T cap={1.3} style={{ fontSize: 14, lineHeight: 19, fontWeight: '800', color: '#FFFFFF', backgroundColor: '#8E1B12', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4 }}>Closed for now</T></View> : null}
    </View>
  );
  return (
    <View>
      <Pressable onPress={() => onOpen(pin)} accessibilityRole="button" accessibilityLabel={`${name}, ${far}${been}${shut ? ', closed for now' : ''}`}
        style={({ pressed }) => pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] }}>
        {card ? (
          <PaperCard width={width} pad={pad} lean={pin.id.charCodeAt(0) % 2 ? 1.4 : -1.4}>
            {picture}
            <View style={{ paddingTop: 7, paddingHorizontal: 2, flexDirection: 'row', gap: 4 }}><View style={{ flex: 1 }}>
              <BigTitle width={words - 4} max={24} min={17} lines={3} color={CARD.ink}>{name}</BigTitle>
              <T cap={1.6} variant="small" numberOfLines={1} color={CARD.ink}>{far}</T>
            </View>{mark}</View>
          </PaperCard>
        ) : (
          <>
            {picture}
            <View style={{ paddingHorizontal: 4, paddingTop: 7, flexDirection: 'row', gap: 4 }}><View style={{ flex: 1 }}>
              <T cap={1.6} numberOfLines={2} style={{ fontSize: 16, lineHeight: 20, fontWeight: '800' }}>{name}</T>
              <T cap={1.6} variant="small" numberOfLines={1}>{far}</T>
            </View>{mark}</View>
          </>
        )}
      </Pressable>
      {toSave ? <PinButton compact onLight source={{ kind: 'place', place: pinAsPlace(pin) }} style={{ position: 'absolute', right: 6, top: height - 54, width: 48, height: 48, borderRadius: 24 }} /> : (
      <Pressable onPress={() => directionsTo(pinAsPlace(pin))} accessibilityRole="button" accessibilityLabel={`Take me there: ${name}`}
        style={({ pressed }) => [{ position: 'absolute', right: 6 + pad, top: height - 54, width: 48, height: 48, borderRadius: 24, backgroundColor: PAPER.bg, alignItems: 'center', justifyContent: 'center', elevation: card ? 6 : 0 }, pressed && { opacity: 0.8 }]}>
        <Ionicons name="navigate" size={21} color={PAPER.ink} />
      </Pressable>
      )}
    </View>
  );
});

/** The little maps are made from OpenStreetMap; who took each photo is on the pin itself, one press away. */
export function Credit() {
  return <T variant="small" center style={{ fontSize: 12, lineHeight: 17, marginTop: 4 }}>Only you see your pins. Open one to see who took its photo. Maps: OpenFreeMap © OpenMapTiles, data from OpenStreetMap</T>;
}

/** Any place as something the wall can show, before anybody has saved it. */
export const asWall = (place: Place): Pin => ({ id: place.id, place: sourcePlace({ kind: 'place', place }), origin: 'place', createdAt: 0 } as Pin);
