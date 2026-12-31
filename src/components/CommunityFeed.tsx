import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, View, useWindowDimensions } from 'react-native';
import { CommunityPost, FeedFilter, REGIONS, Region, SAMPLE_POSTS, feed, regionOf } from '../core/community';
import { SharedAdventure } from '../core/adventures';
import { useAdventures } from '../services/adventures';
import { LonLat } from '../core/geo';
import { PLACE_KINDS, Place, PlaceKind } from '../core/places';
import { getHere } from '../services/exploreActions';
import { addStop, savedOutings } from '../services/outings';
import { placeParam } from '../services/placeGallery';
import { showPlaceOnMap } from '../services/placeActions';
import { PinButton } from './PinButton';
import { mapState } from '../state/mapState';
import { toast } from '../state/store';
import { readable } from '../core/posterMap';
import { fmtKm, radius, useTheme } from '../theme';
import { FilterChips, StatusTag } from './brand';
import { PlacePhoto } from './PlacePhoto';
import { Button, Card, Row, T } from './ui';

/** The Inspiration feed (local demo, sample posts only: see core/community.ts). */
export function CommunityHeader({ f, setF }: { f: FeedFilter; setF: (f: FeedFilter) => void }) {
  const t = useTheme();
  const kinds: PlaceKind[] = ['waterfall', 'lookout', 'beach', 'reserve', 'garden', 'heritage'];
  return (
    <View style={{ gap: 10 }}>
      <Card style={{ marginHorizontal: 16, gap: 6, borderWidth: 1.5, borderColor: t.accent }}>
        <Row gap={8}><StatusTag kind="test" /><T style={{ fontWeight: '800', flex: 1 }}>Sample posts and adventures, for testing</T></Row>
        <T variant="small">This is what a community feed of public places and shared routes could look like. Every post and adventure here is a sample made for the test: the places, roads and photo credits are real, the posts are not from members. Your own drafts (from a journey) stay private on this phone. Nothing is published, and nothing about you is shared.</T>
      </Card>
      <FilterChips<'all' | 'places' | 'adventures'> value={f.show ?? 'all'} onChange={(show) => setF({ ...f, show })} options={[
        { key: 'all', label: 'Everything', icon: 'albums-outline' as any },
        { key: 'places', label: 'Places', icon: 'image-outline' as any },
        { key: 'adventures', label: 'Shared adventures', icon: 'git-branch-outline' as any },
      ]} />
      <FilterChips<'all' | Region> value={f.region} onChange={(region) => setF({ ...f, region })} options={[
        { key: 'all', label: 'Everywhere', icon: 'earth' },
        ...(['hills', 'fleurieu', 'coast', 'barossa'] as Region[]).map((r) => ({ key: r, label: REGIONS[r], icon: 'location' as any })),
      ]} />
      <FilterChips<'all' | PlaceKind> value={f.kind} onChange={(kind) => setF({ ...f, kind })} options={[
        { key: 'all', label: 'All kinds', icon: 'apps' },
        ...kinds.map((k) => ({ key: k, label: PLACE_KINDS[k].label, icon: PLACE_KINDS[k].icon as any, color: PLACE_KINDS[k].color })),
      ]} />
      <Row gap={8} style={{ marginHorizontal: 16, flexWrap: 'wrap' }}>
        <Button title="Share a photo" icon="camera-outline" size="sm" kind="secondary" onPress={() => Alert.alert('Share a photo', 'Open any place (from Nearby, the map or a post) and tap Photos, then Add your photo. In this test build, photos stay on this phone for review and are never published.')} />
        <Button title="Suggest a gem" icon="diamond-outline" size="sm" kind="secondary" onPress={() => router.push({ pathname: '/discovery/[id]', params: { id: 'new' } })} />
      </Row>
    </View>
  );
}

export type FeedItem = (CommunityPost & { distance: number | null }) | { adventure: SharedAdventure; saved: boolean; key: string };

/** Place posts with shared adventures woven in (one after every two posts), drafts first. */
export function useFeed(f: FeedFilter): FeedItem[] {
  const [here, setHere] = useState<LonLat | null>(null);
  const { all, saved } = useAdventures();
  useEffect(() => { getHere({ ask: false }).then((h) => setHere(h ?? (mapState.zoom >= 9 ? mapState.center : null))).catch(() => {}); }, []);
  const show = f.show ?? 'all';
  const posts = show === 'adventures' ? [] : feed(SAMPLE_POSTS, f, here);
  const advs = show === 'places' ? [] : all
    .filter((a) => (f.region === 'all' || regionOf(a.start.lonlat) === f.region) && (f.kind === 'all' || a.stops.some((s) => s.kind === f.kind)))
    .map((a) => ({ adventure: a, saved: saved.has(a.id), key: a.id }));
  const drafts = advs.filter((x) => x.adventure.draft);
  const shared = advs.filter((x) => !x.adventure.draft);
  const out: FeedItem[] = [...drafts];
  let i = 0;
  for (const p of posts) {
    out.push(p);
    if (++i % 2 === 0 && shared.length) out.push(shared.shift()!);
  }
  return [...out, ...shared];
}

export function PostCard({ post }: { post: CommunityPost & { distance: number | null } }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const place = post.place as Place;
  const addToOuting = async () => {
    const list = (await savedOutings()).filter((s) => !s.completedAt);
    if (!list.length) { Alert.alert('No saved outings', 'Save one from “Plan a day out” first, then you can add this place to it.'); return; }
    const add = async (id: string) => { if (await addStop(id, place)) toast('Added to your outing, where it adds the least time.', 'add-circle'); };
    if (list.length === 1) return add(list[0].id);
    const names = list.slice(0, 5).map((s) => s.outing.title);
    if (Platform.OS === 'ios') ActionSheetIOS.showActionSheetWithOptions({ options: [...names, 'Cancel'], cancelButtonIndex: names.length }, (i) => i < names.length && add(list[i].id));
    else Alert.alert('Add to which outing?', undefined, [...names.map((n, i) => ({ text: n, onPress: () => add(list[i].id) })), { text: 'Cancel', style: 'cancel' as const }]);
  };
  return (
    <Card style={{ marginHorizontal: 16, padding: 0, overflow: 'hidden' }}>
      <PlacePhoto place={place} width={width - 32} height={220} />
      <View style={{ padding: 14, gap: 8 }}>
        <Row gap={8}>
          <View style={{ backgroundColor: t.accent, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 2 }}>
            <T style={{ color: '#fff', fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>SAMPLE</T>
          </View>
          <T variant="small" color={readable(PLACE_KINDS[place.kind].color, [t.card])} style={{ fontWeight: '700', flex: 1 }}>{PLACE_KINDS[place.kind].label} · {REGIONS[post.region]}</T>
          {post.distance != null ? <T variant="small">{fmtKm(post.distance)}</T> : null}
        </Row>
        <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 25 }}>{place.name}</T>
        <T>{post.caption}</T>
        <Row gap={6}><Ionicons name="person-circle-outline" size={15} color={t.muted} /><T variant="small" color={t.muted}>{post.credit}</T></Row>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <PinButton source={{ kind: 'post', postId: post.id, place: { id: place.id, name: place.name ?? '', kind: place.kind, lonlat: place.lonlat } }} kind="ghost" />
          <Button title="Map" icon="map-outline" size="sm" kind="ghost" onPress={() => showPlaceOnMap(place)} />
          <Button title="Photos" icon="images-outline" size="sm" kind="ghost" onPress={() => router.push({ pathname: '/place-photos', params: { p: placeParam(place) } })} />
          <Button title="Add to outing" icon="add-circle-outline" size="sm" kind="ghost" onPress={addToOuting} />
        </Row>
      </View>
    </Card>
  );
}
