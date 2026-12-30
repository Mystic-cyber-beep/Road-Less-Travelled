import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { LetsGoButton } from '../components/LetsGoButton';
import { PinButton } from '../components/PinButton';
import { PlacePhoto } from '../components/PlacePhoto';
import { RoutePreview } from '../components/RoutePreview';
import { useThemeStatusBar } from '../components/brand';
import { Button, Card, Row, T } from '../components/ui';
import { LonLat, haversine } from '../core/geo';
import { fmtDuration } from '../core/outings';
import { Place } from '../core/places';
import { openDirections } from '../services/navigation';
import { COUNTRIES } from '../core/postRegions';
import { fmtClock, sunTimes, zoneOf } from '../core/sun';
import { SCENIC_DRIVES, ScenicDrive } from '../data/scenicDrives';
import { getHere } from '../services/exploreActions';
import { showPlaceOnMap } from '../services/placeActions';
import { fmtKm, radius, useTheme } from '../theme';

/**
 * Scenic drives: Road Less Travelled picks, roads worth driving for their own sake, from official
 * tourism routes and our own reviewed list. Pick by kind of road and the time you have; do the
 * whole route or the shorter section. Times are estimates, and the route follows the towns it
 * passes through (maps picks the roads between them), so it says so.
 */
type Filter = 'all' | 'coast' | 'hills' | 'country' | 'near';
const FILTERS: { k: Filter; label: string; icon: string }[] = [
  { k: 'all', label: 'All', icon: 'car-sport-outline' }, { k: 'near', label: 'Near me', icon: 'locate' },
  { k: 'coast', label: 'Coastal roads', icon: 'water-outline' }, { k: 'hills', label: 'Hills & mountains', icon: 'triangle-outline' },
  { k: 'country', label: 'Country & forest', icon: 'leaf-outline' },
];
const TIMES = [{ min: 45, label: '45 min' }, { min: 90, label: '1½ h' }, { min: 180, label: '3 h' }, { min: 0, label: 'Any time' }];

/** Driving time estimate: winding scenic roads at about 50 km/h, plus a few minutes per town. */
export const driveMinutes = (km: number, stops: number) => Math.round((km / 50) * 60 + stops * 3);

export default function ScenicDrives() {
  const t = useTheme();
  useThemeStatusBar();
  const { width } = useWindowDimensions();
  const [filter, setFilter] = useState<Filter>('all');
  const [time, setTime] = useState(0);
  const [here, setHere] = useState<LonLat | null>(null);
  useEffect(() => { getHere({ ask: false }).then((h) => h && setHere(h)).catch(() => {}); }, []);

  const list = useMemo(() => {
    const out: { d: ScenicDrive; section: boolean; min: number }[] = [];
    for (const d of SCENIC_DRIVES) {
      if (filter !== 'all' && filter !== 'near' && d.terrain !== filter) continue;
      if (filter === 'near' && (!here || haversine(here, d.from) > 150000)) continue;
      const full = driveMinutes(d.km, d.via.length);
      if (!time || full <= time) { out.push({ d, section: false, min: full }); continue; }
      // too long for the time you have: the worthwhile shorter section, when there is one
      if (d.section) { const m = driveMinutes(d.section.km, d.section.via.length); if (m <= time) out.push({ d, section: true, min: m }); }
    }
    return out.sort((a, b) => (here ? haversine(here, a.d.from) - haversine(here, b.d.from) : 0));
  }, [filter, time, here]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
      <View style={{ gap: 4 }}>
        <Row gap={6}><Ionicons name="ribbon" size={14} color={t.accentText} /><T variant="eyebrow" color={t.accentText}>Road Less Travelled picks</T></Row>
        <T variant="display">Scenic drives</T>
        <T variant="small">Roads worth driving for their own sake, from official tourism routes and our own reviewed list. Not posts by members.</T>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {FILTERS.map((f) => (
          <Pressable key={f.k} onPress={() => setFilter(f.k)} accessibilityRole="radio" accessibilityState={{ selected: filter === f.k }} accessibilityLabel={f.label}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, minHeight: 44, borderRadius: radius.pill, backgroundColor: filter === f.k ? t.primary : t.card, borderWidth: 1, borderColor: filter === f.k ? t.primary : t.border }}>
            <Ionicons name={f.icon as any} size={15} color={filter === f.k ? t.primaryText : t.muted} />
            <T variant="small" style={{ fontWeight: '800', color: filter === f.k ? t.primaryText : t.text }}>{f.label}</T>
          </Pressable>
        ))}
      </ScrollView>
      <Row gap={8}>
        {TIMES.map((x) => (
          <Pressable key={x.min} onPress={() => setTime(x.min)} accessibilityRole="radio" accessibilityState={{ selected: time === x.min }} accessibilityLabel={`Time: ${x.label}`}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingHorizontal: 4, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: time === x.min ? t.primary : t.card, borderWidth: 1, borderColor: time === x.min ? t.primary : t.border }}>
            <T variant="small" center cap={1.25} numberOfLines={2} style={{ fontWeight: '800', color: time === x.min ? t.primaryText : t.text }}>{x.label}</T>
          </Pressable>
        ))}
      </Row>
      {filter === 'near' && !here ? <Card><T variant="small">Your location isn’t available yet. If it doesn’t appear, check location is allowed, or browse All.</T></Card> : null}
      {!list.length ? <Card><T variant="small">{time ? 'Nothing in this list fits that time yet. Try a bit longer, or All.' : 'No drives here yet. We add regions as they’re researched.'}</T></Card> : null}
      {list.map(({ d, section, min }) => <DriveCard key={`${d.id}${section}`} d={d} section={section} min={min} width={width - 32} />)}
      <T variant="small" center color={t.muted}>Times are estimates, not a routed journey. Check road conditions, closures and fire danger first, and don’t plan to drive unfamiliar winding roads in the dark.</T>
    </ScrollView>
  );
}

function DriveCard({ d, section, min, width }: { d: ScenicDrive; section: boolean; min: number; width: number }) {
  const t = useTheme();
  const leg = section && d.section ? d.section : { from: d.from, to: d.to, via: d.via, km: d.km, name: d.name };
  const place: Place = { id: d.id, kind: 'scenic', name: d.name, lonlat: d.from, source: 'curated', info: { description: d.why }, route: { to: d.to, via: d.via, km: d.km, terrain: d.terrain, sealed: !d.unsealed } };
  const sun = sunTimes(leg.to[0], leg.to[1], new Date());
  const tz = zoneOf(d.country ?? 'AU', leg.to);
  const country = COUNTRIES[d.country ?? 'AU'];
  const navigate = () => { openDirections(leg.to, { waypoints: [leg.from, ...leg.via], names: ['The start of the drive'] }); };
  return (
    <View style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
      <PlacePhoto place={place} width={width} height={Math.round(width * 0.56)} compact sub={d.region} />
      <View style={{ padding: 14, gap: 6 }}>
        <T variant="eyebrow" color={t.accentText}>{[d.region ?? 'South Australia', d.country && d.country !== 'AU' && !d.region?.includes(country) ? country : null].filter(Boolean).join(' · ')}</T>
        <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 25 }}>{section ? `${leg.name}` : d.name}</T>
        {section ? <T variant="small" color={t.primary} style={{ fontWeight: '800' }}>{`The shorter section of ${d.name}`}</T> : null}
        <T variant="small" style={{ fontWeight: '700', color: t.text }}>{`${fmtKm(leg.km * 1000, 0)} · about ${fmtDuration(min)} driving (estimate)`}</T>
        <T variant="small">{d.why}</T>
        {sun && tz ? <Row gap={6}><Ionicons name="partly-sunny-outline" size={14} color={t.muted} /><T variant="small">{`Today there: sunrise ${fmtClock(sun.rise, tz)}, sunset ${fmtClock(sun.set, tz)}`}</T></Row> : null}
        {d.check ? <Row gap={6} style={{ alignItems: 'flex-start' }}><Ionicons name="alert-circle-outline" size={14} color={t.accentText} style={{ marginTop: 2 }} /><T variant="small" style={{ flex: 1 }}>{d.check}</T></Row> : null}
        <RoutePreview from={leg.from} to={leg.to} stops={leg.via.map((ll, i) => ({ place: { id: `${d.id}:${i}`, kind: 'scenic', name: '', lonlat: ll, source: 'curated', info: {} } as any, main: false, reversed: false } as any))} width={width - 28} height={110} />
        {d.waypoints === 'towns' ? <T variant="small" color={t.muted}>The route goes through these towns in order; maps chooses the roads between them, so follow the route signs.</T> : null}
        {d.source ? (
          <Pressable onPress={() => Linking.openURL(d.source!.url).catch(() => {})} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}>
            <T variant="small" color={t.primary}>{`Source: ${d.source.label}`}</T>
          </Pressable>
        ) : <T variant="small" color={t.muted}>Source: Road Less Travelled’s reviewed list</T>}
        <Row gap={8} style={{ marginTop: 4 }}>
          <Button title="Drive it" icon="navigate" style={{ flex: 1 }} onPress={navigate} />
          <Button title="Map" icon="map-outline" kind="secondary" style={{ flex: 0.7 }} onPress={() => showPlaceOnMap(place)} />
        </Row>
        <LetsGoButton place={place} />
        <PinButton source={{ kind: 'place', place }} kind="ghost" size="md" />
      </View>
    </View>
  );
}
