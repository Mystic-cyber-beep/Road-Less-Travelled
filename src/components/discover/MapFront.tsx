import { router } from 'expo-router';
import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LonLat } from '../../core/geo';
import type { Closer } from '../../services/closer';
import type { Discover } from '../../services/discoverPicks';
import { Go, Sky, usePage } from '../PosterPage';
import { MapCredit } from '../Sky';
import { usePanelBottom } from '../tabBar';
import { SquareButton, T } from '../ui';
import { NearMap, Words, openPlace } from './parts';

/** Where nobody has a good photo of anything yet, the map leads: the places we've checked, or, where there are none, their own streets. It says so plainly. */
export function MapFront({ here, places, night, more }: { here: LonLat; places: Closer[]; night: Discover['night']; more: () => void }) {
  const c = usePage(), { width, height, fontScale } = useWindowDimensions(), insets = useSafeAreaInsets(), screen = height - usePanelBottom() - 12, big = height / fontScale > 690;
  const pins = places.slice(0, 12), n = places.length, first = pins[0];
  return (
    <View style={{ height: screen + 34, overflow: 'hidden', backgroundColor: c.look.land }}>
      <View style={{ position: 'absolute', left: 0, top: 0 }}><NearMap here={here} pins={pins} width={width} height={screen + 34} top={insets.top + (big ? 205 : 195)} bottom={big ? 130 : 160} onPin={openPlace} /></View>
      <Sky width={width} height={insets.top + (big ? 200 : 170)} />
      <View pointerEvents="box-none" style={{ height: screen, paddingTop: insets.top + 8, justifyContent: 'space-between' }}>
        <View pointerEvents="box-none" style={{ paddingLeft: 22, paddingRight: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Words size={big ? 38 : 28} cap={1.1} color={c.look.skyText}>{n > 1 ? `${n} places near you` : n ? '1 place near you' : 'These roads are all yours'}</Words>
            <T cap={1.2} color={c.look.skyText} style={{ fontWeight: '700', fontSize: 15, lineHeight: 20, marginTop: 3 }}>{night ? `It’s dark now. The sun’s up at ${night.up}.` : n ? `${n > 1 ? 'None are' : 'It isn’t'} on your map yet. Tap a pin.` : 'We don’t know any places around here yet. You could find the first.'}</T>
          </View>
          <SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={more} />
        </View>
        <View style={{ paddingHorizontal: 16 }}>
          <View style={{ height: 26, marginLeft: -10 }}><MapCredit bottom={6} /></View>
          {first ? <Go title="Show me the nearest" icon="location" onPress={() => openPlace(first)} hint={first.place.name ?? undefined} /> : <Go title="Find me a new street" icon="footsteps" onPress={() => router.push('/new-street')} />}
        </View>
      </View>
    </View>
  );
}
