import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as C from '../core/communityPosts';
import { CuratedPlace } from '../core/curated';
import { LonLat, haversine } from '../core/geo';
import { called, foldName } from '../core/placeMatch';
import { PlaceKind } from '../core/places';
import { TOWNS } from '../core/postWords';
import { usePlaceSearch } from '../hooks/usePlaceSearch';
import { catalogueEntryFor, searchCatalogue, verified } from '../services/catalogue';
import { Place as Found, PlaceAddress } from '../services/geocode';
import { fmtKm, useTheme } from '../theme';
import { SearchSays } from './SearchHelp';
import { Input, Row, T } from './ui';

/** Verified public places to tag: reviewed curated places, then the catalogue's verified entries. */
type Option = C.PostPlace & { distance: number | null; sub: string; address?: PlaceAddress };
function verifiedPlaces(text: string, here: LonLat | null): Option[] {
  const curated = (require('../data/curatedPlaces.json').places as CuratedPlace[]).filter((p) => p.reviewed)
    .map((p) => ({ id: `curated:${p.id}`, name: p.title, kind: p.kinds[0] as PlaceKind, lonlat: p.near as LonLat, verified: true, sub: 'Reviewed' }));
  // the same forgiving comparison as every other search: accents, spaces, Mt/Mount
  const words = foldName(text).split(' ').filter(Boolean);
  const has = (name: string) => words.every((w) => foldName(name).includes(w)) || called(text, [name]);
  const cat = searchCatalogue({ text, tier: 'verified', near: here ?? undefined }, 120)
    .flatMap((e) => {
      const sub = e.tier === 'reviewed' ? 'Reviewed' : e.tier === 'corroborated' ? 'On Wikidata' : 'Official site checked';
      // a specific point of the place (Henley Beach Jetty on Henley Beach) can be tagged at its own position
      const points = (e.related ?? []).filter((r) => words.length && has(r.name))
        .map((r) => ({ id: r.id, name: r.name, kind: r.kind, lonlat: r.lonlat, verified: verified(e), sub: `${sub} · at ${e.name}` }));
      return [...points, { id: e.id, name: e.name!, kind: e.kind, lonlat: e.lonlat, verified: verified(e), sub }];
    });
  const all = [...curated.filter((p) => has(p.name)), ...cat];
  const seen = new Set<string>();
  return all
    .filter((p) => { const k = p.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
    .map((p) => ({ ...p, distance: here ? haversine(here, p.lonlat) : null }))
    .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))
    .slice(0, 40);
}

/** A named public place, never a house or a street address. */
const taggable = (r: Found) => !!C.publicKindFor(r.key, r.kind) && !!r.name && !/^\d/.test(r.name);

const isTown = (r: Found) => r.key === 'place' && TOWNS.includes(r.kind);

/** Find a public place by name. The nearest checked ones are there before anything is typed. */
export function PublicPlaceFinder({ here, first = '', towns, onPick }: { /** only a town or suburb: for a spot that is kept secret */ towns?: boolean; here: LonLat | null; /** words to begin with */ first?: string; onPick: (p: C.PostPlace, address?: PlaceAddress) => void }) {
  const t = useTheme();
  const [q, setQ] = useState(first);
  // public places from the map too (beaches, parks, cafés, towns…): searched as you type
  const checked = useMemo(() => (towns ? [] : verifiedPlaces(q, here)), [q, here, towns]);
  const search = usePlaceSearch(q, { near: here, me: here, tidy: (l) => l.filter((r) => taggable(r) && (!towns || isTown(r))), mine: (p) => !towns && !!p.ours, known: !!q.trim() && checked.length > 0, rows: checked.length > 0, off: false });
  const mapped = useMemo(() => search.found.list.flatMap((r): Option[] => {
    if (towns && !isTown(r) || r.close && checked.length) return [];
    const e = r.ours ? catalogueEntryFor(r) : null;
    // our own checked places: the ones that fit are listed already, so only one with a similar name is new here
    if (e && verified(e)) return r.close ? [{ id: e.id, name: e.name!, kind: e.kind, lonlat: e.lonlat, verified: true, sub: r.detail, distance: r.distance }] : [];
    return [{ id: `osm:${r.osm?.type ?? ''}${r.osm?.id ?? r.id}`, name: r.name, kind: e?.kind ?? C.publicKindFor(r.key, r.kind)!, lonlat: r.lonlat, verified: false, detail: r.detail,
      sub: `Mapped${r.detail ? ` · ${r.detail.split(', ').slice(-2).join(', ')}` : ''}`, distance: r.distance, address: r.address }];
  }), [search.found, checked, towns]);
  const options = useMemo(() => {
    const names = new Set(checked.map((p) => p.name.toLowerCase()));
    return [...checked.slice(0, q.trim() ? 8 : 12), ...mapped.filter((m) => !names.has(m.name.toLowerCase()))];
  }, [q, checked, mapped]);

  return (
    <View style={{ gap: 8 }}>
            <Input placeholder={towns ? 'Search the closest town' : 'Search a beach, park, café, town…'} value={q} onChangeText={setQ} autoFocus={!!first} accessibilityLabel={towns ? 'Search the closest town' : 'Search public places'} returnKeyType="search" onSubmitEditing={search.press} />
            <T variant="small">{towns ? 'Only its name is shown. The spot itself isn’t in the post at all.' : 'A beach, park, café or town, never an address, so it can’t point at anybody’s home.'}</T>
            <SearchSays s={search} onSpelling={(x) => { setQ(x); search.press(); }} />
            {options.slice(0, q.trim() ? 12 : 6).map((p) => (
              <Pressable key={p.id} onPress={() => { if (!search.justChanged()) { const { distance, sub, address, ...x } = p; onPick(x, address); } }} accessibilityRole="button" accessibilityLabel={`Tag ${p.name}`}
                style={{ minHeight: 52, justifyContent: 'center', paddingVertical: 8, borderBottomWidth: 1, borderColor: t.border }}>
                <Row gap={10}>
                  <Ionicons name={C.postKindInfo(p.kind).icon as any} size={18} color={C.postKindInfo(p.kind).color} />
                  <T style={{ flex: 1, fontWeight: '700' }} numberOfLines={3}>{p.name}</T>
                  <T variant="small" color={t.muted} numberOfLines={4} style={{ maxWidth: '42%', textAlign: 'right' }}>{p.sub}{p.distance != null ? ` · ${fmtKm(p.distance, 0)}` : ''}</T>
                </Row>
              </Pressable>
            ))}
            {search.state === 'busy' ? <T variant="small">Searching…</T> : null}
            <SearchSays under s={search} onSpelling={(x) => { setQ(x); search.press(); }} />
    </View>
  );
}
