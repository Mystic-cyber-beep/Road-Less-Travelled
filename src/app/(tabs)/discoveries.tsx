import { SHOW } from '../../config/release';
import { EmptyState as FirstOne } from '../../components/EmptyState';
import { Ionicons } from '@expo/vector-icons';
import { closedHere, recommendOnly, verdictFor } from '../../services/recommend';
import { useReports } from '../../services/placeReports';
import { ReportPlaceButton } from '../../components/ReportPlace';
import { Image } from 'expo-image';
import { heroOf, leadPhotoKey, placeParam, usePlaceGallery } from '../../services/placeGallery';
import { photoClashes } from '../../core/canonical';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { SceneArt } from '../../components/art';
import { SavedPlacePhoto } from '../../components/PlacePhoto';
import { PLACE_ART, categoryArt } from '../../components/artMap';
import { FilterChips, ScreenHeader, StatusShield, StatusTag } from '../../components/brand';
import { EmptyCard } from '../../components/EmptyCard';
import { BigRow, Button, IconName, Row, SquareButton, T } from '../../components/ui';
import { LonLat, haversine } from '../../core/geo';
import { PLACE_KINDS, Place, PlaceKind, kindsLabel, placeLabel, placeNotes, withContext, THEMED_KINDS } from '../../core/places';

const KIND_PLURAL: Partial<Record<PlaceKind, string>> = { thrift: 'Op shops & vintage', cafe: 'Cafés', market: 'Markets', farm: 'Farm gates' };
import { hilly } from '../../core/outings';
import { FeedFilter } from '../../core/community';
import { CommunityHeader, PostCard, useFeed } from '../../components/CommunityFeed';
import { AdventureCard } from '../../components/AdventureCard';
import { TierLine, VisitNote } from '../../components/TierLine';
import { ClosedNote } from '../../components/ClosedNote';
import { isShut } from '../../services/closures';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePage } from '../../components/PosterPage';
import { DiscoverFront } from '../../components/discover';
import { Print, asWall } from '../../components/PinWall';
import { ThemedDays } from '../../components/ThemedDays';
import { scenicPlaces } from '../../services/outings';
import { Discovery, categoryOf, listDiscoveries } from '../../services/discoveries';
import { getHere } from '../../services/exploreActions';
import { directionsTo, showOnMap, showPlaceOnMap, openLiveMap } from '../../services/placeActions';
import { LetsGoButton } from '../../components/LetsGoButton';
import { PinButton, Sheet } from '../../components/PinButton';
import { placesNear } from '../../services/places';
import { gemsNear, reportGem } from '../../services/gems';
import { REPORT_REASONS } from '../../core/gems';
import { familyDiscoveries } from '../../services/sync';
import { mapState } from '../../state/mapState';
import { store, useApp } from '../../state/store';
import { cardShadow, fmtDate, fmtKm, useTheme } from '../../theme';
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
  const [browse, setBrowse] = useState(false); // the kinds, themed days and full list, when asked for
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

  const loadNearby = useCallback(async (ask = false) => {
    if (Date.now() - loadedAt.current < 60_000 && near?.length) return;
    setLoadingNear(true);
    try {
      const here = await getHere({ ask }).catch(() => null);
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

  const ofKind = (near ?? [])
    // "Everything" is places to explore; op shops, cafés, markets and farm gates have their own filters
    .filter((p) => (kind === 'all' ? !THEMED_KINDS.includes(p.kind) : kind === 'hills' ? hilly(p) : p.kind === kind || (p.also ?? []).includes(kind)))
    .filter((p) => p.name);
  // the recommendation gate: by default only verified or type-confirmed places (a themed filter
  // shows its businesses, labelled); unverified map places only when asked for, and labelled
  const recommended = recommendOnly(ofKind, { themedAllowed: THEMED_KINDS.includes(kind as PlaceKind) });
  // closed places stay in the list with why, after the ones you can go to today
  const shutHere = closedHere(ofKind), shutIds = new Set(shutHere.map((p) => p.id));
  const mapOnly = ofKind.filter((p) => !shutIds.has(p.id) && verdictFor(p) === 'unverified'), unverifiedCount = mapOnly.length;
  const nearShown = [...recommended.slice(0, 60 - Math.min(10, shutHere.length)), ...shutHere.slice(0, 10), ...(showUnverified ? mapOnly : [])].slice(0, 60);
  // one photo never leads two cards in the list: later cards fall back to another photo or the illustration
  const avoid = useMemo(() => photoClashes(nearShown, leadPhotoKey), [nearShown.map((p) => p.id).join(',')]);
  const data: any[] = tab === 'nearby' ? (browse ? nearShown : []) : tab === 'community' ? posts : tab === 'wish' ? wish : tab === 'been' ? been : famItems;

  const addHere = async () => {
    const here = await getHere();
    router.push({ pathname: '/discovery/[id]', params: { id: 'new', ...(here ? { lat: String(here[1]), lon: String(here[0]) } : {}) } });
  };

  const [more, setMore] = useState(false);
  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: 'nearby', label: 'Nearby' },
    ...(SHOW.community ? [{ key: 'community' as const, label: 'Inspiration' }] : []),
    { key: 'wish', label: 'Want to go', count: wish.length || undefined },
    { key: 'been', label: 'Been there', count: been.length || undefined },
  ];
  if (family.length) tabs.push({ key: 'family', label: 'Family' });

  const list = (k: Tab) => { setMore(false); setTab(k); listRef.current?.scrollToOffset({ offset: 0, animated: false }); };
  const listRef = useRef<FlatList>(null), { land, sky } = usePage().look, insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1, backgroundColor: tab === 'nearby' && !browse ? land : t.bg }}>
      <FlatList
        ref={listRef}
        data={data as any[]}
        keyExtractor={(d) => d.key ?? d.id}
        contentContainerStyle={{ paddingBottom: clear + (tab === 'nearby' && !browse ? 0 : 44), gap: 14 }}
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
            {tab === 'nearby' && !browse ? <DiscoverFront origin={origin?.p ?? null} more={() => setMore(true)} onAll={() => { if (!origin) loadNearby(true); setBrowse(true); listRef.current?.scrollToOffset({ offset: 0, animated: false }); }} /> : null}
            {tab === 'nearby' && !browse ? null : <ScreenHeader plain title={tab === 'nearby' ? 'Everything near you' : tabs.find((x) => x.key === tab)?.label ?? 'Discover'}
              subtitle={{ nearby: '', community: 'Made-up posts, to try it out', wish: 'Everywhere on your list', been: 'The places you found and kept', family: 'Shared by your family' }[tab]}
              right={<SquareButton icon="close" testID={tab === 'nearby' ? 'discover-front' : undefined} label="Back to Discover" onPress={() => { setTab('nearby'); setBrowse(false); router.setParams({ tab: undefined }); listRef.current?.scrollToOffset({ offset: 0, animated: false }); }} />} />}
            {tab === 'community' ? <CommunityHeader f={feedF} setF={setFeedF} /> : null}
            {tab === 'wish' && wish.length ? (
              <View style={{ marginHorizontal: 20 }}><BigRow icon="bookmark-outline" title="See them in My Pins" sub="On your Want to go board, with your other boards" onPress={() => router.dismissTo('/boards')} /></View>
            ) : null}
            {tab === 'nearby' && browse ? (
              <View style={{ gap: 10 }}>
                <ThemedDays />
                <FilterChips<'all' | 'hills' | PlaceKind> value={kind} onChange={setKind} options={[
                  { key: 'all', label: 'Everything', icon: 'apps' },
                  { key: 'hills', label: 'Hills & mountains', icon: 'triangle' },
                  ...(Object.keys(PLACE_KINDS) as PlaceKind[]).map((k) => ({ key: k, label: KIND_PLURAL[k] ?? PLACE_KINDS[k].label + (k === 'picnic' || k === 'camp' ? '' : 's'), icon: PLACE_KINDS[k].icon as any, color: PLACE_KINDS[k].color })),
                ]} />
                <T variant="small" style={{ marginHorizontal: 20 }}>
                  {origin ? `Within ${NEAR_KM} km of ${origin.exact ? 'you' : 'the map'}` : 'Near you'}. {showUnverified ? 'Checked places first, then ones that are only on the map: look into those before you go.' : 'Only places that are checked, or confirmed by two separate records.'}
                </T>
                {unverifiedCount ? (
                  <Pressable onPress={() => setShowUnverified((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: showUnverified }}
                    accessibilityLabel={showUnverified ? 'Hide unverified map places' : `Also show ${unverifiedCount} unverified map places`}
                    style={{ marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                    <Ionicons name={showUnverified ? 'eye-off-outline' : 'eye-outline'} size={16} color={t.primary} />
                    <T variant="small" style={{ fontWeight: '800', color: t.primary }}>{showUnverified ? 'Hide unverified map places' : `Also show ${unverifiedCount} unverified map place${unverifiedCount === 1 ? '' : 's'}`}</T>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          tab === 'nearby' && !browse ? <View /> : tab === 'community' ? (
            <EmptyState icon="compass-outline" title="No sample posts here" text="Try another area or kind of place." />
          ) : tab === 'nearby' ? (
            loadingNear || (origin && near == null) ? (
              <Row style={{ padding: 24, justifyContent: 'center' }}><ActivityIndicator color={t.primary} /><T variant="small" style={{ flex: 1 }}>Finding places near you… The first time in an area this can take up to a minute.</T></Row>
            ) : !origin ? (
              <EmptyState icon="compass-outline" title="Where are you exploring?" text="Allow location, or open an area on the Explore map, and places worth a stop will appear here." action={<Button title="Open the map" icon="map" kind="secondary" onPress={() => openLiveMap()} />} />
            ) : (
              <EmptyState icon="leaf-outline" title={unverifiedCount ? 'No verified places of this kind nearby yet' : 'Nothing found here yet'}
                text={unverifiedCount ? `Rather than suggest somewhere unchecked, nothing is listed. There ${unverifiedCount === 1 ? 'is 1 map-only place' : `are ${unverifiedCount} map-only places`} you can look at yourself (not verified), or try another kind of place.` : 'Our catalogue has no named places of this kind nearby. Try another kind, or look somewhere else on the map.'}
                action={unverifiedCount ? <Button title="Show unverified map places" icon="eye-outline" kind="secondary" onPress={() => setShowUnverified(true)} /> : undefined} />
            )
          ) : tab === 'wish' ? (
            <FirstOne style={{ marginHorizontal: 16, marginBottom: 90 }} title="Where to one day?" text="Press Keep it for later on a place, or press and hold the map. It waits for you here." action="Find somewhere" onPress={() => setTab('nearby')} also={{ title: 'Save a place', onPress: addHere }} />
          ) : tab === 'been' ? (
            <FirstOne style={{ marginHorizontal: 16, marginBottom: 90 }} title="Been somewhere good?" text="Keep the beaches, lookouts and hidden corners you find, with your photos and a few words. Press and hold the map to save a spot." action="Save a place" onPress={addHere} />
          ) : (
            <EmptyState icon="people-outline" title="Nothing shared yet" text="Places your family share will show up here." />
          )
        }
        renderItem={({ item }) => ('adventure' in item ? <AdventureCard a={item.adventure} saved={item.saved} /> : 'sample' in item ? <PostCard post={item} /> : 'kind' in item && 'source' in item
          ? <PlaceCard p={item as Near} exact={!!origin?.exact} avoid={avoid.get(item.id)} />
          : <DiscoveryCard d={item as Discovery} />)}
      />
      {(tab === 'been' && been.length) || (tab === 'wish' && wish.length) ? (
        <View style={{ position: 'absolute', bottom: clear - 2, right: 16 }}>
          <Button title="Save a place" icon="add" kind="cta" onPress={addHere} style={cardShadow(t)} />
        </View>
      ) : null /* with none yet it is in the picture's own words, not over them */}
      <Sheet visible={more} onClose={() => setMore(false)} title="More">
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20 }}>
          <BigRow icon="add-circle-outline" title="Save a place" sub="Where you are now, with your own photo and words" onPress={() => { setMore(false); addHere(); }} />
          <BigRow icon="flag-outline" title="Want to go" sub={wish.length ? `${wish.length} on your list` : 'Nothing on your list yet'} onPress={() => list('wish')} />
          <BigRow icon="diamond-outline" title="Been there" sub={been.length ? `${been.length} kept` : 'The places you find and keep'} onPress={() => list('been')} />
          {family.length ? <BigRow icon="people-outline" title="Family" sub="Places they’ve shared with you" onPress={() => list('family')} /> : null}
          <BigRow testID="discover-wanderer" icon="compass-outline" title="Wanderer" sub="Plan whole days, see more of your map" onPress={() => { setMore(false); router.push('/wanderer'); }} />
          {SHOW.community ? <BigRow icon="images-outline" title="Inspiration" sub="Made-up posts, to try it out" onPress={() => list('community')} /> : null}
          {SHOW.community ? <BigRow icon="sparkles-outline" title="Hidden gems" sub="Suggest one, or check what others found (test)" onPress={() => { setMore(false); router.push('/gems'); }} /> : null}
        </ScrollView>
      </Sheet>
      {tab === 'nearby' && !browse ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top, backgroundColor: sky[0] }} /> : <StatusShield plain />}
    </View>
  );
}

function EmptyState({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: React.ReactNode }) {
  return <EmptyCard icon={icon} title={title} text={text} action={action} style={{ marginHorizontal: 16 }} />;
}

function PlaceCard({ p, exact, avoid }: { p: Near; exact: boolean; avoid?: string }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const notes = placeNotes(p).slice(0, 2);
  const w = width - 32, gem = p.source === 'community', gemPhoto = (p as any).gem?.photos?.[0] as string | undefined;
  const hero = heroOf(p, usePlaceGallery(p), avoid);
  const photo = gemPhoto ? { source: { uri: gemPhoto }, credit: 'Photo shared with the Hidden Gem (test)' } : hero ? { source: hero.asset ?? { uri: hero.uri }, credit: hero.credit } : null;
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 22, gap: 12 }}>
      <Pressable onPress={() => showPlaceOnMap(p)} accessibilityRole="button" accessibilityLabel={`${placeLabel(p)}, ${kindsLabel(p)}, ${fmtKm(p.distance)} away, show on map`} style={({ pressed }) => pressed && { opacity: 0.88 }}>
        <Print pin={asWall(p)} photo={photo} name={placeLabel(p)} width={w} ratio={0.7} words={`${kindsLabel(p)}, ${fmtKm(p.distance)} ${exact ? 'away' : 'from the middle of the map'}`} />
      </Pressable>
      {gem ? <Row gap={6}><Ionicons name="diamond" size={16} color={t.primary} /><T style={{ fontWeight: '800' }}>Hidden gem, checked by a person</T><StatusTag kind="test" /></Row> : null}
      <TierLine p={p} dated />
      {p.info.description ? <T>{p.info.description}</T> : null}
      {p.related?.length ? <T variant="small">{`Also here: ${p.related.map((r) => r.name).join(', ')}`}</T> : null}
      <ClosedNote place={p} brief />
      <VisitNote p={p} />
      {notes.length ? <T variant="small">{notes.join('. ')}</T> : null}
      <Row gap={10} style={{ marginTop: 4 }}>
        {isShut(p) ? null : <Button title="Take me there" icon="navigate" kind="cta" style={{ flex: 1 }} onPress={() => directionsTo(p)} />}
        <PinButton source={{ kind: 'place', place: p }} size="md" title={isShut(p) ? 'Save it for when it opens' : undefined} style={isShut(p) ? { flex: 1 } : undefined} />
      </Row>
      {gem ? (
        <Button title="Report this place" icon="flag-outline" kind="ghost" size="sm" onPress={() => Alert.alert('What’s wrong?', 'It will be hidden straight away and checked again.',
          [...REPORT_REASONS.map((r) => ({ text: r.label, onPress: () => reportGem(p.id.replace(/^gem:/, ''), r.key) })), { text: 'Cancel', style: 'cancel' as const }])} />
      ) : (
        <Row gap={4} style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <LetsGoButton place={p} kind="ghost" size="sm" />
          <Button title={SHOW.community ? 'Photos, or add yours' : 'Photos'} icon="camera-outline" kind="ghost" size="sm" onPress={() => router.push({ pathname: '/place-photos', params: { p: placeParam(p) } })} />
          <ReportPlaceButton place={p} compact />
        </Row>
      )}
    </View>
  );
}

function DiscoveryCard({ d }: { d: Discovery }) {
  const t = useTheme();
  const c = categoryOf(d.category);
  const art = categoryArt(d.category);
  const photo = d.photos.find((p) => p.local)?.local;
  const when = d.wish ? (d.mine ? `On your list since ${fmtDate(d.created_at)}` : 'Wants to go') : fmtDate(d.visited_at);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 16 }}>
      <Pressable onPress={() => router.push({ pathname: '/discovery/[id]', params: { id: d.id, ...(d.mine ? {} : { family: '1' }) } })} accessibilityRole="button" accessibilityLabel={[d.title, c.label, d.ownerName, when, d.note].filter(Boolean).join(', ')}
        style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 }, pressed && { opacity: 0.7 }]}>
        <View style={{ width: 112, height: 112, borderRadius: 18, overflow: 'hidden' }}>
          {photo ? <Image source={{ uri: photo }} style={{ width: 112, height: 112 }} contentFit="cover" /> : (
            <>
              <SceneArt motif={art.motif} palette={art.palette} width={112} height={112} />
              {d.mine ? <View style={{ position: 'absolute', left: 0, top: 0 }}><SavedPlacePhoto discoveryId={d.id} lonlat={[d.lon, d.lat]} width={112} height={112} /></View> : null}
            </>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <T variant="displaySm">{d.title}</T>
          <T variant="small">{[c.label, d.ownerName].filter(Boolean).join(', ')}</T>
          {d.note ? <T variant="small" color={t.text} numberOfLines={2}>{d.note}</T> : null}
          <T variant="small">{when}</T>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Show ${d.title} on the map`}
        onPress={() => showOnMap({ title: d.title, spots: [{ id: d.id, name: d.title, lonlat: [d.lon, d.lat] }] })}
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="map-outline" size={24} color={t.primary} />
      </Pressable>
    </View>
  );
}
