import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { PLACE_KINDS, Place, placeLabel } from '../core/places';
import { askClosed, useClosedAsk } from '../services/closedAsk';
import { openNearby } from '../services/closedNearby';
import { ClosedInfo, closedLine, closureFor } from '../services/closures';
import { directionsTo, showPlaceOnMap } from '../services/placeActions';
import { fmtKm, radius, useTheme } from '../theme';
import { PinButton, Sheet } from './PinButton';
import { PlacePhoto } from './PlacePhoto';
import { Button, Row, T } from './ui';

/** The words over a photo: "Closed for now", or "Open again" in My Pins. Nothing when neither. */
export function ClosedMark({ place, again, style }: { place: Place; again?: boolean; style?: any }) {
  const t = useTheme(), info = closureFor(place);
  if (!info && !again) return null;
  return (
    <View pointerEvents="none" style={[{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: info ? '#1B1B1BE0' : t.cta }, style]}>
      <Ionicons name={info ? 'time-outline' : 'sunny-outline'} size={13} color={info ? '#fff' : t.ctaText} />
      <T cap={1.4} style={{ color: info ? '#fff' : t.ctaText, fontSize: 12.5, fontWeight: '800', flexShrink: 1 }}>{info ? info.label : 'Open again'}</T>
    </View>
  );
}

/**
 * Closed, or partly closed: what, why, until when if its page says, what is still open, when we last checked, and two or
 * three open places near it. Shows nothing for a place with no closure, so every card can hold it:
 *
 *   <ClosedNote place={place} onLeave={closeTheSheetItIsIn} />
 *   <ClosedNote place={place} brief />    the words only (a post in the Feed, a list)
 */
export function ClosedNote({ place, brief, noSave, onLeave }: { place: Place; brief?: boolean; /** its card has a Pin button already */ noSave?: boolean; onLeave?: () => void }) {
  const t = useTheme();
  const info = closureFor(place);
  if (!info) return null;
  return (
    <View style={{ gap: 14 }}>
      <View style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 14, gap: 8 }}>
        <Row gap={8} style={{ alignItems: 'center' }}>
          <Ionicons name="time-outline" size={20} color={t.accentText} />
          <T header style={{ fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 25, flex: 1 }}>{info.label}</T>
        </Row>
        <T style={{ lineHeight: 22 }}>{info.reason}{info.when ? ` ${info.when}` : ''}</T>
        {info.openNow ? (
          <Row gap={8} style={{ alignItems: 'flex-start' }}>
            <Ionicons name="checkmark-circle" size={18} color={t.primary} style={{ marginTop: 2 }} />
            <T style={{ flex: 1, lineHeight: 22, fontWeight: '700' }}>{info.openNow}</T>
          </Row>
        ) : null}
        <Pressable disabled={!info.page} onPress={() => info.page && Linking.openURL(info.page).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${info.read}. Opens the official page`} hitSlop={6} style={{ minHeight: 36, justifyContent: 'center' }}>
          <T variant="small" color={t.muted}>{info.read}{info.page ? <T variant="small" color={t.primary} style={{ fontWeight: '800' }}>{'  '}See the official page</T> : null}</T>
        </Pressable>
        {!brief && !noSave && info.hold ? <PinButton source={{ kind: 'place', place }} title="Save it for when it opens" onBefore={onLeave} style={{ alignSelf: 'stretch' }} /> : null}
      </View>
      {brief || info.state === 'times' && !info.hold ? null : <OpenNearby place={place} info={info} onLeave={onLeave} />}
    </View>
  );
}

function OpenNearby({ place, info, onLeave }: { place: Place; info: ClosedInfo; onLeave?: () => void }) {
  const t = useTheme();
  const list = useMemo(() => openNearby(place), [place.id, place.name, place.lonlat[0], place.lonlat[1]]);
  if (!list.length || (!info.hold && info.state !== 'part')) return null;
  return (
    <View style={{ gap: 8 }}>
      <View>
        <T header style={{ fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 25 }}>Open and close by</T>
        <T variant="small" color={t.muted}>{`Straight-line distance from ${placeLabel(place)}. We know of no closure at these.`}</T>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 4 }}>
        {list.map(({ place: p, away }) => (
          <View key={p.id} style={{ width: 156, borderRadius: radius.md, overflow: 'hidden', backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
            <PlacePhoto place={p} width={156} height={108} compact noCount />
            <View style={{ padding: 10, gap: 8, flex: 1, justifyContent: 'space-between' }}>
              <Pressable onPress={() => { onLeave?.(); showPlaceOnMap(p); }} accessibilityRole="button" accessibilityLabel={`${placeLabel(p)}, ${fmtKm(away)} from ${placeLabel(place)}. Shows it on the map`}>
                <T style={{ fontWeight: '800', lineHeight: 20 }} numberOfLines={2}>{placeLabel(p)}</T>
                <T variant="small" color={t.muted}>{`${fmtKm(away)}, ${PLACE_KINDS[p.kind].label.toLowerCase()}`}</T>
              </Pressable>
              <Button title="Take me there" size="sm" kind="cta" onPress={() => { onLeave?.(); directionsTo(p); }} style={{ paddingHorizontal: 8 }} />
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** Someone pressed "Take me there" on a closed place: this comes before any route. Once, in the root layout. */
export function ClosedSheetHost() {
  const ask = useClosedAsk();
  const [ready, setReady] = useState(false);
  // an iPhone shows one sheet at a time: let the one it was pressed in close first
  useEffect(() => { if (!ask) { setReady(false); return; } const id = setTimeout(() => setReady(true), Platform.OS === 'ios' ? 450 : 0); return () => clearTimeout(id); }, [ask]);
  if (!ask) return null;
  const { place, go } = ask, close = () => askClosed(null);
  return (
    <Sheet everyPage visible={ready} onClose={close} title={placeLabel(place)}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 14, paddingBottom: 8 }}>
        <ClosedNote place={place} onLeave={close} />
        {go ? <Button title="Take me to the part that’s open" kind="cta" icon="navigate" onPress={() => { close(); go(); }} /> : ask.info.hold ? null : <T>We haven’t checked where its open part begins, so there’s no way there from here yet.</T>}
        <Button title="Look at it on the map" kind="ghost" icon="map-outline" onPress={() => { close(); showPlaceOnMap(place); }} />
      </ScrollView>
    </Sheet>
  );
}

/** For reading aloud, and for a place's name in a list. */
export const closedWords = (place: Place) => { const c = closureFor(place); return c ? closedLine(c) : null; };
