import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { LonLat } from '../core/geo';
import { Closer, closerPlaces } from '../services/closer';
import { usePlaceMap } from '../services/placeMaps';
import { useApp } from '../state/store';
import { radius, useTheme } from '../theme';
import { Postcard } from './Postcard';
import { T } from './ui';

/** The way in, on Discover: the nearest place that isn't on their map yet, as big as it deserves, and a street to try. */
export function CloserCard({ origin, onFirst }: { origin: LonLat | null; /** the place it shows, so nothing else on the page repeats it */ onFirst?: (id: string | null) => void }) {
  const t = useTheme(), { width } = useWindowDimensions(), version = useApp((s) => s.dataVersion);
  const [first, setFirst] = useState<Closer | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const at = origin ? `${origin[0].toFixed(3)},${origin[1].toFixed(3)}` : '';
  useEffect(() => {
    let live = true;
    if (!origin) { setFirst(null); return; }
    closerPlaces(origin).then((a) => { if (live) { setFirst(a.list[0] ?? null); onFirst?.(a.list[0]?.place.id ?? null); } }).catch(() => {});
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, version]);
  const c = first && broken !== first.place.id ? first : null, name = c?.place.name ?? '', map = usePlaceMap(c && !c.photo ? c.place.lonlat : null); // no photo yet: a piece of map of the very spot
  return (
    <View style={{ gap: 12 }}>
      <Pressable onPress={() => router.push('/closer')} accessibilityRole="button" accessibilityLabel={c ? `Closer than you think. ${name}. ${c.when}. Not on your map yet` : 'Closer than you think. Places near you to see'}
        style={({ pressed }) => [{ gap: 14 }, pressed && { opacity: 0.88 }]}>
        <T variant="display">Closer than you think</T>
        {c ? <Postcard inButton name={name} width={width - 32} ratio={0.78} photo={c.photo ? { src: c.photo.asset ?? { uri: c.photo.uri! }, credit: c.photo.credit } : map ? { src: { uri: map }, credit: '© OpenMapTiles © OpenStreetMap' } : null} town={`${c.when}. Not on your map yet`} onPhotoFailed={() => setBroken(c.place.id)} />
          : <T style={{ fontWeight: '700' }}>Places near you that aren’t on your map yet</T>}
      </Pressable>
      <Pressable onPress={() => router.push('/new-street')} accessibilityRole="button" accessibilityLabel="Find a street you’ve never been down" accessibilityHint="On foot or a short drive, from where you are"
        style={({ pressed }) => [{ minHeight: 64, borderRadius: radius.lg, backgroundColor: t.cta, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 12 }, pressed && { opacity: 0.9 }]}>
        <Ionicons name="footsteps" size={24} color={t.ctaText} />
        <T cap={1.4} style={{ flex: 1, color: t.ctaText, fontFamily: 'Barlow_700Bold', fontSize: 19, lineHeight: 24 }}>A street you’ve never been down</T>
        <Ionicons name="chevron-forward" size={22} color={t.ctaText} />
      </Pressable>
    </View>
  );
}
