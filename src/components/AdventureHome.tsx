import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fitCredit } from '../core/photoLicence';
import { LonLat } from '../core/geo';
import { PLACE_KINDS, Place, placeLabel, whyGo } from '../core/places';
import { BRAND, fmtKm, useTheme } from '../theme';
import { Topo } from './art';
import { BrandLockup } from './brand';
import { PlacePhoto } from './PlacePhoto';
import { Row, T } from './ui';
import { useTabClearance } from './tabBar';

export interface HomeHero {
  place: Place & { distance?: number };
  /** e.g. "Photo of the week", "Nearby", "Featured" */
  label: string;
  /** shown under the place name, e.g. "Editorial pick · Fleurieu Peninsula" */
  sub?: string;
  /** a chosen photo (Photo of the week) instead of the place's own lead photo */
  photo?: { source: number | { uri: string }; credit: string; link?: string };
}

/**
 * Home does one thing (founder and family feedback, 30 Dec): a beautiful real place, and one button to
 * the map, where recording, wandering and your numbers are. Ideas for outings live in Discover.
 */
export function AdventureHome({ hero, here, autoLine, onOpenMap, onPlace }: {
  hero: HomeHero | null;
  here: LonLat | null;
  autoLine: { label: string; warn: boolean };
  onOpenMap: () => void;
  onPlace: (p: Place) => void;
}) {
  const t = useTheme();
  const clear = useTabClearance();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  // the photo fills the screen between the header and the line above the tabs, on any phone
  const heroH = Math.round(Math.max(340, height - (insets.top + 62) - clear - 52));
  // the photo's credit line, which grows with the text size: the button always sits clear above it
  const fs = Math.min(fontScale, 1.5), fits = Math.floor((width - 24) / (5.7 * fs)), full = hero?.photo?.credit ?? '';
  const credit = fitCredit(full, fits), lines = Math.min(3, Math.ceil(credit.length / fits) || 1);
  const creditH = hero?.photo ? 12 + Math.round(16 * fs) * lines : 8 + Math.ceil(22 * Math.min(fontScale, 1.5));

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.bg, zIndex: 50, elevation: 50 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: clear }} showsVerticalScrollIndicator={false}>
        {/* Masthead */}
        <View style={{ backgroundColor: t.header, paddingTop: insets.top + 10, paddingBottom: 14, paddingHorizontal: 18 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <BrandLockup color={t.headerText} size={38} />
            <Pressable onPress={() => router.dismissTo('/profile')} accessibilityRole="button" accessibilityLabel="Menu and settings" hitSlop={10}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="menu" size={28} color={t.headerText} />
            </Pressable>
          </Row>
        </View>

        {/* The photo and the way to the map */}
        <View style={{ height: heroH, backgroundColor: t.header, overflow: 'hidden' }}>
          {hero?.photo ? (
            <Pressable onPress={() => onPlace(hero.place)} accessibilityRole="button" accessibilityLabel={`Photo of ${placeLabel(hero.place)}`}>
              <Image source={hero.photo.source} style={{ width, height: heroH }} contentFit="cover" transition={200} />
            </Pressable>
          ) : hero ? <PlacePhoto place={hero.place} width={width} height={heroH} noCount onPress={() => onPlace(hero.place)} /> : (
            <View style={{ flex: 1 }}><Topo width={width} height={heroH} seed={9} color={t.sage} opacity={0.14} /></View>
          )}
          <LinearGradient pointerEvents="none" colors={['rgba(16,35,29,0.35)', 'rgba(16,35,29,0)', 'rgba(16,35,29,0.25)', 'rgba(16,35,29,0.9)']} locations={[0, 0.22, 0.5, 1]}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
          {hero?.photo ? (
            <Pressable onPress={() => hero.photo?.link && Linking.openURL(hero.photo.link)} accessibilityRole="link" accessibilityLabel={full} hitSlop={{ bottom: 12 }}
              style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: 'rgba(0,0,0,0.45)' }}>
              <T style={{ color: '#E8E2D4', fontSize: 11, lineHeight: 16, fontWeight: '700' }} cap={1.5} numberOfLines={lines}>{credit}</T>
            </Pressable>
          ) : null}
          <View pointerEvents="box-none" style={{ position: 'absolute', left: 18, right: 18, bottom: hero ? creditH + 12 : 22, gap: 10 }}>
            <Pressable disabled={!hero} onPress={() => hero && onPlace(hero.place)} accessibilityRole="button"
              accessibilityLabel={hero ? `${hero.label}: ${placeLabel(hero.place)}. ${whyGo(hero.place)}` : 'See what’s out there'} style={{ gap: 3 }}>
              {hero ? <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(16,35,29,0.72)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}><T variant="label" cap={1.4} color={BRAND.amber} style={{ fontSize: 11.5, letterSpacing: 1.6 }}>{hero.label}</T></View> : null}
              <T style={{ fontFamily: 'BarlowCondensed_700Bold', fontSize: 40, lineHeight: 42, letterSpacing: 0.6, color: BRAND.ivory, textTransform: 'uppercase' }} numberOfLines={2} adjustsFontSizeToFit>
                {hero ? placeLabel(hero.place) : 'See what’s out there'}
              </T>
              {hero ? (
                <T cap={1.6} style={{ color: '#E8E2D4', fontSize: 14 }} numberOfLines={2}>
                  {[hero.sub ?? PLACE_KINDS[hero.place.kind].label, hero.place.distance != null && here ? `${fmtKm(hero.place.distance)} away` : null].filter(Boolean).join(' · ')}
                </T>
              ) : <T style={{ color: '#E8E2D4', fontSize: 14 }}>Real places worth the detour, near you or wherever you’re headed.</T>}
            </Pressable>
            <Pressable onPress={onOpenMap} accessibilityRole="button" accessibilityLabel="Explore" accessibilityHint="Opens the map"
              style={({ pressed }) => [{ minHeight: 60, borderRadius: 14, backgroundColor: t.cta, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22, paddingVertical: 6 }, pressed && { opacity: 0.9 }]}>
              <T style={{ color: t.ctaText, fontFamily: 'BarlowCondensed_700Bold', fontSize: 23, letterSpacing: 2.5 }}>EXPLORE</T>
              <Ionicons name="arrow-forward" size={24} color={t.ctaText} />
            </Pressable>
          </View>
        </View>

        <View style={{ paddingHorizontal: 18, paddingTop: 2 }}>
          <Pressable onPress={() => router.push('/auto-recording')} accessibilityRole="button" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: autoLine.warn ? '#C4553F' : autoLine.label.includes('ready') ? t.primary : t.muted }} />
            <T variant="small" cap={1.5} style={{ flex: 1, fontWeight: autoLine.warn ? '800' : undefined }}>{autoLine.label}</T>
            <Ionicons name="chevron-forward" size={14} color={t.muted} />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}
