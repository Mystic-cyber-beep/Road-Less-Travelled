import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useState } from 'react';
import { Linking, Pressable, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { DIETS, DIET_IDS, Diet, KITCHEN, can, dietLine } from '../core/eat';
import { foodNeeds } from '../services/foodNeeds';
import { toast, useApp } from '../state/store';
import { PinButton } from './PinButton';
import { usePoster } from './LittleScene';
import { usePanelTheme } from './nightPanels';
import { Button, Row, T } from './ui';

/** What they set, read again whenever the page is opened. */
export function useFoodNeeds(): [Diet[], (l: Diet[]) => void] {
  const [needs, setNeeds] = useState<Diet[]>([]), me = useApp((s) => s.me.id);
  useFocusEffect(useCallback(() => { let on = true; foodNeeds().then((l) => { if (on) setNeeds((was) => (was.join() === l.join() ? was : l)); }); return () => { on = false; }; }, [me]));
  return [needs, setNeeds];
}

/** Any of them, all of them, or none. Two to a row, or one where the words are big. */
export function NeedsPicker({ needs, onChange }: { needs: Diet[]; onChange: (l: Diet[]) => void }) {
  const c = usePoster(), { fontScale } = useWindowDimensions(), big = fontScale > 1.1;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {DIET_IDS.map((d) => {
        const on = needs.includes(d);
        return (
          <Pressable key={d} testID={`needs-${d}`} onPress={() => onChange(on ? needs.filter((x) => x !== d) : [...needs, d])} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={DIETS[d].label}
            style={({ pressed }) => ({ minHeight: 58, flexBasis: big ? '100%' : '45%', flexGrow: 1, borderRadius: 18, borderWidth: 3, borderColor: on ? c.go : 'transparent', backgroundColor: c.soft, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 6, opacity: pressed ? 0.8 : 1 })}>
            <T cap={1.5} color={c.ink} style={{ flex: 1, fontSize: 17, lineHeight: 23, fontWeight: '800' }}>{DIETS[d].label}</T>
            <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={c.ink} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** On the map, under the name of somewhere to eat: what it says of their needs, keeping it, ringing it, its own page. */
export function EatCard({ at }: { at: { name: string; lonlat: [number, number]; eat: NonNullable<import('../services/placeSearch').FoundPlace['eats']>; id: string } }) {
  const t = usePanelTheme(), [needs] = useFoodNeeds(), { eat } = at, line = dietLine(eat.diet, needs);
  const gf = needs.includes('gluten_free') && can(eat.diet, 'gluten_free') === 'yes', go = (url: string, no: string) => Linking.openURL(url).catch(() => toast(no, 'alert-circle'));
  return (
    <>
      {line ? <T variant="small" color={t.text} style={{ fontWeight: '700' }}>{`${line}.${/Doesn’t/.test(line) ? ' Ring first.' : ''}${gf ? ` ${KITCHEN}` : ''}`}</T> : null}
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <PinButton size="md" title="Pin it" source={{ kind: 'place', place: { id: at.id, kind: (eat.is === 'Café' ? 'cafe' : 'area') as 'cafe', name: at.name, lonlat: at.lonlat, source: 'osm', info: {} } }} />
        {eat.phone ? <Button title="Ring" icon="call" kind="secondary" label={`Ring ${at.name}, ${eat.phone}`} onPress={() => go(`tel:${eat.phone!.replace(/[^\d+]/g, '')}`, `Their number is ${eat.phone}`)} /> : null}
        {eat.web ? <Button title="Website" icon="globe-outline" kind="secondary" onPress={() => go(eat.web!, 'That page couldn’t be opened')} /> : null}
      </Row>
    </>
  );
}
