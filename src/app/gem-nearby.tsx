import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { PinButton } from '../components/PinButton';
import { PlacePhoto } from '../components/PlacePhoto';
import { ReportPlaceButton } from '../components/ReportPlace';
import { TierLine } from '../components/TierLine';
import { useThemeStatusBar } from '../components/brand';
import { Button, Card, Row, T } from '../components/ui';
import { LonLat } from '../core/geo';
import { fmtMin } from '../core/gemFit';
import { openDirections } from '../services/navigation';
import { PLACE_KINDS, placeLabel } from '../core/places';
import { listDiscoveries } from '../services/discoveries';
import { getHere, noLocationReason } from '../services/exploreActions';
import { GEM_TIMES, Gem, dismissGems, dismissedGems, gemsNear, resetDismissed } from '../services/gemFinder';
import { directionsTo, openLiveMap } from '../services/placeActions';
import { useReports } from '../services/placeReports';
import { mapState } from '../state/mapState';
import { fmtKm, radius, useTheme } from '../theme';
import { placeParam } from '../services/placeGallery';

/** "We have a couple of hours, where do we go from here?" Verified places only, three at a time. */
export default function GemNearby() {
  const t = useTheme();
  useThemeStatusBar();
  const { width } = useWindowDimensions();
  const reports = useReports();
  const [minutes, setMinutes] = useState(120);
  const [here, setHere] = useState<{ at: LonLat; exact: boolean } | null>(null);
  // where from: your position, or the area you were browsing on the map. Never silently swapped:
  // planning Bali from Adelaide must use Bali, and "near me" must use where you are.
  const browsing = mapState.zoom >= 9;
  const [from, setFrom] = useState<'me' | 'map'>('me');
  const [vehicle, setVehicle] = useState<'2wd' | '4wd'>('2wd');
  const [res, setRes] = useState<Awaited<ReturnType<typeof gemsNear>> | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // only the answer to the latest choice is shown: never two-hour places under "1 hour"
  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    setBusy(true); setError(null); setRes(null);
    try {
      const origin = from === 'map'
        ? (browsing ? { at: mapState.center, exact: false } : null)
        : await getHere().then((at) => (at ? { at, exact: true } : null)).catch(() => null);
      if (mine !== asked.current) return;
      setHere(origin);
      if (!origin) {
        setRes(null);
        setError(from === 'map' ? 'Open the area you want on the map first (zoomed in to a town or region), then come back.' : `${await noLocationReason()} You can choose “This map area” instead.`);
        return;
      }
      const been = (await listDiscoveries().catch(() => [])).filter((d) => !d.wish).map((d) => [d.lon, d.lat] as LonLat);
      const ids = new Set(await dismissedGems());
      const found = await gemsNear(origin.at, minutes, { ids, visited: been }, vehicle);
      if (mine !== asked.current) return;
      setRes(found);
      setPage(0);
    } finally { if (mine === asked.current) setBusy(false); }
  }, [minutes, reports.length, from, vehicle]);
  useEffect(() => { load(); }, [load]);

  const shown = (res?.gems ?? []).slice(page * 3, page * 3 + 3);
  const more = (res?.gems.length ?? 0) > (page + 1) * 3;
  const different = async () => {
    await dismissGems(shown.map((g) => g.place.id));
    if (more) setPage((p) => p + 1); else load();
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
      <View style={{ gap: 4 }}>
        <T variant="display">Where to from here?</T>
        <T variant="small">Only places we’ve checked, or that two separate records confirm.</T>
      </View>
      <T variant="label">Time for the whole outing</T>
      <Row gap={8} style={{ marginTop: -6 }}>
        {GEM_TIMES.map((g) => (
          <Pressable key={g.min} testID={`time-${g.min}`} onPress={() => setMinutes(g.min)} accessibilityRole="radio" accessibilityState={{ selected: minutes === g.min }} accessibilityLabel={`${g.label} in all`}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48, paddingHorizontal: 4, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: minutes === g.min ? t.primary : t.card, borderWidth: 1, borderColor: minutes === g.min ? t.primary : t.border }}>
            <T center cap={1.25} numberOfLines={2} style={{ fontWeight: '800', color: minutes === g.min ? t.primaryText : t.text }}>{g.label}</T>
          </Pressable>
        ))}
      </Row>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {([['me', 'Near me', 'locate'], ['map', 'This map area', 'map']] as const).map(([k, label, icon]) => (
          <Chip key={k} on={from === k} label={label} icon={icon} onPress={() => setFrom(k)} />
        ))}
        <Chip toggle={vehicle === '4wd' ? 'Vehicle: 4WD. Changes to an ordinary car' : 'Vehicle: ordinary car. Changes to a 4WD'} on={vehicle === '4wd'} label={vehicle === '4wd' ? '4WD' : 'Ordinary car'} icon="car-outline" onPress={() => setVehicle(vehicle === '2wd' ? '4wd' : '2wd')} />
      </Row>
      <T variant="small">{`There, a look around and home again. ${here ? (here.exact ? 'From where you are now.' : 'From the middle of the map you were browsing.') : ''}`}</T>
      {busy ? <Row><ActivityIndicator color={t.primary} /><T variant="small">Checking verified places near you…</T></Row> : null}
      {error ? <Card><T>{error}</T></Card> : null}
      {!busy && res?.fourWd ? <T variant="small" color={t.muted}>{`${res.fourWd} more need${res.fourWd === 1 ? 's' : ''} a 4WD`}</T> : null}
      {!busy && res && !shown.length ? (
        <Card style={{ gap: 8 }}>
          <T style={{ fontWeight: '800' }}>{res.longer.length ? `Nothing checked fits ${minutes === 240 ? 'half a day' : fmtMin(minutes)} from here` : res.been ? 'You’ve seen the checked places near here' : 'No checked places near here yet'}</T>
          <T variant="small">{res.longer.length ? 'The closest ones are below, with how long each really takes.' : res.been ? 'You’ve been to them or skipped them. You can bring the skipped ones back.' : `We haven’t checked any places around here, so we won’t guess.${res.unverifiedNearby ? ' Discover can show places from the map that nobody has checked yet.' : ' The map and its search still work here.'}`}</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {!res.longer.length ? <Button title="Look on the map" icon="map-outline" kind="secondary" size="sm" onPress={openLiveMap} /> : minutes < 240 ? <Button title="More time" icon="time-outline" kind="secondary" size="sm" onPress={() => setMinutes(minutes === 60 ? 120 : 240)} /> : null}
            {res.longer.length || res.been ? <Button title="Bring back skipped" icon="refresh" kind="ghost" size="sm" onPress={async () => { await resetDismissed(); load(); }} /> : null}
          </Row>
        </Card>
      ) : null}
      {shown.map((g) => <GemCard key={g.place.id} g={g} width={width - 32} />)}
      {!busy && res && res.gems.length < 3 && res.longer.length ? (
        <>
          {shown.length ? <T variant="label">With a little longer</T> : null}
          {res.longer.map((g) => <GemCard key={g.place.id} g={g} width={width - 32} longer />)}
        </>
      ) : null}
      {shown.length ? <Button title="Show me something different" icon="shuffle" kind="secondary" onPress={different} /> : null}
      <T variant="small" center color={t.muted}>Drive times are estimates from straight-line distance, not a routed journey. Check access, closures, tides and fire danger before you go.</T>
    </ScrollView>
  );
}

/** `toggle`: what a screen reader says for a chip that switches one thing, rather than being one of a set. */
function Chip({ on, label, icon, onPress, toggle }: { on: boolean; label: string; icon: string; onPress: () => void; toggle?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole={toggle ? 'button' : 'radio'} accessibilityState={toggle ? undefined : { selected: on }} accessibilityLabel={toggle ?? label}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, minHeight: 44, borderRadius: radius.pill, backgroundColor: on ? t.primary : t.card, borderWidth: 1, borderColor: on ? t.primary : t.border }}>
      <Ionicons name={icon as any} size={15} color={on ? t.primaryText : t.muted} />
      <T variant="small" style={{ fontWeight: '800', color: on ? t.primaryText : t.text }}>{label}</T>
    </Pressable>
  );
}

function GemCard({ g, width, longer }: { g: Gem; width: number; longer?: boolean }) {
  const t = useTheme();
  const k = PLACE_KINDS[g.place.kind];
  return (
    <View style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
      <PlacePhoto place={g.place} width={width} height={170} />
      <View style={{ padding: 14, gap: 6 }}>
        <Row gap={8}><Ionicons name={k.icon as any} size={14} color={k.color} /><T variant="eyebrow" color={t.accentText}>{k.label}</T></Row>
        <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 21, lineHeight: 26 }}>{g.place.name}</T>
        <TierLine p={g.place} />
        <T variant="small" style={{ fontWeight: '700', color: t.text }}>{`${longer ? 'Needs about' : 'About'} ${fmtMin(g.fit.totalMin)} in all · ${fmtKm(g.km * 1000, 0)} away`}</T>
        <T variant="small" color={t.muted}>{[`${fmtMin(g.fit.parts.drive)} driving${g.place.route ? ', the road included' : ' there and back'}${g.fit.approximate ? ' (estimate)' : ''}`, g.fit.parts.walk ? `${fmtMin(g.fit.parts.walk)} walking there and back` : '', g.fit.parts.stay ? `${fmtMin(g.fit.parts.stay)} there` : ''].filter(Boolean).join(' · ')}</T>
        <T variant="small">{g.why}</T>
        {g.access ? <Row gap={6} style={{ alignItems: 'flex-start' }}><Ionicons name="key-outline" size={14} color={t.muted} style={{ marginTop: 2 }} /><T variant="small" style={{ flex: 1 }}>{g.access}</T></Row> : null}
        {g.walk ? <Row gap={6} style={{ alignItems: 'flex-start' }}><Ionicons name="walk-outline" size={14} color={t.muted} style={{ marginTop: 2 }} /><T variant="small" style={{ flex: 1 }}>{g.walk}</T></Row> : null}
        {g.cautions.map((c) => <Row key={c} gap={6} style={{ alignItems: 'flex-start' }}><Ionicons name="alert-circle-outline" size={14} color={t.accentText} style={{ marginTop: 2 }} /><T variant="small" style={{ flex: 1 }}>{c}</T></Row>)}
        {g.source ? (
          <Pressable disabled={!g.source.url} onPress={() => g.source?.url && Linking.openURL(g.source.url).catch(() => {})} accessibilityRole={g.source.url ? 'link' : undefined} style={{ minHeight: 44, justifyContent: 'center' }}>
            <T variant="small" color={g.source.url ? t.primary : t.muted}>{`Source: ${g.source.label}`}</T>
          </Pressable>
        ) : null}
        <Row gap={8} style={{ marginTop: 4 }}>
          <Button title="Directions" icon="navigate" style={{ flex: 1.25 }}
            onPress={() => (g.arrival ? openDirections(g.arrival.lonlat, { names: [placeLabel(g.place)], arrival: g.arrival.label, place: placeParam(g.place) }) : directionsTo(g.place))} />
          <PinButton source={{ kind: 'place', place: g.place }} kind="secondary" size="md" style={{ flex: 1 }} />
        </Row>
        <T variant="small" color={g.arrival ? t.muted : t.accentText}>{g.arrival ? `Directions go to ${g.arrival.label}${/^OpenStreetMap/.test(g.arrival.source) ? ' (the nearest public car park on the map)' : ' (checked)'}, not the ${k.label.toLowerCase()} itself.` : g.walk || /car ?park|parking|trailhead|track/i.test(g.access ?? '') ? 'The car park isn’t confirmed in the app yet: maps will go to the place itself, so follow the signs to the car park.' : 'Maps will go to the place itself; check where to park.'}</T>
        <ReportPlaceButton place={g.place} compact />
      </View>
    </View>
  );
}
