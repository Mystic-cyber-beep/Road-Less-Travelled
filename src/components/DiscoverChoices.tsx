import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { LonLat, haversine } from '../core/geo';
import { Place, PlaceKind } from '../core/places';
import { asPlace, searchCatalogue } from '../services/catalogue';
import { scenicPlaces } from '../services/outings';
import { hasKnownPhoto } from '../services/placeGallery';
import { radius, useTheme } from '../theme';
import { PlacePhoto } from './PlacePhoto';
import { useTabClearance } from './tabBar';
import { Row, T } from './ui';

/** A real, licensed photo from around here for each choice (anywhere, when there is none nearby). */
function picture(kinds: PlaceKind[], near: LonLat | null): Place | null {
  const e = searchCatalogue({ kinds, photo: true, tier: 'verified', ...(near ? { near } : {}) }, 1)[0];
  return e ? asPlace(e) : null;
}

/** The first thing in Discover: three clear choices, each with a photo. Everything else opens below when asked for. */
export function DiscoverChoices({ origin, open, onOpen }: { origin: LonLat | null; open: boolean; onOpen: () => void }) {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  const clear = useTabClearance();
  const w = width - 32;
  // three choices and the "browse" line fit one screen on an ordinary phone; never squeezed on a small one
  const h = Math.round(Math.min(190, Math.max(126, (height - clear - 330) / 3)));
  const at = origin ? `${origin[0].toFixed(1)},${origin[1].toFixed(1)}` : '';
  const pics = useMemo(() => {
    const drives = scenicPlaces().filter((p) => hasKnownPhoto(p));
    if (origin) drives.sort((a, b) => haversine(origin, a.lonlat) - haversine(origin, b.lonlat));
    return [picture(['waterfall', 'lookout', 'reserve'], origin), drives[0] ?? null, picture(['beach', 'garden', 'heritage'], origin)];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);
  const choices = [
    { title: 'Find somewhere nearby', sub: 'An hour, two hours or half a day', icon: 'diamond', to: '/gem-nearby' },
    { title: 'Scenic drives', sub: 'Roads worth driving for their own sake', icon: 'car-sport', to: '/scenic-drives' },
    { title: 'Plan an outing', sub: 'A whole day with stops, made for you', icon: 'time', to: '/plan' },
  ] as const;
  return (
    <View style={{ marginHorizontal: 16, marginTop: 12, gap: 12 }}>
      {choices.map((c, i) => (
        <Pressable key={c.to} onPress={() => router.push(c.to)} accessibilityRole="button" accessibilityLabel={c.title} accessibilityHint={c.sub}
          style={({ pressed }) => [{ minHeight: h, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.header, justifyContent: 'flex-end' }, pressed && { opacity: 0.88 }]}>
          {pics[i] ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}><PlacePhoto place={pics[i]!} width={w} height={h} noCount onlyPhoto /></View> : null}
          <LinearGradient pointerEvents="none" colors={['rgba(16,35,29,0.05)', 'rgba(16,35,29,0.82)']} locations={[0.15, 0.85]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: pics[i] ? 22 : 0 }} />
          <Row gap={12} style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: pics[i] ? 32 : 16 }}>
            <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={c.icon} size={22} color={t.ctaText} /></View>
            <View style={{ flex: 1 }}>
              <T style={{ color: '#fff', fontFamily: 'Barlow_700Bold', fontSize: 21, lineHeight: 25 }}>{c.title}</T>
              <T style={{ color: '#F0EBDF', fontSize: 14 }}>{c.sub}</T>
            </View>
            <Ionicons name="chevron-forward" size={22} color="#fff" />
          </Row>
        </Pressable>
      ))}
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? 'Close the list of places' : 'Browse places near you'}
        style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <T style={{ fontWeight: '800', color: t.primary }}>{open ? 'Close the list' : 'Browse places near you'}</T>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={t.primary} />
      </Pressable>
    </View>
  );
}
