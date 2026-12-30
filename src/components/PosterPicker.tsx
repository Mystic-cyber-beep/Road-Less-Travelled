import React from 'react';
import { Pressable, View } from 'react-native';
import { POSTER_MAPS } from '../config/release';
import { LOOKS, Look } from '../core/posterMap';
import { setPoster, usePosterChoice } from '../services/posterMap';
import { radius, useTheme } from '../theme';
import { Section, T } from './ui';

/** Profile › Map appearance: which poster map. Nothing at all in a build without them. */
export function PosterPicker() {
  const t = useTheme(), now = usePosterChoice();
  if (!POSTER_MAPS) return null;
  const card = (id: Look['id'] | 'plain', name: string, blurb: string, l: Look | null) => (
    <Pressable key={id} onPress={() => { setPoster(id).catch(() => {}); }} accessibilityRole="radio" accessibilityState={{ selected: now === id }} accessibilityLabel={`${name}. ${blurb}`}
      style={{ minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: now === id ? t.primary : t.border, backgroundColor: now === id ? t.primary + '14' : t.card }}>
      <View style={{ width: 84, height: 56, borderRadius: 10, overflow: 'hidden', backgroundColor: l?.land ?? '#EFEBDF' }}>
        <View style={{ position: 'absolute', left: -18, top: -16, width: 52, height: 90, borderRadius: 26, backgroundColor: l?.sea ?? '#A9CCDA', transform: [{ rotate: '14deg' }] }} />
        <View style={{ position: 'absolute', left: 30, top: 30, width: 70, height: 3, backgroundColor: l?.major ?? '#FFFFFF', transform: [{ rotate: '-12deg' }] }} />
        <View style={{ position: 'absolute', left: 48, top: -6, width: 9, height: 70, borderRadius: 5, backgroundColor: l?.travel.driving ?? '#D9622B', borderWidth: 2, borderColor: l?.travelEdge ?? '#FFFFFF', transform: [{ rotate: '22deg' }] }} />
      </View>
      <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }}>{name}</T><T variant="small">{blurb}</T></View>
    </Pressable>
  );
  return (
    <Section title="Map look"><View style={{ gap: 10, marginBottom: 14 }}>
      {LOOKS.map((l) => card(l.id, l.name, l.blurb, l))}
      {card('plain', 'Everyday map', 'The map as it was, light or dark with the app', null)}
    </View></Section>
  );
}
