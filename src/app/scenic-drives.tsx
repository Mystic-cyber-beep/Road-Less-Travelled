import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { LetsGoButton } from '../components/LetsGoButton';
import { PinButton } from '../components/PinButton';
import { Print, asWall } from '../components/PinWall';
import { PlacePhoto } from '../components/PlacePhoto';
import { PlainPage } from '../components/PlainPage';
import { PlanMap } from '../components/PlanMap';
import { WarningLine } from '../components/PlanStops';
import { ClosedNote } from '../components/ClosedNote';
import { BigRow, Button, Chip, Section, T } from '../components/ui';
import { LonLat, haversine } from '../core/geo';
import { fmtDuration } from '../core/outings';
import { Place } from '../core/places';
import { COUNTRIES } from '../core/postRegions';
import { fmtClock, sunTimes, zoneOf } from '../core/sun';
import { dirtLine } from '../data/dirtRoads';
import { SCENIC_DRIVES, ScenicDrive } from '../data/scenicDrives';
import { getHere, lastKnownPlace } from '../services/exploreActions';
import { openDirections } from '../services/navigation';
import { showPlaceOnMap } from '../services/placeActions';
import { heroOf, leadPhoto, usePlaceGallery } from '../services/placeGallery';
import { mapState } from '../state/mapState';
import { fmtKm, radius } from '../theme';

/**
 * Scenic drives: Road Less Travelled picks, roads worth driving for their own sake, from official
 * tourism routes and our own reviewed list. Pick by kind of road and the time you have; do the
 * whole route or the shorter section. Times are estimates, and the route follows the towns it
 * passes through (maps picks the roads between them), so it says so. A drive opens on a page of its own (`drive`).
 */
type Filter = 'all' | 'coast' | 'hills' | 'country' | 'near';
const FILTERS: { k: Filter; label: string }[] = [
  { k: 'all', label: 'All' }, { k: 'near', label: 'Near me' }, { k: 'coast', label: 'Coast' }, { k: 'hills', label: 'Hills and mountains' }, { k: 'country', label: 'Country and forest' },
];
const TIMES = [{ min: 0, label: 'Any time' }, { min: 45, label: '45 min' }, { min: 90, label: '1½ hours' }, { min: 180, label: '3 hours' }];

/** Driving time estimate: winding scenic roads at about 50 km/h, plus a few minutes per town. */
export const driveMinutes = (km: number, stops: number) => Math.round((km / 50) * 60 + stops * 3);
const legOf = (d: ScenicDrive, section: boolean) => (section && d.section ? d.section : { from: d.from, to: d.to, via: d.via, km: d.km, name: d.name });
const placeOf = (d: ScenicDrive): Place => ({ id: d.id, kind: 'scenic', name: d.name, lonlat: d.from, source: 'curated', info: { description: d.why }, route: { to: d.to, via: d.via, km: d.km, terrain: d.terrain, sealed: !d.unsealed } });
const whereOf = (d: ScenicDrive) => { const c = COUNTRIES[d.country ?? 'AU']; return [d.region ?? 'South Australia', d.country && d.country !== 'AU' && !d.region?.includes(c) ? c : null].filter(Boolean).join(', '); };
const factsOf = (d: ScenicDrive, section: boolean) => { const l = legOf(d, section); return `${fmtKm(l.km * 1000, 0)}, about ${fmtDuration(Math.ceil(driveMinutes(l.km, l.via.length) / 5) * 5)}`; };
const wordsOf = (d: ScenicDrive) => [d.unsealed ? 'Unsealed road.' : null, d.check];

/** Which state or country a drive is in, and which they are in: South Australia by its straight borders, anywhere else by the nearest drive. */
export const stateOf = (d: ScenicDrive): string => (d.country && d.country !== 'AU' ? d.country : /(NSW|Victoria|Tasmania|Western Australia|Queensland)$/.exec(d.region ?? '')?.[1] ?? 'SA');
export function stateAt(p: LonLat): string | null {
  if (p[0] >= 129 && p[0] <= 141 && p[1] <= -26 && p[1] >= -38.1) return 'SA';
  const near = [...SCENIC_DRIVES].sort((a, b) => haversine(p, a.from) - haversine(p, b.from))[0];
  return haversine(p, near.from) < 400_000 ? stateOf(near) : null;
}

export default function ScenicDrives() {
  const { drive, short } = useLocalSearchParams<{ drive?: string; short?: string }>();
  const d = drive ? SCENIC_DRIVES.find((x) => x.id === drive) : null;
  return d ? <Drive d={d} section={short === '1' && !!d.section} /> : <Drives />;
}

function Drives() {
  const { width } = useWindowDimensions();
  const [filter, setFilter] = useState<Filter>('near');
  const [time, setTime] = useState(0);
  const [here, setHere] = useState<LonLat | null>(() => mapState.userPos), [looked, setLooked] = useState(!!here);
  useEffect(() => {
    let live = true;
    (async () => {
      const was = here ? null : await lastKnownPlace().catch(() => null);
      if (live && was) { setHere((h) => h ?? was); setLooked(true); }
      const now = await getHere({ ask: false }).catch(() => null);
      if (live) { if (now) setHere(now); setLooked(true); }
    })();
    return () => { live = false; };
  }, []);

  const list = useMemo(() => {
    const out: { d: ScenicDrive; section: boolean }[] = [], home = here && stateAt(here);
    for (const d of SCENIC_DRIVES) {
      if (filter !== 'all' && filter !== 'near' && d.terrain !== filter) continue;
      // another state or country is only ever shown by pressing All
      if (filter !== 'all' && (!here || (filter !== 'near' && stateOf(d) !== home))) continue;
      if (filter === 'near' && haversine(here!, d.from) > 150000) continue;
      if (!time || driveMinutes(d.km, d.via.length) <= time) { out.push({ d, section: false }); continue; }
      // too long for the time you have: the worthwhile shorter section, when there is one
      if (d.section && driveMinutes(d.section.km, d.section.via.length) <= time) out.push({ d, section: true });
    }
    return out.sort((a, b) => (here ? haversine(here, a.d.from) - haversine(here, b.d.from) : 0));
  }, [filter, time, here]);

  return (
    <PlainPage title="Scenic drives" subtitle="Roads worth driving just for the drive">
      <View style={{ marginHorizontal: -20, gap: 10, marginBottom: 20 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
          {FILTERS.map((f) => <Chip key={f.k} big label={f.label} selected={filter === f.k} onPress={() => setFilter(f.k)} />)}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
          {TIMES.map((x) => <Chip key={x.min} big label={x.label} spoken={`Time: ${x.label}`} selected={time === x.min} onPress={() => setTime(x.min)} />)}
        </ScrollView>
      </View>
      {filter !== 'all' && !here ? (looked ? <T>Your location isn’t here yet. If it doesn’t come, check that location is allowed, or look through All.</T> : null)
        : !list.length ? <NoneClose here={here} words={time ? 'Nothing here fits that time yet. Try a bit longer, or All.' : 'None this close.'} width={width - 40} onNearest={() => { setFilter('all'); setTime(0); }} /> : null}
      {list.map(({ d, section }) => <DriveCard key={`${d.id}${section}`} d={d} section={section} width={width - 40} />)}
    </PlainPage>
  );
}

/** None to show: a photo of the nearest one there is, and the way to it. All is in order of how near they are. */
function NoneClose({ here, words, width, onNearest }: { here: LonLat | null; words: string; width: number; onNearest: () => void }) {
  const near = useMemo(() => placeOf([...SCENIC_DRIVES].filter((d) => leadPhoto(placeOf(d))?.asset).sort((a, b) => (here ? haversine(here, a.from) - haversine(here, b.from) : 0))[0] ?? SCENIC_DRIVES[0]), [here]);
  return (
    <View testID="scenic-none" style={{ gap: 14 }}>
      <PlacePhoto place={near} width={width} height={Math.round(width * 0.66)} radius={radius.photo} onlyPhoto noCount />
      <T style={{ fontSize: 19, lineHeight: 26, fontWeight: '800' }}>{words}</T>
      <Button testID="scenic-nearest" title="See the nearest ones" icon="arrow-down" kind="cta" size="lg" onPress={onNearest} />
    </View>
  );
}

/** A drive as a print, its name and how long under the picture, and what to know before setting off. */
function DriveCard({ d, section, width }: { d: ScenicDrive; section: boolean; width: number }) {
  const place = placeOf(d), hero = heroOf(place, usePlaceGallery(place)), name = legOf(d, section).name ?? d.name, facts = factsOf(d, section);
  return (
    <Pressable testID={`drive-${d.id}`} onPress={() => router.push({ pathname: '/scenic-drives', params: { drive: d.id, ...(section ? { short: '1' } : {}) } })} accessibilityRole="button" accessibilityLabel={`${name}. ${whereOf(d)}. ${facts}. Open this drive`}
      style={({ pressed }) => [{ marginBottom: 26 }, pressed && { opacity: 0.88 }]}>
      <Print pin={asWall(place)} photo={hero ? { source: hero.asset ?? { uri: hero.uri }, credit: hero.credit } : null} name={name} width={width} ratio={0.66} words={`${whereOf(d)}. ${facts}`} />
      {section ? <T variant="small" style={{ marginTop: 8 }}>{`The shorter part of ${d.name}`}</T> : null}
      <View style={{ marginTop: 6 }}><WarningLine texts={wordsOf(d)} /></View>
    </Pressable>
  );
}

function Drive({ d, section }: { d: ScenicDrive; section: boolean }) {
  const { width } = useWindowDimensions(), w = width - 40, leg = legOf(d, section), place = placeOf(d);
  const sun = sunTimes(leg.to[0], leg.to[1], new Date()), tz = zoneOf(d.country ?? 'AU', leg.to);
  return (
    <PlainPage title={leg.name ?? d.name} subtitle={whereOf(d)} label="Back" home="/scenic-drives">
      <PlanMap from={leg.from} to={leg.to} stops={NO_STOPS} through={(!section && dirtLine(d.id)) || leg.via} width={w} height={Math.round(w * 0.66)} />
      <T variant="displaySm" style={{ marginTop: 14 }}>{factsOf(d, section)}</T>
      {section ? <T style={{ marginTop: 2 }}>{`The shorter part of ${d.name}`}</T> : null}
      <WarningLine texts={wordsOf(d)} />
      <View style={{ marginTop: 10 }}><ClosedNote place={place} /></View>
      <Button testID="drive-go" title="Take me there" icon="navigate" kind="cta" size="lg" style={{ marginTop: 14 }} onPress={() => openDirections(leg.to, { waypoints: [leg.from, ...leg.via], names: ['The start of the drive', ...leg.via.map((_, i) => `Along the road ${i + 1}`), 'The end of the drive'] })} />
      <T style={{ marginTop: 16, marginBottom: 14 }}>{d.why}</T>
      <PlacePhoto place={place} width={w} height={Math.round(w * 0.66)} radius={radius.photo} onlyPhoto />
      <View style={{ marginTop: 14, gap: 10 }}>
        <PinButton source={{ kind: 'place', place }} kind="secondary" size="md" />
        <LetsGoButton place={place} kind="secondary" />
        <BigRow icon="map-outline" title="See it on the map" onPress={() => showPlaceOnMap(place)} />
      </View>
      <Section title="Good to know">
        <View style={{ gap: 10 }}>
          {d.unseen ? <T style={{ fontWeight: '800' }}>{d.unseen}</T> : null}
          {d.check ? <T>{d.check}</T> : null}
          {sun && tz ? <T variant="small">{`Today there, sunrise is ${fmtClock(sun.rise, tz)} and sunset ${fmtClock(sun.set, tz)}.`}</T> : null}
          {d.waypoints === 'towns' ? <T variant="small">The route goes through these towns in order. Your maps app chooses the roads between them, so follow the route signs.</T> : null}
          <T variant="small">Times are estimates. Check road conditions, closures and fire danger first, and don’t plan to drive winding roads you don’t know in the dark.</T>
          {d.source ? <Button title={d.source.label} icon="open-outline" kind="ghost" onPress={() => Linking.openURL(d.source!.url).catch(() => {})} /> : <T variant="small">Picked from Road Less Travelled’s own reviewed list.</T>}
        </View>
      </Section>
    </PlainPage>
  );
}
const NO_STOPS: never[] = [];
