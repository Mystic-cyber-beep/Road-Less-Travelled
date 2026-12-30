import { ClosedNote } from './ClosedNote';
import { isShut } from '../services/closures';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ReactNode, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import Svg, { Circle, Polyline, Text as SvgText } from 'react-native-svg';
import * as C from '../core/communityPosts';
import { LonLat } from '../core/geo';
import { PLACE_KINDS, Place } from '../core/places';
import { regionLine } from '../core/postRegions';
import { openDirections } from '../services/navigation';
import { showPlaceOnMap } from '../services/placeActions';
import { act } from '../services/communityTest';
import { toast } from '../state/store';
import { fmtKm, radius, useTheme } from '../theme';
import { StatusTag } from './brand';
import { PlacePhoto } from './PlacePhoto';
import { Avatar, Card, Row, T } from './ui';
import { placeParam } from '../services/placeGallery';

export const postPlace = (p: { place: C.PostPlace }): Place => ({ id: p.place.id, kind: p.place.kind === 'area' ? 'scenic' : p.place.kind, name: p.place.name, lonlat: p.place.lonlat, source: 'curated', info: {} });

/** A small map of the post: the trimmed route with its public ends, or the place's pin. */
export function PostMap({ post, width, height: h0 = 150, square }: { post: Pick<C.PostDraft, 'place' | 'route'>; width: number; height?: number; square?: boolean }) {
  const t = useTheme();
  const height = square ? Math.round(width * 0.8) : h0;
  const line = post.route?.line ?? [];
  const pts: LonLat[] = line.length >= 2 ? line : [post.place.lonlat];
  const lat0 = (pts[0][1] * Math.PI) / 180;
  const xs = pts.map((p) => p[0] * Math.cos(lat0)), ys = pts.map((p) => -p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 26, span = Math.max(maxX - minX, maxY - minY, 0.01);
  const k = Math.min((width - pad * 2) / Math.max(maxX - minX, span * 0.3), (height - pad * 2) / Math.max(maxY - minY, span * 0.3));
  const ox = (width - (maxX - minX) * k) / 2, oy = (height - (maxY - minY) * k) / 2;
  const P = (p: LonLat) => [ox + (p[0] * Math.cos(lat0) - minX) * k, oy + (-p[1] - minY) * k];
  const [px, py] = P(post.place.lonlat);
  const color = C.postKindInfo(post.place.kind).color;
  return (
    <View style={{ width, borderRadius: square ? 0 : radius.md, overflow: 'hidden', backgroundColor: t.cardAlt }} accessible
      accessibilityLabel={post.route ? `Route map from ${post.route.from} to ${post.route.to}` : `Map pin: ${post.place.name}`}>
      <Svg width={width} height={height}>
        {line.length >= 2 ? <Polyline points={line.map((p) => P(p).join(',')).join(' ')} fill="none" stroke="#4E7D5B" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" /> : null}
        {line.length >= 2 ? [P(line[0]), P(line[line.length - 1])].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={6} fill={t.text} stroke="#fff" strokeWidth={2} />) : null}
        <Circle cx={px} cy={py} r={10} fill={color} stroke="#fff" strokeWidth={2.5} />
        <SvgText x={Math.max(4, Math.min(px + 14, width - 120))} y={py + 4} fontSize={12} fontWeight="bold" fill={t.text}>{post.place.name.slice(0, 26)}</SvgText>
      </Svg>
      <T variant="small" color={t.muted} style={{ paddingHorizontal: 10, paddingBottom: 8 }}>
        {post.route ? `${post.route.from} → ${post.route.to} · about ${fmtKm(post.route.km * 1000, 0)} · trimmed by the author` : 'The tagged public place'}
      </T>
    </View>
  );
}

/** The post's photo at exactly `width`, clipped to its bounds. `square` is the edge-to-edge feed look (4:5 crop). */
export function PostPhoto({ post, width, square, creditInset }: { post: Pick<C.PostDraft, 'photo' | 'photoCredit' | 'place'>; width: number; square?: boolean; creditInset?: boolean }) {
  const t = useTheme();
  if (!post.photo) return null;
  const h = Math.round(width * (square ? 1.0 : 0.72));
  const r = square ? 0 : radius.md;
  return (
    <View style={{ width, overflow: 'hidden' }}>
      <View style={{ width, height: h, borderRadius: r, overflow: 'hidden', backgroundColor: t.cardAlt }}>
        {post.photo === 'place-photo'
          ? <PlacePhoto place={postPlace(post)} width={width} height={h} onlyPhoto radius={r} />
          : <Image source={{ uri: post.photo }} style={{ width, height: h }} contentFit="cover" accessibilityLabel={`Photo of ${post.place.name}`} />}
      </View>
      {post.photoCredit ? <T variant="small" color={t.muted} numberOfLines={2} style={{ marginTop: 4, paddingHorizontal: creditInset ? 14 : 0 }}>{post.photoCredit}</T> : null}
    </View>
  );
}

/**
 * Lays out media at the width it is actually given. Cards have margins and padding, so working the
 * width out from the screen width overflows; this measures the container instead and clips to it.
 */
export function Measured({ estimate, children, style }: { estimate: number; children: (w: number) => ReactNode; style?: any }) {
  const [w, setW] = useState(0);
  return (
    <View style={[{ alignSelf: 'stretch', overflow: 'hidden' }, style]} onLayout={(e) => { const x = Math.floor(e.nativeEvent.layout.width); if (x > 0 && Math.abs(x - w) > 1) setW(x); }}>
      {children(Math.max(1, w || estimate))}
    </View>
  );
}

/** "Take me on this adventure": the person's maps app through the route (at most 9 stops on the way), or to the place. */
export function takeMeThere(post: Pick<C.PostDraft, 'place' | 'route'>) {
  const line = post.route?.line;
  if (!line || line.length < 2) {
    openDirections(post.place.lonlat, { names: [post.place.name], place: placeParam(postPlace(post)) });
    return;
  }
  const n = Math.min(9, line.length - 2);
  const via = Array.from({ length: n }, (_, i) => line[Math.round(((i + 1) * (line.length - 1)) / (n + 1))]);
  Alert.alert('Take me on this adventure', `Your maps app will go from ${post.route!.from} to ${post.route!.to} through ${n} points on the author’s route. It picks its own roads between them, so check it follows the way you expect.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Continue', onPress: () => { openDirections(line[line.length - 1], { origin: line[0], waypoints: via }); } },
  ]);
}

function menu(post: C.FeedPost, who: C.AccountId) {
  const run = (fn: (s: C.CommunityState) => C.CommunityState, done: string) => act(fn).then(() => toast(done)).catch((e) => Alert.alert('Not done', e.message));
  if (post.mine) {
    Alert.alert('Your post', 'Withdraw it? It disappears from everyone’s feed straight away.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Withdraw', style: 'destructive', onPress: () => run((s) => C.withdraw(s, who, post.id), 'Post withdrawn') },
    ]);
    return;
  }
  Alert.alert(post.authorName, 'What would you like to do?', [
    { text: 'Report this post', onPress: () => Alert.alert('Report', 'Why should a moderator look at this?', [
      ...(['private', 'unsafe', 'not_this_place'] as C.ReportReason[]).map((r) => ({ text: C.REPORT_REASONS[r], onPress: () => run((s) => C.report(s, who, post.id, r), 'Reported: hidden for you and sent to a moderator') })),
    ], { cancelable: true }) },
    { text: `Block ${post.authorName}`, style: 'destructive', onPress: () => run((s) => C.block(s, who, post.authorPublicId), `You won’t see ${post.authorName}’s posts`) },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

/** Opens the post's tips (comments) screen. */
export const openTips = (post: Pick<C.FeedPost, 'id'>) => router.push({ pathname: '/post-tips', params: { id: post.id } });

/**
 * A post in the community feed: who and when (month only), where (the tagged place and its region),
 * photo, map, story, and what you can do: Like (a heart, appreciation only), Pin, tips, Map, Take me there.
 *
 * `onPin`: TODO(pinboards) the pinboards work wires this to "choose or create a board". Until it is
 * passed, Pin keeps the post in the feed's own Pinned list (the existing private save).
 */
export function FeedPostCard({ post, who, width, onPin }: { post: C.FeedPost; who: C.AccountId; width: number; onPin?: (post: C.FeedPost) => void }) {
  const t = useTheme();
  const run = (fn: (s: C.CommunityState) => C.CommunityState) => act(fn).catch((e) => Alert.alert('Not done', e.message));
  const pin = () => (onPin ? onPin(post) : run((s) => C.toggleSave(s, who, post.id)));
  return (
    <Card style={{ marginHorizontal: 16, padding: 0, overflow: 'hidden' }}>
      <Row gap={10} style={{ paddingHorizontal: 14, paddingVertical: 12 }}>
        <Avatar mine={post.mine} name={post.authorName} color={t.primary} size={38} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            <T style={{ fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>{post.authorName}{post.mine ? ' · you' : ''}</T>
            {post.test ? <StatusTag kind="test" label="Test post" /> : null}
          </Row>
          <Pressable onPress={() => showPlaceOnMap(postPlace(post))} hitSlop={{ top: 4, bottom: 6 }} accessibilityRole="button" accessibilityLabel={`Show ${post.place.name} on the map. ${regionLine(post.region)}`}>
            <Row gap={4}>
              <Ionicons name="location" size={13} color={C.postKindInfo(post.place.kind).color} />
              <T variant="small" color={t.muted} style={{ flex: 1 }} numberOfLines={2}>{regionLine(post.region)} · {post.month}</T>
            </Row>
          </Pressable>
        </View>
        <Pressable onPress={() => menu(post, who)} accessibilityRole="button" accessibilityLabel="More: report, block or withdraw" style={{ width: 44, height: 44, marginRight: -10, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="ellipsis-horizontal" size={22} color={t.muted} />
        </Pressable>
      </Row>
      <Measured estimate={width - 32}>
        {(w) => (
          <View style={{ gap: 2 }}>
            <PostPhoto post={post} width={w} square creditInset />
            {post.route || !post.photo ? <View style={{ paddingHorizontal: post.photo ? 14 : 0, paddingTop: post.photo ? 10 : 0 }}><PostMap post={post} width={post.photo ? w - 28 : w} square={!post.photo} /></View> : null}
          </View>
        )}
      </Measured>
      <View style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 14, gap: 10 }}>
        <Row gap={14} style={{ flexWrap: 'wrap', rowGap: 0, marginVertical: -8 }}>
          <Action icon={post.appreciated ? 'heart' : 'heart-outline'} label={post.appreciations ? String(post.appreciations) : 'Like'} color={post.appreciated ? '#C0577A' : undefined}
            a11y={post.mine ? `${post.appreciations} likes on your post` : post.appreciated ? 'Unlike' : 'Like'}
            onPress={() => !post.mine && run((s) => C.toggleAppreciate(s, who, post.id))} />
          <Action icon={post.saved ? 'bookmark' : 'bookmark-outline'} label={post.saved ? 'Pinned' : 'Pin'} a11y={post.saved ? 'Pinned: tap to unpin' : 'Pin'} onPress={pin} />
          <Action icon="chatbubble-outline" label={post.tips === 1 ? '1 tip' : post.tips ? `${post.tips} tips` : 'Tips'} a11y={`Tips: ${post.tips}`} onPress={() => openTips(post)} />
          <Action icon="map-outline" label="Map" onPress={() => showPlaceOnMap(postPlace(post))} />
          {isShut(postPlace(post)) ? null : <Action icon="navigate-outline" label={post.route ? 'Take me on this' : 'Take me there'} onPress={() => takeMeThere(post)} />}
        </Row>
        <T><T style={{ fontWeight: '800' }}>{post.place.name} </T>{post.caption}</T>
        <ClosedNote place={postPlace(post)} />
        <T variant="small" color={t.muted}>{C.postKindInfo(post.place.kind).label}{!post.photo ? ' · no photo yet, map only' : ''}</T>
      </View>
    </Card>
  );
}

function Action({ icon, label, onPress, color, a11y }: { icon: any; label: string; onPress: () => void; color?: string; a11y?: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y ?? label} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}>
      <Row gap={5}><Ionicons name={icon} size={20} color={color ?? t.text} /><T variant="small" style={{ fontWeight: '700' }}>{label}</T></Row>
    </Pressable>
  );
}
