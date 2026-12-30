import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Linking, Pressable, View } from 'react-native';
import type { Closure } from '../services/closures';
import { radius, useTheme } from '../theme';
import { Button, Row, T } from './ui';

/**
 * Before the way to somewhere closed: that it is closed, by whose word, and somewhere else to go. No route is offered.
 * (The richer note with what is open and close by, ClosedNote, takes this one's place when it joins the main line.)
 */
export function ClosedFirst({ shut }: { shut: Closure }) {
  const t = useTheme(), day = new Date(`${shut.checked.slice(0, 10)}T00:00:00`);
  return (
    <View style={{ gap: 14 }}>
      <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 16, gap: 8 }}>
        <Row gap={10} style={{ alignItems: 'center' }}><Ionicons name="time-outline" size={26} color={t.accentText} /><T variant="h2" style={{ flex: 1 }}>Closed for now</T></Row>
        <T style={{ lineHeight: 22 }}>{shut.note}</T>
        <Pressable onPress={() => { Linking.openURL(shut.page).catch(() => {}); }} accessibilityRole="link" accessibilityLabel="See the official page" style={{ minHeight: 44, justifyContent: 'center' }}>
          <T variant="small">{`Checked ${day.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}. `}<T variant="small" color={t.primary} style={{ fontWeight: '800' }}>See the official page</T></T>
        </Pressable>
      </View>
      <Button title="Find somewhere open" icon="compass" size="lg" onPress={() => router.replace('/gem-nearby')} />
    </View>
  );
}
