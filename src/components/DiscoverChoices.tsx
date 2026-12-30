import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { LonLat } from '../core/geo';
import { THEMED_KINDS, Place } from '../core/places';
import { asPlace, searchCatalogue } from '../services/catalogue';
import { closureFor } from '../services/closures';
import { showPlaceOnMap } from '../services/placeActions';
import { hasKnownPhoto } from '../services/placeGallery';
import { useWanderer } from '../services/wanderer';
import { CloserCard } from './CloserCard';
import { PinWall, asWall } from './PinWall';
import { BigRow, Button, T } from './ui';

const FAR = 200_000; // further than this isn't "near you"

/** Checked places with a real photo, closest first; open ones only. With no position: ones worth the trip, anywhere. */
export function wallPlaces(near: LonLat | null, most = 14, not: string | null = null): { places: Place[]; close: boolean } {
  const found = searchCatalogue({ photo: true, tier: 'verified', ...(near ? { near } : {}) }, 80)
    .map((e) => ({ e, p: asPlace(e) })).filter(({ p }) => !THEMED_KINDS.includes(p.kind) && p.id !== not && !closureFor(p) && hasKnownPhoto(p));
  const close = near ? found.filter(({ e }) => (e.distance ?? Infinity) < FAR) : [];
  return { places: (close.length >= 4 ? close : found).slice(0, most).map(({ p }) => p), close: close.length >= 4 };
}

/** The first thing in Discover: somewhere close they haven't been, three ways to go looking, and a wall of places to want. */
export function DiscoverChoices({ origin, open, onOpen }: { origin: LonLat | null; open: boolean; onOpen: () => void }) {
  const { width } = useWindowDimensions();
  const wanderer = useWanderer();
  const [first, setFirst] = useState<string | null>(null);
  const at = origin ? `${origin[0].toFixed(2)},${origin[1].toFixed(2)}` : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const wall = useMemo(() => { const w = wallPlaces(origin, 14, first); return { ...w, pins: w.places.map(asWall) }; }, [at, first]);
  if (open) return <View style={{ marginHorizontal: 16 }}><Button testID="discover-browse" title="Back to Discover" icon="arrow-back" kind="secondary" onPress={onOpen} /></View>;
  return (
    <View style={{ marginHorizontal: 16, gap: 14 }}>
      <CloserCard origin={origin} onFirst={setFirst} />
      <View style={{ paddingHorizontal: 4 }}>
        <BigRow testID="discover/how-long" icon="hourglass-outline" title="How long have you got?" sub="One place, right now, and home in time" onPress={() => router.push('/how-long')} />
        <BigRow testID="discover/scenic-drives" icon="car-sport-outline" title="Scenic drives" sub="Roads worth driving for their own sake" onPress={() => router.push('/scenic-drives')} />
        <BigRow testID="discover/plan" icon="flag-outline" title="Plan a day out" sub={wanderer ? 'A few stops, today or another day' : 'A few stops, today or another day. Part of Wanderer'} onPress={() => router.push('/plan')} />
      </View>
      <T variant="display" style={{ marginTop: 10, marginHorizontal: 4 }}>{wall.close ? 'Not far from you' : 'Worth the trip'}</T>
      <PinWall toSave pins={wall.pins} width={width - 32} here={origin} onOpen={(p) => showPlaceOnMap(wall.places.find((x) => x.id === p.id)!)} />
      <Button testID="discover-browse" title="See everything near you" kind="secondary" size="lg" onPress={onOpen} />
      <T variant="small" center style={{ fontSize: 12, lineHeight: 17 }}>Open a place to see who took its photo.</T>
    </View>
  );
}
