import { Ionicons } from '@expo/vector-icons';
import React, { useId, useMemo } from 'react';
import { ActivityIndicator, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { SHOW } from '../config/release';
import { Look, LookId, NIGHT, SUNDOWN, contrast, lookFor, skyLook } from '../core/posterMap';
import { useMapStyle } from '../services/mapStyle';
import { posterFor } from '../services/posterMap';
import { useApp } from '../state/store';
import { BIG_FONT, useMapsDark, useSky, useTheme } from '../theme';
import { useStatusBar } from './brand';
import { Button, IconName, T } from './ui';

/** Big, plain words. */
export const BIG = { fontFamily: BIG_FONT, fontSize: 42, lineHeight: 44, letterSpacing: -1.2 } as const;

/** What the poster look adds to its map: the lit line and its edge. Buttons and paper are the app's own colours. */
const PAGE: Record<LookId | 'night', { line: string; edge: string }> = {
  gulf: { line: '#E53A19', edge: '#FFFFFF' },
  red: { line: '#FFF3D9', edge: '#7A1E0C' },
  dark: { line: '#FFC24A', edge: '#0A1E18' },
  night: { line: '#FFC24A', edge: '#0B2230' },
};
export interface Page { look: Look; /** the look of a drawn scene (LittleScene), for words that stand on its sky: night when the app is dark */ scene: Look; mapStyle: string; /** when the everyday map can't be opened: a plainer one */ onMapFail?: () => void; /** how far its map leans back */ lean: number; line: string; edge: string; go: string; goInk: string; panel: string; ink: string; soft: string }
/**
 * The poster look that goes with the app's colours: Gulf by day and the last light after sunset at night, unless they chose Red Earth or After dark.
 * Where the poster maps aren't switched on yet (SHOW.posterMaps) the page keeps its look over the everyday map, lying flat.
 */
export function usePage(): Page {
  const t = useTheme(), palette = useApp((s) => s.palette), dark = useMapsDark(), { mapStyle: everyday, onDidFailLoadingMap } = useMapStyle(), id = lookFor(null, palette, dark) ?? 'gulf';
  return useMemo(() => ({ look: posterFor(id, dark).look, scene: skyLook(palette, t.dark), mapStyle: SHOW.posterMaps ? posterFor(id, dark).mapStyle : everyday, onMapFail: onDidFailLoadingMap, lean: SHOW.posterMaps ? 1 : 0, ...PAGE[id], go: t.cta, goInk: t.ctaText, panel: t.bg, ink: t.text, soft: t.cardAlt }), [id, dark, palette, everyday, t]);
}

/** Where a page's title starts, under the phone's own strip at the top. */
export const PAGE_TOP = 12;
/**
 * The one sky at the top of every page. `words` is how far down things stand on it (from the top of the screen): that far it is sky, and
 * under it, it goes into the page's own ground. Where the page's own ink could be read on the sky it takes `fade` to do that; where it
 * couldn't (a dark sky over light paper) it is one plain sky to the end of the words, then a clean edge. It has to be the first thing in what it is behind.
 */
const SKY_PAD = 12; // plain sky under the last of the words
export function PageSky({ words, fade = 120, ground, over }: { words: number; fade?: number; /** it is over a map: it fades to nothing */ over?: boolean; /** the page's ground, when it isn't paper */ ground?: string }) {
  const { sky } = useSky(), t = useTheme(), top = useSafeAreaInsets().top, key = useId().replace(/\W/g, ''), to = ground ?? t.bg;
  const soft = !!ground || contrast(t.text, sky[1]) >= 4.5, h = Math.round(soft ? words + fade : words + SKY_PAD);
  if (!soft) return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: h, backgroundColor: sky[0] }} />;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: h }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width="100%" height={h}>
        <Defs><LinearGradient id={`p${key}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={sky[0]} /><Stop offset={Math.min(0.9, top / h)} stopColor={sky[0]} /><Stop offset={Math.min(0.95, words / h)} stopColor={sky[1]} /><Stop offset="1" stopColor={over ? sky[1] : to} stopOpacity={over ? 0 : 1} />
        </LinearGradient></Defs>
        <Rect x="0" y="0" width="100%" height={h} fill={`url(#p${key})`} />
      </Svg>
    </View>
  );
}
/** How much is under the words before the page's own things may start: nothing, where they can be read on the sky as well. */
export function useSkyFoot(): number { const { sky } = useSky(), t = useTheme(); return contrast(t.text, sky[1]) >= 4.5 ? 0 : 28; }
/** The strip under the phone's clock, so nothing scrolled shows through it: sky, and once the sky has gone up (`past`), the page's paper. */
export function SkyStrip({ past, always }: { past?: boolean; /** the page stays under its sky the whole way down */ always?: boolean }) {
  const { sky } = useSky(), t = useTheme(), top = useSafeAreaInsets().top;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top, backgroundColor: past && !always ? t.bg : sky[0] }} />;
}
/** The clock and battery: read against the sky, then against the page. */
export function useSkyClock(past?: boolean) { const { id } = useSky(), t = useTheme(); useStatusBar((past ? t.dark : id !== 'gulf') ? 'light' : 'dark'); }

/** The sky at the top of a poster, melting into the land. */
export function Sky({ width, height, fade = true }: { width: number; height: number; fade?: boolean }) {
  const { look } = usePage(), key = useId().replace(/\W/g, ''), dusk = fade && look === NIGHT; // after sunset: blue down to the last of the words, then the light on the horizon
  const blue = dusk ? Math.min(0.75, Math.max(0.55, 1 - 105 / height)) : 0.55, glow = dusk ? blue + (1 - blue) * 0.55 : fade ? 0.8 : 0.99, low = dusk ? SUNDOWN : look.sky[2];
  return useMemo((): React.ReactElement => (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Svg width={width} height={height}>
        <Defs><LinearGradient id={`s${key}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={look.sky[0]} /><Stop offset={blue} stopColor={look.sky[1]} /><Stop offset={glow} stopColor={low} /><Stop offset="1" stopColor={low} stopOpacity={fade ? 0 : 1} />
        </LinearGradient></Defs>
        <Rect x="0" y="0" width={width} height={height} fill={`url(#s${key})`} />
      </Svg>
    </View>
  ), [width, height, fade, look, key]);
}

/** The one big button: the app's main button, the whole width. `big`: far bigger, for one that is pressed in a car. */
export function Go({ title, icon, onPress, busy, disabled, hint, big }: { title: string; icon?: IconName; onPress: () => void; busy?: boolean; disabled?: boolean; hint?: string; big?: boolean }) {
  const c = usePage();
  if (!big) return <Button title={title} icon={icon} kind="cta" size="lg" onPress={onPress} loading={busy} disabled={disabled} hint={hint} />;
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={title} accessibilityHint={hint} accessibilityState={{ busy: !!busy, disabled: !!(disabled || busy) }}
      style={({ pressed }) => ({ minHeight: 82, borderRadius: 24, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: c.go, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: disabled ? 0.55 : pressed ? 0.88 : 1 })}>
      {busy ? <ActivityIndicator color={c.goInk} /> : icon ? <Ionicons name={icon} size={24} color={c.goInk} /> : null}
      <T cap={1.4} color={c.goInk} style={{ fontFamily: BIG_FONT, fontSize: 34, lineHeight: 40, flexShrink: 1, textAlign: 'center' }}>{title}</T>
    </Pressable>
  );
}
/** Quiet words that can be pressed. `ink` is what they sit on. */
export function Quiet({ title, onPress, ink, label, disabled, cap }: { title: string; onPress: () => void; ink?: string; label?: string; disabled?: boolean; /** the most big letters may grow it */ cap?: number }) {
  const c = usePage();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={{ disabled: !!disabled }} style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 10, opacity: disabled ? 0.5 : pressed ? 0.6 : 1 })}>
      <T cap={cap} style={{ fontWeight: '800', fontSize: 16, lineHeight: 22 }} color={ink ?? c.ink}>{title}</T>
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
