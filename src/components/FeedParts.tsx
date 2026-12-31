import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import * as C from '../core/communityPosts';
import { madeUp, personOf, whoWrote } from '../core/feedWords';
import { FeedScope, RegionNode } from '../core/postRegions';
import { setActor } from '../services/communityTest';
import { placeParam } from '../services/placeGallery';
import { useTheme } from '../theme';
import { FeedLocationPicker, FeedSearch } from './FeedLocation';
import { photosOf } from './FeedPhoto';
import { openTips, postMenu, postPlace } from './FeedPost';
import { Sheet } from './PinButton';
import { Avatar, Button, ListItem, T } from './ui';

/** Who posted: your own chosen picture, or somebody else's initial on one of four sunny colours. */
const FACE = ['#FFC24A', '#7CD3C4', '#FF9A76', '#BFD98A'];
export function Face({ post, size = 46 }: { post: C.FeedPost; size?: number }) {
  const n = personOf(post.authorName);
  return <Avatar mine={post.mine && !madeUp(post)} name={n} color={FACE[n.length % 4]} size={size} />;
}

/** The three dots: everything that isn't needed on the photo itself. */
export function PostSheet({ post, who, onClose }: { post: C.FeedPost | null; who: C.AccountId; onClose: () => void }) {
  if (!post) return null;
  const pic = photosOf(post)[0];
  const then = (go: () => void) => () => { onClose(); go(); };
  return (
    <Sheet visible onClose={onClose} title={post.place.name} subtitle={`${whoWrote(post)}, ${post.month}`}>
      <View style={{ paddingHorizontal: 20 }}>
        <ListItem icon="chatbubble-outline" title="Tips" subtitle={post.tips ? `${post.tips} from people who’ve been` : 'Add the first one'} onPress={then(() => openTips(post))} />
        {pic?.link ? <ListItem icon="images-outline" title="More photos" onPress={then(() => router.push({ pathname: '/place-photos', params: { p: placeParam(postPlace(post)), start: pic.key } }))} /> : null}
        <ListItem icon={post.mine ? 'trash-outline' : 'flag-outline'} title={post.mine ? 'Take this post down' : 'Report or block'} danger onPress={then(() => setTimeout(() => postMenu(post, who), 350))} />
      </View>
    </Sheet>
  );
}

export type FeedView = 'feed' | 'saved' | 'mine';

/** What to show: everyone's posts, from anywhere or one place; the ones you pinned; your own. The test tools are at the end. */
export function ShowSheet({ visible, onClose, view, setView, scope, setScope, crumbs, count, nodes, countries, actor, names, waiting, onPost, onSearch, onAgain, onReset }: {
  visible: boolean; onClose: () => void; view: FeedView; setView: (v: FeedView) => void; scope: FeedScope; setScope: (s: FeedScope) => void;
  crumbs: string[]; count: number; nodes: Map<string, RegionNode>; countries: string[]; actor: C.Actor; names: Record<C.AccountId, string>; waiting: number; onPost: () => void; /** look through every place's photo */ onSearch: () => void; onAgain: () => void; onReset: () => void;
}) {
  const t = useTheme();
  const { height } = useWindowDimensions();
  const [picking, setPicking] = useState(false);
  const [tools, setTools] = useState(false);
  const choose = (s: FeedScope) => { setView('feed'); setScope(s); onClose(); };
  return (
    <Sheet visible={visible} onClose={onClose} title="Feed">
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: height * 0.68 }} contentContainerStyle={{ gap: 10, paddingTop: 6, paddingBottom: 10 }}>
        <View style={{ paddingHorizontal: 20 }}><ListItem icon="camera-outline" title="Post a photo" chevron={false} onPress={onPost} /></View>
        <FeedSearch scope={scope} crumbs={crumbs} count={count} nodes={nodes} onChange={choose} onBrowse={() => setPicking(true)} />
        <View style={{ paddingHorizontal: 20 }}>
          <ListItem icon="images-outline" title="Search every photo" chevron={false} onPress={onSearch} />
          <ListItem icon="bookmark-outline" title="Saved" right={view === 'saved' ? <Ionicons name="checkmark-circle" size={22} color={t.primary} /> : undefined} chevron={false} onPress={() => { setView('saved'); onClose(); }} />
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
