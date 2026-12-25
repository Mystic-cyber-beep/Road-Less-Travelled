import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { Image } from 'expo-image';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Linking, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusTag } from '../components/brand';
import { Button, Card, Row, T } from '../components/ui';
import { REPORT_REASONS } from '../core/gems';
import { PLACE_KINDS, placeLabel } from '../core/places';
import { reportContribution } from '../services/contributions';
import { GalleryPhoto, placeFromParam, placeParam, usePlaceGallery } from '../services/placeGallery';
import { radius, useTheme } from '../theme';

/**
 * All photos of one place, full screen: swipe (or use the arrows) through them, starting with the
 * one you tapped, with the count, each photo's credit and a link to its licence. Verified Wikimedia
 * Commons photos first, then explorers' approved photos. A photo that fails to load is dropped
 * from the count rather than shown as a broken page.
 */
export default function PlacePhotos() {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  const { p, start } = useLocalSearchParams<{ p: string; start?: string }>();
  const place = placeFromParam(p);
  const all = usePlaceGallery(place);
  const [failed, setFailed] = useState<string[]>([]);
  const gallery = useMemo(() => all.filter((g) => !failed.includes(g.key)), [all, failed]);
  const first = Math.max(0, gallery.findIndex((g) => g.key === start));
  const [index, setIndex] = useState(first);
  // the gallery loads after the first render: start on the photo that was tapped
  const started = useRef(false);
  useEffect(() => { if (!started.current && gallery.length) { started.current = true; setIndex(first); } }, [gallery.length]);
  const list = useRef<FlatList<GalleryPhoto>>(null);
  const nav = useNavigation();
  useLayoutEffect(() => { if (place) nav.setOptions({ title: placeLabel(place) }); }, [p]);
  if (!place) return null;
  const kinds = [place.kind, ...(place.also ?? [])].map((k) => PLACE_KINDS[k].label).join(' · ');
  const h = Math.min(height * 0.62, width * 1.1);
  const go = (i: number) => {
    const n = Math.max(0, Math.min(gallery.length - 1, i));
    list.current?.scrollToIndex({ index: n, animated: true });
    setIndex(n);
  };
  const cur = gallery[Math.min(index, gallery.length - 1)];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#0E1512' }} contentContainerStyle={{ paddingBottom: 48 }}>
      {gallery.length ? (
        <View>
          <FlatList
            ref={list}
            data={gallery}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={first}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(g) => g.key}
            onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item, index: i }) => (
              // pinch to zoom where the platform supports it in a scroll view (iOS); Android shows the whole photo
              <ScrollView style={{ width, height: h }} maximumZoomScale={3} minimumZoomScale={1} centerContent bouncesZoom
                showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
                <Image source={item.asset ?? { uri: item.uri }} style={{ width, height: h }} contentFit="contain" cachePolicy="disk" transition={150}
                  accessibilityLabel={`Photo ${i + 1} of ${gallery.length}: ${placeLabel(place)}`}
                  onError={() => setFailed((f) => [...f, item.key])} />
              </ScrollView>
            )}
          />
          <View pointerEvents="box-none" style={{ position: 'absolute', top: 12, left: 0, right: 0, alignItems: 'center' }}>
            <View style={{ backgroundColor: '#000000A0', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4 }}>
              <T style={{ color: '#fff', fontWeight: '800' }}>{`${index + 1} / ${gallery.length}`}</T>
            </View>
          </View>
          {gallery.length > 1 ? (
            <>
              <Arrow side="left" disabled={index === 0} onPress={() => go(index - 1)} top={h / 2 - 22} />
              <Arrow side="right" disabled={index >= gallery.length - 1} onPress={() => go(index + 1)} top={h / 2 - 22} />
            </>
          ) : null}
        </View>
      ) : null}
      <View style={{ padding: 16, gap: 12 }}>
        <T variant="eyebrow" color="#E8C46A">{kinds}</T>
        {cur ? (
          <View style={{ gap: 6 }}>
            {cur.caption ? <T style={{ color: '#fff' }}>{cur.caption}</T> : null}
            <Row gap={8} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <T variant="small" style={{ flex: 1, color: '#D9D4C7' }}>{cur.credit}</T>
              {cur.link ? (
                <Pressable onPress={() => Linking.openURL(cur.link!)} accessibilityRole="link" accessibilityLabel="Open the photo’s page and licence" hitSlop={8}>
                  <Row gap={4}><T variant="small" style={{ color: '#9FD3B0', fontWeight: '800' }}>Licence</T><Ionicons name="open-outline" size={16} color="#9FD3B0" /></Row>
                </Pressable>
              ) : cur.contributionId ? (
                <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Report this photo" onPress={() =>
                  Alert.alert('Report this photo', 'It will be hidden straight away while a person checks it.', [
                    ...REPORT_REASONS.slice(0, 4).map((r) => ({ text: r.label, onPress: () => reportContribution(cur.contributionId!, r.key) })),
                    { text: 'Cancel', style: 'cancel' as const },
                  ])}>
                  <Ionicons name="flag-outline" size={18} color="#D9D4C7" />
                </Pressable>
              ) : null}
            </Row>
          </View>
        ) : (
          <Card style={{ gap: 6 }}>
            <T style={{ fontWeight: '700' }}>No photos of this place yet</T>
            <T variant="small">We only show photos that are verified to be this place and licensed for reuse, or that an explorer took here and a person approved.</T>
          </Card>
        )}
        {gallery.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {gallery.map((g, i) => (
              <Pressable key={g.key} onPress={() => go(i)} accessibilityRole="button" accessibilityLabel={`Show photo ${i + 1}`} accessibilityState={{ selected: i === index }}
                style={{ borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: i === index ? '#E8C46A' : 'transparent' }}>
                <Image source={g.asset ?? { uri: g.uri }} style={{ width: 64, height: 48 }} contentFit="cover" cachePolicy="disk" />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {Platform.OS === 'android' ? <T variant="small" style={{ color: '#9A958A' }}>Swipe for the next photo. Tap Licence to see each photo’s full size and terms.</T> : null}
        <Card style={{ gap: 8, backgroundColor: t.paper }}>
          <Row gap={8}><Ionicons name="camera" size={20} color={t.primary} /><T style={{ fontWeight: '800', flex: 1 }}>Been here? Add your photo</T><StatusTag kind="test" /></Row>
          <T variant="small">Help others see why it’s worth the trip. A person checks every photo before it’s shown. In this test build it all stays on this phone.</T>
          <Button title="Add your photo" icon="add" kind="secondary" onPress={() => router.push({ pathname: '/photo-add', params: { p: placeParam(place) } })} />
        </Card>
      </View>
    </ScrollView>
  );
}

function Arrow({ side, disabled, onPress, top }: { side: 'left' | 'right'; disabled: boolean; onPress: () => void; top: number }) {
  if (disabled) return null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={side === 'left' ? 'Previous photo' : 'Next photo'} hitSlop={8}
      style={{ position: 'absolute', top, [side]: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: '#000000A0', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={side === 'left' ? 'chevron-back' : 'chevron-forward'} size={24} color="#fff" />
    </Pressable>
  );
}
