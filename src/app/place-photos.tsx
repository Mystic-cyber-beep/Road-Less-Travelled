import { SHOW } from '../config/release';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { Image } from 'expo-image';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusTag, useLightStatusBar } from '../components/brand';
import { EmptyCard } from '../components/EmptyCard';
import { ZoomableImage } from '../components/ZoomableImage';
import { Button, Card, Row, T } from '../components/ui';
import { REPORT_REASONS } from '../core/gems';
import { PLACE_KINDS, placeLabel } from '../core/places';
import { reportContribution } from '../services/contributions';
import { GalleryPhoto, placeFromParam, placeParam, usePlaceGallery } from '../services/placeGallery';
import { BRAND, radius, useTheme } from '../theme';

/** The gallery's own dark frame, in the brand's night colours (the same as the app's dark theme). */
const G = { bg: '#0F1A16', text: BRAND.ivory, muted: '#C9D0BE', faint: '#9AA89F', accent: '#E39A4B', link: BRAND.sage, chip: '#000000A0' } as const;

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
  // while a photo is zoomed in, a drag looks around the photo instead of turning the page
  const [zoomed, setZoomed] = useState(false);
  // the gallery loads after the first render: start on the photo that was tapped
  const started = useRef(false);
  useEffect(() => { if (!started.current && gallery.length) { started.current = true; setIndex(first); } }, [gallery.length]);
  const list = useRef<FlatList<GalleryPhoto>>(null);
  const nav = useNavigation();
  // the header matches the dark photo frame below it (not an ivory bar over a black gallery)
  useLayoutEffect(() => {
    nav.setOptions({ ...(place ? { title: placeLabel(place) } : {}), headerStyle: { backgroundColor: G.bg }, headerTintColor: G.text, headerTitleStyle: { fontFamily: 'Barlow_700Bold', fontSize: 19, color: G.text }, headerShadowVisible: false });
  }, [p]);
  useLightStatusBar();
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
    <ScrollView style={{ flex: 1, backgroundColor: G.bg }} contentContainerStyle={{ paddingBottom: 48 }} scrollEnabled={!zoomed}>
      {gallery.length ? (
        <View>
          <FlatList
            ref={list}
            data={gallery}
            horizontal
            pagingEnabled
            extraData={index}
            scrollEnabled={!zoomed}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={first}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(g) => g.key}
            onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item, index: i }) => (
              // pinch or double-tap to zoom (Android and iPhone); back at normal size, swipe for the next photo
              <ZoomableImage width={width} height={h} onZoomChange={setZoomed} resetKey={index === i ? 'shown' : index}
                label={`Photo ${i + 1} of ${gallery.length}: ${placeLabel(place)}`}>
                <Image source={item.asset ?? { uri: item.uri }} style={{ width, height: h }} contentFit="contain" cachePolicy="disk" transition={150}
                  onError={() => setFailed((f) => [...f, item.key])} />
              </ZoomableImage>
            )}
          />
          <View pointerEvents="box-none" style={{ position: 'absolute', top: 12, left: 0, right: 0, alignItems: 'center' }}>
            <View style={{ backgroundColor: G.chip, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 4 }}>
              <T style={{ color: G.text, fontWeight: '800' }}>{`${index + 1} / ${gallery.length}`}</T>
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
        <T variant="eyebrow" color={G.accent}>{kinds}</T>
        {cur ? (
          <View style={{ gap: 6 }}>
            {cur.caption ? <T style={{ color: G.text, fontFamily: 'Barlow_700Bold', fontSize: 17, lineHeight: 22 }}>{cur.caption}</T> : null}
            <Row gap={8} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <T variant="small" style={{ flex: 1, color: G.muted }}>{cur.credit}</T>
              {cur.link ? (
                <Pressable onPress={() => Linking.openURL(cur.link!)} accessibilityRole="link" accessibilityLabel="Open the photo’s page and licence" hitSlop={8}>
                  <Row gap={4} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: G.link + '66' }}><T variant="small" style={{ color: G.link, fontWeight: '800' }}>Licence</T><Ionicons name="open-outline" size={15} color={G.link} /></Row>
                </Pressable>
              ) : cur.contributionId ? (
                <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Report this photo" onPress={() =>
                  Alert.alert('Report this photo', 'It will be hidden straight away while a person checks it.', [
                    ...REPORT_REASONS.slice(0, 4).map((r) => ({ text: r.label, onPress: () => reportContribution(cur.contributionId!, r.key) })),
                    { text: 'Cancel', style: 'cancel' as const },
                  ])}>
                  <Ionicons name="flag-outline" size={18} color={G.muted} />
                </Pressable>
              ) : null}
            </Row>
          </View>
        ) : (
          <EmptyCard icon="images-outline" title="No photos of this place yet"
            text="We only show photos that are verified to be this place and licensed for reuse, or that an explorer took here and a person approved." />
        )}
        {gallery.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {gallery.map((g, i) => (
              <Pressable key={g.key} onPress={() => go(i)} accessibilityRole="button" accessibilityLabel={`Show photo ${i + 1}`} accessibilityState={{ selected: i === index }}
                style={{ borderRadius: 8, overflow: 'hidden', borderWidth: 2, borderColor: i === index ? G.accent : 'transparent', opacity: i === index ? 1 : 0.75 }}>
                <Image source={g.asset ?? { uri: g.uri }} style={{ width: 64, height: 48 }} contentFit="cover" cachePolicy="disk" />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <T variant="small" style={{ color: G.faint }}>{zoomed
          ? 'Drag to look around. Double-tap to zoom back out, then swipe for the next photo.'
          : `${gallery.length > 1 ? 'Swipe for the next photo. ' : ''}Double-tap or pinch to zoom. Tap Licence for each photo’s full size and terms.`}</T>
        {SHOW.community ? <Card style={{ gap: 8, backgroundColor: t.paper }}>
          <Row gap={8}><Ionicons name="camera" size={20} color={t.primary} /><T variant="displaySm" style={{ flex: 1 }}>Been here? Add your photo</T><StatusTag kind="test" /></Row>
          <T variant="small">Help others see why it’s worth the trip. A person checks every photo before it’s shown. In this test build it all stays on this phone.</T>
          <Button title="Add your photo" icon="add" kind="secondary" onPress={() => router.push({ pathname: '/photo-add', params: { p: placeParam(place) } })} />
        </Card> : null}
      </View>
    </ScrollView>
  );
}

function Arrow({ side, disabled, onPress, top }: { side: 'left' | 'right'; disabled: boolean; onPress: () => void; top: number }) {
  if (disabled) return null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={side === 'left' ? 'Previous photo' : 'Next photo'} hitSlop={8}
      style={{ position: 'absolute', top, [side]: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: G.chip, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={side === 'left' ? 'chevron-back' : 'chevron-forward'} size={24} color={G.text} />
    </Pressable>
  );
}
