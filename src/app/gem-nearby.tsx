import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { PinButton } from '../components/PinButton';
import { PlacePhoto } from '../components/PlacePhoto';
import { ReportPlaceButton } from '../components/ReportPlace';
import { TierLine } from '../components/TierLine';
import { useThemeStatusBar } from '../components/brand';
import { Button, Card, Row, T } from '../components/ui';
import { LonLat } from '../core/geo';
import { fmtDuration } from '../core/outings';
import { PLACE_KINDS } from '../core/places';
import { listDiscoveries } from '../services/discoveries';
import { getHere } from '../services/exploreActions';
import { GEM_TIMES, Gem, dismissGems, dismissedGems, gemsNear, resetDismissed } from '../services/gemFinder';
import { directionsTo } from '../services/placeActions';
import { useReports } from '../services/placeReports';
import { mapState } from '../state/mapState';
import { fmtKm, radius, useTheme } from '../theme';

/** "We have a couple of hours, where do we go from here?" Verified places only, three at a time. */
export default function GemNearby() {
  const t = useTheme();
  useThemeStatusBar();
  const { width } = useWindowDimensions();
  const reports = useReports();
  const [minutes, setMinutes] = useState(120);
  const [here, setHere] = useState<{ at: LonLat; exact: boolean } | null>(null);
  const [res, setRes] = useState<Awaited<ReturnType<typeof gemsNear>> | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true); setError(null);
    try {
      const at = await getHere().catch(() => null);
      const origin = at ? { at, exact: true } : mapState.zoom >= 9 ? { at: mapState.center, exact: false } : null;
      setHere(origin);
      if (!origin) { setError('Allow location, or open the area on the map first.'); return; }
      const been = (await listDiscoveries().catch(() => [])).filter((d) => !d.wish).map((d) => [d.lon, d.lat] as LonLat);
      const ids = new Set(await dismissedGems());
      setRes(await gemsNear(origin.at, minutes, { ids, visited: been }));
      setPage(0);
    } finally { setBusy(false); }
  }, [minutes, reports.length]);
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
        <T variant="eyebrow">Find a hidden gem nearby</T>
        <T variant="display">Where to from here?</T>
        <T variant="small">Only places that are checked, or confirmed by two independent records. No guesses from a map tag.</T>
      </View>
      <Row gap={8}>
        {GEM_TIMES.map((g) => (
          <Pressable key={g.min} onPress={() => setMinutes(g.min)} accessibilityRole="radio" accessibilityState={{ selected: minutes === g.min }} accessibilityLabel={`${g.label} in all`}
            style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.pill, backgroundColor: minutes === g.min ? t.primary : t.card, borderWidth: 1, borderColor: minutes === g.min ? t.primary : t.border }}>
            <T style={{ fontWeight: '800', color: minutes === g.min ? t.primaryText : t.text }}>{g.label}</T>
          </Pressable>
        ))}
      </Row>
      <T variant="small">{`Up to about ${fmtDuration(Math.max(15, Math.round(minutes / 3)))} each way, leaving time to look around. ${here && !here.exact ? 'Measured from the middle of the map.' : ''}`}</T>
      {busy ? <Row><ActivityIndicator color={t.primary} /><T variant="small">Checking verified places near you…</T></Row> : null}
      {error ? <Card><T>{error}</T></Card> : null}
      {!busy && res && !shown.length ? (
        <Card style={{ gap: 8 }}>
          <T style={{ fontWeight: '800' }}>No verified places within reach yet</T>
          <T variant="small">{`Rather than send you somewhere unchecked, nothing is suggested. ${res.unverifiedNearby ? `There are ${res.unverifiedNearby} map-only places nearby that haven’t been verified (in Discover, under “Also show unverified map places”).` : 'Coverage here is still thin.'} Allow more time, or try again from somewhere else.`}</T>
          <Row gap={8}>
            {minutes < 240 ? <Button title="Allow more time" icon="time-outline" kind="secondary" size="sm" onPress={() => setMinutes(minutes === 60 ? 120 : 240)} /> : null}
            <Button title="Show ones I skipped" icon="refresh" kind="ghost" size="sm" onPress={async () => { await resetDismissed(); load(); }} />
          </Row>
        </Card>
      ) : null}
      {shown.map((g) => <GemCard key={g.place.id} g={g} width={width - 32} />)}
      {shown.length ? <Button title="Show me something different" icon="shuffle" kind="secondary" onPress={different} /> : null}
      <T variant="small" center color={t.muted}>Drive times are estimates from straight-line distance. Check access, closures, tides and fire danger before you go.</T>
    </ScrollView>
  );
}

function GemCard({ g, width }: { g: Gem; width: number }) {
  const t = useTheme();
  const k = PLACE_KINDS[g.place.kind];
  return (
    <View style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
      <PlacePhoto place={g.place} width={width} height={170} />
      <View style={{ padding: 14, gap: 6 }}>
        <Row gap={8}><Ionicons name={k.icon as any} size={14} color={k.color} /><T variant="eyebrow" color={t.accentText}>{k.label}</T></Row>
        <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 21, lineHeight: 26 }}>{g.place.name}</T>
        <TierLine p={g.place} />
        <T variant="small" style={{ fontWeight: '700', color: t.text }}>{`About ${fmtDuration(g.driveMin)} drive · ${fmtKm(g.km * 1000, 0)} (estimate)`}</T>
        <T variant="small">{g.why}</T>
        {g.access ? <Row gap={6} style={{ alignItems: 'flex-start' }}><Ionicons name="key-outline" size={14} color={t.muted} style={{ marginTop: 2 }} /><T variant="small" style={{ flex: 1 }}>{g.access}</T></Row> : null}
        {g.walk ? <Row gap={6} style={{ alignItems: 'flex-start' }}><Ionicons name="walk-outline" size={14} color={t.muted} style={{ marginTop: 2 }} /><T variant="small" style={{ flex: 1 }}>{g.walk}</T></Row> : null}
        {g.cautions.map((c) => <Row key={c} gap={6} style={{ alignItems: 'flex-start' }}><Ionicons name="alert-circle-outline" size={14} color={t.accentText} style={{ marginTop: 2 }} /><T variant="small" style={{ flex: 1 }}>{c}</T></Row>)}
        {g.source ? (
          <Pressable disabled={!g.source.url} onPress={() => g.source?.url && Linking.openURL(g.source.url).catch(() => {})} accessibilityRole={g.source.url ? 'link' : undefined}>
            <T variant="small" color={g.source.url ? t.primary : t.muted}>{`Source: ${g.source.label}`}</T>
          </Pressable>
        ) : null}
        <Row gap={8} style={{ marginTop: 4 }}>
          <Button title="Navigate" icon="navigate" style={{ flex: 1 }} onPress={() => directionsTo(g.place)} />
          <PinButton source={{ kind: 'place', place: g.place }} kind="secondary" style={{ flex: 1 }} />
        </Row>
        <ReportPlaceButton place={g.place} compact />
      </View>
    </View>
  );
}
