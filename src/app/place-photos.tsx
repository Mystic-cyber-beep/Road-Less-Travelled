import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { Image } from 'expo-image';
import React, { useLayoutEffect } from 'react';
import { Alert, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusTag } from '../components/brand';
import { Button, Card, Row, T } from '../components/ui';
import { REPORT_REASONS } from '../core/gems';
import { PLACE_KINDS, placeLabel } from '../core/places';
import { reportContribution } from '../services/contributions';
import { placeFromParam, placeParam, usePlaceGallery } from '../services/placeGallery';
import { radius, useTheme } from '../theme';

/** All photos of one place: verified Wikimedia Commons photos first, then explorers' approved photos. */
export default function PlacePhotos() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { p } = useLocalSearchParams<{ p: string }>();
  const place = placeFromParam(p);
  const gallery = usePlaceGallery(place);
  const nav = useNavigation();
  useLayoutEffect(() => { if (place) nav.setOptions({ title: placeLabel(place) }); }, [p]);
  if (!place) return null;
  const kinds = [place.kind, ...(place.also ?? [])].map((k) => PLACE_KINDS[k].label).join(' · ');
  const w = Math.min(width, 640) - 32;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
      <T variant="eyebrow">{kinds}</T>
      {gallery.length ? gallery.map((g) => (
        <Card key={g.key} style={{ padding: 0, overflow: 'hidden' }}>
          <Image source={g.asset ?? { uri: g.uri }} style={{ width: w, height: w * 0.66 }} contentFit="cover" cachePolicy="disk" accessibilityLabel={`Photo of ${placeLabel(place)}`} />
          <View style={{ padding: 12, gap: 6 }}>
            {g.caption ? <T>{g.caption}</T> : null}
            <Row gap={8} style={{ justifyContent: 'space-between' }}>
              <T variant="small" style={{ flex: 1 }}>{g.credit}</T>
              {g.link ? (
                <Pressable onPress={() => Linking.openURL(g.link!)} accessibilityRole="link" accessibilityLabel="Open the photo’s page and licence" hitSlop={8}>
                  <Ionicons name="open-outline" size={18} color={t.primary} />
                </Pressable>
              ) : g.contributionId ? (
                <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Report this photo" onPress={() =>
                  Alert.alert('Report this photo', 'It will be hidden straight away while a person checks it.', [
                    ...REPORT_REASONS.slice(0, 4).map((r) => ({ text: r.label, onPress: () => reportContribution(g.contributionId!, r.key) })),
                    { text: 'Cancel', style: 'cancel' as const },
                  ])}>
                  <Ionicons name="flag-outline" size={18} color={t.muted} />
                </Pressable>
              ) : null}
            </Row>
          </View>
        </Card>
      )) : (
        <Card style={{ gap: 6 }}>
          <T style={{ fontWeight: '700' }}>No photos of this place yet</T>
          <T variant="small">We only show photos that are verified to be this place and licensed for reuse, or that an explorer took here and a person approved.</T>
        </Card>
      )}
      <Card style={{ gap: 8, backgroundColor: t.paper }}>
        <Row gap={8}><Ionicons name="camera" size={20} color={t.primary} /><T style={{ fontWeight: '800', flex: 1 }}>Been here? Add your photo</T><StatusTag kind="test" /></Row>
        <T variant="small">Help others see why it’s worth the trip. A person checks every photo before it’s shown. In this test build it all stays on this phone.</T>
        <Button title="Add your photo" icon="add" kind="secondary" onPress={() => router.push({ pathname: '/photo-add', params: { p: placeParam(place) } })} />
      </Card>
    </ScrollView>
  );
}
