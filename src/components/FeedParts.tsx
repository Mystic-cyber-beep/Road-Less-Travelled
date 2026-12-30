import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import * as C from '../core/communityPosts';
import { personOf, splitName, whereOf } from '../core/feedWords';
import { FeedScope, RegionNode } from '../core/postRegions';
import { setActor } from '../services/communityTest';
import { FeedRoad } from '../services/feedRoads';
import { placeParam } from '../services/placeGallery';
import { ON_PHOTO, fmtKm, useTheme } from '../theme';
import { FeedLocationPicker, FeedSearch } from './FeedLocation';
import { pictureOf } from './FeedPhoto';
import { openTips, postMenu, postPlace, takeMeThere } from './FeedPost';
import { Sheet } from './PinButton';
import { Button, IconName, ListItem, Row, T } from './ui';

/** Someone's initial in a circle. To be swapped for the shared Avatar (<Avatar mine name color size />) once it is in. */
const INITIAL_COLORS = ['#FFC24A', '#7CD3C4', '#FF9A76', '#BFD98A'];
export function Initials({ name, size = 46 }: { name: string; size?: number }) {
  const n = personOf(name);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: INITIAL_COLORS[n.length % 4], alignItems: 'center', justifyContent: 'center' }}>
      <T cap={1} color={ON_PHOTO.ink} style={{ fontFamily: 'Barlow_700Bold', fontSize: size * 0.42, lineHeight: size * 0.52 }}>{n.slice(0, 1).toUpperCase()}</T>
    </View>
  );
}

/** What kind of outing this is, how long, and where: "Scenic drive, 24 km" and "Fleurieu Peninsula, South Australia". */
export function kindLine(p: C.FeedPost, road: FeedRoad | null): { kind: string; where: string } {
  const [big, rest] = splitName(p.place.name);
  const km = road ? fmtKm(road.km * 1000, road.km < 3 ? 1 : 0) : '';
  const kind = road?.what === 'walk' ? `Walk, ${km}` : road?.what === 'drive' ? `${p.place.kind === 'scenic' ? 'Scenic drive' : 'Drive'}, ${km}` : C.postKindInfo(p.place.kind).label;
  return { kind, where: [rest, whereOf(big, p.region)].filter(Boolean).join(', ') };
}

export interface PostDo { like: (p: C.FeedPost) => void; pin: (p: C.FeedPost) => void; map: (p: C.FeedPost | null) => void; more: (p: C.FeedPost) => void }

/** One obvious thing to do, and three quiet ones: like, pin, map. With large text the big button takes a line of its own. */
export function PostActions({ post, pinned, mapOpen, on }: { post: C.FeedPost; pinned: boolean; mapOpen?: boolean; on: PostDo }) {
  const t = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const own = fontScale > 1.25 && width < 480, name = splitName(post.place.name)[0], side = width < 380 ? 52 : 58;
  const square = (icon: IconName, a11y: string, go: () => void, bg = '#FFFFFF', ink: string = ON_PHOTO.ink, selected?: boolean) => (
    <Pressable key={icon} onPress={go} accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [{ width: side, height: 60, borderRadius: 18, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, own && { flex: 1 }, pressed && { transform: [{ scale: 0.92 }] }]}>
      <Ionicons name={icon} size={25} color={ink} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', flexWrap: own ? 'wrap' : 'nowrap', gap: 8 }}>
      <Pressable onPress={() => takeMeThere(post)} accessibilityRole="button" accessibilityLabel="Take me there" accessibilityHint={`Directions to ${name} in your maps app`}
        style={({ pressed }) => [{ minHeight: 60, borderRadius: 18, backgroundColor: ON_PHOTO.paper, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 8 }, own ? { width: '100%' } : { flex: 1 }, pressed && { transform: [{ scale: 0.98 }] }]}>
        <T center cap={1.5} color={t.dark ? ON_PHOTO.ink : t.header} style={{ fontFamily: 'Barlow_700Bold', fontSize: width < 380 ? 18 : 20, lineHeight: 25 }}>Take me there</T>
      </Pressable>
      {post.mine ? null : square(post.appreciated ? 'heart' : 'heart-outline', post.appreciated ? `You like ${name}. Tap to take it back` : `Like ${name}`, () => on.like(post), post.appreciated ? '#D92D3A' : undefined, post.appreciated ? '#FFFFFF' : undefined, post.appreciated)}
      {square(pinned ? 'bookmark' : 'bookmark-outline', pinned ? `${name} is pinned. Change boards` : `Pin ${name} to a board`, () => on.pin(post), pinned ? t.cta : undefined, pinned ? t.ctaText : undefined, pinned)}
      {square('map-outline', mapOpen ? 'Back to the photo' : `Show ${name} on its map`, () => on.map(mapOpen ? null : post), mapOpen ? ON_PHOTO.ink : undefined, mapOpen ? '#FFFFFF' : undefined, mapOpen)}
    </View>
  );
}

/** The three dots: everything that isn't needed on the photo itself. */
export function PostSheet({ post, who, onClose }: { post: C.FeedPost | null; who: C.AccountId; onClose: () => void }) {
  if (!post) return null;
  const pic = pictureOf(post);
  const then = (go: () => void) => () => { onClose(); go(); };
  return (
    <Sheet visible onClose={onClose} title={post.place.name} subtitle={`${post.mine ? 'You' : personOf(post.authorName)}, ${post.month}`}>
      <View style={{ paddingHorizontal: 20 }}>
        <ListItem icon="chatbubble-outline" title="Tips" subtitle={post.tips ? `${post.tips} from people who’ve been` : 'Add the first one'} onPress={then(() => openTips(post))} />
        {pic.lead ? <ListItem icon="images-outline" title="More photos" onPress={then(() => router.push({ pathname: '/place-photos', params: { p: placeParam(postPlace(post)), start: pic.lead!.key } }))} /> : null}
        {pic.link ? <ListItem icon="camera-outline" title="Photo credit and licence" subtitle={pic.lead?.credit ?? pic.credit ?? undefined} onPress={then(() => { Linking.openURL(pic.link!).catch(() => {}); })} /> : null}
        <ListItem icon={post.mine ? 'trash-outline' : 'flag-outline'} title={post.mine ? 'Take this post down' : 'Report or block'} danger onPress={then(() => setTimeout(() => postMenu(post, who), 350))} />
      </View>
    </Sheet>
  );
}

export type FeedView = 'feed' | 'saved' | 'mine';
const VIEW_NAME: Record<FeedView, string> = { feed: 'Everywhere', saved: 'Pinned', mine: 'My posts' };

/** The Feed's only controls: what is showing, and Post. `over`: on a photo, rather than in the header band. */
export function FeedBar({ over, view, scope, place, onShow, onPost }: { over?: boolean; view: FeedView; scope: FeedScope; place: string; onShow: () => void; onPost?: () => void }) {
  const t = useTheme();
  const ink = over ? ON_PHOTO.text : t.headerText, label = view === 'feed' && scope.kind !== 'all' ? place : VIEW_NAME[view];
  const glass = { backgroundColor: over ? ON_PHOTO.glass : `${t.headerText}1F`, borderWidth: 1, borderColor: over ? ON_PHOTO.edge : `${t.headerText}40` };
  return (
    <Row gap={8} style={{ justifyContent: over ? 'flex-end' : 'space-between' }}>
      <Pressable onPress={onShow} accessibilityRole="button" accessibilityLabel={`Showing ${label}. Change`} style={[{ flexShrink: 1, minHeight: 48, borderRadius: 24, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 }, glass]}>
        <Ionicons name={view === 'saved' ? 'bookmark' : view === 'mine' ? 'person' : 'search'} size={17} color={ink} />
        {over && view === 'feed' && scope.kind === 'all' ? null : <T cap={1.3} color={ink} numberOfLines={2} style={{ flexShrink: 1, fontSize: 15, lineHeight: 18, fontWeight: '800' }}>{label}</T>}
      </Pressable>
      {onPost ? (
        <Pressable onPress={onPost} accessibilityRole="button" accessibilityLabel="Post a place you went" style={[{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }, glass]}>
          <Ionicons name="add" size={26} color={ink} />
        </Pressable>
      ) : null}
    </Row>
  );
}

/** What to show: everyone's posts, from anywhere or one place; the ones you pinned; your own. The test tools are at the end. */
export function ShowSheet({ visible, onClose, view, setView, scope, setScope, crumbs, count, nodes, countries, actor, names, waiting, onAgain, onReset }: {
  visible: boolean; onClose: () => void; view: FeedView; setView: (v: FeedView) => void; scope: FeedScope; setScope: (s: FeedScope) => void;
  crumbs: string[]; count: number; nodes: Map<string, RegionNode>; countries: string[]; actor: C.Actor; names: Record<C.AccountId, string>; waiting: number; onAgain: () => void; onReset: () => void;
}) {
  const t = useTheme();
  const { height } = useWindowDimensions();
  const [picking, setPicking] = useState(false);
  const [tools, setTools] = useState(false);
  const choose = (s: FeedScope) => { setView('feed'); setScope(s); onClose(); };
  return (
    <Sheet visible={visible} onClose={onClose} title="What to show">
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: height * 0.68 }} contentContainerStyle={{ gap: 10, paddingTop: 6, paddingBottom: 10 }}>
        <FeedSearch scope={scope} crumbs={crumbs} count={count} nodes={nodes} onChange={choose} onBrowse={() => setPicking(true)} />
        <View style={{ paddingHorizontal: 20 }}>
          <ListItem icon="bookmark-outline" title="Pinned" right={view === 'saved' ? <Ionicons name="checkmark-circle" size={22} color={t.primary} /> : undefined} chevron={false} onPress={() => { setView('saved'); onClose(); }} />
          <ListItem icon="person-outline" title="My posts" right={view === 'mine' ? <Ionicons name="checkmark-circle" size={22} color={t.primary} /> : undefined} chevron={false} onPress={() => { setView('mine'); onClose(); }} />
          <ListItem icon="flask-outline" title="Test tools" subtitle="Everyone here is made up. Nothing leaves this phone." right={<Ionicons name={tools ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />} chevron={false} onPress={() => setTools((x) => !x)} />
          {tools ? (
            <View style={{ gap: 10, paddingBottom: 6 }}>
              <T variant="small">Post as one made-up explorer, approve it as the moderator, then see it as the other.</T>
              {(['explorer-a', 'explorer-b', 'moderator'] as C.Actor[]).map((a) => (
                <Button key={a} title={a === 'moderator' ? `Moderator${waiting ? ` (${waiting} waiting)` : ''}` : personOf(names[a])} icon={actor === a ? 'checkmark-circle' : 'person-circle-outline'} kind={actor === a ? 'primary' : 'secondary'} onPress={() => { setActor(a); onClose(); }} />
              ))}
              <Button title="Put the test posts back" icon="refresh" kind="ghost" onPress={onAgain} />
              <Button title="Reset the test feed" icon="trash-outline" kind="ghost" onPress={onReset} />
            </View>
          ) : null}
        </View>
      </ScrollView>
      <FeedLocationPicker visible={picking} scope={scope} nodes={nodes} countries={countries} onPick={choose} onClose={() => setPicking(false)} />
    </Sheet>
  );
}
