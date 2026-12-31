import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { LonLat } from '../core/geo';
import { shortWords } from '../core/unlit';
import { useUnlit } from '../services/unlit';
import { BIG_FONT, cardShadow, useTheme } from '../theme';
import { NIGHT, UnlitScene, useNightEnding } from './UnlitScene';
import { trace } from '../services/trace';
import { T } from './ui';

/**
 * Today's unlit road as one row, for Home: `<UnlitCard width={width - 32} origin={here} />`. It looks after itself: the same
 * road all day, and nothing at all when there is none to offer or they said "Not today" (on its page). It never asks for
 * their position; without an `origin` it shows only what was already picked today. Nothing in it moves.
 */
export function UnlitCard({ width, origin }: { width: number; origin: LonLat | null }) {
  const { today } = useUnlit(origin), t = useTheme(), night = useNightEnding(), big = useWindowDimensions().fontScale > 1.3;
  if (!today || (today.state !== 'dark' && today.state !== 'lit')) return null;
  const { pick } = today, wait = today.state === 'dark' ? today.wait : undefined, waiting = today.state === 'lit' && today.fresh, day = today.state === 'lit' && !waiting, morning = day && !night, ink = morning ? '#0B2F34' : NIGHT.ink, art = big ? 84 : 104, H = 88;
  const top = wait === 'roads' ? 'You went! Waiting for the road map' : wait ? 'Saving your trip…' : waiting ? 'You went! See it light up' : day ? 'You lit this today' : 'Today’s unlit road';
  return (
    <Pressable testID="unlit-card" onPress={() => { trace('unlit-press'); router.push('/unlit'); }} accessibilityRole="button" accessibilityLabel={`${top}. ${pick.name}${today.state === 'dark' && !wait ? `, ${shortWords(pick)}` : ''}`}
      style={({ pressed }) => [{ width, minHeight: H, borderRadius: 18, flexDirection: 'row', alignItems: 'center', backgroundColor: morning ? '#FFF6E2' : NIGHT.panel }, cardShadow(t), pressed && { opacity: 0.9 }]}>
      <View style={{ width: art, alignSelf: 'stretch', borderTopLeftRadius: 18, borderBottomLeftRadius: 18, overflow: 'hidden', backgroundColor: morning ? '#F3E2BD' : NIGHT.land }}><UnlitScene pick={pick} width={art} height={H} horizon={16} base={86} lit={day} night={night} still /></View>
      <View style={{ flex: 1, paddingVertical: 9, paddingLeft: 14, gap: 1 }}>
        <T cap={1.5} color={morning ? ink : NIGHT.gold} style={{ fontWeight: '800', fontSize: 14, lineHeight: 19 }}>{top}</T>
        <T cap={1.5} color={ink} style={{ fontFamily: BIG_FONT, fontSize: pick.name.length > 17 ? 20 : 24, lineHeight: pick.name.length > 17 ? 25 : 29 }}>{pick.name}</T>
        {today.state === 'dark' && !wait ? <T cap={1.5} color={ink} style={{ fontWeight: '700', fontSize: 14, lineHeight: 19 }}>{shortWords(pick)}</T> : null}
      </View>
      <Ionicons name="chevron-forward" size={22} color={ink} style={{ marginHorizontal: 10 }} />
    </Pressable>
  );
}
