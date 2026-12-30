import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { StatusTag } from '../components/brand';
import { FeatureChoice, FeatureConsent } from '../components/FeatureConsent';
import { Measured, PostMap, PostPhoto, postPlace } from '../components/FeedPost';
import { Button, Card, Input, Row, T, ToggleRow } from '../components/ui';
import { SharedAdventure } from '../core/adventures';
import * as C from '../core/communityPosts';
import { CuratedPlace } from '../core/curated';
import { LonLat, haversine } from '../core/geo';
import { PLACE_KINDS, PlaceKind } from '../core/places';
import { PostRegion, regionLine } from '../core/postRegions';
import { draftAdventures } from '../services/adventures';
import { SearchHelp } from '../components/SearchHelp';
import { usePlaceSearch } from '../hooks/usePlaceSearch';
import { catalogueEntryFor, searchCatalogue, verified } from '../services/catalogue';
import { act, currentActor, submit, useCommunity } from '../services/communityTest';
import { keepPhoto } from '../services/discoveries';
import { getHere } from '../services/exploreActions';
import { Place as Found, PlaceAddress } from '../services/geocode';
import { regionForTaggedPlace } from '../services/postRegion';
import { called, foldName } from '../core/placeMatch';
import { curatedPhoto } from '../services/placeGallery';
import { mapState } from '../state/mapState';
import { toast } from '../state/store';
import { fmtKm, radius, useTheme } from '../theme';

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

export default function NewPost() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { s, actor } = useCommunity();
  const who = actor === 'moderator' ? 'explorer-a' : actor;
  const [here, setHere] = useState<LonLat | null>(null);
  const [q, setQ] = useState(useLocalSearchParams<{ q?: string }>().q ?? ''); // opened from a place: its name, ready to tag
  const [place, setPlace] = useState<C.PostPlace | null>(null);
  // the tagged place's region (country → state/region → destination), from the place itself, never from this phone's location
  const [region, setRegion] = useState<PostRegion | null>(null);
  const tag = (o: Option) => {
    const { distance, sub, address, ...p } = o;
    setPlace(p);
    setRegion(regionForTaggedPlace(p, address));
  };
  const [photo, setPhoto] = useState<{ uri: string; credit?: string; ratio?: number } | null>(null);
  const [drafts, setDrafts] = useState<SharedAdventure[]>([]);
  const [route, setRoute] = useState<SharedAdventure | null>(null);
  const [caption, setCaption] = useState('');
  const [name, setName] = useState('');
  const [consentPublic, setConsentPublic] = useState(false);
  const [consentRoute, setConsentRoute] = useState(false);
  const [feature, setFeature] = useState<FeatureChoice>({ feature: false, rights: false });

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getHere({ ask: false }).then((h) => setHere(h ?? (mapState.zoom >= 8 ? mapState.center : null))).catch(() => {});
    draftAdventures().then(setDrafts).catch(() => {});
  }, []);
  useEffect(() => { setName(s.profiles[who]?.name ?? C.TEST_ACCOUNTS[who].defaultName); }, [who, s.profiles[who]?.name]);
  // a saved place that isn't a public one we know is left out: a post must never point at a private spot
  // public places from the map too (beaches, parks, cafés, towns…): searched as you type
  const checked = useMemo(() => (place ? [] : verifiedPlaces(q, here)), [q, here, place]);
  const search = usePlaceSearch(q, { near: here, me: here, tidy: (l) => l.filter(taggable), mine: (p) => !!p.ours, known: !!q.trim() && checked.length > 0, off: !!place });
  const mapped = useMemo(() => search.found.list.flatMap((r): Option[] => {
    if (r.close && checked.length) return [];
    const e = r.ours ? catalogueEntryFor(r) : null;
    // our own checked places: the ones that fit are listed already, so only one with a similar name is new here
    if (e && verified(e)) return r.close ? [{ id: e.id, name: e.name!, kind: e.kind, lonlat: e.lonlat, verified: true, sub: r.detail, distance: r.distance }] : [];
    return [{ id: `osm:${r.osm?.type ?? ''}${r.osm?.id ?? r.id}`, name: r.name, kind: e?.kind ?? C.publicKindFor(r.key, r.kind)!, lonlat: r.lonlat, verified: false, detail: r.detail,
      sub: `Mapped${r.detail ? ` · ${r.detail.split(', ').slice(-2).join(', ')}` : ''}`, distance: r.distance, address: r.address }];
  }), [search.found, checked]);
  const options = useMemo(() => {
    if (place) return [];
    const names = new Set(checked.map((p) => p.name.toLowerCase()));
    return [...checked.slice(0, q.trim() ? 8 : 12), ...mapped.filter((m) => !names.has(m.name.toLowerCase()))];
  }, [q, checked, place, mapped]);

  const draft: C.PostDraft | null = place ? {
    place, caption, ...(photo ? { photo: photo.uri, photoCredit: photo.credit ?? `Photo: ${name.trim() || 'the author'}`, ...(photo.ratio ? { photoRatio: photo.ratio } : {}) } : {}),
    ...(route?.line ? { route: { line: route.line, from: route.start.name, to: route.stops[route.stops.length - 1]?.name ?? route.start.name, km: Math.round(lineKm(route.line)) } } : {}),
    consentPublic, consentRoute, ...(region ? { region } : {}),
  } : null;
  const problems = draft ? C.draftProblems(draft) : ['Tag the public place this is about'];
  const reviewedPhoto = place ? curatedPhoto(postPlace({ place })) : null;

  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, exif: false });
    if (r.canceled) return;
    const kept = await keepPhoto(r.assets[0].uri); // re-encoded copy: no location or camera data
    // measured from the kept copy, the right way up, so the Feed can show all of it
    const ratio = await new Promise<number | undefined>((ok) => Image.getSize(kept.local!, (a, b) => ok(b ? a / b : undefined), () => ok(undefined)));
    setPhoto({ uri: kept.local!, ratio }); // credited to the name it is posted under, even if that is changed after choosing the photo
  };

  const send = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      if ((s.profiles[who]?.name ?? '') !== name.trim()) await act((st) => C.setProfile(st, who, name));
      const post = await submit(draft);
      // Photo of the week: the author's optional choices, kept with the post in the test community
      if (photo && feature.feature) await require('../services/spotlight').setFeatureConsent(post.id, feature.feature, feature.rights).catch(() => {});
      toast('Sent for review: the moderator sees it next');
      router.back();
    } catch (e: any) {
      Alert.alert('Not sent', e.message);
    } finally {
      setBusy(false);
    }
  };

  const inner = width - 64;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: 'Create a post' }} />
      <Card style={{ gap: 6, backgroundColor: t.paper }}>
        <Row gap={8}><StatusTag kind="test" /><T style={{ fontWeight: '800', flex: 1 }}>Posting as {C.TEST_ACCOUNTS[who].label}</T></Row>
        <T variant="small">Stays on this phone in the test community. A moderator checks every post before anyone else sees it.</T>
      </Card>

      <Card style={{ gap: 8 }}>
        <T variant="eyebrow">1 · Where was this?</T>
        {place ? (
          <Row gap={10}>
            <Ionicons name="location" size={20} color={C.postKindInfo(place.kind).color} />
            <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }}>{place.name}</T><T variant="small" color={t.muted}>{C.postKindInfo(place.kind).label} · {place.verified ? 'checked public place' : `public place on the map${place.detail ? `, ${place.detail.split(',')[0]}` : ''}`}</T></View>
            <Button title="Change" size="sm" kind="secondary" onPress={() => { setPlace(null); setRegion(null); setPhoto(null); }} />
          </Row>
        ) : null}
        {place ? (
          <T variant="small" color={t.muted}>
            {region ? `Region: ${regionLine(region)}. Found from the place itself, never from where you are.` : 'Region unknown: this post will show under Everywhere, not under a country or destination.'}
          </T>
        ) : (
          <>
            <Input placeholder="Search a beach, park, café, town…" value={q} onChangeText={setQ} accessibilityLabel="Search public places" returnKeyType="search" onSubmitEditing={search.press} />
            <T variant="small" color={t.muted}>Any named public place can be tagged: beaches, parks, lookouts, cafés, op shops, markets, towns. Addresses and homes can’t, so a post never points at someone’s home.{search.state === 'busy' ? ' Searching the map…' : ''}</T>
            <SearchHelp note={search.note} offline={search.state === 'offline'} spellings={search.found.spellings} onRetry={search.press} onSpelling={(x) => { setQ(x); search.press(); }} />
            {options.slice(0, 12).map((p) => (
              <Pressable key={p.id} onPress={() => { if (!search.justChanged()) tag(p); }} accessibilityRole="button" accessibilityLabel={`Tag ${p.name}`}
                style={{ paddingVertical: 8, borderBottomWidth: 1, borderColor: t.border }}>
                <Row gap={10}>
                  <Ionicons name={C.postKindInfo(p.kind).icon as any} size={18} color={C.postKindInfo(p.kind).color} />
                  <T style={{ flex: 1, fontWeight: '700' }} numberOfLines={3}>{p.name}</T>
                  <T variant="small" color={t.muted} numberOfLines={4} style={{ maxWidth: '42%', textAlign: 'right' }}>{p.sub}{p.distance != null ? ` · ${fmtKm(p.distance, 0)}` : ''}</T>
                </Row>
              </Pressable>
            ))}
          </>
        )}
      </Card>

      <Card style={{ gap: 8 }}>
        <T variant="eyebrow">2 · Photo, route or both</T>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Button title={photo ? 'Change photo' : 'Choose a photo'} icon="image-outline" size="sm" kind="secondary" onPress={pick} />
          {reviewedPhoto ? <Button title="Use this place’s reviewed photo (test)" icon="images-outline" size="sm" kind="secondary"
            onPress={() => setPhoto({ uri: 'place-photo', credit: `${reviewedPhoto.short} · test post` })} /> : null}
        </Row>
        <T variant="small" color={t.muted}>Your photo is copied without its location and camera details.</T>
        {drafts.length ? (
          <View style={{ gap: 6 }}>
            <T variant="small" style={{ fontWeight: '800' }}>Add one of your trimmed route drafts</T>
            {drafts.map((d) => (
              <Pressable key={d.id} onPress={() => setRoute(route?.id === d.id ? null : d)} accessibilityRole="checkbox" accessibilityState={{ checked: route?.id === d.id }}>
                <Row gap={8}>
                  <Ionicons name={route?.id === d.id ? 'checkbox' : 'square-outline'} size={20} color={t.primary} />
                  <T style={{ flex: 1 }} numberOfLines={1}>{d.title}</T>
                </Row>
              </Pressable>
            ))}
          </View>
        ) : (
          <T variant="small" color={t.muted}>To add a route: open a finished journey and tap “Create shareable adventure”. You trim the start and finish to public places there.</T>
        )}
      </Card>

      <Card style={{ gap: 8 }}>
        <T variant="eyebrow">3 · Your story</T>
        <Input placeholder="Where you went and what you found" value={caption} onChangeText={setCaption} multiline maxLength={500} style={{ minHeight: 90 }} accessibilityLabel="Your story" />
        <Input label="Explorer name (shown instead of your name)" value={name} onChangeText={setName} maxLength={30} />
      </Card>

      {draft && (photo || route) ? (
        <Card style={{ gap: 8 }}>
          <T variant="eyebrow">What other explorers will see</T>
          <T style={{ fontWeight: '800' }}>{name || 'Explorer'} · this month</T>
          <Measured estimate={inner}>{(w) => <View style={{ gap: 8 }}><PostPhoto post={draft} width={w} />{draft.route ? <PostMap post={draft} width={w} /> : null}</View>}</Measured>
          <T style={{ fontWeight: '800' }}>{place!.name}</T>
          <T variant="small" color={t.muted}>{regionLine(region)}</T>
          <T>{caption || 'Your story appears here.'}</T>
          <T variant="small" color={t.muted}>Never shown: your account, email, exact time, home, live location or the rest of your journey.</T>
        </Card>
      ) : null}

      <Card style={{ gap: 4 }}>
        <ToggleRow title="Show this to other members" subtitle="After a moderator approves it. You can withdraw it at any time. I follow the posting rules: real public places only, my own photo, anyone you can recognise is an adult who has said yes, no children, homes, number plates or private land, nothing unsafe or illegal to reach." value={consentPublic} onChange={setConsentPublic} />
        {photo ? <FeatureConsent value={feature} onChange={setFeature} /> : null}
        {route ? <ToggleRow title="The route is trimmed and safe to share" subtitle="It starts and ends at public places, not at a home or workplace." value={consentRoute} onChange={setConsentRoute} /> : null}
      </Card>

      {problems.length ? <T variant="small" color={t.muted}>Still needed: {problems[0]}</T> : null}
      <Button title="Send for review" icon="send" onPress={send} disabled={!!problems.length || busy} loading={busy} />
    </ScrollView>
  );
}

function lineKm(line: LonLat[]): number {
  let m = 0;
  for (let i = 1; i < line.length; i++) m += haversine(line[i - 1], line[i]);
  return m / 1000;
}
