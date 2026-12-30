import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { PosterPicker } from '../components/PosterPicker';
import { SHOW } from '../config/release';
import { MarkerBadge } from '../components/LiveParts';
import { FigureTones } from '../components/FigureTones';
import { Card, Section, T, ToggleRow } from '../components/ui';
import { Figure, WHO, WHO_LABEL, personId } from '../core/figure';
import { MARKERS, MARKER_LABEL, Marker, MarkerId, RESTS, Rest, WALKERS, onFoot, walkerOf } from '../core/vehicleMarkers';
import { setLook, useLook } from '../services/mapLook';
import { useApp } from '../state/store';
import { radius, useTheme } from '../theme';

/** Profile › Map appearance: how you look on the map. Drawing only: recording isn't touched. */
export default function MapLookScreen() {
  const t = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const across = width / fontScale < 260 ? '47%' : '30.5%'; // two across when large text needs the room
  const look = useLook();
  const color = useApp((s) => s.me.color);
  const tile = (key: string, m: Marker, on: boolean, pick: () => void, said: string, label?: string, size = 60) => (
    <Pressable key={key} onPress={pick} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={said}
      style={{ width: across, alignItems: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 4, borderRadius: radius.md, borderWidth: 2, borderColor: on ? t.primary : t.border, backgroundColor: on ? t.primary + '14' : t.card }}>
      <MarkerBadge marker={m} color={color} size={size} who={false} />
      {label ? <T style={{ fontSize: 13, fontWeight: '700' }} cap={1.3} center numberOfLines={3}>{label}</T> : null}
    </Pressable>
  );
  const grid = (ids: MarkerId[], value: MarkerId, on: (m: MarkerId) => void, seen: (m: MarkerId) => Marker = (m) => m) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{ids.map((m) => tile(m, seen(m), value === m, () => on(m), MARKER_LABEL[m], MARKER_LABEL[m]))}</View>
  );
  // the older figure stays here for people who had it: changing is a choice, and so is changing back
  const [hadOld] = React.useState(!look.figure), old = hadOld || !look.figure;
  const carry = WALKERS.find((m) => m === look.walk) ?? 'walk', set = (figure: Figure | null) => { setLook({ figure, walk: carry }).catch(() => {}); };
  const me = walkerOf(look);
  const restLabel: Record<Rest, string> = { auto: 'Automatic', walk: 'Always me, on foot', drive: 'Always my vehicle', dot: 'Simple dot' };
  const rests = RESTS.filter((r) => r !== 'dot' || (look.walk !== 'dot' && look.drive !== 'dot'));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      {SHOW.posterMaps ? <Section title="Map look"><PosterPicker /></Section> : null}
      <T>Your marker faces the way you’re heading and keeps still when you stop. People you share with see the same one.</T>
      <Section title="This is me">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }} accessibilityRole="radiogroup">
          {WHO.map((who) => { const f: Figure = { skin: null, hair: null, ...look.figure, who }; return tile(who, personId(f, carry), look.figure?.who === who, () => set(f), WHO_LABEL[who], undefined, 84); })}
          {old ? tile('old', carry, !look.figure, () => set(null), 'The figure you had before', undefined, 84) : null}
        </View>
        {look.figure ? <View style={{ marginTop: 14 }}><FigureTones figure={look.figure} ink={t.text} onChange={set} /></View> : null}
      </Section>
      <Section title="When I drive">{grid(MARKERS.filter((m) => !onFoot(m)), look.drive, (m) => { setLook({ drive: m }).catch(() => {}); })}</Section>
      <Section title="When I walk">{grid([...WALKERS, 'dot'], look.walk, (m) => { setLook({ walk: m }).catch(() => {}); }, (m) => (look.figure ? walkerOf({ ...look, walk: m }) : m))}</Section>
      <Section title="When I’m not recording">
        <T variant="small" style={{ marginBottom: 10 }}>Automatic shows your vehicle for a little while after you park, then you on foot.</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }} accessibilityRole="radiogroup">
          {rests.map((r) => (
            <Pressable key={r} onPress={() => { setLook({ rest: r }).catch(() => {}); }} accessibilityRole="radio" accessibilityState={{ selected: look.rest === r }} accessibilityLabel={r === 'auto' ? 'Automatic: your vehicle just after you park, then you on foot' : restLabel[r]}
              style={{ width: '47%', flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: look.rest === r ? t.primary : t.border, backgroundColor: look.rest === r ? t.primary + '14' : t.card }}>
              {r === 'auto' ? <Ionicons name="sparkles-outline" size={26} color={t.primary} style={{ width: 40, textAlign: 'center' }} /> : <MarkerBadge marker={r === 'walk' ? me : r === 'drive' ? look.drive : 'dot'} color={color} size={40} who={false} />}
              <T style={{ flex: 1, fontSize: 13, fontWeight: '700' }} cap={1.3}>{restLabel[r]}</T>
            </Pressable>
          ))}
        </View>
      </Section>
      <Section title="Trail">
        <Card style={{ paddingVertical: 4 }}>
          <ToggleRow icon="analytics" title="Trail behind me" subtitle="Little puffs when you drive, footsteps when you walk, along the way you really went. While recording" value={look.trail} onChange={(v) => { setLook({ trail: v }).catch(() => {}); }} />
        </Card>
      </Section>
    </ScrollView>
  );
}
