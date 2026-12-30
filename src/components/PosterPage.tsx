import { Ionicons } from '@expo/vector-icons';
import React, { useId, useMemo } from 'react';
import { ActivityIndicator, Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { SHOW } from '../config/release';
import { Look, LookId, lookFor, lookOf } from '../core/posterMap';
import { useMapStyle } from '../services/mapStyle';
import { posterFor } from '../services/posterMap';
import { useApp } from '../state/store';
import { BIG_FONT, useTheme } from '../theme';
import { IconName, T } from './ui';

/** Big, plain words. */
export const BIG = { fontFamily: BIG_FONT, fontSize: 42, lineHeight: 44, letterSpacing: -1.2 } as const;

/** What the poster look adds to its map: the lit line, the one big button and the paper it all sits on. */
const PAGE: Record<LookId, { line: string; edge: string; go: string; goInk: string; panel: string; ink: string; soft: string }> = {
  gulf: { line: '#E53A19', edge: '#FFFFFF', go: '#D43516', goInk: '#FFFFFF', panel: '#FFF8E8', ink: '#0E3438', soft: '#EADDBB' },
  red: { line: '#FFF3D9', edge: '#7A1E0C', go: '#FFF1DC', goInk: '#8E2A14', panel: '#FFF1DC', ink: '#33120A', soft: '#EBCFB0' },
  dark: { line: '#FFC24A', edge: '#0A1E18', go: '#FFC24A', goInk: '#1C2B22', panel: '#0E2922', ink: '#F1F6EA', soft: '#23493D' },
};
export interface Page { look: Look; mapStyle: string; /** when the everyday map can't be opened: a plainer one */ onMapFail?: () => void; /** how far its map leans back */ lean: number; line: string; edge: string; go: string; goInk: string; panel: string; ink: string; soft: string }
/**
 * The poster look that goes with the app's colours: Gulf by day and After dark at night, unless they chose Red Earth.
 * Where the poster maps aren't switched on yet (SHOW.posterMaps) the page keeps its look over the everyday map, lying flat.
 */
export function usePage(): Page {
  const palette = useApp((s) => s.palette), dark = useTheme().dark, { mapStyle: everyday, onDidFailLoadingMap } = useMapStyle(), id = lookFor(null, 'auto', palette, dark) ?? 'gulf';
  return useMemo(() => ({ look: lookOf(id), mapStyle: SHOW.posterMaps ? posterFor(id).mapStyle : everyday, onMapFail: onDidFailLoadingMap, lean: SHOW.posterMaps ? 1 : 0, ...PAGE[id] }), [id, everyday]);
}

/** The sky at the top of a poster, melting into the land. */
export function Sky({ width, height, fade = true }: { width: number; height: number; fade?: boolean }) {
  const { look } = usePage(), key = useId().replace(/\W/g, '');
  return useMemo((): React.ReactElement => (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width={width} height={height}>
        <Defs><LinearGradient id={`s${key}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={look.sky[0]} /><Stop offset="0.55" stopColor={look.sky[1]} /><Stop offset={fade ? '0.8' : '0.99'} stopColor={look.sky[2]} /><Stop offset="1" stopColor={look.sky[2]} stopOpacity={fade ? 0 : 1} />
        </LinearGradient></Defs>
        <Rect x="0" y="0" width={width} height={height} fill={`url(#s${key})`} />
      </Svg>
    </View>
  ), [width, height, fade, look, key]);
}

/** The one big button. */
export function Go({ title, icon, onPress, busy, disabled, hint, big }: { title: string; icon?: IconName; onPress: () => void; busy?: boolean; disabled?: boolean; hint?: string; big?: boolean }) {
  const c = usePage();
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={hint} accessibilityState={{ busy: !!busy, disabled: !!(disabled || busy) }}
      style={({ pressed }) => ({ minHeight: big ? 82 : 64, borderRadius: big ? 24 : 18, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: c.go, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: disabled ? 0.55 : pressed ? 0.88 : 1 })}>
      {busy ? <ActivityIndicator color={c.goInk} /> : icon ? <Ionicons name={icon} size={24} color={c.goInk} /> : null}
      <T cap={1.4} color={c.goInk} style={{ fontFamily: BIG_FONT, fontSize: big ? 34 : 21, lineHeight: big ? 40 : 27, flexShrink: 1, textAlign: 'center' }}>{title}</T>
    </Pressable>
  );
}
/** Quiet words that can be pressed. `ink` is what they sit on. */
export function Quiet({ title, onPress, ink, label, disabled }: { title: string; onPress: () => void; ink?: string; label?: string; disabled?: boolean }) {
  const c = usePage();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={{ disabled: !!disabled }} style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 10, opacity: disabled ? 0.5 : pressed ? 0.6 : 1 })}>
      <T style={{ fontWeight: '800', fontSize: 16, lineHeight: 22 }} color={ink ?? c.ink}>{title}</T>
    </Pressable>
  );
}
/** A few choices side by side, on paper, as on the first poster. */
export function Chips<K extends string>({ list, value, onPick }: { list: readonly (readonly [K, string, IconName?])[]; value: K; onPick: (k: K) => void }) {
  const c = usePage(), big = useWindowDimensions().fontScale > 1.3;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
      {list.map(([k, title, icon]) => (
        <Pressable key={k} onPress={() => onPick(k)} accessibilityRole="radio" accessibilityLabel={title} accessibilityState={{ checked: value === k }}
          style={({ pressed }) => ({ flexGrow: 1, minHeight: 50, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: c.panel, borderWidth: 3, borderColor: value === k ? c.go : c.panel, opacity: pressed ? 0.8 : 1 })}>
          {icon && !big ? <Ionicons name={icon} size={19} color={c.ink} /> : null}
          <T cap={1.4} color={c.ink} style={{ fontWeight: '800', fontSize: 16, lineHeight: 21 }}>{title}</T>
        </Pressable>
      ))}
    </View>
  );
}
