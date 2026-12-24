import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Pressable, ScrollView, Switch, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Patch, Topo } from '../components/art';
import { StatusTag } from '../components/brand';
import { Button, Card, Row, T } from '../components/ui';
import { FREE_FEATURES, WANDERER_FEATURES, WANDERER_PRICE, setWandererPreview, useWanderer } from '../services/wanderer';
import { radius, useTheme } from '../theme';

/** What Wanderer would add, next to what stays free. No purchase is possible: billing isn't built. */
export default function WandererScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const on = useWanderer();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
      <StatusBar style="light" />
      <View style={{ backgroundColor: '#1F3B2E', paddingTop: insets.top + 12, paddingBottom: 28, paddingHorizontal: 20, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden' }}>
        <Topo width={width} height={420} seed={17} color="#F2D59A" opacity={0.14} hills={4} rings={8} />
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#ffffff22', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </Pressable>
        <View style={{ alignItems: 'center', marginTop: 4 }}>
          <Patch motif="compass" palette="gold" shape="hex" size={120} />
          <T style={{ color: '#F2C46D', fontSize: 12, fontWeight: '800', letterSpacing: 1.8, marginTop: 10 }}>ROAD LESS TRAVELLED</T>
          <T style={{ color: '#fff', fontFamily: 'Barlow_700Bold', fontSize: 38, lineHeight: 44 }}>Wanderer</T>
          <T center style={{ color: '#ffffffd9', marginTop: 6, maxWidth: 330 }}>
            For people who make a habit of adventure: plans built around how long you have, and a richer picture of where you’ve been.
          </T>
          <View style={{ marginTop: 16, backgroundColor: '#ffffff14', borderRadius: radius.lg, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center' }}>
            <T style={{ color: '#fff', fontFamily: 'BarlowCondensed_700Bold', fontSize: 26 }}>{WANDERER_PRICE.month}<T style={{ color: '#ffffffcc', fontSize: 15 }}> / month</T></T>
            <T style={{ color: '#ffffffcc', fontSize: 13 }}>or {WANDERER_PRICE.year} a year · {WANDERER_PRICE.trialDays}-day free trial</T>
            <T style={{ color: '#F2C46D', fontSize: 11.5, fontWeight: '700', marginTop: 4 }}>PROPOSED PRICE · NOT ON SALE YET</T>
          </View>
        </View>
      </View>

      <View style={{ padding: 16, gap: 14 }}>
        <Card style={{ gap: 10, borderWidth: 2, borderColor: '#8B5CF6' }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '800' }}>Try Wanderer in this test build</T>
              <T variant="small">Free preview for testing. There’s no payment in the app and nothing can be charged.</T>
            </View>
            <Switch value={on} onValueChange={setWandererPreview} trackColor={{ true: '#8B5CF6', false: t.border }} thumbColor="#fff" />
          </Row>
        </Card>

        <T variant="label" style={{ marginTop: 6 }}>What Wanderer adds</T>
        {WANDERER_FEATURES.map((f) => (
          <Pressable key={f.title} disabled={!f.route} onPress={() => f.route && router.push(f.route as any)}
            style={({ pressed }) => [{ flexDirection: 'row', gap: 14, backgroundColor: t.card, borderRadius: radius.lg, padding: 14, opacity: f.status === 'planned' ? 0.85 : 1, borderWidth: t.dark ? 1 : 0, borderColor: t.border }, pressed && { opacity: 0.7 }]}>
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: f.status === 'preview' ? '#E8902A22' : t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={f.icon as any} size={22} color={f.status === 'preview' ? '#C46F12' : t.muted} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }} gap={8}>
                <T style={{ fontWeight: '800', flex: 1 }}>{f.title}</T>
                <StatusTag kind={f.status} />
              </Row>
              <T variant="small">{f.text}</T>
              {f.route ? <T variant="small" color={t.primary} style={{ fontWeight: '700' }}>{on ? 'Open ›' : 'See how it works ›'}</T> : null}
            </View>
          </Pressable>
        ))}

        <T variant="label" style={{ marginTop: 6 }}>Always free</T>
        <Card style={{ gap: 10 }}>
          {FREE_FEATURES.map((f) => (
            <Row key={f} gap={10}><Ionicons name="checkmark-circle" size={20} color={t.primary} /><T style={{ flex: 1 }}>{f}</T></Row>
          ))}
          <T variant="small" style={{ marginTop: 4 }}>
            If Wanderer ever lapses, nothing you’ve made is locked away: journeys, places, photos and patches stay visible, backed up and exportable.
          </T>
        </Card>

        <Button title="Not yet available to buy" icon="lock-closed" kind="secondary" disabled />
        <T variant="small" center>Pricing and the free/paid split are proposals for review. In-app purchase isn’t built in this version.</T>
      </View>
    </ScrollView>
  );
}
