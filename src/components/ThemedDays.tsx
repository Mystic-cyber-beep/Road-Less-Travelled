import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { catalogue } from '../services/catalogue';
import { radius, useTheme } from '../theme';
import { T } from './ui';

const DAYS = [
  { theme: 'thrift', group: 'thrift', title: 'Thrifting day', text: 'Charity op shops and vintage, with a café stop', icon: 'shirt', color: '#A0527A', kinds: ['thrift'] },
  { theme: 'cafes', group: 'cafe', title: 'Cafés & foodie day', text: 'Local cafés, no chains; vegan and gluten-free filters', icon: 'cafe', color: '#8A5A3C', kinds: ['cafe'] },
  { theme: 'markets', group: 'markets', title: 'Markets & farm gates', text: 'Public markets and buying straight from the farm', icon: 'basket', color: '#6C8A2E', kinds: ['market', 'farm'] },
] as const;

/** First-class themed days: plan one, or browse the places in the catalogue. */
export function ThemedDays() {
  const t = useTheme();
  const places = catalogue().places;
  return (
    <View style={{ gap: 8 }}>
      <T variant="eyebrow" style={{ marginHorizontal: 20 }}>Themed days out</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
        {DAYS.map((d) => {
          const n = places.filter((p) => (d.kinds as readonly string[]).includes(p.kind)).length;
          return (
            <View key={d.theme} style={{ width: 220, borderRadius: radius.lg, backgroundColor: t.card, overflow: 'hidden', borderWidth: t.dark ? 1 : 0, borderColor: t.border }}>
              <Pressable onPress={() => router.push({ pathname: '/plan', params: { theme: d.theme } })} accessibilityRole="button" accessibilityLabel={`Plan a ${d.title}`}
                style={{ padding: 14, gap: 6 }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: d.color, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={d.icon as any} size={22} color="#fff" />
                </View>
                <T style={{ fontWeight: '800' }}>{d.title}</T>
                <T variant="small" numberOfLines={2}>{d.text}</T>
                <T variant="small" style={{ fontWeight: '800', color: t.primary }}>Plan a day →</T>
              </Pressable>
              <Pressable onPress={() => router.push({ pathname: '/catalogue', params: { group: d.group } })} accessibilityRole="button"
                style={{ paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderColor: t.border }}>
                <T variant="small" color={t.muted}>Browse {n} places in the catalogue</T>
              </Pressable>
            </View>
          );
        })}
        <Pressable onPress={() => router.push('/catalogue')} accessibilityRole="button"
          style={{ width: 160, borderRadius: radius.lg, backgroundColor: t.cardAlt, padding: 14, gap: 6, justifyContent: 'center' }}>
          <Ionicons name="library-outline" size={26} color={t.primary} />
          <T style={{ fontWeight: '800' }}>The whole catalogue</T>
          <T variant="small">{places.length} places · search and filter</T>
        </Pressable>
      </ScrollView>
    </View>
  );
}
