import { openPinPicker } from '../../components/PinButton';
import * as Location from 'expo-location';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { SHOW } from '../../config/release';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, View, useWindowDimensions } from 'react-native';
import { ScreenHeader, StatusShield } from '../../components/brand';
import { FeedBar, FeedView, PostSheet, ShowSheet } from '../../components/FeedParts';
import { FeedPlaceEmpty } from '../../components/FeedPlaceEmpty';
import { EmptyCard } from '../../components/EmptyCard';
import { Measured, PostMap, PostPhoto } from '../../components/FeedPost';
import { SwipeFeed } from '../../components/SwipeFeed';
import { useReduceMotion } from '../../components/TripMap';
import { Button, Card, Row, T } from '../../components/ui';
import * as C from '../../core/communityPosts';
import { LonLat } from '../../core/geo';
import { PinSource } from '../../core/pins';
import { commentQueue, moderateComment } from '../../core/postComments';
import { buildRegionIndex, postsIn, regionLine, scopeCrumbs } from '../../core/postRegions';
import { act, addRegionalTestPosts, resetTestCommunity, useCommunity } from '../../services/communityTest';
import { getHere } from '../../services/exploreActions';
import { setFeedScope, useFeedScope } from '../../services/feedScope';
import { boardsWith, usePins } from '../../services/pins';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';
import { useTabClearance } from '../../components/tabBar';

/** posts drawn per page: more load as you scroll (the list never renders the whole feed at once) */
const PAGE = 8;
const pinOf = (p: C.FeedPost): PinSource => ({ kind: 'post', postId: p.id, place: p.place as any, photo: p.photo ?? null, credit: p.photoCredit ?? p.authorName });

/**
 * The community feed: real public places other explorers went, one full-screen photo at a time (components/SwipeFeed.tsx).
 * Test builds only. It runs on the phone with two throwaway made-up accounts and a test moderator
 * (services/communityTest.ts); nothing is published.
 */
export default function FeedTab() { return SHOW.community ? <Feed /> : <Redirect href="/" />; }

function Feed() {
  const t = useTheme();
  const clear = useTabClearance();
  const { width } = useWindowDimensions();
  const still = useReduceMotion();
  const { s, actor, ready } = useCommunity();
  const pins = usePins();
  const [view, setView] = useState<FeedView>('feed');
  const [choosing, setChoosing] = useState(false);
  const [about, setAbout] = useState<C.FeedPost | null>(null);
  const [pages, setPages] = useState(1);
  const scope = useFeedScope();
  const [here, setHere] = useState<{ at: LonLat | null; allowed: boolean | null }>({ at: null, allowed: null });
  const who: C.AccountId = actor === 'moderator' ? 'explorer-a' : actor;
  const mod = actor === 'moderator';
  // the feed and its region index are worked out once per change of the posts, never per render
  const feed = useMemo(() => C.feedFor(s, who), [s, who]);
  const idx = useMemo(() => buildRegionIndex(feed), [feed]);
  const scoped = useMemo(() => postsIn(feed, idx, scope, here.at), [feed, idx, scope, here.at]);
  // pinned to a board in My Pins, or kept with the feed's own first Pin button
  const pinned = useMemo(() => new Set(feed.filter((p) => p.saved || boardsWith(pinOf(p), pins).length).map((p) => p.id)), [feed, pins]);
  const posts = useMemo(() => (view === 'feed' ? scoped : view === 'saved' ? feed.filter((p) => pinned.has(p.id)) : C.myPosts(s, who)), [view, scoped, feed, pinned, s, who]);
  // a pin opened from My Pins shows just that post first, with a way back to everything
  const { post: only } = useLocalSearchParams<{ post?: string }>();
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => { if (only) { setFocusId(only); setView('feed'); } }, [only]);
  const focused = focusId ? feed.find((p) => p.id === focusId) ?? null : null;
  const shown = useMemo(() => (focused ? [focused] : posts.slice(0, pages * PAGE)), [focused, posts, pages]);
  useEffect(() => setPages(1), [scope, view, who]);
  const more = useCallback(() => setPages((n) => (n * PAGE < posts.length ? n + 1 : n)), [posts.length]);
  // Nearby: only with location permission (asked only when the person taps Allow)
  useEffect(() => {
    if (scope.kind !== 'nearby') return;
    let live = true;
    Location.getForegroundPermissionsAsync()
      .then(async (p) => {
        if (!live) return;
        if (!p.granted) { setHere({ at: null, allowed: false }); return; }
        const at = await getHere();
        if (live) setHere({ at, allowed: true });
      })
      .catch(() => live && setHere({ at: null, allowed: false }));
    return () => { live = false; };
  }, [scope.kind]);
  const allowNearby = () => getHere().then((at) => setHere({ at, allowed: !!at })).catch(() => {});
  const waiting = C.reviewQueue(s, 'moderator').filter((p) => p.status === 'pending').length + commentQueue(s, 'moderator').length;
  const crumbs = scopeCrumbs(scope, idx.nodes);
  const on = useMemo(() => ({
    like: (p: C.FeedPost) => { if (!p.mine) act((x) => C.toggleAppreciate(x, who, p.id)).catch((e) => Alert.alert('Not done', e.message)); },
    pin: (p: C.FeedPost) => { if (p.saved) act((x) => C.toggleSave(x, who, p.id)).catch(() => {}); openPinPicker(pinOf(p)); },
    more: setAbout,
  }), [who]);

  const bar = (over: boolean) => (focused
    ? <Row><Button title="Show all posts" icon="close" kind="secondary" onPress={() => { setFocusId(null); router.setParams({ post: undefined } as any); }} /></Row>
    : <FeedBar over={over} view={view} scope={scope} place={crumbs[crumbs.length - 1]} onShow={() => setChoosing(true)} onPost={mod ? undefined : () => router.push('/post-new')} />);
  const sheet = (
    <ShowSheet visible={choosing} onClose={() => setChoosing(false)} view={view} setView={setView} scope={scope} setScope={setFeedScope} crumbs={crumbs} count={scoped.length} nodes={idx.nodes} countries={idx.countries}
      actor={actor} waiting={waiting} names={{ 'explorer-a': s.profiles['explorer-a']?.name ?? C.TEST_ACCOUNTS['explorer-a'].label, 'explorer-b': s.profiles['explorer-b']?.name ?? C.TEST_ACCOUNTS['explorer-b'].label }}
      onAgain={() => addRegionalTestPosts().then(() => toast('The test posts are back'))}
      onReset={() => Alert.alert('Reset the test feed?', 'Deletes every test post, save, report and block on this phone. Your journeys and places are not touched.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Reset', style: 'destructive', onPress: () => resetTestCommunity().then(() => toast('Test feed reset')) }])} />
  );
  const header = <ScreenHeader title={mod ? 'Review' : view === 'mine' ? 'My posts' : 'Feed'} seed={7}><View style={{ marginTop: 14 }}>{bar(false)}</View></ScreenHeader>;

  if (mod) return <Review s={s} header={header} sheet={sheet} width={width} clear={clear} />;
  if (view !== 'mine' && shown.length) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <SwipeFeed key={`${view}:${JSON.stringify(scope)}:${focusId ?? ''}`} posts={shown} pinned={pinned} on={on} bar={bar(true)} still={still} onMore={more} />
        <PostSheet post={about} who={who} onClose={() => setAbout(null)} />
        {sheet}
      </View>
    );
  }
  // your own posts, or nothing to show: a plain page that says why
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList data={view === 'mine' ? shown : []} keyExtractor={(p) => p.id} contentContainerStyle={{ paddingBottom: clear, gap: 14 }} ListHeaderComponent={header}
        initialNumToRender={3} maxToRenderPerBatch={4} windowSize={7} onEndReachedThreshold={0.6} onEndReached={more}
        ListEmptyComponent={!ready ? <View /> : view === 'feed' && scope.kind === 'nearby' && here.allowed === false ? (
          <EmptyCard style={{ marginHorizontal: 16 }} icon="navigate-outline" title="Nearby needs your location"
            text="It is used only on this phone, to pick posts close to you. It is never posted or shared."
            action={<Row gap={8} style={{ flexWrap: 'wrap', justifyContent: 'center' }}><Button title="Allow location" icon="navigate" onPress={allowNearby} /><Button title="Choose a place" kind="secondary" onPress={() => setChoosing(true)} /></Row>} />
        ) : view === 'feed' && (scope.kind === 'place' || scope.kind === 'region') ? (
          <FeedPlaceEmpty scope={scope} title={crumbs[crumbs.length - 1]} onWorldwide={() => setFeedScope({ kind: 'all' })} />
        ) : view === 'feed' && scope.kind === 'nearby' && feed.length ? (
          <EmptyCard style={{ marginHorizontal: 16 }} icon="map-outline" title={here.at ? `No posts within ${scope.km} km yet` : 'Finding where you are…'} text="Try a wider distance, or somewhere you plan to visit."
            action={<Row gap={8} style={{ flexWrap: 'wrap', justifyContent: 'center' }}><Button title="Everywhere" icon="earth" onPress={() => setFeedScope({ kind: 'all' })} /><Button title="Change place" kind="secondary" onPress={() => setChoosing(true)} /></Row>} />
        ) : (
          <EmptyCard style={{ marginHorizontal: 16 }} icon={view === 'saved' ? 'bookmark-outline' : 'images-outline'}
            title={view === 'feed' ? 'No posts yet' : view === 'saved' ? 'Nothing pinned yet' : 'You haven’t posted yet'}
            text={view === 'saved' ? 'Tap Pin on a post to keep it here.' : 'Share a photo or a road from a real public place you went to.'}
            action={view === 'saved' ? <Button title="Everywhere" icon="earth" onPress={() => { setView('feed'); setFeedScope({ kind: 'all' }); }} /> : <Button title="Create a post" icon="add" onPress={() => router.push('/post-new')} />} />
        )}
        renderItem={({ item }) => <MineCard p={item} width={width} who={who} />} />
      <StatusShield />
      {sheet}
    </View>
  );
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

function MineCard({ p, width, who }: { p: C.FeedPost; width: number; who: C.AccountId }) {
  const t = useTheme();
  return (
    <Card style={{ marginHorizontal: 16, gap: 8 }}>
      <Row gap={8}>
        <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: STATUS[p.status].color }}>
          <T variant="small" style={{ color: '#fff', fontWeight: '800' }}>{STATUS[p.status].label}</T>
        </View>
        <T variant="small" color={t.muted} style={{ flex: 1 }}>{p.month}</T>
      </Row>
      <T style={{ fontWeight: '800' }}>{p.place.name}</T>
      <T variant="small">{regionLine(p.region)}{p.tips ? ` · ${p.tips === 1 ? '1 tip' : `${p.tips} tips`}` : ''}</T>
      <Measured estimate={width - 64}>{(w) => <View style={{ gap: 8 }}><PostPhoto post={p} width={w} />{p.route ? <PostMap post={p} width={w} height={120} /> : null}</View>}</Measured>
      <T>{p.caption}</T>
      {p.decisionNote ? <T variant="small" color={t.muted}>Moderator: {p.decisionNote}</T> : null}
      <Button title="Withdraw" icon="trash-outline" kind="secondary" size="sm" onPress={() => Alert.alert('Withdraw this post?', 'It disappears from everyone’s feed straight away.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Withdraw', style: 'destructive', onPress: () => act((s) => C.withdraw(s, who, p.id)).then(() => toast('Post withdrawn')).catch((e) => Alert.alert('Not done', e.message)) },
      ])} />
    </Card>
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
      <T variant="small">{regionLine(p.region)}</T>
      {!p.place.verified ? <T variant="small" color={t.accent} style={{ fontWeight: '700' }}>Tagged from the map, not independently checked: make sure it’s a real public place.</T> : null}
      <T variant="small" color={t.muted}>Check: it’s this public place, the photo shows no people’s faces close up, homes, number plates or private land, and a route starts and ends at public places.</T>
      <Measured estimate={width - 64}>{(w) => <View style={{ gap: 8 }}><PostPhoto post={p} width={w} />{p.route ? <PostMap post={p} width={w} height={130} /> : null}</View>}</Measured>
      <T>{p.caption}</T>
      <Row gap={8}>
        <Button title={p.status === 'approved' ? 'Keep' : 'Approve'} icon="checkmark" size="sm" onPress={() => decide('approved')} style={{ flex: 1 }} />
        <Button title="Reject" icon="close" kind="secondary" size="sm" onPress={() => decide('rejected', 'Not suitable for the public feed')} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
}
