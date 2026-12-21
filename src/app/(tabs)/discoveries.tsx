import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Chip, Empty, Row, T } from '../../components/ui';
import { CATEGORIES, Discovery, categoryOf, listDiscoveries } from '../../services/discoveries';
import { getHere } from '../../services/exploreActions';
import { familyDiscoveries } from '../../services/sync';
import { store, useApp } from '../../state/store';
import { fmtDate, radius, useTheme } from '../../theme';

export default function Discoveries() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const version = useApp((s) => s.dataVersion);
  const members = useApp((s) => s.members);
  const [items, setItems] = useState<Discovery[]>([]);
  const [family, setFamily] = useState<any[]>([]);
  const [cat, setCat] = useState<string | null>(null);
  const [showFamily, setShowFamily] = useState(false);

  useFocusEffect(useCallback(() => {
    listDiscoveries().then(setItems).catch(() => {});
    familyDiscoveries().then(setFamily).catch(() => {});
  }, [version]));

  const famItems: Discovery[] = family.map((d) => {
    const m = members.find((x) => x.userId === d.user_id);
    return { ...d, visited_at: Date.parse(d.visited_at), photos: (d.photos ?? []).map((p: string) => ({ remote: p })), mine: false, ownerName: m?.name, ownerColor: m?.color };
  });
  const list = (showFamily ? famItems : items).filter((d) => !cat || d.category === cat);

  const addHere = async () => {
    const here = await getHere();
    router.push({ pathname: '/discovery/[id]', params: { id: 'new', ...(here ? { lat: String(here[1]), lon: String(here[0]) } : {}) } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList
        data={list}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: 120, gap: 12 }}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 4 }}>
            <T variant="title">Discoveries</T>
            {family.length ? (
              <Row gap={8}>
                <Chip label="Mine" selected={!showFamily} onPress={() => setShowFamily(false)} />
                <Chip label="Family’s" icon="people" selected={showFamily} onPress={() => setShowFamily(true)} />
              </Row>
            ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <Chip label="All" selected={!cat} onPress={() => setCat(null)} />
              {CATEGORIES.map((c) => <Chip key={c.id} label={c.label} icon={c.icon as any} selected={cat === c.id} color={c.color} onPress={() => setCat(cat === c.id ? null : c.id)} />)}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={
          <Empty icon="diamond" title={showFamily ? 'Nothing shared yet' : 'Your treasure map is empty'}
            text={showFamily ? 'Discoveries your family share will show up here.' : 'Save beaches, waterfalls, lookouts and hidden gems. Tip: long-press anywhere on the map to save that spot.'} />
        }
        renderItem={({ item }) => <DiscoveryCard d={item} />}
      />
      <View style={{ position: 'absolute', bottom: 16, left: 16, right: 16 }}>
        <Button title="Save a place here" icon="add-circle" size="lg" onPress={addHere} />
      </View>
    </View>
  );
}

function DiscoveryCard({ d }: { d: Discovery }) {
  const t = useTheme();
  const c = categoryOf(d.category);
  const photo = d.photos.find((p) => p.local)?.local;
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }} onPress={() => router.push({ pathname: '/discovery/[id]', params: { id: d.id, ...(d.mine ? {} : { family: '1' }) } })}>
      <Row gap={0} style={{ alignItems: 'stretch' }}>
        {photo ? (
          <Image source={{ uri: photo }} style={{ width: 96, minHeight: 96 }} contentFit="cover" />
        ) : (
          <View style={{ width: 96, minHeight: 96, backgroundColor: c.color + '22', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={c.icon as any} size={34} color={c.color} />
          </View>
        )}
        <View style={{ flex: 1, padding: 14, gap: 3 }}>
          <Row gap={6}>
            <View style={{ backgroundColor: c.color, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
              <T variant="small" color="#fff" style={{ fontWeight: '700', fontSize: 11 }}>{c.label}</T>
            </View>
            {d.ownerName ? <T variant="small" color={d.ownerColor}>{d.ownerName}</T> : null}
          </Row>
          <T style={{ fontWeight: '700' }} numberOfLines={1}>{d.title}</T>
          {d.note ? <T variant="small" numberOfLines={2}>{d.note}</T> : null}
          <T variant="small">{fmtDate(d.visited_at)}</T>
        </View>
        <Pressable
          accessibilityLabel="Show on map"
          onPress={() => { store.set({ focus: { lonlat: [d.lon, d.lat], zoom: 15, at: Date.now() } }); router.navigate('/'); }}
          style={{ justifyContent: 'center', paddingHorizontal: 14 }}
        >
          <Ionicons name="map" size={22} color={t.primary} />
        </Pressable>
      </Row>
    </Card>
  );
}
