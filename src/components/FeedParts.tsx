import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import * as C from '../core/communityPosts';
import { madeUp, personOf, whoWrote } from '../core/feedWords';
import { KEPT, isSecret } from '../core/postWords';
import { FeedScope, RegionNode } from '../core/postRegions';
import { setActor } from '../services/communityTest';
import { placeParam } from '../services/placeGallery';
import { useTheme } from '../theme';
import { FeedLocationPicker, FeedSearch } from './FeedLocation';
import { photosOf } from './FeedPhoto';
import { blockWriter, openTips, postPlace, reportPost, takeDown } from './FeedPost';
import { Sheet } from './PinButton';
import { Avatar, BigRow, Button, ListItem, T } from './ui';

/** Who posted: your own chosen picture, or somebody else's initial on one of four sunny colours. */
const FACE = ['#FFC24A', '#7CD3C4', '#FF9A76', '#BFD98A'];
export function Face({ post, size = 46 }: { post: C.FeedPost; size?: number }) {
  const n = personOf(post.authorName);
  return <Avatar mine={post.mine && !madeUp(post)} name={n} color={FACE[n.length % 4]} size={size} />;
}

const REASONS: C.ReportReason[] = ['inappropriate', 'private', 'unsafe', 'not_this_place', 'closed', 'other'];
/** The three dots: everything that isn't needed on the photo itself. */
export function PostSheet({ post, who, onClose }: { post: C.FeedPost | null; who: C.AccountId; onClose: () => void }) {
  const [why, setWhy] = useState(false), { height } = useWindowDimensions();
  useEffect(() => { setWhy(false); }, [post?.id]);
  if (!post) return null;
  const pic = photosOf(post)[0];
  const then = (go: () => void) => () => { onClose(); go(); };
  // every reason there is: a phone's own box only has room for three, and what somebody wrote was not one of them
  if (why && !post.mine) return (
    <Sheet visible onClose={onClose} title="Report or block" subtitle={[post.place.name, isSecret(post.place) ? KEPT.toLowerCase() : null, whoWrote(post)].filter(Boolean).join(', ')}>
      <ScrollView style={{ maxHeight: height * 0.62 }} contentContainerStyle={{ paddingHorizontal: 20 }}>
        {REASONS.map((r) => <ListItem key={r} icon="flag-outline" title={C.REPORT_REASONS[r]} onPress={then(() => reportPost(post, who, r))} />)}
        <ListItem icon="ban-outline" title={`Block ${personOf(post.authorName)}`} subtitle="You won’t see their posts or comments" danger onPress={then(() => blockWriter(post, who))} />
      </ScrollView>
    </Sheet>
  );
  return (
    <Sheet visible onClose={onClose} title={post.place.name} subtitle={`${isSecret(post.place) ? `${KEPT}. ` : ''}${whoWrote(post)}, ${post.month}`}>
      <View style={{ paddingHorizontal: 20 }}>
        <ListItem icon="chatbubble-outline" title="Tips" subtitle={post.tips ? `${post.tips} from people who’ve been` : 'Add the first one'} onPress={then(() => openTips(post))} />
        {pic?.link ? <ListItem icon="images-outline" title="More photos" onPress={then(() => router.push({ pathname: '/place-photos', params: { p: placeParam(postPlace(post)), start: pic.key } }))} /> : null}
        <ListItem icon={post.mine ? 'trash-outline' : 'flag-outline'} title={post.mine ? 'Take this post down' : 'Report or block'} danger onPress={post.mine ? then(() => setTimeout(() => takeDown(post, who), 350)) : () => setWhy(true)} />
      </View>
    </Sheet>
  );
}

export type FeedView = 'feed' | 'mine';

/** What to show: everyone's posts, from anywhere or one place; your own. Everything you pinned is in My Pins, and only there. The test tools are at the end. */
export function ShowSheet({ visible, onClose, view, setView, scope, setScope, crumbs, count, nodes, countries, actor, names, waiting, onSearch, onPins, onAgain, onReset }: {
  visible: boolean; onClose: () => void; view: FeedView; setView: (v: FeedView) => void; scope: FeedScope; setScope: (s: FeedScope) => void;
  crumbs: string[]; count: number; nodes: Map<string, RegionNode>; countries: string[]; actor: C.Actor; names: Record<C.AccountId, string>; waiting: number; /** look through every place's photo */ onSearch: () => void; onPins: () => void; onAgain: () => void; onReset: () => void;
}) {
  const t = useTheme();
  const { height } = useWindowDimensions();
  const [picking, setPicking] = useState(false);
  const [tools, setTools] = useState(false);
  const choose = (s: FeedScope) => { setView('feed'); setScope(s); onClose(); };
  return (
    <Sheet visible={visible} onClose={onClose} title="Feed">
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: height * 0.68 }} contentContainerStyle={{ gap: 10, paddingTop: 6, paddingBottom: 10 }}>
        <FeedSearch scope={scope} crumbs={crumbs} count={count} nodes={nodes} onChange={choose} onBrowse={() => setPicking(true)} />
        <View style={{ paddingHorizontal: 20 }}>
          <BigRow icon="images-outline" title="Search every photo" onPress={onSearch} />
          <BigRow icon="pin-outline" title="My Pins" onPress={onPins} />
          <BigRow icon="person-outline" title="My posts" right={view === 'mine' ? <Ionicons name="checkmark-circle" size={22} color={t.primary} /> : undefined} onPress={() => { setView('mine'); onClose(); }} />
          <BigRow icon="flask-outline" title="Test tools" sub="Everyone here is made up. Nothing leaves this phone." right={<Ionicons name={tools ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />} onPress={() => setTools((x) => !x)} />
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
