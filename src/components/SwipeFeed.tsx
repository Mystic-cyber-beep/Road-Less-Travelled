import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Linking, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as C from '../core/communityPosts';
import { firstLine, nameSize, personOf, splitName, storyOf } from '../core/feedWords';
import { feedRoad } from '../services/feedRoads';
import { ON_PHOTO, useTheme } from '../theme';
import { FeedPhoto, PhotoState, photoState, pictureOf } from './FeedPhoto';
import { Face, PostActions, PostDo, kindLine } from './FeedParts';
import { PinDrop } from './PinDrop';
import { RoadTrace } from './RoadTrace';
import { useLightStatusBar } from './brand';
import { useTabClearance } from './tabBar';
import { Row, T } from './ui';

/**
 * The Feed (chosen by Kara, 30 Dec): one place fills the screen; swipe up for the next. As it arrives its real road
 * draws itself across the photo in white. The map button shrinks the photo into a pin on its map. A walk round the
 * corner gets exactly the same page as a trip across the world.
 */
export function SwipeFeed({ posts, pinned, on, bar, still, onMore }: { posts: C.FeedPost[]; pinned: Set<string>; on: Omit<PostDo, 'map'>; bar: ReactNode; still: boolean; onMore: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  useLightStatusBar();
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [now, setNow] = useState(0);
  const [mapped, setMapped] = useState<C.FeedPost | null>(null);
  const [closing, setClosing] = useState(false);
  const y = useRef(new Animated.Value(0)).current;
  const h = box?.h ?? 1, w = box?.w ?? 1;
  const did = useMemo((): PostDo => ({ ...on, map: (p) => { if (p) { setClosing(false); setMapped(p); } else setClosing(true); } }), [on]);
  const scroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true, listener: (e: any) => setNow(Math.max(0, Math.round(e.nativeEvent.contentOffset.y / h))) }), [y, h]);
  const closed = useCallback(() => { setMapped(null); setClosing(false); }, []);
  const at = Math.min(now, posts.length - 1);
  const open = mapped ? posts.find((p) => p.id === mapped.id) ?? mapped : null; // liked or pinned while its map is open
  return (
    <View style={{ flex: 1, backgroundColor: t.header }} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; if (width > 0 && height > 0 && (!box || Math.abs(width - w) > 1 || Math.abs(height - h) > 1)) setBox({ w: width, h: height }); }}>
      {box ? (
        <Animated.FlatList key={`${w}x${h}`} testID="feed-pages" data={posts} keyExtractor={(p: C.FeedPost) => p.id} getItemLayout={(_: unknown, index: number) => ({ length: h, offset: h * index, index })}
          pagingEnabled decelerationRate="fast" showsVerticalScrollIndicator={false} overScrollMode="never" scrollEventThrottle={16} onScroll={scroll}
          // three photos in memory at most: this one and its neighbours
          initialNumToRender={1} maxToRenderPerBatch={1} windowSize={3} removeClippedSubviews={Platform.OS === 'android'} onEndReachedThreshold={1.5} onEndReached={onMore}
          renderItem={({ item, index }: { item: C.FeedPost; index: number }) => <Page post={item} index={index} w={w} h={h} y={y} arrived={index === at} still={still} pinned={pinned.has(item.id)} on={did} />} />
      ) : null}
      {open && box ? <PinDrop key={open.id} post={open} width={w} height={h} still={still} pinned={pinned.has(open.id)} on={did} closing={closing} onClosed={closed} /> : (
        <View pointerEvents="box-none" style={{ position: 'absolute', right: 14, top: insets.top + 12, maxWidth: '46%' }}>{bar}</View>
      )}
    </View>
  );
}

const Page = memo(function Page({ post, index, w, h, y, arrived, still, pinned, on }: { post: C.FeedPost; index: number; w: number; h: number; y: Animated.Value; arrived: boolean; still: boolean; pinned: boolean; on: PostDo }) {
  const insets = useSafeAreaInsets();
  const clear = useTabClearance();
  const { fontScale } = useWindowDimensions();
  const road = useMemo(() => feedRoad(post), [post.id]);
  const pic = useMemo(() => pictureOf(post), [post.id, post.photo]);
  const [big] = splitName(post.place.name), { kind, where } = kindLine(post, road);
  const size = Math.round(nameSize(big, w - 40) * (h < 780 ? 0.88 : 1));
  const [words, setWords] = useState(Math.round(h * 0.34));
  const [photo, setPhoto] = useState<PhotoState>(pic.source ? photoState.get(post.id) ?? 'waiting' : 'none');
  // only a picture that is really on the screen is credited
  const credit = photo === 'shown' ? pic.credit : null, link = credit ? pic.link : undefined;
  const person = !post.test ? 'Test post.' : post.mine ? 'Your test account.' : 'Made-up person.';
  const note = photo === 'shown' ? (credit ? ` Photo: ${credit}` : '') : photo === 'failed' ? ' The photo couldn’t load.' : photo === 'none' ? ' No photo yet.' : '';
  const [all, setAll] = useState(false);
  useEffect(() => { if (!arrived) setAll(false); }, [arrived]);
  // the photo moves slower than the page, so each one is uncovered as you swipe
  const slide = still ? 0 : y.interpolate({ inputRange: [(index - 1) * h, index * h, (index + 1) * h], outputRange: [-h * 0.22, 0, h * 0.22], extrapolate: 'clamp' });
  const story = storyOf(post.caption), line = firstLine(post.caption);
  // the road sits in the open part of the photo, between the person and the name
  const top = insets.top + 78, roadH = Math.min(300, h - clear - words - top - 14), roadW = Math.min(300, w - 90);
  const shadow = { textShadowColor: ON_PHOTO.shade(0.45), textShadowRadius: 14, textShadowOffset: { width: 0, height: 1 } };
  return (
    <View style={{ width: w, height: h, overflow: 'hidden' }}>
      <Animated.View style={{ position: 'absolute', transform: [{ translateY: slide }] }}><FeedPhoto post={post} width={w} height={h} still={still} onState={setPhoto} /></Animated.View>
      <LinearGradient pointerEvents="none" colors={[ON_PHOTO.shade(0.6), ON_PHOTO.shade(0.42), ON_PHOTO.shade(0)]} locations={[0, 0.5, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: insets.top + 124 }} />
      <LinearGradient pointerEvents="none" colors={[ON_PHOTO.shade(0), ON_PHOTO.shade(0.46), ON_PHOTO.shade(0.68), ON_PHOTO.shade(0.84)]} locations={[0, 0.24, 0.55, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: words + clear + 70 }} />
      {road && roadH > 80 ? <View pointerEvents="none" style={{ position: 'absolute', left: (w - roadW) / 2, top }}><RoadTrace line={road.line} width={roadW} height={roadH} on={arrived} still={still} /></View> : null}

      <Row gap={11} style={{ position: 'absolute', left: 20, top: insets.top + 13, width: w * 0.54 - 20, alignItems: 'flex-start' }}>
        <Face post={post} />
        <View accessible accessibilityLabel={`${post.mine ? 'You' : personOf(post.authorName)}. ${kind}`} style={{ flex: 1, minHeight: 46, justifyContent: 'center' }}>
          <T cap={1.4} color={ON_PHOTO.text} style={[{ fontSize: 16, lineHeight: 20, fontWeight: '800' }, shadow]}>{post.mine ? 'You' : personOf(post.authorName)}</T>
          <T cap={1.4} color={ON_PHOTO.text} style={[{ fontSize: 14, lineHeight: 18, fontWeight: '600' }, shadow]}>{kind}</T>
        </View>
      </Row>

      <View onLayout={(e) => { const n = Math.ceil(e.nativeEvent.layout.height); if (Math.abs(n - words) > 2) setWords(n); }} style={{ position: 'absolute', left: 20, right: 20, bottom: clear + 4 }}>
        <View accessible accessibilityRole="header" accessibilityLabel={`${post.place.name}. ${where}`}>
          <T variant="place" cap={1.12} color={ON_PHOTO.text} style={[{ fontSize: size, lineHeight: Math.round(size * 1.0) }, shadow]}>{big}</T>
          {where ? <T cap={1.5} color={ON_PHOTO.soft} style={[{ fontSize: 14, lineHeight: 19, marginTop: 4 }, shadow]}>{where}</T> : null}
        </View>
        <Pressable onPress={() => setAll((x) => !x)} disabled={story === line} accessibilityRole="button" accessibilityLabel={story} accessibilityState={{ expanded: all }} style={{ minHeight: 48, justifyContent: 'center', marginTop: 2, marginBottom: 6 }}>
          <T cap={1.6} color={ON_PHOTO.text} numberOfLines={all ? undefined : fontScale > 1.4 ? 3 : 2} style={[{ fontSize: 17, lineHeight: 23, fontWeight: '700' }, shadow]}>{all ? story : line}</T>
        </Pressable>
        <PostActions post={post} pinned={pinned} on={on} />
        <Row gap={4} style={{ marginBottom: -8 }}>
          <Pressable disabled={!link} onPress={() => { if (link) Linking.openURL(link).catch(() => {}); }} accessibilityRole={link ? 'link' : 'text'} accessibilityLabel={`${person}${note}${link ? '. Opens the photo’s page and licence' : ''}`} style={{ flex: 1, minHeight: 48, justifyContent: 'center' }}>
            <T cap={1.4} color={ON_PHOTO.soft} style={{ fontSize: 12.5, lineHeight: 16 }}>{person}{note}</T>
          </Pressable>
          <Pressable onPress={() => on.more(post)} accessibilityRole="button" accessibilityLabel={`More about ${big}: tips, photos, report`} style={{ minWidth: 48, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
            {post.tips ? <T cap={1.4} color={ON_PHOTO.text} style={{ fontSize: 13, lineHeight: 17, fontWeight: '800' }}>{post.tips === 1 ? '1 tip' : `${post.tips} tips`}</T> : null}
            <Ionicons name="ellipsis-horizontal" size={22} color={ON_PHOTO.text} />
          </Pressable>
        </Row>
      </View>
    </View>
  );
});
