import { SHOW } from '../../config/release';
import { Ionicons } from '@expo/vector-icons';
import { recommendOnly, verdictFor } from '../../services/recommend';
import { useReports } from '../../services/placeReports';
import { ReportPlaceButton } from '../../components/ReportPlace';
import { Image } from 'expo-image';
import { leadPhotoKey, placeParam } from '../../services/placeGallery';
import { photoClashes } from '../../core/canonical';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { SceneArt } from '../../components/art';
import { PlacePhoto, SavedPlacePhoto } from '../../components/PlacePhoto';
import { PLACE_ART, categoryArt } from '../../components/artMap';
import { FilterChips, ScreenHeader, Segmented, StatusShield, StatusTag } from '../../components/brand';
import { Button, Card, Row, T, holdsButtons, rowWords } from '../../components/ui';
import { LonLat, haversine } from '../../core/geo';
import { PLACE_KINDS, Place, PlaceKind, kindsLabel, placeLabel, placeNotes, withContext, THEMED_KINDS } from '../../core/places';

const KIND_PLURAL: Partial<Record<PlaceKind, string>> = { thrift: 'Op shops & vintage', cafe: 'Cafés', market: 'Markets', farm: 'Farm gates' };
import { hilly } from '../../core/outings';
import { FeedFilter } from '../../core/community';
import { CommunityHeader, PostCard, useFeed } from '../../components/CommunityFeed';
import { AdventureCard } from '../../components/AdventureCard';
import { TierLine } from '../../components/TierLine';
import { ThemedDays } from '../../components/ThemedDays';
import { scenicPlaces } from '../../services/outings';
import { Discovery, categoryOf, listDiscoveries } from '../../services/discoveries';
import { getHere } from '../../services/exploreActions';
import { directionsTo, showPlaceOnMap, openLiveMap } from '../../services/placeActions';
import { PinButton } from '../../components/PinButton';
import { placesNear } from '../../services/places';
import { gemsNear, reportGem } from '../../services/gems';
import { REPORT_REASONS } from '../../core/gems';
import { familyDiscoveries } from '../../services/sync';
import { mapState } from '../../state/mapState';
import { store, useApp } from '../../state/store';
import { fmtDate, fmtKm, radius, useTheme } from '../../theme';
import { useTabClearance } from '../../components/tabBar';

type Tab = 'nearby' | 'community' | 'wish' | 'been' | 'family';
type Near = Place & { distance: number };
const NEAR_KM = 25;

export default function Discoveries() {
  const t = useTheme();
  const clear = useTabClearance();
  const version = useApp((s) => s.dataVersion);
  const members = useApp((s) => s.members);
  const [items, setItems] = useState<Discovery[]>([]);
  const [family, setFamily] = useState<any[]>([]);
  const [tab, setTab] = useState<Tab>('nearby');
  const [showUnverified, setShowUnverified] = useState(false);
  useReports(); // a report hides the place here at once
  const params = useLocalSearchParams<{ tab?: Tab }>();
  useEffect(() => { if (params.tab && (SHOW.community || params.tab !== 'community')) setTab(params.tab); }, [params.tab]);
  const [kind, setKind] = useState<'all' | 'hills' | PlaceKind>('all');
  const [near, setNear] = useState<Near[] | null>(null);
  const [feedF, setFeedF] = useState<FeedFilter>({ region: 'all', kind: 'all', nearFirst: true });
  const posts = useFeed(feedF);
  const [origin, setOrigin] = useState<{ p: LonLat; exact: boolean } | null>(null);
  const [loadingNear, setLoadingNear] = useState(false);
  const loadedAt = useRef(0);

  const loadNearby = useCallback(async () => {
    if (Date.now() - loadedAt.current < 60_000 && near?.length) return;
    setLoadingNear(true);
    try {
      const here = await getHere().catch(() => null);
      const o = here ? { p: here, exact: true } : mapState.zoom >= 9 ? { p: mapState.center, exact: false } : null;
      setOrigin(o);
      if (!o) return;
      // when the map is already downloading places, this call returns early: check again until
      // the places arrive (a first download can take up to a minute on the free server)
      let found = await placesNear(o.p, NEAR_KM, undefined, 16, true);
      for (let i = 0; i < 20 && !found.length; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        found = await placesNear(o.p, NEAR_KM, undefined, 16, true);
      }
      // approved community Hidden Gems (test mode: from this phone) join the built-in places
      const gems = await gemsNear(o.p, NEAR_KM).catch(() => []);
      // the reviewed scenic drives whose start is in range join them
      const drives = scenicPlaces().map((d) => ({ ...d, distance: haversine(o.p, d.lonlat) })).filter((d) => d.distance < NEAR_KM * 1000);
      setNear(withContext([...gems, ...found, ...drives], haversine).sort((a, b) => a.distance - b.distance));
      if (found.length) loadedAt.current = Date.now();
    } finally {
      setLoadingNear(false);
    }
  }, [near]);
  useEffect(() => { loadedAt.current = 0; }, [version]);

  useFocusEffect(useCallback(() => {
    listDiscoveries().then(setItems).catch(() => {});
    familyDiscoveries().then(setFamily).catch(() => {});
    loadNearby();
  }, [version]));

  const famItems: Discovery[] = family.map((d) => {
    const m = members.find((x) => x.userId === d.user_id);
    return { ...d, visited_at: Date.parse(d.visited_at), photos: (d.photos ?? []).map((p: string) => ({ remote: p })), mine: false, ownerName: m?.name, ownerColor: m?.color };
  });
  const wish = items.filter((d) => d.wish);
  const been = items.filter((d) => !d.wish);
  // saved at the card's position or at one of its related points (a jetty saved before it joined its beach)
  const savedNear = useMemo(() => new Set(near?.filter((p) => items.some((d) => [p.lonlat, ...(p.related ?? []).map((r) => r.lonlat)].some((ll) => haversine([d.lon, d.lat], ll) < 60))).map((p) => p.id) ?? []), [near, items]);

  const ofKind = (near ?? [])
    // "Everything" is places to explore; op shops, cafés, markets and farm gates have their own filters
    .filter((p) => (kind === 'all' ? !THEMED_KINDS.includes(p.kind) : kind === 'hills' ? hilly(p) : p.kind === kind || (p.also ?? []).includes(kind)))
    .filter((p) => p.name);
  // the recommendation gate: by default only verified or type-confirmed places (a themed filter
  // shows its businesses, labelled); unverified map places only when asked for, and labelled
  const recommended = recommendOnly(ofKind, { themedAllowed: THEMED_KINDS.includes(kind as PlaceKind) });
  const unverifiedCount = ofKind.filter((p) => verdictFor(p) === 'unverified').length;
  const nearShown = (showUnverified ? [...recommended, ...ofKind.filter((p) => verdictFor(p) === 'unverified')] : recommended).slice(0, 60);
  // one photo never leads two cards in the list: later cards fall back to another photo or the illustration
  const avoid = useMemo(() => photoClashes(nearShown, leadPhotoKey), [nearShown.map((p) => p.id).join(',')]);
  const data: any[] = tab === 'nearby' ? nearShown : tab === 'community' ? posts : tab === 'wish' ? wish : tab === 'been' ? been : famItems;

  const addHere = async () => {
    const here = await getHere();
    router.push({ pathname: '/discovery/[id]', params: { id: 'new', ...(here ? { lat: String(here[1]), lon: String(here[0]) } : {}) } });
  };

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: 'nearby', label: 'Nearby' },
    ...(SHOW.community ? [{ key: 'community' as const, label: 'Inspiration' }] : []),
    { key: 'wish', label: 'Want to go', count: wish.length || undefined },
    { key: 'been', label: 'Been there', count: been.length || undefined },
  ];
  if (family.length) tabs.push({ key: 'family', label: 'Family' });

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={data as any[]}
        keyExtractor={(d) => d.key ?? d.id}
        contentContainerStyle={{ paddingBottom: clear, gap: 14 }}
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
            <ScreenHeader eyebrow="Places worth the detour" title="Discoveries" seed={23}
              subtitle={`${been.length} visited · ${wish.length} on your list`}
              right={<Pressable onPress={() => router.dismissTo('/boards')} accessibilityRole="button" accessibilityLabel="My Pins: your boards of places to go"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.cta, borderRadius: radius.pill, paddingHorizontal: 14, height: 40, marginTop: 4 }}>
                <Ionicons name="pin" size={17} color={t.ctaText} /><T style={{ color: t.ctaText, fontWeight: '800', fontSize: 15 }}>My Pins</T>
              </Pressable>}>
              <View style={{ marginTop: 16 }}><Segmented<Tab> options={tabs} value={tab} onChange={setTab} /></View>
            </ScreenHeader>
            {tab === 'community' ? <CommunityHeader f={feedF} setF={setFeedF} /> : null}
            {tab !== 'community' && tab !== 'wish' ? (
              // the same three words as Home, so each has one name everywhere
              <Row gap={8} style={{ marginHorizontal: 16, marginTop: 12, alignItems: 'stretch' }}>
                {([['Find somewhere nearby', 'diamond', '/gem-nearby'], ['Scenic drives', 'car-sport', '/scenic-drives'], ['Plan an outing', 'time', '/plan']] as const).map(([label, icon, to]) => (
                  <Pressable key={to} onPress={() => router.push(to)} accessibilityRole="button" accessibilityLabel={label}
                    style={({ pressed }) => [{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 14, paddingHorizontal: 6, borderRadius: radius.md, backgroundColor: t.header }, pressed && { opacity: 0.85 }]}>
                    <Ionicons name={icon} size={24} color={t.cta} />
                    <T variant="small" center style={{ color: '#fff', fontWeight: '800' }}>{label}</T>
                  </Pressable>
                ))}
              </Row>
            ) : null}
            {tab === 'wish' ? (
              <Pressable onPress={() => router.dismissTo('/boards')} accessibilityRole="button" style={{ marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.cta }}>
                <Ionicons name="pin" size={20} color={t.accent} />
                <T variant="small" style={{ flex: 1 }}>These places are also on your “Want to go” board in My Pins, with your other boards and trips.</T>
                <Ionicons name="chevron-forward" size={18} color={t.muted} />
              </Pressable>
            ) : null}
            {tab === 'nearby' ? (
              <View style={{ gap: 10 }}>
                <ThemedDays />
                <FilterChips<'all' | 'hills' | PlaceKind> value={kind} onChange={setKind} options={[
                  { key: 'all', label: 'Everything', icon: 'apps' },
                  { key: 'hills', label: 'Hills & mountains', icon: 'triangle' },
                  ...(Object.keys(PLACE_KINDS) as PlaceKind[]).map((k) => ({ key: k, label: KIND_PLURAL[k] ?? PLACE_KINDS[k].label + (k === 'picnic' || k === 'camp' ? '' : 's'), icon: PLACE_KINDS[k].icon as any, color: PLACE_KINDS[k].color })),
                ]} />
                <Row gap={8} style={{ marginHorizontal: 20 }}>
                  <StatusTag kind="test" label="Our catalogue" />
                  <T variant="small" style={{ flex: 1 }}>
                    {origin ? `Within ${NEAR_KM} km of ${origin.exact ? 'you' : 'the map'}` : 'Near you'} · {showUnverified ? 'verified places first, then map-only places (not verified: check before you go)' : 'verified places only: checked, or confirmed by two independent records'}
                  </T>
                </Row>
                {unverifiedCount ? (
                  <Pressable onPress={() => setShowUnverified((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: showUnverified }}
                    accessibilityLabel={showUnverified ? 'Hide unverified map places' : `Also show ${unverifiedCount} unverified map places`}
                    style={{ marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
                    <Ionicons name={showUnverified ? 'eye-off-outline' : 'eye-outline'} size={16} color={t.primary} />
                    <T variant="small" style={{ fontWeight: '800', color: t.primary }}>{showUnverified ? 'Hide unverified map places' : `Also show ${unverifiedCount} unverified map place${unverifiedCount === 1 ? '' : 's'}`}</T>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          tab === 'community' ? (
            <EmptyState motif="compass" title="No sample posts here" text="Try another area or kind of place." />
          ) : tab === 'nearby' ? (
            loadingNear || (origin && near == null) ? (
              <Row style={{ padding: 24, justifyContent: 'center' }}><ActivityIndicator color={t.primary} /><T variant="small" style={{ flex: 1 }}>Finding places near you… The first time in an area this can take up to a minute.</T></Row>
            ) : !origin ? (
              <EmptyState motif="compass" title="Where are you exploring?" text="Allow location, or open an area on the Explore map, and places worth a stop will appear here." action={<Button title="Open the map" icon="map" kind="secondary" onPress={() => openLiveMap()} />} />
            ) : (
              <EmptyState motif="forest" title={unverifiedCount ? 'No verified places of this kind nearby yet' : 'Nothing found here yet'}
                text={unverifiedCount ? `Rather than suggest somewhere unchecked, nothing is listed. There ${unverifiedCount === 1 ? 'is 1 map-only place' : `are ${unverifiedCount} map-only places`} you can look at yourself (not verified), or try another kind of place.` : 'Our catalogue has no named places of this kind nearby. Try another kind, or look somewhere else on the map.'}
                action={unverifiedCount ? <Button title="Show unverified map places" icon="eye-outline" kind="secondary" onPress={() => setShowUnverified(true)} /> : undefined} />
            )
          ) : tab === 'wish' ? (
            <EmptyState motif="map" title="Your list of places to go" text="Tap Save for later on any nearby place (or long-press the map) to build a list of places you want to see." action={<Button title="Browse nearby" icon="compass" kind="secondary" onPress={() => setTab('nearby')} />} />
          ) : tab === 'been' ? (
            <EmptyState motif="chest" title="Your treasure map is empty" text="Save the beaches, lookouts, cafés and hidden corners you find, with photos and notes. Long-press anywhere on the map to save that spot." />
          ) : (
            <EmptyState motif="family" title="Nothing shared yet" text="Places your family share will show up here." />
          )
        }
        renderItem={({ item }) => ('adventure' in item ? <AdventureCard a={item.adventure} saved={item.saved} /> : 'sample' in item ? <PostCard post={item} /> : 'kind' in item && 'source' in item
          ? <PlaceCard p={item as Near} exact={!!origin?.exact} saved={savedNear.has(item.id)} avoid={avoid.get(item.id)} />
          : <DiscoveryCard d={item as Discovery} />)}
        ListFooterComponent={tab === 'nearby' && nearShown.length ? <HiddenGemsNote /> : undefined}
      />
      <View style={{ position: 'absolute', bottom: clear - 2, right: 16 }}>
        <Button title="Save a place" icon="add-circle" size="sm" onPress={addHere} />
      </View>
      <StatusShield />
    </View>
  );
}

function EmptyState({ motif, title, text, action }: { motif: any; title: string; text: string; action?: React.ReactNode }) {
  const { width } = useWindowDimensions();
  return (
    <View style={{ marginHorizontal: 16, borderRadius: radius.lg, overflow: 'hidden' }}>
      <SceneArt motif={motif} palette={motif === 'family' || motif === 'forest' ? 'forest' : motif === 'chest' ? 'gold' : 'desert'} width={width - 32} height={150} />
      <Card style={{ borderTopLeftRadius: 0, borderTopRightRadius: 0, gap: 8, alignItems: 'center' }}>
        <T variant="displaySm" center>{title}</T>
        <T variant="small" center style={{ maxWidth: 320 }}>{text}</T>
        {action}
      </Card>
    </View>
  );
}

function PlaceCard({ p, exact, saved, avoid }: { p: Near; exact: boolean; saved: boolean; avoid?: string }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const k = PLACE_KINDS[p.kind];
  const notes = placeNotes(p).slice(0, 2);
  return (
    <View style={{ marginHorizontal: 16, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.card, borderWidth: t.dark ? 1 : 0, borderColor: t.border,
      shadowColor: t.shadow, shadowOpacity: t.dark ? 0 : 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: t.dark ? 0 : 3 }}>
      <Pressable onPress={() => showPlaceOnMap(p)} accessibilityLabel={`${placeLabel(p)}, show on map`}>
        {(p as any).gem?.photos?.length ? (
          <View>
            <Image source={{ uri: (p as any).gem.photos[0] }} style={{ width: width - 32, height: 150 }} contentFit="cover" />
            <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#0000008C', paddingHorizontal: 10, paddingVertical: 4 }}>
              <T style={{ color: '#fff', fontSize: 10.5, fontWeight: '600' }}>Photo shared with the Hidden Gem (test)</T>
            </View>
          </View>
        ) : <PlacePhoto place={p} width={width - 32} height={150} avoid={avoid} />}
        <Row gap={6} style={{ position: 'absolute', left: 12, top: 12 }}>
          <View style={{ backgroundColor: k.color, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Ionicons name={k.icon as any} size={13} color="#fff" /><T style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{kindsLabel(p)}</T>
          </View>
        </Row>
        <View style={{ position: 'absolute', right: 12, top: 12, backgroundColor: '#000000AA', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
          <T style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{exact ? fmtKm(p.distance) + ' away' : fmtKm(p.distance) + ' from map centre'}</T>
        </View>
      </Pressable>
      <View style={{ padding: 14, gap: 6 }}>
        {p.source === 'community' ? (
          <Row gap={6}><Ionicons name="diamond" size={14} color="#8E4FA0" /><T style={{ color: '#8E4FA0', fontWeight: '800', fontSize: 12, letterSpacing: 0.6 }}>HIDDEN GEM · CHECKED BY A PERSON</T><StatusTag kind="test" /></Row>
        ) : null}
        <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 25 }} numberOfLines={2}>{placeLabel(p)}</T>
        <TierLine p={p} />
        {p.related?.length ? <T variant="small" numberOfLines={2}>{`Also here: ${p.related.map((r) => r.name).join(', ')}`}</T> : null}
        {p.info.description ? <T variant="small" numberOfLines={2}>{p.info.description}</T> : null}
        {notes.length ? (
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {notes.map((n) => <View key={n} style={{ backgroundColor: t.cardAlt, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 }}><T variant="small" style={{ fontSize: 12 }}>{n}</T></View>)}
          </Row>
        ) : null}
        <Row gap={8} style={{ marginTop: 6 }}>
          <PinButton source={{ kind: 'place', place: p }} kind="primary" style={{ flex: 1 }} />
          <Button title="Directions" icon="navigate" size="sm" kind="secondary" style={{ flex: 1 }} onPress={() => directionsTo(p)} />
        </Row>
        {p.source !== 'community' ? (
          <Button title={SHOW.community ? 'Photos · add yours' : 'Photos'} icon="camera-outline" kind="ghost" size="sm" onPress={() => router.push({ pathname: '/place-photos', params: { p: placeParam(p) } })} />
        ) : null}
        {p.source !== 'community' ? <ReportPlaceButton place={p} compact /> : null}
        {p.source === 'community' ? (
          <Button title="Report this place" icon="flag-outline" kind="ghost" size="sm" onPress={() => Alert.alert('What’s wrong?', 'It will be hidden straight away and checked again.',
            [...REPORT_REASONS.map((r) => ({ text: r.label, onPress: () => reportGem(p.id.replace(/^gem:/, ''), r.key) })), { text: 'Cancel', style: 'cancel' as const }])} />
        ) : null}
      </View>
    </View>
  );
}

function DiscoveryCard({ d }: { d: Discovery }) {
  const t = useTheme();
  const c = categoryOf(d.category);
  const art = categoryArt(d.category);
  const photo = d.photos.find((p) => p.local)?.local;
  return (
    <Pressable onPress={() => router.push({ pathname: '/discovery/[id]', params: { id: d.id, ...(d.mine ? {} : { family: '1' }) } })} {...holdsButtons}
      style={({ pressed }) => [{ marginHorizontal: 16, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.card, flexDirection: 'row', borderWidth: t.dark ? 1 : 0, borderColor: t.border,
        shadowColor: t.shadow, shadowOpacity: t.dark ? 0 : 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: t.dark ? 0 : 2 }, pressed && { opacity: 0.88 }]}>
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: 112, minHeight: 112 }} contentFit="cover" />
      ) : (
        <View style={{ width: 112, height: 124 }}>
          <SceneArt motif={art.motif} palette={art.palette} width={112} height={124} />
          {d.mine ? <View style={{ position: 'absolute', left: 0, top: 0 }}><SavedPlacePhoto discoveryId={d.id} lonlat={[d.lon, d.lat]} width={112} height={124} /></View> : null}
        </View>
      )}
      <View style={{ flex: 1, padding: 12, gap: 4 }} {...rowWords([d.title, c.label, d.ownerName, d.note].filter(Boolean).join(', '))}>
        <Row gap={6}>
          <View style={{ backgroundColor: c.color, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
            <T variant="small" color="#fff" style={{ fontWeight: '800', fontSize: 11 }}>{c.label}</T>
          </View>
          {d.ownerName ? <T variant="small" color={d.ownerColor}>{d.ownerName}</T> : null}
        </Row>
        <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 18, lineHeight: 22 }} numberOfLines={2}>{d.title}</T>
        {d.note ? <T variant="small" numberOfLines={2}>{d.note}</T> : null}
        <T variant="small">{d.wish ? 'On your list since ' + fmtDate(d.created_at) : fmtDate(d.visited_at)}{d.photos.length ? ` · ${d.photos.length} photo${d.photos.length > 1 ? 's' : ''}` : ''}</T>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Show ${d.title} on the map`} hitSlop={6}
        onPress={() => { store.set({ focus: { lonlat: [d.lon, d.lat], zoom: 15, at: Date.now() } }); router.dismissTo('/'); }}
        style={{ justifyContent: 'center', paddingHorizontal: 14 }}>
        <Ionicons name="map-outline" size={22} color={t.primary} />
      </Pressable>
    </Pressable>
  );
}

function HiddenGemsNote() {
  const t = useTheme();
  return (
    <View style={{ marginHorizontal: 16, padding: 16, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: t.border, gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8}><Ionicons name="diamond-outline" size={18} color={t.muted} /><T style={{ fontWeight: '800' }}>Community Hidden Gems</T></Row>
        <StatusTag kind="test" label="Our catalogue" />
      </Row>
      <T variant="small">
        Places other explorers recommend, checked by a person before they appear. In this test build the whole flow runs on your phone only: nothing is published.
      </T>
      <Button title="Suggest or review Hidden Gems" icon="diamond-outline" kind="secondary" size="sm" onPress={() => router.push('/gems')} />
    </View>
  );
}
