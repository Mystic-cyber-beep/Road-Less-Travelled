import { SHOW } from '../config/release';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { LonLat } from '../core/geo';
import { LifeSummary } from '../core/lifeMapped';
import { PLACE_KINDS, Place, placeLabel, whyGo } from '../core/places';
import { HomeMapData, loadHomeMap } from '../services/homeMap';
import { timed } from '../services/trace';
import { BRAND, fmtKm, radius, useTheme } from '../theme';
import { Topo } from './art';
import { BrandLockup } from './brand';
import { LifeBar, lifeFacts } from './LifeMapped';
import { PlacePhoto } from './PlacePhoto';
import { Button, Row, T } from './ui';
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
 * The parked / cold-launch Home: the approved brand board as a working screen. Forest masthead with
 * the mark and wordmark, a large real licensed photo with an amber Explore action, quick record and
 * wander, and a tappable preview of your own explored roads that opens the live map.
 */
export function AdventureHome({ hero, nearby, here, version, week, km, autoLine, onOpenMap, onStart, onWander, onPlace, extra }: {
  hero: HomeHero | null;
  nearby: (Place & { distance: number })[];
  here: LonLat | null;
  version: number;
  week: LifeSummary | null;
  km: number | null;
  autoLine: { label: string; warn: boolean };
  onOpenMap: () => void;
  onStart: () => void;
  onWander: () => void;
  onPlace: (p: Place) => void;
  extra?: React.ReactNode;
}) {
  const t = useTheme();
  const clear = useTabClearance();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const W = Math.min(width, 640);
  const heroH = Math.round(Math.min(460, Math.max(300, W * 0.98)));
  const facts = week ? lifeFacts(week).slice(0, 3) : [];
  const ideas = nearby.filter((p) => p.id !== hero?.place.id).slice(0, 6);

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

        {/* Hero photo with the Explore action */}
        <View style={{ height: heroH, backgroundColor: t.header, overflow: 'hidden' }}>
          {hero?.photo ? (
            <Pressable onPress={() => onPlace(hero.place)} accessibilityRole="imagebutton" accessibilityLabel={`Photo of ${placeLabel(hero.place)}`}>
              <Image source={hero.photo.source} style={{ width, height: heroH }} contentFit="cover" transition={200} />
            </Pressable>
          ) : hero ? <PlacePhoto place={hero.place} width={width} height={heroH} noCount onPress={() => onPlace(hero.place)} /> : (
            <View style={{ flex: 1 }}><Topo width={width} height={heroH} seed={9} color={t.sage} opacity={0.14} /></View>
          )}
          <LinearGradient pointerEvents="none" colors={['rgba(16,35,29,0.35)', 'rgba(16,35,29,0)', 'rgba(16,35,29,0.25)', 'rgba(16,35,29,0.9)']} locations={[0, 0.22, 0.5, 1]}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
          {hero?.photo ? (
            <Pressable onPress={() => hero.photo?.link && Linking.openURL(hero.photo.link)} accessibilityRole="link"
              style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: 'rgba(0,0,0,0.45)' }}>
              <T style={{ color: '#E8E2D4', fontSize: 11, fontWeight: '700' }} numberOfLines={1}>{hero.photo.credit}</T>
            </Pressable>
          ) : null}
          <View pointerEvents="box-none" style={{ position: 'absolute', left: 18, right: 18, bottom: hero ? 40 : 22, gap: 10 }}>
            <Pressable disabled={!hero} onPress={() => hero && onPlace(hero.place)} accessibilityRole="button"
              accessibilityLabel={hero ? `${hero.label}: ${placeLabel(hero.place)}. ${whyGo(hero.place)}` : 'See what’s out there'} style={{ gap: 3 }}>
              {hero ? <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(16,35,29,0.72)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}><T variant="label" color={BRAND.amber} style={{ fontSize: 11.5, letterSpacing: 1.6 }}>{hero.label}</T></View> : null}
              <T style={{ fontFamily: 'BarlowCondensed_700Bold', fontSize: 40, lineHeight: 42, letterSpacing: 0.6, color: BRAND.ivory, textTransform: 'uppercase' }} numberOfLines={2} adjustsFontSizeToFit>
                {hero ? placeLabel(hero.place) : 'See what’s out there'}
              </T>
              {hero ? (
                <T style={{ color: '#E8E2D4', fontSize: 14 }} numberOfLines={2}>
                  {[hero.sub ?? PLACE_KINDS[hero.place.kind].label, hero.place.distance != null && here ? `${fmtKm(hero.place.distance)} away` : null].filter(Boolean).join(' · ')}
                </T>
              ) : <T style={{ color: '#E8E2D4', fontSize: 14 }}>Real places worth the detour, near you or wherever you’re headed.</T>}
            </Pressable>
            <Pressable onPress={() => router.push('/plan')} accessibilityRole="button" accessibilityLabel="Explore: find an adventure"
              style={({ pressed }) => [{ height: 56, borderRadius: 14, backgroundColor: t.cta, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22 }, pressed && { opacity: 0.9 }]}>
              <T style={{ color: t.ctaText, fontFamily: 'BarlowCondensed_700Bold', fontSize: 21, letterSpacing: 3 }}>EXPLORE</T>
              <Ionicons name="arrow-forward" size={24} color={t.ctaText} />
            </Pressable>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, gap: 16, marginTop: 16 }}>
          {hero ? <T variant="small" numberOfLines={3} style={{ marginTop: -4 }}>{whyGo(hero.place)}</T> : null}

          {/* Quick actions */}
          <Row gap={10}>
            <Button title="Start recording" icon="play" onPress={onStart} style={{ flex: 1 }} />
            <Button title="Just wander" icon="compass" kind="secondary" onPress={onWander} style={{ flex: 1 }} />
          </Row>
          <Row gap={10}>
            <Button title="Hidden gem nearby" icon="diamond-outline" kind="cta" onPress={() => router.push('/gem-nearby')} style={{ flex: 1.6, paddingHorizontal: 10 }} />
            <Button title="My Pins" icon="bookmarks" kind="secondary" onPress={() => router.dismissTo('/boards')} style={{ flex: 1, paddingHorizontal: 10 }} />
          </Row>
          <Row gap={10}>
            <Button title="Scenic drives" icon="car-sport-outline" kind="secondary" onPress={() => router.push('/scenic-drives')} style={{ flex: 1 }} />
            {SHOW.live ? <Button title="Share live" icon="navigate-circle-outline" kind="secondary" onPress={() => router.push('/live')} style={{ flex: 1 }} />
              : <Button title="Offline maps" icon="cloud-download-outline" kind="secondary" onPress={() => router.push('/offline')} style={{ flex: 1 }} />}
          </Row>

          {/* Your map */}
          <Pressable onPress={onOpenMap} accessibilityRole="button" accessibilityLabel="Open the live map"
            style={({ pressed }) => [{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.card, borderWidth: 1, borderColor: t.border }, pressed && { opacity: 0.92 }]}>
            <HomeMapPreview width={W - 32} height={200} here={here} version={version} />
            <Row style={{ padding: 14, justifyContent: 'space-between' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 18 }}>Your map</T>
                <T variant="small" numberOfLines={2}>{km ? `${fmtKm(km)} of roads explored` : 'Every road you drive or walk gets coloured in'}</T>
              </View>
              <Row gap={4}>
                <T style={{ fontWeight: '800', color: t.primary }}>Open map</T>
                <Ionicons name="chevron-forward" size={18} color={t.primary} />
              </Row>
            </Row>
          </Pressable>

          {/* This week, factual */}
          {week?.trips ? (
            <Pressable onPress={() => router.push('/life')} accessibilityRole="button" accessibilityLabel="My life mapped: your week in numbers" style={{ gap: 8 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="label">Your week in numbers</T>
                <Ionicons name="chevron-forward" size={16} color={t.muted} />
              </Row>
              <LifeBar s={week} height={8} />
              <T variant="small">{facts.join(' · ')}</T>
            </Pressable>
          ) : null}

          {/* Small nearby adventures, photo-led */}
          {ideas.length ? (
            <View style={{ gap: 10 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="label">Nearby, worth the detour</T>
                <Pressable onPress={() => router.dismissTo('/discoveries')} hitSlop={8} accessibilityRole="button"><T variant="small" color={t.primary} style={{ fontWeight: '800' }}>See all</T></Pressable>
              </Row>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 8 }}>
                {ideas.map((p) => (
                  <Pressable key={p.id} onPress={() => onPlace(p)} accessibilityRole="button" accessibilityLabel={`${placeLabel(p)}, ${fmtKm(p.distance)} away`}
                    style={{ width: 172, borderRadius: radius.md, overflow: 'hidden', backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
                    <PlacePhoto place={p} width={172} height={112} onPress={() => onPlace(p)} />
                    <View style={{ padding: 10, gap: 2 }}>
                      <T style={{ fontWeight: '800', fontSize: 14 }} numberOfLines={2}>{placeLabel(p)}</T>
                      <T variant="small" numberOfLines={1}>{PLACE_KINDS[p.kind].label}{here ? ` · ${fmtKm(p.distance)}` : ''}</T>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {/* One place for plans: pins and boards, the community and saved places */}
          <Row gap={10}>
            {([
              { icon: 'bookmarks', label: 'My Pins', sub: 'Boards and trips', go: () => router.dismissTo('/boards') },
              SHOW.community ? { icon: 'people', label: 'Community', sub: 'Posts by region', go: () => router.dismissTo('/feed') }
                : { icon: 'ribbon', label: 'Passport', sub: 'Stamps you’ve earned', go: () => router.push('/stats') },
            ] as { icon: any; label: string; sub: string; go: () => void }[]).map((x) => (
              <Pressable key={x.label} onPress={x.go} accessibilityRole="button" accessibilityLabel={x.label}
                style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }, pressed && { opacity: 0.85 }]}>
                <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={x.icon} size={18} color={t.headerText} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T style={{ fontWeight: '800' }} numberOfLines={1}>{x.label}</T>
                  <T variant="small" numberOfLines={2}>{x.sub}</T>
                </View>
              </Pressable>
            ))}
          </Row>

          {extra}

          <Pressable onPress={() => router.push('/auto-recording')} accessibilityRole="button" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: autoLine.warn ? '#C4553F' : autoLine.label.includes('ready') ? t.primary : t.muted }} />
            <T variant="small" style={{ flex: 1, fontWeight: autoLine.warn ? '800' : undefined }}>{autoLine.label}</T>
            <Ionicons name="chevron-forward" size={14} color={t.muted} />
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

/** Clean sage/ivory preview of your explored roads in your own colours. Drawn once per data change. */
export function HomeMapPreview({ width, height, here, version }: { width: number; height: number; here: LonLat | null; version: number }) {
  const t = useTheme();
  const [data, setData] = useState<HomeMapData | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    loadHomeMap(here).then((d) => live && setData(d)).catch(() => live && setData(null));
    return () => { live = false; };
  }, [version, here?.[0] != null]);
  const paths = useMemo(() => timed('home-map', () => {
    if (!data) return [];
    const { center, radiusM } = data;
    const k = Math.min(width, height) / 2 / radiusM;
    const cos = Math.cos((center[1] * Math.PI) / 180);
    const P = (p: LonLat) => [width / 2 + (p[0] - center[0]) * 111_320 * cos * k, height / 2 - (p[1] - center[1]) * 111_320 * k];
    const by = new Map<string, string[]>();
    for (const s of data.segs) {
      const [x1, y1] = P(s.a), [x2, y2] = P(s.b);
      if ((x1 < -20 && x2 < -20) || (x1 > width + 20 && x2 > width + 20) || (y1 < -20 && y2 < -20) || (y1 > height + 20 && y2 > height + 20)) continue;
      const key = `${s.color}|${s.mine ? 1 : 0}`;
      (by.get(key) ?? by.set(key, []).get(key)!).push(`M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`);
    }
    const out = [...by.entries()].map(([key, d]) => ({ color: key.split('|')[0], mine: key.endsWith('1'), d: d.join('') }));
    return out.sort((a, b) => Number(a.mine) - Number(b.mine));
  }), [data, width, height]);
  const herePt = data?.here ? (() => {
    const k = Math.min(width, height) / 2 / data.radiusM; const cos = Math.cos((data.center[1] * Math.PI) / 180);
    return [width / 2 + (data.here![0] - data.center[0]) * 111_320 * cos * k, height / 2 - (data.here![1] - data.center[1]) * 111_320 * k];
  })() : null;
  const bg = t.dark ? '#16261F' : '#E4E9DC';
  return (
    <View pointerEvents="none" style={{ width, height, backgroundColor: bg }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Topo width={width} height={height} seed={13} color={t.dark ? '#6F8A78' : '#9AA88C'} opacity={0.16} hills={3} rings={6} />
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        {paths.map((p, i) => (
          <React.Fragment key={i}>
            {p.mine ? <Path d={p.d} stroke={t.dark ? '#0F1A16' : '#FFFDF8'} strokeWidth={5.5} strokeLinecap="round" fill="none" /> : null}
            <Path d={p.d} stroke={p.color} strokeWidth={p.mine ? 3 : 2} strokeOpacity={p.mine ? 1 : 0.6} strokeLinecap="round" fill="none" />
          </React.Fragment>
        ))}
        {herePt ? <Circle cx={herePt[0]} cy={herePt[1]} r={7} fill={BRAND.forest} stroke="#fff" strokeWidth={3} /> : null}
      </Svg>
      {data === null || (data && !data.segs.length) ? (
        <View style={{ position: 'absolute', left: 16, right: 16, bottom: 14 }}>
          <T variant="small" color={t.text} style={{ fontWeight: '700' }}>Your roads appear here once you’ve recorded a drive or walk.</T>
        </View>
      ) : null}
      <View style={{ position: 'absolute', right: 12, top: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.overlay, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
        <Ionicons name="map" size={14} color={t.primary} />
        <T style={{ fontSize: 12, fontWeight: '800', color: t.primary }}>Live map</T>
      </View>
    </View>
  );
}
