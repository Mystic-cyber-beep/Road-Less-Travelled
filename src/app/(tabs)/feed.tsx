import { openPinPicker } from '../../components/PinButton';
import * as Location from 'expo-location';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { SHOW } from '../../config/release';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, View, useWindowDimensions } from 'react-native';
import { ScreenHeader, StatusShield } from '../../components/brand';
import { EmptyCard } from '../../components/EmptyCard';
import { ExploreGrid, OnePlace } from '../../components/ExploreGrid';
import { CardDo, StarMark, Subject, placeIcon } from '../../components/FeedCard';
import { SocialForPost } from '../../components/SocialConsent';
import { FeatureConsent } from '../../components/FeatureConsent';
import { Face, FeedView, PostSheet, ShowSheet } from '../../components/FeedParts';
import { FeedPhoto, photosOf } from '../../components/FeedPhoto';
import { FeedPlaceEmpty } from '../../components/FeedPlaceEmpty';
import { Measured, PostMap, PostPhoto, openTips, postPlace, takeMeThere } from '../../components/FeedPost';
import { BarIcon, Saved, Stamp, SavedNote, ScrollFeed, TopBar } from '../../components/ScrollFeed';
import { useReduceMotion } from '../../components/TripMap';
import { Sheet } from '../../components/PinButton';
import { Avatar, Button, Card, Row, T } from '../../components/ui';
import * as C from '../../core/communityPosts';
import { MixItem, mixFeed, todaysPost } from '../../core/feedMix';
import { whereOf, madeUp, whoWrote } from '../../core/feedWords';
import { isSecret, keptLine, wordsOf } from '../../core/postWords';
import { fewWords } from '../../core/freshFeed';
import { LonLat, haversine } from '../../core/geo';
import { PinSource } from '../../core/pins';
import { PLACE_KINDS, Place, whyGo } from '../../core/places';
import { commentQueue, moderateComment } from '../../core/postComments';
import { commentsFor } from '../../core/postActions';
import { buildRegionIndex, postsIn, regionLine, scopeCrumbs } from '../../core/postRegions';
import { asPlace, regionLabel, searchCatalogue } from '../../services/catalogue';
import { act, addRegionalTestPosts, resetTestCommunity, useCommunity } from '../../services/communityTest';
import { getHere, lastKnownPlace } from '../../services/exploreActions';
import { FeedPlace, feedPlaces, nice, quickPin, shutWords, useBeen, useLikedPlaces, useMemoryToday } from '../../services/feedMix';
import { borrowed, explorerPosts } from '../../services/peoplePosts';
import { actOnPost } from '../../services/postGone';
import { Lead, useToday } from '../../services/leads';
import { feedLook, needsPlaces } from '../../config/feedLook';
import { POST } from '../../components/look/RoadPost';
import { OpenPost, RoadFeed, Waiting } from '../../components/look/RoadFeed';
import { driveTo } from '../../services/curation';
import { feedRoad } from '../../services/feedRoads';
import { setFeedScope, useFeedScope } from '../../services/feedScope';
import { catalogueGallery, leadPhoto, placeParam } from '../../services/placeGallery';
import { boardsWith, usePins } from '../../services/pins';
import { setFeatureConsent, useSpotlightState } from '../../services/spotlight';
import { consentFor, featuredPosts } from '../../core/spotlight';
import { directionsTo } from '../../services/placeActions';
import { toast, useApp } from '../../state/store';
import { useTheme } from '../../theme';
import { useTabClearance } from '../../components/tabBar';
import { perAccount } from '../../components/perAccount';

const pinOf = (p: C.FeedPost): PinSource => ({ kind: 'post', postId: p.id, place: p.place as any, photo: p.photo ?? null, credit: p.photoCredit ?? p.authorName });
/** Only what the round pictures choose: one person's posts, or one area. */
type Pick = { kind: 'person' | 'area'; id: string; name: string } | null;

/**
 * The Feed: keep scrolling through real places, people's posts and real spots of their own in turn (core/feedMix.ts).
 * Test builds only. It runs on the phone with two throwaway made-up accounts and a test moderator
 * (services/communityTest.ts); nothing is published, nothing is counted, and nobody's likes are invented.
 */
export default perAccount(FeedTab);
function FeedTab() { return SHOW.community ? <Feed /> : <Redirect href="/" />; }

function Feed() {
  const t = useTheme();
  const clear = useTabClearance();
  const { width } = useWindowDimensions();
  const still = useReduceMotion();
  const me = useApp((x) => x.me);
  const { s, actor, ready } = useCommunity();
  const pins = usePins();
  const [view, setView] = useState<FeedView>('feed');
  const [choosing, setChoosing] = useState(false);
  const [about, setAbout] = useState<C.FeedPost | null>(null);
  const [exploring, setExploring] = useState(false);
  const [one, setOne] = useState<Subject | null>(null);
  const [nobody, setNobody] = useState<Subject | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [pick, setPick] = useState<Pick>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const scope = useFeedScope();
  const [here, setHere] = useState<{ at: LonLat | null; allowed: boolean | null }>({ at: null, allowed: null });
  const [likedPlaces, likePlace] = useLikedPlaces();
  const memory = useMemoryToday();
  const spot = useSpotlightState(), starred = useMemo(() => featuredPosts(spot, s), [spot, s]);
  const who: C.AccountId = actor === 'moderator' ? 'explorer-a' : actor;
  const mod = actor === 'moderator';

  // where this phone last was, only if location is already allowed: the Feed never asks. The order waits a moment for it,
  // then stays put until you pull to refresh
  const [base, setBase] = useState<{ at: LonLat | null; turn: number } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const locate = useCallback((ms: number) => Promise.race([lastKnownPlace().catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), ms))]), []);
  useEffect(() => { let live = true; locate(700).then((at) => { if (live) setBase({ at, turn: 0 }); }); return () => { live = false; }; }, [locate]);
  const refresh = useCallback(() => { setRefreshing(true); locate(1500).then((at) => { setBase((b) => ({ at: at ?? b?.at ?? null, turn: (b?.turn ?? 0) + 1 })); setRefreshing(false); }); }, [locate]);
  const day = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 86_400_000);
  // today's post stays the same all day, however often you refresh
  // the other pages (search, one person or area, the older look) have places of their own to find: only once one of them is asked for
  const [bare, setBare] = useState(false), extra = useRef(false);
  if (needsPlaces({ look: feedLook(), exploring, view, focused: !!focusId, picked: !!pick, scope: scope.kind, bare })) extra.current = true;
  const others = extra.current ? base : null;
  const daily = useMemo(() => (others ? feedPlaces(others.at, day * 31) : []), [others?.at, !others, day]);
  const been = useBeen();
  const places = useMemo(() => (others ? feedPlaces(others.at, day * 31 + others.turn) : []), [others, day]);

  // the feed and its region index are worked out once per change of the posts, never per render
  const feed = useMemo(() => C.feedFor(s, who), [s, who]);
  const idx = useMemo(() => buildRegionIndex(feed), [feed]);
  const scoped = useMemo(() => postsIn(feed, idx, scope, here.at), [feed, idx, scope, here.at]);
  const mine = useMemo(() => C.myPosts(s, who), [s, who]);
  // a pin opened from My Pins shows just that post first, with a way back to everything
  const { post: only } = useLocalSearchParams<{ post?: string }>();
  useEffect(() => { if (only) { setFocusId(only); setView('feed'); } }, [only]);

  // everything the Feed can show, in one shape
  const subjects = useMemo(() => {
    const m = new Map<string, Subject>();
    const at = base?.at ?? null;
    for (const p of feed) {
      const pin = pinOf(p);
      m.set(p.id, { key: p.id, placeId: p.place.id, name: p.place.name, where: whereOf(p.place.name, p.region), kind: C.postKindInfo(p.place.kind).label, icon: 'location', words: '', photos: photosOf(p), m: at ? haversine(at, p.place.lonlat) : null, from: at, road: feedRoad(p), post: p, pin, liked: p.appreciated, pinned: p.saved || boardsWith(pin, pins).length > 0, starred: starred.has(p.id), been: p.mine || isSecret(p.place) ? null : been(p.place), shut: shutWords(p.place), go: () => takeMeThere(p) });
    }
    for (const p of [...daily, ...places]) if (!m.has(p.id)) m.set(p.id, { ...subjectOf(p, likedPlaces, pins), from: at, been: been(p.place) });
    return m;
  }, [feed, places, daily, base, pins, likedPlaces, starred, been]);
  const get = useCallback((k: string) => subjects.get(k), [subjects]);

  const inPick = useCallback((x: Subject) => !pick || (pick.kind === 'person' ? x.post?.authorPublicId === pick.id : (x.post ? x.post.region?.destination ?? '' : x.where) === pick.id), [pick]);
  const { order, today } = useMemo((): { order: MixItem[]; today: number } => {
    const chosen = focusId ? scoped.filter((p) => p.id === focusId) : scoped.filter((p) => inPick(subjects.get(p.id)!));
    // drives take turns on the map; words are posts with no photo
    let n = 0;
    const posts = chosen.map((p) => ({ id: p.id, placeId: p.place.id, shape: !p.photo ? 'words' as const : feedRoad(p) && n++ % 3 === 1 ? 'drive' as const : 'photo' as const }));
    const open = !focusId && pick?.kind !== 'person' && (scope.kind === 'all' || scope.kind === 'nearby' || pick);
    const xs = !open ? [] : places.filter((p) => inPick(subjects.get(p.id)!) && (scope.kind !== 'nearby' || (p.m != null && p.m < scope.km * 1000)));
    const card = (p: FeedPlace) => ({ id: p.id, photos: p.photos.length, near: p.near, good: p.good }), plain = view === 'feed' && !pick && !focusId && scope.kind === 'all';
    const recent = new Set(s.posts.filter((p) => Date.now() - p.createdAt < 2 * 86_400_000).map((p) => p.id));
    const first = plain ? todaysPost({ posts: posts.map((p) => ({ ...p, fresh: recent.has(p.id) && !subjects.get(p.id)!.post!.mine })), places: daily.map(card) }) : [];
    const used = new Set(first.map((x) => ('post' in x ? x.post : (x as { place: string }).place)));
    const rest = mixFeed({ posts: posts.filter((p) => !used.has(p.id)), places: xs.filter((p) => !used.has(p.id) && !first.some((x) => 'post' in x && subjects.get(x.post)!.placeId === p.id)).map(card), memory: !!memory && plain });
    return { order: first.length ? [...first, { key: 'done', shape: 'done' }, { key: 'stamps', shape: 'stamps' }, ...rest] : rest, today: first.length };
  // likes and pins must not move anything while you're looking at it
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed.length, daily, scoped.map((p) => p.id).join(), places, view, focusId, pick, scope, !!memory]);

  // Nearby: only with location permission (asked only when the person taps Allow)
  useEffect(() => {
    if (scope.kind !== 'nearby') return;
    let live = true;
    Location.getForegroundPermissionsAsync()
      .then(async (p) => {
        if (!live) return;
        if (!p.granted) { setHere({ at: null, allowed: false }); return; }
        const at = await getHere({ ask: false });
        if (live) setHere({ at, allowed: true });
      })
      .catch(() => live && setHere({ at: null, allowed: false }));
    return () => { live = false; };
  }, [scope.kind]);
  const allowNearby = () => getHere().then((at) => { setHere({ at, allowed: !!at }); if (at) setBase((b) => ({ at, turn: b?.turn ?? 0 })); }).catch(() => {});
  const waiting = C.reviewQueue(s, 'moderator').filter((p) => p.status === 'pending').length + commentQueue(s, 'moderator').length;
  const crumbs = scopeCrumbs(scope, idx.nodes);

  const busy = useRef(false), look = useRef({ feed, one }); look.current = { feed, one };
  const on = useMemo((): CardDo => ({
    like: (x, yes) => { if (!x.post) likePlace(x.key, yes); else if (x.post.appreciated !== yes) act((c) => C.toggleAppreciate(c, who, x.post!.id)).catch((e) => Alert.alert('Not done', e.message)); },
    save: (x) => { if (busy.current) return; busy.current = true; quickPin(x.pin).then((board) => setSaved({ n: Date.now(), s: x, board })).catch(() => toast('That didn’t save. Try again.')).finally(() => { busy.current = false; }); },
    choose: (x) => { setSaved(null); setOne(null); openPinPicker(x.pin); },
    tips: (x) => {
      const { feed, one } = look.current, p = commentsFor(x, feed); setOne(null);
      if (p) openTips(p); else setTimeout(() => setNobody(x), one ? 350 : 0); // one sheet at a time
    },
    more: (x) => { const p = x.post, open = look.current.one; if (p) { setOne(null); setTimeout(() => setAbout(p), open ? 350 : 0); } else { setOne(null); router.push({ pathname: '/place-photos', params: { p: placeParam((x.pin as { place: Place }).place) } }); } },
    open: setOne,
  }), [who, likePlace]);

  const sheet = (
    <ShowSheet visible={choosing} onClose={() => setChoosing(false)} view={view} setView={(v) => { setPick(null); setView(v); }} scope={scope} setScope={(x) => { setPick(null); setFeedScope(x); }} crumbs={crumbs} count={scoped.length} nodes={idx.nodes} countries={idx.countries}
      onSearch={() => { setChoosing(false); setExploring(true); }} onPins={() => { setChoosing(false); router.dismissTo('/boards'); }} actor={actor} waiting={waiting} names={{ 'explorer-a': s.profiles['explorer-a']?.name ?? C.TEST_ACCOUNTS['explorer-a'].label, 'explorer-b': s.profiles['explorer-b']?.name ?? C.TEST_ACCOUNTS['explorer-b'].label }}
      onAgain={() => addRegionalTestPosts().then(() => toast('The test posts are back'))}
      onReset={() => Alert.alert('Reset the test feed?', 'Deletes every test post, save, report and block on this phone. Your journeys and places are not touched.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Reset', style: 'destructive', onPress: () => resetTestCommunity().then(() => toast('Test feed reset')) }])} />
  );
  const menu = <PostSheet post={about} who={who} onClose={() => setAbout(null)} />;
  const note = saved ? <SavedNote key={saved.n} saved={saved} still={still} onChange={() => { setOne(null); openPinPicker(saved.s.pin, saved.board.id); setSaved(null); }} onDone={() => setSaved(null)} /> : null;

  // the stamps: people with posts, then the areas close by (or the ones with most to see)
  const stamps = useMemo((): Stamp[] => {
    const people = new Map<string, C.FeedPost[]>(); for (const p of feed) if (!p.mine || madeUp(p)) people.set(p.authorPublicId, [...(people.get(p.authorPublicId) ?? []), p]);
    const pretty = (p: FeedPlace) => p.place.kind === 'beach' || p.place.kind === 'waterfall' || p.place.kind === 'lookout';
    const areas = new Map<string, { n: number; m: number; first: FeedPlace }>();
    for (const p of places) if (p.area) { const a = areas.get(p.area); if (a) { a.n++; a.m = Math.min(a.m, p.m ?? 9e9); if (!pretty(a.first) && pretty(p)) a.first = p; } else areas.set(p.area, { n: 1, m: p.m ?? 9e9, first: p }); }
    const near = [...areas].filter(([, a]) => a.n > 1).sort(([, a], [, b]) => a.m - b.m || b.n - a.n).slice(0, 9);
    const toggle = (p: NonNullable<Pick>) => () => { setView('feed'); setFocusId(null); setPick((o) => (o?.id === p.id ? null : p)); };
    return [
      ...[...people].map(([id, ps]) => ({ key: id, label: whoWrote(ps[0]).replace(' (', '\n(').replace('made-up', 'made\u2011up'), a11y: `Posts by ${whoWrote(ps[0])}`, on: pick?.id === id, face: <Face post={ps[0]} size={54} />, go: toggle({ kind: 'person', id, name: whoWrote(ps[0]) }) })),
      ...near.map(([name, a]) => ({ key: name, label: name, a11y: `Places in ${name}`, photo: a.first.photos[0], on: pick?.id === name, go: toggle({ kind: 'area', id: name, name }) })),
    ];
  }, [feed, places, pick]);

  const wall = useMemo(() => [...subjects.values()].filter((x) => x.photos.length), [subjects]);
  const find = useCallback((q: string) => {
    const l = q.toLowerCase(), hit = wall.filter((x) => `${x.name} ${x.where} ${x.kind}`.toLowerCase().includes(l)), ids = new Set(hit.map((x) => x.placeId));
    const more = searchCatalogue({ text: q, photo: true, tier: 'verified', ...(base?.at ? { near: base.at } : {}) }, 60).filter((e) => !ids.has(e.id)).map((e): Subject | null => {
      const place = asPlace(e), lead = leadPhoto(place); if (!lead || !place.name) return null;
      return subjectOf({ id: e.id, place, name: place.name, why: whyGo(place), area: nice(regionLabel(e)), photos: catalogueGallery(place).length ? catalogueGallery(place).slice(0, 6) : [lead], m: e.distance, near: false, good: false }, likedPlaces, pins, base?.at);
    });
    return [...hit, ...more.filter((x): x is Subject => !!x)];
  }, [wall, base, likedPlaces, pins]);

  // the road's own shape of the same things, for one area or one person
  const chosen = useMemo((): Lead[] => (feedLook() === 'print' ? [] : [...new Set(order.flatMap((x) => ('post' in x ? [x.post] : 'place' in x ? [x.place] : 'places' in x ? x.places : [])))].flatMap((k) => { const x = subjects.get(k); return x ? [asLead(x)] : []; })), [order, subjects]);
  const onlyWho = useCallback((x: Subject) => { const p = x.post; if (p) { setView('feed'); setFocusId(null); setPick({ kind: 'person', id: p.authorPublicId, name: whoWrote(p) }); } }, []);
  const feel = feedLook(), moved = useRef(false), real = useMemo(() => (feel === 'print' ? [] : explorerPosts(feed, get)), [feel, feed, get]), best = useToday({ on: feel !== 'print', here: base ? base.at : undefined, turn: base?.turn ?? 0, liked: likedPlaces, pins, real, moved });
  useEffect(() => { setBare(!!best && !best.length); }, [best]);
  const title = focusId ? 'Saved post' : pick ? pick.name : view === 'mine' ? 'My posts' : scope.kind === 'all' ? 'Feed' : scope.kind === 'nearby' ? 'Near you' : crumbs[crumbs.length - 1];
  // the person whose posts these were has been blocked, or has none left: back to everybody's
  const nobodyLeft = pick?.kind === 'person' && ready && !feed.some((p) => p.authorPublicId === pick.id);
  useEffect(() => { if (nobodyLeft) setPick(null); }, [nobodyLeft]);
  const narrow = !!focusId || !!pick || view !== 'feed' || scope.kind !== 'all';
  const all = () => { setFocusId(null); setPick(null); setView('feed'); setFeedScope({ kind: 'all' }); if (only) router.setParams({ post: undefined } as any); };
  const under = title === 'Near you' && scope.kind === 'nearby' ? `Within ${scope.km} km` : undefined;
  // posting, and one button for the rest: searching, areas, the way to My Pins, your own posts and the test tools are all in its sheet
  const bar = (top?: () => void) => (
    <TopBar title={title} sub={under} onTitle={top}>
      {narrow ? <BarIcon icon="close" label="Show everything" onPress={all} /> : null}
      <BarIcon icon="add" label="Post a photo" onPress={() => router.push('/post-new')} />
      <BarIcon icon="ellipsis-horizontal" label="Search and choose what to show" onPress={() => setChoosing(true)} />
    </TopBar>
  );

  if (mod) return <Review s={s} header={<View style={{ gap: 12 }}><ScreenHeader plain title="Review" seed={7} right={<Button title="Test tools" size="sm" kind="secondary" onPress={() => setChoosing(true)} />} />
    <Button title="Pick the Photo of the week" icon="star-outline" kind="secondary" style={{ marginHorizontal: 16 }} onPress={() => router.push('/spotlight-admin')} />
    <Button title="For our social pages" icon="share-social-outline" kind="secondary" style={{ marginHorizontal: 16 }} onPress={() => router.push('/social-admin')} /></View>} sheet={sheet} width={width} clear={clear} />;
  // kept up to date while it is open: a like or a save shows at once
  // a post that has gone (reported, blocked, taken down) closes; a place found by searching isn't in the feed's own list
  const opened = one && !(one.post && !subjects.has(one.key)) ? subjects.get(one.key) ?? { ...one, liked: likedPlaces.has(one.key), pinned: boardsWith(one.pin, pins).length > 0 } : null;
  const popup = opened ? <OnePlace s={opened} all={wall} on={on} still={still} note={note} onClose={() => setOne(null)} /> : null;
  const waits = s.posts.filter((x) => x.account === actor && x.status === 'pending').sort((a, b) => b.createdAt - a.createdAt)[0];
  const top = waits && !narrow ? <View>{bar()}<Waiting post={waits} /></View> : bar();
  const quiet = nobody ? (
    <Sheet visible onClose={() => setNobody(null)} title={nobody.name}>
      <View style={{ paddingHorizontal: 20, gap: 14, paddingBottom: 8 }}>
        <T style={{ fontSize: 17, lineHeight: 24 }}>No comments yet. They go on someone’s post, and nobody has posted about this place.</T>
        <Button title="Post about it" icon="add" size="lg" onPress={() => { const q = nobody.name; setNobody(null); router.push({ pathname: '/post-new', params: { q } }); }} />
      </View>
    </Sheet>
  ) : null;
  // everything, or only some of it: the same posts, laid out the same
  const some = feel !== 'print' && view !== 'mine' && (narrow || !!best && !best.length), list = some ? chosen : best;
  if (feel !== 'print' && !exploring && view !== 'mine' && !(some && !list?.length)) {
    if (!list) return <View style={{ flex: 1, backgroundColor: t.bg }}>{bar()}</View>;
    const lead = one ? list.find((x) => x.key === one.key) : null;
    return <><RoadFeed key={some ? `${view}:${JSON.stringify(scope)}:${pick?.id ?? ''}:${focusId ?? ''}` : 'all'} all={list} on={on} still={still} bar={top} only={some} onWho={onlyWho} refreshing={refreshing} onRefresh={refresh} onMove={() => { moved.current = true; }} />{lead ? <OpenPost key={lead.key} s={lead} all={list} on={on} still={still} note={note} onClose={() => setOne(null)} onOpen={setOne} /> : note}{menu}{quiet}{sheet}</>;
  }
  if (exploring) return <>{menu}{quiet}<ExploreGrid all={wall} find={find} on={on} still={still} note={opened ? null : note} onClose={() => setExploring(false)} />{popup}</>;
  if (view !== 'mine' && order.length) {
    return (
      <>
        <ScrollFeed key={`${view}:${JSON.stringify(scope)}:${pick?.id ?? ''}:${focusId ?? ''}:${base?.turn ?? 0}`} items={order} get={get} memory={memory} on={on} stamps={stamps} today={today} known={!!base?.at} bar={bar} still={still} note={opened ? null : note}
          refreshing={refreshing} onRefresh={refresh} narrow={narrow} remember={!narrow} />
        {menu}
        {quiet}
        {popup}
        {sheet}
      </>
    );
  }
  // your own posts, or nothing to show: a plain page that says why
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {bar()}
      <FlatList data={view === 'mine' ? mine : []} keyExtractor={(p) => p.id} contentContainerStyle={{ paddingTop: 14, paddingBottom: clear, gap: 14 }}
        initialNumToRender={3} maxToRenderPerBatch={4} windowSize={7}
        ListEmptyComponent={!ready || !base ? <View /> : view === 'feed' && scope.kind === 'nearby' && here.allowed === false ? (
          <EmptyCard style={{ marginHorizontal: 16 }} icon="navigate-outline" title="Nearby needs your location"
            text="It is used only on this phone, to pick posts close to you. It is never posted or shared."
            action={<Row gap={8} style={{ flexWrap: 'wrap', justifyContent: 'center' }}><Button title="Allow location" icon="navigate" onPress={allowNearby} /><Button title="Choose a place" kind="secondary" onPress={() => setChoosing(true)} /></Row>} />
        ) : view === 'feed' && (scope.kind === 'place' || scope.kind === 'region') ? (
          <FeedPlaceEmpty scope={scope} title={crumbs[crumbs.length - 1]} onWorldwide={all} />
        ) : view === 'feed' && scope.kind === 'nearby' && feed.length ? (
          <EmptyCard style={{ marginHorizontal: 16 }} icon="map-outline" title={here.at ? `Nothing within ${scope.km} km yet` : 'Finding where you are…'} text="Try a wider distance, or somewhere you plan to visit."
            action={<Row gap={8} style={{ flexWrap: 'wrap', justifyContent: 'center' }}><Button title="Everywhere" icon="earth" onPress={all} /><Button title="Change place" kind="secondary" onPress={() => setChoosing(true)} /></Row>} />
        ) : (
          <EmptyCard style={{ marginHorizontal: 16 }} icon="images-outline"
            title={view === 'feed' ? 'No posts yet' : 'You haven’t posted yet'}
            text="Share a photo or a road from a real public place you went to."
            action={<Button title="Create a post" icon="add" onPress={() => router.push('/post-new')} />} />
        )}
        renderItem={({ item }) => <MineCard p={item} width={width} who={who} starred={starred.has(item.id)} happy={consentFor(spot, item as any)} />} />
      {sheet}
    </View>
  );
}

/** Whose a post is: made-up people are always said to be. */
function asLead(s: Subject): Lead {
  const p = s.post, note = p ? wordsOf(p) : undefined;
  return { ...s, why: p ? fewWords(note, 110) : s.words, note, lead: 0, big: true, spot: s.pin.kind === 'route' ? s.pin.place.lonlat : driveTo(s.pin.place as Place), ...(p ? { who: { kind: p.mine && !madeUp(p) ? 'you' : 'explorer', name: whoWrote(p), color: '#7CD3C4', emoji: null, when: p.month, seenBy: borrowed(p, s.photos[0]) } } : {}) } as Lead;
}

function subjectOf(p: FeedPlace, liked: Set<string>, pins: ReturnType<typeof usePins>, from?: LonLat | null): Subject {
  const pin: PinSource = { kind: 'place', place: p.place };
  return { key: p.id, placeId: p.id, name: p.name, where: p.area, kind: PLACE_KINDS[p.place.kind]?.label ?? '', icon: placeIcon(p.place.kind), words: p.why, said: p.said, photos: p.photos, m: p.m, from, road: null, post: null, pin, shut: shutWords(p.place), liked: liked.has(p.id), pinned: boardsWith(pin, pins).length > 0, go: () => directionsTo(p.place) };
}

/** The test moderator's page: posts and tips waiting for a decision. */
function Review({ s, header, sheet, width, clear }: { s: C.CommunityState; header: React.ReactElement; sheet: React.ReactElement; width: number; clear: number }) {
  const t = useTheme();
  const queue = C.reviewQueue(s, 'moderator'), tipQueue = commentQueue(s, 'moderator');
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList data={queue} keyExtractor={(p) => p.id} contentContainerStyle={{ paddingBottom: clear, gap: 14 }} ListHeaderComponent={header}
        ListEmptyComponent={<EmptyCard style={{ marginHorizontal: 16 }} icon="checkmark-done-outline" eyebrow="Review queue" title="No posts to review" text="New posts and reported posts appear here." />}
        renderItem={({ item }) => <ReviewCard p={item} width={width} />}
        ListFooterComponent={
          <View style={{ gap: 10, marginTop: 8 }}>
            <T variant="eyebrow" style={{ marginHorizontal: 16 }}>Reported tips</T>
            {tipQueue.length ? tipQueue.map((c) => (
              <Card key={c.id} style={{ marginHorizontal: 16, gap: 6 }}>
                <Row gap={8}>
                  <T style={{ fontWeight: '800', flex: 1 }}>{c.authorName} · on {c.placeName}</T>
                  <T variant="small" color="#B5563A" style={{ fontWeight: '800' }}>{c.reports} report{c.reports > 1 ? 's' : ''}{c.status === 'hidden' ? ' · hidden' : ''}</T>
                </Row>
                <T>{c.text}</T>
                <T variant="small">{c.reasons.map((r) => C.REPORT_REASONS[r]).join(' · ')}</T>
                <Row gap={8}>
                  <Button title="Keep tip" icon="checkmark" size="sm" kind="secondary" style={{ flex: 1 }} onPress={() => act((st) => moderateComment(st, 'moderator', c.id, 'kept')).then(() => toast('Kept: back for everyone'))} />
                  <Button title="Remove tip" icon="trash-outline" size="sm" style={{ flex: 1 }} onPress={() => act((st) => moderateComment(st, 'moderator', c.id, 'removed')).then(() => toast('Tip removed for everyone'))} />
                </Row>
              </Card>
            )) : <T variant="small" style={{ marginHorizontal: 16 }}>No reported tips.</T>}
          </View>
        } />
      <StatusShield />
      {sheet}
    </View>
  );
}

const STATUS: Record<C.StoredPost['status'], { label: string; color: string }> = {
  pending: { label: 'Waiting for review', color: '#C2702E' },
  approved: { label: 'Approved · in the feed', color: '#3E7D4F' },
  rejected: { label: 'Not approved', color: '#B5563A' },
  hidden: { label: 'Hidden after reports', color: '#7A6A4F' },
};

/** Your own post: laid out like every other, then whether it is up and what you have said yes to. */
function MineCard({ p, width, who, starred, happy }: { p: C.FeedPost; width: number; who: C.AccountId; starred: boolean; happy: boolean }) {
  const t = useTheme(), w = width - 32, g = photosOf(p)[0] ?? null;
  return (
    <View style={{ marginHorizontal: 16, paddingBottom: 30, gap: 12 }}>
      <View>
        <T variant="display" cap={1.4} style={POST.name}>{p.place.name}</T>
        <T cap={1.5} color={t.muted} style={{ fontSize: 16, lineHeight: 21 }}>{isSecret(p.place) ? keptLine(whereOf(p.place.name, p.region), p.place.name) : regionLine(p.region)}</T>
      </View>
      <View style={{ borderRadius: 14, overflow: 'hidden' }}><FeedPhoto photo={g} place={postPlace(p)} name={p.place.name} width={w} height={w} /></View>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: STATUS[p.status].color }}>
          <T variant="small" style={{ color: '#fff', fontWeight: '800' }}>{STATUS[p.status].label}</T>
        </View>
        <T variant="small" color={t.muted}>{p.month}{p.tips ? `, ${p.tips === 1 ? '1 comment' : `${p.tips} comments`}` : ''}</T>
      </Row>
      {wordsOf(p) ? <T>{wordsOf(p)}</T> : null}
      {p.photoCredit ? <T variant="small" color={t.muted}>{p.photoCredit}</T> : null}
      {p.route ? <PostMap post={p} width={w} height={120} /> : null}
      {starred ? <StarMark /> : null}
      {p.photo ? <FeatureConsent value={{ feature: happy, rights: happy }} onChange={(v) => setFeatureConsent(p.id, v.feature, v.rights).then(() => { if (starred && !v.feature) toast('Taken off Home'); }).catch((e) => Alert.alert('Not done', e.message))} /> : null}
      <SocialForPost key={p.id} post={p} />
      {p.decisionNote ? <T variant="small" color={t.muted}>Moderator: {p.decisionNote}</T> : null}
      <Button title="Withdraw" icon="trash-outline" kind="secondary" size="sm" onPress={() => Alert.alert('Withdraw this post?', 'It disappears from everyone’s feed straight away.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Withdraw', style: 'destructive', onPress: () => actOnPost((s) => C.withdraw(s, who, p.id)).then(() => toast('Post withdrawn')).catch((e) => Alert.alert('Not done', e.message)) },
      ])} />
    </View>
  );
}

function ReviewCard({ p, width }: { p: C.StoredPost & { reports: number }; width: number }) {
  const t = useTheme();
  const decide = (d: 'approved' | 'rejected', note?: string) => act((s) => C.moderate(s, 'moderator', p.id, d, note)).then(() => toast(d === 'approved' ? 'Approved: now in the feed' : 'Not approved'));
  return (
    <Card style={{ marginHorizontal: 16, gap: 8 }}>
      <Row gap={8}>
        <T style={{ fontWeight: '800', flex: 1 }}>{p.authorName} · {p.place.name}</T>
        <T variant="small" color={STATUS[p.status].color} style={{ fontWeight: '800' }}>{p.status === 'pending' ? 'New' : p.reports ? `${p.reports} report${p.reports > 1 ? 's' : ''}` : STATUS[p.status].label}</T>
      </Row>
      <T variant="small">{isSecret(p.place) ? keptLine(whereOf(p.place.name, p.region), p.place.name) : regionLine(p.region)}</T>
      {!p.place.verified ? <T variant="small" color={t.accent} style={{ fontWeight: '700' }}>Tagged from the map, not independently checked: make sure it’s a real public place.</T> : null}
      <T variant="small" color={t.muted}>Check: it’s this public place, anyone you can recognise is an adult the poster says has agreed, there are no children, homes, number plates or private land, and a route starts and ends at public places.</T>
      <Measured estimate={width - 64}>{(w) => <View style={{ gap: 8 }}><PostPhoto post={p} width={w} />{p.route ? <PostMap post={p} width={w} height={130} /> : null}</View>}</Measured>
      <T>{p.caption}</T>
      <Row gap={8}>
        <Button title={p.status === 'approved' ? 'Keep' : 'Approve'} icon="checkmark" size="sm" onPress={() => decide('approved')} style={{ flex: 1 }} />
        <Button title="Reject" icon="close" kind="secondary" size="sm" onPress={() => decide('rejected', 'Not suitable for the public feed')} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
}
