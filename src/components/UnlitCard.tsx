import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { LonLat } from '../core/geo';
import { goWords } from '../core/unlit';
import { useReduceMotion } from '../services/reduceMotion';
import { notToday, useUnlit, Unlit } from '../services/unlit';
import { BIG_FONT, cardShadow, useTheme } from '../theme';
import { Quiet } from './PosterPage';
import { NIGHT, UnlitScene } from './UnlitScene';
import { BigTitle, T } from './ui';

/**
 * Today's unlit road, for Home or Discover: `<UnlitCard width={width - 32} origin={here} />`. It looks after itself: the
 * same road all day wherever it is put, nothing at all when there is no road to offer or they said "Not today". It never
 * asks for their position; without an `origin` it shows only what was already picked today.
 */
export function UnlitCard({ width, origin }: { width: number; origin: LonLat | null }) {
  const { today } = useUnlit(origin);
  return today && (today.state === 'dark' || today.state === 'lit') ? <Card today={today} width={width} /> : null;
}

function Card({ today, width }: { today: Extract<Unlit, { state: 'dark' | 'lit' }>; width: number }) {
  const t = useTheme(), still = useReduceMotion(), { pick } = today, W = Math.min(width, 560), [words, setWords] = useState(0),
    // the land starts below the words, however big they are
    base = Math.max(330, W * 1.12), horizon = Math.round(Math.max(base * 0.49, words + 26)), H = Math.round(horizon + base * 0.51), lit = today.state === 'lit', waiting = lit && today.fresh;
  // the moment itself is on the page: until it is watched, the card stays dark and says there is something to see
  const day = lit && !waiting, ink = day ? '#0B2F34' : NIGHT.ink;
  const top = waiting ? 'You went down it' : day ? 'You lit this today' : 'Today’s unlit road', under = waiting ? 'Come and see it light up.' : day ? 'It’s on your map now, for good.' : goWords(pick);
  const button = waiting ? 'Light it up' : day ? 'See it again' : 'Go and light it up';
  return (
    <View style={{ width: W, alignSelf: 'center' }}>
      <Pressable testID="unlit-card" onPress={() => router.push('/unlit')} accessibilityRole="button" accessibilityLabel={`${top}. ${pick.name}. ${under}`} accessibilityHint={lit ? undefined : 'Shows the way'}
        style={({ pressed }) => [{ height: H, borderRadius: 26, backgroundColor: NIGHT.land }, cardShadow(t), pressed && { transform: [{ scale: 0.99 }] }]}>
        <View style={{ borderRadius: 26, overflow: 'hidden' }}><UnlitScene pick={pick} width={W} height={H} horizon={horizon} base={horizon + base * 0.28} lit={day} still={still} figure={54} /></View>
        <View onLayout={(e) => setWords(Math.round(e.nativeEvent.layout.height))} style={{ position: 'absolute', left: 20, right: 20, top: 18, gap: 2 }}>
          <T cap={1.3} color={ink} style={{ fontWeight: '800', fontSize: 16, lineHeight: 21 }}>{top}</T>
          <BigTitle width={W - 40} max={46} lines={2} color={ink}>{pick.name}</BigTitle>
          <T cap={1.3} color={ink} style={{ fontWeight: '700', fontSize: 16, lineHeight: 22 }}>{under}</T>
        </View>
        <View style={{ position: 'absolute', left: 14, right: 14, bottom: 14, minHeight: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center', padding: 8, backgroundColor: day ? '#D43516' : NIGHT.gold }}>
          <T cap={1.3} center color={day ? '#FFFFFF' : NIGHT.goldInk} style={{ fontFamily: BIG_FONT, fontSize: 20, lineHeight: 26 }}>{button}</T>
        </View>
      </Pressable>
      {lit ? null : <View style={{ alignSelf: 'center', marginTop: 2 }}><Quiet title="Not today" label="Not today. Puts this away until tomorrow" ink={t.text} onPress={() => { notToday().catch(() => {}); }} /></View>}
    </View>
  );
}
