import { router } from 'expo-router';
import React, { ReactNode } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { walkerOf } from '../core/vehicleMarkers';
import { useLook } from '../services/mapLook';
import { useWanderer } from '../services/wanderer';
import { useApp } from '../state/store';
import { BigButton } from './BigButton';
import { LittleScene, usePoster } from './LittleScene';
import { BigTitle, T } from './ui';

/** Shows a Wanderer feature to people who have it; otherwise says what it does and where to get it. */
export function WandererGate({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const on = useWanderer(), c = usePoster(), { width, height } = useWindowDimensions();
  const look = useLook(), color = useApp((s) => s.me.color), me = walkerOf(look);
  if (on) return <>{children}</>;
  return (
    <ScrollView bounces={false} style={{ backgroundColor: c.panel }} contentContainerStyle={{ flexGrow: 1 }}>
      <LittleScene width={width} height={Math.round(Math.max(230, Math.min(380, height * 0.4)))} horizon={0.36} feet={0.92} marker={me === 'dot' ? 'walk' : me} color={color} />
      <View style={{ padding: 20, gap: 12 }}>
        <T color={c.ink} style={{ fontSize: 15, lineHeight: 21, fontWeight: '700' }}>Part of Wanderer</T>
        <BigTitle color={c.ink} max={42} lines={3}>{title}</BigTitle>
        <T color={c.ink} style={{ fontSize: 17, lineHeight: 24, fontWeight: '600' }}>{text}</T>
        <View style={{ height: 4 }} />
        <BigButton title="See what Wanderer adds" onPress={() => router.push('/wanderer')} />
        <T center color={c.ink} style={{ fontSize: 15, lineHeight: 21 }}>Recording, your map and everything you’ve saved stay free.</T>
      </View>
    </ScrollView>
  );
}
