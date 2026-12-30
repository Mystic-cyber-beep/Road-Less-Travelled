import { openPinPicker } from '../../components/PinButton';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { SHOW } from '../../config/release';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { ScreenHeader, Segmented, StatusShield, StatusTag } from '../../components/brand';
import { FeedLocationPicker, FeedSearch } from '../../components/FeedLocation';
import { FeedPlaceEmpty } from '../../components/FeedPlaceEmpty';
import { EmptyCard } from '../../components/EmptyCard';
import { FeedPostCard, Measured, PostMap, PostPhoto } from '../../components/FeedPost';
import { Button, Card, Row, T } from '../../components/ui';
import * as C from '../../core/communityPosts';
import { LonLat } from '../../core/geo';
import { commentQueue, moderateComment } from '../../core/postComments';
import { buildRegionIndex, postsIn, regionLine, scopeCrumbs } from '../../core/postRegions';
import { act, addRegionalTestPosts, resetTestCommunity, setActor, useCommunity } from '../../services/communityTest';
import { getHere } from '../../services/exploreActions';
import { setFeedScope, useFeedScope } from '../../services/feedScope';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';
import { useTabClearance } from '../../components/tabBar';

type View_ = 'feed' | 'saved' | 'mine' | 'review';
/** posts drawn per page: more load as you scroll (the list never renders the whole feed at once) */
const PAGE = 8;

/**
 * The community news feed: other explorers' photos and trimmed routes of real public places.
 * In this test build it runs on the phone with two throwaway test accounts and a test moderator
 * (services/communityTest.ts); nothing is published.
 */
export default function FeedTab() { return SHOW.community ? <Feed /> : <Redirect href="/" />; }

function Feed() {
  const t = useTheme();
  const clear = useTabClearance();
  const { width } = useWindowDimensions();
  const { s, actor } = useCommunity();
  const [view, setView] = useState<View_>('feed');
  const [about, setAbout] = useState(false);
  const [picking, setPicking] = useState(false);
  const [pages, setPages] = useState(1);
  const scope = useFeedScope();
  const [here, setHere] = useState<{ at: LonLat | null; allowed: boolean | null }>({ at: null, allowed: null });
  const who: C.AccountId = actor === 'moderator' ? 'explorer-a' : actor;
  const mod = actor === 'moderator';
  const v: View_ = mod ? 'review' : view === 'review' ? 'feed' : view;
  // the feed and its region index are worked out once per change of the posts, never per render
  const feed = useMemo(() => C.feedFor(s, who), [s, who]);
  const idx = useMemo(() => buildRegionIndex(feed), [feed]);
  const scoped = useMemo(() => postsIn(feed, idx, scope, here.at), [feed, idx, scope, here.at]);
  const posts = useMemo(() => (v === 'feed' ? scoped : v === 'saved' ? feed.filter((p) => p.saved) : v === 'mine' ? C.myPosts(s, who) : []), [v, scoped, feed, s, who]);
  // a pin opened from My Pins shows just that post first, with a way back to everything
  const { post: only } = useLocalSearchParams<{ post?: string }>();
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => { if (only) { setFocusId(only); setView('feed'); } }, [only]);
  const focused = focusId ? feed.find((p) => p.id === focusId) ?? null : null;
  const shown = useMemo(() => (focused ? [focused] : posts.slice(0, pages * PAGE)), [focused, posts, pages]);
  useEffect(() => setPages(1), [scope, v, who]);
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
  const queue = mod ? C.reviewQueue(s, 'moderator') : [];
  const tipQueue = mod ? commentQueue(s, 'moderator') : [];
  const waiting = C.reviewQueue(s, 'moderator').filter((p) => p.status === 'pending').length + commentQueue(s, 'moderator').length;
  const crumbs = scopeCrumbs(scope, idx.nodes);

  const header = (
    <View style={{ gap: 12 }}>
      <ScreenHeader eyebrow="Community" title="Adventure feed" subtitle="Real places other explorers went, with their photos and routes" seed={7}>
        {/* under the title, not beside it: on a small phone they squeezed the title to a few letters a line */}
        <Row gap={8} style={{ marginTop: 14, flexWrap: 'wrap' }}>
          <Button title="My Pins" icon="bookmarks-outline" kind="secondary" size="sm" onPress={() => router.dismissTo('/boards')} />
          {!mod ? <Button title="Post" icon="add" size="sm" kind="cta" onPress={() => router.push('/post-new')} /> : null}
        </Row>
      </ScreenHeader>
      <View style={{ marginHorizontal: 16, gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, borderWidth: 1, borderColor: t.border, backgroundColor: t.card }}>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <Pressable onPress={() => setAbout((x) => !x)} accessibilityRole="button" accessibilityLabel="About the test community" hitSlop={6}>
            <Row gap={4}><StatusTag kind="test" /><Ionicons name={about ? 'chevron-up' : 'information-circle-outline'} size={16} color={t.muted} /></Row>
          </Pressable>
          {(['explorer-a', 'explorer-b', 'moderator'] as C.Actor[]).map((a) => (
            <Pressable key={a} onPress={() => setActor(a)} accessibilityRole="button" accessibilityState={{ selected: actor === a }}
              style={{ paddingHorizontal: 10, paddingVertical: 6, minHeight: 44, justifyContent: 'center', borderRadius: 999, backgroundColor: actor === a ? t.primary : t.cardAlt }}>
              <T variant="small" style={{ fontWeight: '800', color: actor === a ? t.primaryText : t.text }}>
                {a === 'moderator' ? `Moderator${waiting ? ` (${waiting})` : ''}` : s.profiles[a]?.name ?? C.TEST_ACCOUNTS[a].label}
              </T>
            </Pressable>
          ))}
        </Row>
        {about ? <T variant="small">Test community on this phone: two throwaway test explorers and a test moderator, so you can try the whole thing. Post as one, approve as the moderator, see it as the other. Nothing leaves this phone and nothing is published.</T> : null}
      </View>
      {!mod ? (
        <View style={{ marginHorizontal: 16 }}><Segmented<View_> value={v} onChange={setView} options={[
          { key: 'feed', label: 'Posts', icon: 'newspaper-outline' as any },
          { key: 'saved', label: 'Pinned', icon: 'bookmark-outline' as any },
          { key: 'mine', label: 'My posts', icon: 'person-outline' as any },
        ]} /></View>
      ) : <T variant="eyebrow" style={{ marginHorizontal: 16 }}>Review queue</T>}
      {v === 'feed' ? (
        <FeedSearch scope={scope} crumbs={crumbs} count={posts.length} nodes={idx.nodes} onChange={setFeedScope} onBrowse={() => setPicking(true)} />
      ) : null}
      {v === 'feed' && scope.kind === 'all' && idx.unknown > 0 ? (
        <T variant="small" style={{ marginHorizontal: 16 }}>{idx.unknown === 1 ? '1 older post has' : `${idx.unknown} older posts have`} no known region: {idx.unknown === 1 ? 'it shows' : 'they show'} here under Everywhere only.</T>
      ) : null}
      <FeedLocationPicker visible={picking} scope={scope} nodes={idx.nodes} countries={idx.countries} onPick={setFeedScope} onClose={() => setPicking(false)} />
    </View>
  );
  const nearbyBlocked = v === 'feed' && scope.kind === 'nearby' && here.allowed === false;

  if (mod) {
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
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList data={shown} keyExtractor={(p) => p.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: clear, gap: 14 }}
        ListHeaderComponent={focused ? <View style={{ gap: 10 }}>{header}<Row style={{ marginHorizontal: 16 }}><Button title="Show all posts" icon="close" kind="secondary" size="sm" onPress={() => { setFocusId(null); router.setParams({ post: undefined } as any); }} /></Row></View> : header}
        initialNumToRender={3} maxToRenderPerBatch={4} windowSize={7}
        onEndReachedThreshold={0.6} onEndReached={() => shown.length < posts.length && setPages((n) => n + 1)}
        ListEmptyComponent={nearbyBlocked ? (
          <EmptyCard style={{ marginHorizontal: 16 }} icon="navigate-outline" eyebrow="Nearby" title="Nearby needs your location"
            text="Nearby shows posts about places close to this phone. Your location is used only on this phone to pick them and is never posted or shared. You can also choose a country or destination instead."
            action={<Row gap={8}><Button title="Allow location" icon="navigate" onPress={allowNearby} /><Button title="Choose a place" kind="secondary" onPress={() => setPicking(true)} /></Row>} />
        ) : v === 'feed' && (scope.kind === 'place' || scope.kind === 'region') ? (
          <FeedPlaceEmpty scope={scope} title={crumbs[crumbs.length - 1]} onWorldwide={() => setFeedScope({ kind: 'all' })} />
        ) : v === 'feed' && scope.kind !== 'all' && feed.length ? (
          <EmptyCard style={{ marginHorizontal: 16 }} icon="map-outline" title={scope.kind === 'nearby' ? (here.at ? `No posts within ${scope.km} km yet` : 'Finding where you are…') : `No posts from ${crumbs[crumbs.length - 1]} yet`}
            text={scope.kind === 'nearby' ? 'Try a wider distance, or pick a destination you’re planning to visit.' : 'Nobody has shared a place here yet. Choose another place, or go back to Everywhere.'}
            action={<Row gap={8}><Button title="Everywhere" icon="earth" onPress={() => setFeedScope({ kind: 'all' })} /><Button title="Change place" kind="secondary" onPress={() => setPicking(true)} /></Row>} />
        ) : (
          <EmptyCard style={{ marginHorizontal: 16 }} icon={v === 'saved' ? 'bookmark-outline' : 'images-outline'}
            title={v === 'feed' ? 'No posts in your feed yet' : v === 'saved' ? 'Nothing pinned yet' : 'You haven’t posted yet'}
            text={v === 'feed' ? 'Post a photo or a trimmed route of a public place as one test explorer, approve it as the moderator, then switch to the other explorer to see it here.' : v === 'saved' ? 'Tap Pin on a post to keep it here.' : 'Share a photo or a route of a real public place you went to.'}
            action={v !== 'saved' ? <Button title="Create a post" icon="add" onPress={() => router.push('/post-new')} /> : undefined} />
        )}
        renderItem={({ item }) => v === 'mine' ? <MineCard p={item} width={width} who={who} /> : <FeedPostCard post={item} who={who} width={width}
          onPin={(post) => openPinPicker({ kind: 'post', postId: post.id, place: post.place as any, photo: post.photo ?? null, credit: post.photoCredit ?? post.authorName })} />}
        ListFooterComponent={
          <View style={{ gap: 10, marginTop: 6 }}>
            {shown.length < posts.length ? <T variant="small" center>Loading more posts…</T> : null}
            <Card style={{ marginHorizontal: 16, gap: 6 }} onPress={() => router.dismissTo({ pathname: '/discoveries', params: { tab: 'community' } })}>
              <Row gap={8}><Ionicons name="sparkles-outline" size={18} color={t.accent} /><T style={{ fontWeight: '800', flex: 1 }}>Editorial inspiration</T><Ionicons name="chevron-forward" size={18} color={t.muted} /></Row>
              <T variant="small">Sample routes and places picked by the editors (labelled as samples, not members’ posts).</T>
            </Card>
            <Pressable onPress={() => addRegionalTestPosts().then(() => toast('Regional test posts added (South Australia, Bali, Croatia)'))} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
              <T variant="small" color={t.muted} center>Add the regional test posts again</T>
            </Pressable>
            <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }} onPress={() => Alert.alert('Reset the test community?', 'Deletes every test post, save, report and block on this phone. Your journeys and discoveries are not touched.', [
              { text: 'Cancel', style: 'cancel' }, { text: 'Reset', style: 'destructive', onPress: () => resetTestCommunity().then(() => toast('Test community reset')) }])}>
              <T variant="small" color={t.muted} center>Reset the test community</T>
            </Pressable>
          </View>
        } />
      <StatusShield />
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
