import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ReactNode, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import Svg, { Circle, Polyline, Text as SvgText } from 'react-native-svg';
import * as C from '../core/communityPosts';
import { personOf } from '../core/feedWords';
import { LonLat } from '../core/geo';
import { Place } from '../core/places';
import { openDirections } from '../services/navigation';
import { directionsTo } from '../services/placeActions';
import { actOnPost } from '../services/postGone';
import { toast } from '../state/store';
import { fmtKm, radius, useTheme } from '../theme';
import { PlacePhoto } from './PlacePhoto';
import { T } from './ui';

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
      {post.photo === 'place-photo' ? <PlacePhoto place={postPlace(post)} width={width} height={h} onlyPhoto radius={r} />
        : <View style={{ width, height: h, borderRadius: r, overflow: 'hidden', backgroundColor: t.cardAlt }}><Image source={{ uri: post.photo }} style={{ width, height: h }} contentFit="cover" accessibilityLabel={`Photo of ${post.place.name}`} /></View>}
      {post.photoCredit ? <T variant="small" color={t.muted} numberOfLines={2} style={{ marginTop: 4, paddingHorizontal: creditInset ? 14 : 0 }}>{post.photo === 'place-photo' ? post.photoCredit.split(' · ').pop()!.replace(/^./, (x) => x.toUpperCase()) : post.photoCredit}</T> : null}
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

/** "Take me there": the person's own maps app, to the place or to the start of the road and along it. */
export function takeMeThere(post: Pick<C.PostDraft, 'place' | 'route'>) {
  const line = post.route?.line;
  if (!line || line.length < 2) {
    directionsTo(postPlace(post)); // a checked car park or entrance, where there is one
    return;
  }
  // from where you are, to the start, then along the road (a maps link takes nine stops at most)
  const n = Math.min(8, line.length - 2);
  const via = Array.from({ length: n }, (_, i) => line[Math.round(((i + 1) * (line.length - 1)) / (n + 1))]);
  Alert.alert('Take me there', `First to ${post.route!.from}, then along the road to ${post.route!.to}. Your maps app picks its own roads between the points, so check it goes the way you expect.`, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Continue', onPress: () => { openDirections(line[line.length - 1], { waypoints: [line[0], ...via], names: [post.route!.from, ...via.map((_, i) => `Along the road ${i + 1}`), post.route!.to] }); } },
  ]);
}

/** The three dots: withdraw your own post; report or block someone else's. */
export function postMenu(post: C.FeedPost, who: C.AccountId) {
  const run = (fn: (s: C.CommunityState) => C.CommunityState, done: string) => actOnPost(fn).then(() => toast(done)).catch((e) => Alert.alert('Not done', e.message));
  if (post.mine) {
    Alert.alert('Your post', 'Withdraw it? It disappears from everyone’s feed straight away.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Withdraw', style: 'destructive', onPress: () => run((s) => C.withdraw(s, who, post.id), 'Post withdrawn') },
    ]);
    return;
  }
  Alert.alert(personOf(post.authorName), 'What would you like to do?', [
    { text: 'Report this post', onPress: () => Alert.alert('Report', 'Why should a moderator look at this?', [
      ...(['private', 'unsafe', 'not_this_place'] as C.ReportReason[]).map((r) => ({ text: C.REPORT_REASONS[r], onPress: () => run((s) => C.report(s, who, post.id, r), 'Reported: hidden for you and sent to a moderator') })),
    ], { cancelable: true }) },
    { text: `Block ${personOf(post.authorName)}`, style: 'destructive', onPress: () => run((s) => C.block(s, who, post.authorPublicId), `You won’t see ${personOf(post.authorName)}’s posts`) },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

/** Opens the post's tips (comments) screen. */
export const openTips = (post: Pick<C.FeedPost, 'id'>) => router.push({ pathname: '/post-tips', params: { id: post.id } });
