import React from 'react';
import { Pressable, View } from 'react-native';
import { Figure, HAIR, SKIN, Tone, tonesOf } from '../core/figure';
import { SHOW } from '../config/release';
import { T } from './ui';

/** Skin and hair for your little person: one row of dots each. Nobody has to touch them. */
export function FigureTones({ figure, ink, onChange }: { figure: Figure; ink: string; onChange: (f: Figure) => void }) {
  const now = tonesOf(figure);
  const row = (label: string, list: readonly Tone[], on: number, pick: (i: number) => void) => (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <T cap={1.3} color={ink} style={{ width: 50, fontSize: 15, fontWeight: '800' }}>{label}</T>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flex: 1, flexDirection: 'row' }}>
        {list.map((x, i) => (
          <Pressable key={x.name} onPress={() => pick(i)} accessibilityRole="radio" accessibilityState={{ selected: on === i }} accessibilityLabel={`${label}: ${x.name}`}
            style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <View style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 3, borderColor: on === i ? ink : 'transparent', padding: 3 }}>
              <View style={{ flex: 1, borderRadius: 17, backgroundColor: x.color, borderWidth: 1, borderColor: ink + '55' }} />
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
  return (
    <View style={{ marginVertical: -4 }}>
      {row('Skin', SKIN, now.skin, (skin) => onChange({ ...figure, skin }))}
      {row('Hair', HAIR, now.hair, (hair) => onChange({ ...figure, hair }))}
      {SHOW.live ? <T color={ink} style={{ fontSize: 14, lineHeight: 19, marginTop: 2 }}>People you share live with see this too.</T> : null}
    </View>
  );
}
