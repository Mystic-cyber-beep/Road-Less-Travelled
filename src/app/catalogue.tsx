import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Linking, Pressable, View, useWindowDimensions } from 'react-native';
import { FilterChips, StatusTag } from '../components/brand';
import { Button, Card, Fold, Input, Row, T, ToggleRow } from '../components/ui';
import { LonLat } from '../core/geo';
import { PLACE_KINDS, PlaceKind, isChain } from '../core/places';
import { CatalogueEntry, CatalogueQuery, asPlace, catalogue, coverage, searchCatalogue, similarInCatalogue, verified, cataloguePhotos } from '../services/catalogue';
import { getHere } from '../services/exploreActions';
import { directionsTo, showPlaceOnMap } from '../services/placeActions';
import { ClosedNote } from '../components/ClosedNote';
import { PinButton } from '../components/PinButton';
import { SearchHelp } from '../components/SearchHelp';
import { mapState } from '../state/mapState';
import { deviceLocale, fmtDate, fmtKm, radius, useTheme } from '../theme';

type Group = 'all' | 'nature' | 'thrift' | 'cafe' | 'markets';
const GROUPS: Record<Exclude<Group, 'all'>, { label: string; icon: any; kinds: PlaceKind[] }> = {
  nature: { label: 'Nature & views', icon: 'leaf-outline', kinds: ['lookout', 'waterfall', 'beach', 'reserve', 'garden', 'heritage'] },
  thrift: { label: 'Op shops & vintage', icon: 'shirt-outline', kinds: ['thrift'] },
  cafe: { label: 'Cafés', icon: 'cafe-outline', kinds: ['cafe'] },
  markets: { label: 'Markets & farm gates', icon: 'basket-outline', kinds: ['market', 'farm'] },
};
const TIER_LABEL = { reviewed: 'Reviewed', corroborated: 'On Wikidata', candidate: 'On the map, not checked by us' } as const;

/** Every place in the bundled catalogue, searchable and filterable, with how well each was checked. */
export default function Catalogue() {
  const t = useTheme();
  const params = useLocalSearchParams<{ group?: Group }>();
  const { width } = useWindowDimensions();
  const { regions, built, places } = catalogue();
  const [text, setText] = useState('');
  const [region, setRegion] = useState<string>('all');
  const [group, setGroup] = useState<Group>(params.group ?? 'all');
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [here, setHere] = useState<LonLat | null>(null);
  useEffect(() => { getHere({ ask: false }).then((h) => setHere(h ?? (mapState.zoom >= 8 ? mapState.center : null))).catch(() => {}); }, []);

  const { list, note } = useMemo(() => {
    const ask: CatalogueQuery = {
      text, region: region === 'all' ? undefined : region, kinds: group === 'all' ? undefined : GROUPS[group].kinds,
      tier: onlyVerified ? 'verified' : 'all', photo, near: here ?? undefined,
    };
    const typed = text.trim(), found = searchCatalogue(ask, 300);
    if (found.length || typed.length < 2) return { list: found, note: null };
    const similar = similarInCatalogue(ask);
    const filtered = region !== 'all' || group !== 'all' || onlyVerified || photo;
    return { list: similar, note: similar.length ? `Nothing called exactly “${typed}”. Is it one of these?`
      : `Nothing found for “${typed}” in this list. ${filtered ? 'Check the spelling, take off a filter, or search the whole map.' : 'Check the spelling, or search the whole map.'}` };
  }, [text, region, group, onlyVerified, photo, here]);

  const header = (
    <View style={{ gap: 10, paddingTop: 12 }}>
      <View style={{ marginHorizontal: 16, gap: 8 }}><Input placeholder="Search places" value={text} onChangeText={setText} accessibilityLabel="Search places" autoCorrect={false} spellCheck={false} autoComplete="off" returnKeyType="search" />
        <SearchHelp note={note} spellings={[]} onRetry={() => {}} onSpelling={() => {}} />
        {note ? <Button title="Search the whole map" icon="search" kind="secondary" size="sm" onPress={() => router.push({ pathname: '/search', params: { from: text.trim() } })} /> : null}</View>
      <FilterChips<Group> value={group} onChange={setGroup} options={[
        { key: 'all', label: 'Everything', icon: 'apps' },
        ...(Object.keys(GROUPS) as Exclude<Group, 'all'>[]).map((k) => ({ key: k, label: GROUPS[k].label, icon: GROUPS[k].icon })),
      ]} />
      <FilterChips<string> value={region} onChange={setRegion} options={[
        { key: 'all', label: 'All regions', icon: 'earth' },
        ...regions.map((r) => ({ key: r.id, label: r.name, icon: (r.pilot ? 'flask-outline' : 'location-outline') as any })),
      ]} />
      <Card style={{ marginHorizontal: 16, paddingVertical: 4 }}>
        <ToggleRow title="Verified only" subtitle="Reviewed, on Wikidata, or the official site checked" value={onlyVerified} onChange={setOnlyVerified} />
        <ToggleRow title="With a photo" value={photo} onChange={setPhoto} />
      </Card>
      <T variant="small" color={t.muted} style={{ marginHorizontal: 16 }}>{list.length === 300 ? 'First 300' : list.length} {list.length === 1 ? 'place' : 'places'}{here ? ', nearest first' : ''}</T>
      <View style={{ marginHorizontal: 16 }}>
        <Fold title={`Where these ${places.length} places come from`}>
          <T variant="small">OpenStreetMap, Wikidata and Wikimedia Commons, in {regions.length} regions{built ? `, last gathered ${fmtDate(Date.parse(built))}` : ''}. Each place says how well it was checked. Chains and fast food are left out of the café, op shop and market lists. Regions marked pilot are outside South Australia and not verified.</T>
          <CoverageTable />
        </Fold>
      </View>
    </View>
  );
  return (
    <FlatList style={{ flex: 1, backgroundColor: t.bg }} data={list} keyExtractor={(p) => p.id} ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: 60, gap: 12 }} initialNumToRender={8}
      renderItem={({ item }) => <EntryCard e={item} width={width} />} />
  );
}

function CoverageTable() {
  const t = useTheme();
  const rows = coverage();
  const cell = (s: string | number, w: number, bold = false) => <T variant="small" style={{ width: w, fontWeight: bold ? '800' : '400' }}>{s}</T>;
  return (
    <View style={{ gap: 2, marginTop: 4 }}>
      <Row gap={4}>{cell('Region', 120, true)}{cell('All', 36, true)}{cell('Verified', 54, true)}{cell('Photos', 48, true)}{cell('Shops & food', 70, true)}</Row>
      {rows.map((r) => (
        <Row gap={4} key={r.region.id}>{cell(r.region.name.replace(' (pilot)', ' ·p'), 120)}{cell(r.total, 36)}{cell(r.verified, 54)}{cell(r.photos, 48)}{cell(r.themed, 70)}</Row>
      ))}
      <T variant="small" color={t.muted}>·p = pilot, candidates only</T>
    </View>
  );
}

function EntryCard({ e, width }: { e: CatalogueEntry & { distance: number | null }; width: number }) {
  const t = useTheme();
  const k = PLACE_KINDS[e.kind];
  const p = asPlace(e);
  const ev = e.evidence;
  const photo = cataloguePhotos(e)[0];
  const facts = [
    ev.site?.ok ? `Official site checked ${fmtDate(Date.parse(ev.site.checked))}` : null,
    ev.heritageListed ? 'Heritage listed' : null,
    ev.independent ? `Independent (${ev.independent.source})` : null,
    ev.osmEdited ? `Map entry updated ${new Date(ev.osmEdited).toLocaleDateString(deviceLocale(), { month: 'long', year: 'numeric' })}` : null,
    e.info.hours ? `Hours on the map: ${e.info.hours}` : null,
  ].filter(Boolean) as string[];
  return (
    <Card style={{ marginHorizontal: 16, gap: 8 }}>
      {photo ? (
        <View>
          <Image source={{ uri: photo.thumb }} style={{ width: width - 64, height: (width - 64) * 0.56, borderRadius: radius.md }} contentFit="cover" accessibilityLabel={`Photo of ${e.name}`} />
          <T variant="small" color={t.muted} style={{ marginTop: 3 }} numberOfLines={1}>© {photo.author} · {photo.licence}{photo.reviewed ? ' · photo reviewed' : ' · photo not yet reviewed'}</T>
        </View>
      ) : null}
      <Row gap={8}>
        <Ionicons name={k.icon as any} size={18} color={k.color} />
        <T style={{ fontWeight: '800', flex: 1 }}>{e.name}</T>
        {e.distance != null ? <T variant="small" color={t.muted}>{fmtKm(e.distance, 0)}</T> : null}
      </Row>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        <T variant="small" color={t.muted}>{k.label} · {catalogue().regions.find((r) => r.id === e.region)?.name}</T>
        <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: verified(e) ? '#3E7D4F' : t.cardAlt }}>
          <T variant="small" style={{ fontWeight: '800', color: verified(e) ? '#fff' : t.text }}>{e.tier === 'candidate' && ev.site?.ok ? 'Website checked' : TIER_LABEL[e.tier]}</T>
        </View>
      </Row>
      {e.info.description ? <T variant="small">{e.info.description}</T> : null}
      <ClosedNote place={p} brief />
      {facts.length ? <T variant="small" color={t.muted}>{facts.join(' · ')}</T> : null}
      {e.kind === 'cafe' && e.info.diet ? <T variant="small" color={t.muted}>Diet tags on the map (not checked, never an allergy guarantee): {Object.entries(e.info.diet).map(([d, v]) => `${d.replace('_', '-')} ${v}`).join(', ')}</T> : null}
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Button title="Map" icon="map-outline" size="sm" kind="secondary" onPress={() => showPlaceOnMap(p)} />
        <PinButton source={{ kind: 'place', place: p }} />
        <Button title="Go" icon="navigate-outline" size="sm" kind="secondary" onPress={() => directionsTo(p)} />
        {e.info.website ? <Button title="Website" icon="globe-outline" size="sm" kind="secondary" onPress={() => Linking.openURL(e.info.website!).catch(() => {})} /> : null}
      </Row>
    </Card>
  );
}
