import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Divider, T } from '../components/ui';
import { Place, searchPlaces } from '../services/geocode';
import { mapState } from '../state/mapState';
import { store } from '../state/store';
import { radius, useTheme } from '../theme';

export default function SearchScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    const my = ++seq.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const r = await searchPlaces(q, mapState.userPos ?? mapState.center);
        if (my === seq.current) setResults(r);
      } catch {
        if (my === seq.current) setError('Search needs an internet connection.');
      } finally {
        if (my === seq.current) setLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [q]);

  const choose = (p: Place) => {
    store.set({ destination: { name: p.name, detail: p.detail, lonlat: p.lonlat, bbox: p.bbox } });
    router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, gap: 8 }}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityLabel="Back" style={{ padding: 6 }}>
          <Ionicons name="arrow-back" size={24} color={t.text} />
        </Pressable>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: t.card, borderRadius: radius.pill, paddingHorizontal: 16, height: 50, borderWidth: 1, borderColor: t.border, gap: 8 }}>
          <Ionicons name="search" size={20} color={t.muted} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            placeholder="Town, beach, address, lookout…"
            placeholderTextColor={t.muted}
            returnKeyType="search"
            style={{ flex: 1, color: t.text, fontSize: 17 }}
          />
          {loading ? <ActivityIndicator color={t.primary} /> : q ? (
            <Pressable onPress={() => setQ('')} hitSlop={10}><Ionicons name="close-circle" size={20} color={t.muted} /></Pressable>
          ) : null}
        </View>
      </View>
      {error ? <T variant="small" center style={{ marginTop: 20 }}>{error}</T> : null}
      <FlatList
        style={{ marginTop: 12 }}
        keyboardShouldPersistTaps="handled"
        data={results}
        keyExtractor={(p) => p.id}
        ItemSeparatorComponent={() => <View style={{ marginLeft: 64 }}><Divider /></View>}
        ListEmptyComponent={
          q.trim().length < 2 ? (
            <View style={{ padding: 24, gap: 8 }}>
              <T variant="small" center>Search anywhere in the world. Pick a result to see which roads around it you’ve explored, then navigate there or plan an exploration route.</T>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => choose(item)} accessibilityRole="button" accessibilityLabel={`Go to ${item.name}${item.detail ? `, ${item.detail}` : ''}`} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 14 }, pressed && { backgroundColor: t.cardAlt }]}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={iconFor(item.kind)} size={18} color={t.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '600' }} numberOfLines={1}>{item.name}</T>
              {item.detail ? <T variant="small" numberOfLines={1}>{item.detail}</T> : null}
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

function iconFor(kind: string): any {
  if (/beach|bay|coast/.test(kind)) return 'umbrella';
  if (/waterfall|water|river|lake/.test(kind)) return 'water';
  if (/viewpoint|peak|hill|mountain/.test(kind)) return 'triangle';
  if (/park|forest|wood|reserve/.test(kind)) return 'leaf';
  if (/town|city|village|suburb|hamlet|locality/.test(kind)) return 'business';
  if (/house|residential|street|road/.test(kind)) return 'home';
  return 'location';
}
