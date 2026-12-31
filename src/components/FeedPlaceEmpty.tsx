import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { haversine } from '../core/geo';
import { FeedScope } from '../core/postRegions';
import { PLACE_KINDS, isSuggestable } from '../core/places';
import { asPlace, catalogueIn } from '../services/catalogue';
import { recommendOnly } from '../services/recommend';
import { savePlanEnds } from '../services/outings';
import { showOnMap, showPlaceOnMap } from '../services/placeActions';
import { openPinPicker } from '../services/pins';
import { radius, useTheme } from '../theme';
import { Button, Row, T, holdsButtons, rowWords } from './ui';
import { EmptyCard } from './EmptyCard';

/**
 * A chosen place with no community posts yet: says so plainly (nothing is made up), and offers
 * real things to do there: plan an outing from it, see it on the map, and the publicly mapped places
 * nearby from the reviewed catalogue, clearly labelled as map places, not posts.
 */
export function FeedPlaceEmpty({ scope, title, onWorldwide }: { scope: FeedScope; title: string; onWorldwide: () => void }) {
  const t = useTheme();
  const place = scope.kind === 'place' ? scope : null;
  const mapped = useMemo(() => {
    if (!place || place.level === 'country') return [];
    const box: [number, number, number, number] = place.bbox && place.level === 'admin' ? place.bbox
      : [place.lonlat[0] - place.radiusKm / 90, place.lonlat[1] - place.radiusKm / 111, place.lonlat[0] + place.radiusKm / 90, place.lonlat[1] + place.radiusKm / 111];
    return recommendOnly(catalogueIn(box).map(asPlace).filter((p) => p.name && isSuggestable(p)))
      .sort((a, b) => haversine(place.lonlat, a.lonlat) - haversine(place.lonlat, b.lonlat)).slice(0, 8);
  }, [place]);
  const name = place?.name ?? title;
  return (
    <View style={{ marginHorizontal: 16, gap: 12, paddingTop: 6 }}>
      <EmptyCard icon="images-outline" eyebrow={name} title="No community posts here yet" text={`Nobody has shared ${name} yet. Be the first when you go, or plan a visit.`} />
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {place && place.level !== 'country' ? (
          <Button title="Plan an outing from here" icon="map" size="sm" style={{ flexGrow: 1 }} onPress={async () => {
            await savePlanEnds({ start: { lonlat: place.lonlat, name: place.name, kind: 'place' }, finish: null }).catch(() => {});
            router.push('/plan');
          }} />
        ) : null}
        {place ? <Button title="Show on the map" icon="location-outline" kind="secondary" size="sm" style={{ flexGrow: 1 }} onPress={() => {
          // a country or a state is an area, not a spot: its name is said at the top, with no pin in the middle of it
          const area = place.level === 'country' || place.level === 'admin';
          showOnMap({ title: place.name, at: place.lonlat, zoom: place.level === 'country' ? 5 : area ? 8 : 12, spots: area ? [] : [{ id: 'area', name: place.name, lonlat: place.lonlat }] });
        }} /> : null}
        <Button title="Everywhere" icon="earth" kind="secondary" size="sm" style={{ flexGrow: 1 }} onPress={onWorldwide} />
      </Row>
      {mapped.length ? (
        <View style={{ gap: 6 }}>
          <T variant="eyebrow">Places on the map near {name}</T>
          <T variant="small" color={t.muted}>Verified places nearby (reviewed, or a public park or beach confirmed by two sources): map places, not community posts.</T>
          {mapped.map((p) => (
            <Pressable key={p.id} onPress={() => showPlaceOnMap(p)} accessibilityRole="button" accessibilityLabel={`${p.name}, ${PLACE_KINDS[p.kind].label}. Show on the map`} {...holdsButtons}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: PLACE_KINDS[p.kind].color }} />
              <View style={{ flex: 1, minWidth: 0 }} {...rowWords(`${p.name}, ${PLACE_KINDS[p.kind].label}. Show on the map`)}>
                <T style={{ fontWeight: '700' }} numberOfLines={1}>{p.name}</T>
                <T variant="small">{PLACE_KINDS[p.kind].label}</T>
              </View>
              <Pressable onPress={() => openPinPicker({ kind: 'place', place: p })} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Pin ${p.name}`}>
                <Ionicons name="bookmark-outline" size={20} color={t.primary} />
              </Pressable>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
