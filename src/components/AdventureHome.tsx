import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React from 'react';
import { Linking, Pressable, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LonLat } from '../core/geo';
import { PLACE_KINDS, Place, placeLabel, whyGo } from '../core/places';
import { fmtKm, useTheme } from '../theme';
import { BrandLockup } from './brand';
import { PlacePhoto } from './PlacePhoto';
import { BigTitle, Button, T } from './ui';
import { usePanelBottom } from './tabBar';

export interface HomeHero {
  place: Place & { distance?: number };
  /** e.g. "Photo of the week", "Nearby", "Featured" (said by a screen reader) */
  label: string;
  /** shown under the place name instead of its kind, e.g. "Fleurieu Peninsula" */
  sub?: string;
  /** a chosen photo (Photo of the week) instead of the place's own lead photo */
  photo?: { source: number | { uri: string }; credit: string; link?: string };
}

/**
 * Home does one thing: a real place, filling the whole screen, and one button to the map, where recording, wandering
 * and your numbers are. Ideas for outings live in Discover.
 */
export function AdventureHome({ hero, here, autoLine, onOpenMap, onPlace }: {
  hero: HomeHero | null;
  here: LonLat | null;
  autoLine: { label: string; warn: boolean };
  onOpenMap: () => void;
  onPlace: (p: Place) => void;
}) {
  const t = useTheme();
  const bottom = usePanelBottom();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const h = height - bottom;
  // the photo's credit line, which grows with the text size: the button always sits clear above it
  const creditH = hero ? 10 + Math.ceil(16 * Math.min(fontScale, 1.5)) : 0;
  const line = hero ? [hero.sub ?? PLACE_KINDS[hero.place.kind].label, hero.place.distance != null && here ? `${fmtKm(hero.place.distance)} away` : null].filter(Boolean).join(', ')
    : 'Real places worth the detour, near you or wherever you’re headed.';

  const shade = <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.06)', 'rgba(0,0,0,0.82)']} locations={[0, 0.24, 0.45, 0.94]}
    style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />;

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.header, zIndex: 50, elevation: 50 }}>
      <View style={{ height: h, overflow: 'hidden' }}>
        {hero?.photo ? (
          <Pressable onPress={() => onPlace(hero.place)} accessibilityRole="button" accessibilityLabel={`Photo of ${placeLabel(hero.place)}`}>
            <Image source={hero.photo.source} style={{ width, height: h }} contentFit="cover" transition={200} />
          </Pressable>
        ) : hero ? <PlacePhoto place={hero.place} width={width} height={h} noCount bareCredit shade={shade} onPress={() => onPlace(hero.place)} /> : null}
        {hero?.photo ? shade : null}

        <View pointerEvents="box-none" style={{ position: 'absolute', left: 20, right: 12, top: insets.top + 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <BrandLockup color="#FFFFFF" size={36} />
          <Pressable onPress={() => router.dismissTo('/profile')} accessibilityRole="button" accessibilityLabel="Menu and settings"
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="menu" size={30} color="#FFFFFF" />
          </Pressable>
        </View>
        {/* only when something needs doing: how it is going otherwise is under More on the map, and in Profile */}
        {autoLine.warn ? (
          <Pressable onPress={() => router.push('/auto-recording')} accessibilityRole="button"
            style={{ position: 'absolute', left: 20, top: insets.top + 68, minHeight: 48, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: '#FFF3DF', flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: width - 40 }}>
            <Ionicons name="alert-circle" size={20} color="#B3261E" />
            <T cap={1.5} style={{ color: '#16211D', fontWeight: '700', flexShrink: 1 }}>{autoLine.label}</T>
          </Pressable>
        ) : null}

        <View pointerEvents="box-none" style={{ position: 'absolute', left: 20, right: 20, bottom: creditH + 12, gap: 18 }}>
          <Pressable disabled={!hero} onPress={() => hero && onPlace(hero.place)} accessibilityRole="button"
            accessibilityLabel={hero ? `${hero.label}: ${placeLabel(hero.place)}. ${line}. ${whyGo(hero.place)}` : 'See what’s out there'}>
            <BigTitle max={74} color="#FFFFFF">{hero ? placeLabel(hero.place) : 'See what’s out there'}</BigTitle>
            <T cap={1.5} style={{ color: '#FFFFFF', fontSize: 17, lineHeight: 23, fontWeight: '700' }} numberOfLines={3}>{line}</T>
          </Pressable>
          <Button testID="home-map" title="Explore" kind="paper" size="lg" onPress={onOpenMap} />
        </View>
        {hero?.photo ? (
          <Pressable onPress={() => hero.photo?.link && Linking.openURL(hero.photo.link)} accessibilityRole="link" hitSlop={{ bottom: 6, top: 6 }}
            style={{ position: 'absolute', left: 20, right: 20, bottom: 6 }}>
            <T style={{ color: '#FFFFFF', fontSize: 12, lineHeight: 16 }} cap={1.5} numberOfLines={1}>{hero.photo.credit}</T>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
