import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, Mask, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Purpose, PURPOSES } from '../core/purpose';
import { radius, useTheme } from '../theme';
import { Topo } from './art';
import { IconName, OnHeader, Row, T } from './ui';

/** The approved mark: a bold R with a winding road cut through it (same geometry as tools/brand/build-brand.js). */
export const MARK_R = 'M14 10 H58 C77 10 88 21 88 35 C88 47 80 55 69 58 L90 90 H63 L46 61 H40 V90 H14 Z M40 31 H56 C61 31 63.5 33.5 63.5 37 C63.5 40.5 61 43 56 43 H40 Z';
export const MARK_ROAD = 'M8 61 C 26 54, 44 49, 62 47.5 C 72 46.8, 80 44, 87 38.5 C 82 47, 73 52.5, 62 55.5 C 44 60, 26 67, 8 77 Z';
let maskSeq = 0;
export function BrandMark({ size = 28, color }: { size?: number; color?: string }) {
  const t = useTheme();
  const id = React.useMemo(() => `rltmark${++maskSeq}`, []);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="Road Less Travelled">
      <Defs>
        <Mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <Rect width="100" height="100" fill="#fff" />
          <Path d={MARK_ROAD} fill="#000" />
        </Mask>
      </Defs>
      <Path d={MARK_R} fill={color ?? t.primary} fillRule="evenodd" mask={`url(#${id})`} />
    </Svg>
  );
}

/** Mark + condensed wordmark, as on the approved board. */
export function BrandLockup({ color, size = 34, tagline }: { color?: string; size?: number; tagline?: boolean }) {
  const t = useTheme();
  const c = color ?? t.primary;
  return (
    <View accessible accessibilityLabel="Road Less Travelled" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <BrandMark size={size} color={c} />
      <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: c, opacity: 0.35 }} />
      <View>
        <T style={{ fontFamily: 'BarlowCondensed_700Bold', color: c, fontSize: size * 0.5, lineHeight: size * 0.52, letterSpacing: 0.8 }}>ROAD LESS</T>
        <T style={{ fontFamily: 'BarlowCondensed_700Bold', color: c, fontSize: size * 0.5, lineHeight: size * 0.52, letterSpacing: 0.8 }}>TRAVELLED</T>
        {tagline ? <T style={{ fontFamily: 'BarlowCondensed_500Medium', color: c, fontSize: 10, letterSpacing: 2.4, marginTop: 2 }}>LIFE, MAPPED.</T> : null}
      </View>
    </View>
  );
}

/** Light status-bar icons while a dark brand header is on screen. */
export function useLightStatusBar() {
  const t = useTheme();
  useFocusEffect(React.useCallback(() => {
    setStatusBarStyle('light');
    return () => setStatusBarStyle(t.dark ? 'light' : 'dark');
  }, [t.dark]));
}

/**
 * The brand header band: deep forest with ivory condensed capitals and the R mark, a faint contour
 * texture, and room for stats or tabs underneath. Text inside defaults to the header colours.
 */
export function ScreenHeader({ eyebrow, title, subtitle, right, seed = 3, children }: {
  eyebrow?: string; title: string; subtitle?: string; right?: ReactNode; seed?: number; children?: ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [h, setH] = React.useState(170);
  useLightStatusBar();
  return (
    <OnHeader>
      <View onLayout={(e) => setH(Math.ceil(e.nativeEvent.layout.height))}
        style={{ backgroundColor: t.header, paddingTop: insets.top + 12, paddingHorizontal: 20, paddingBottom: 18, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, overflow: 'hidden' }}>
        <Topo width={width} height={h} seed={seed} color={t.sage} opacity={0.09} />
        <Row style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Row gap={7}>
              <BrandMark size={16} color={t.headerText} />
              {eyebrow ? <T variant="eyebrow" color={t.sage}>{eyebrow}</T> : null}
            </Row>
            <T variant="displayLg" color={t.headerText} style={{ marginTop: 4 }}>{title}</T>
            {subtitle ? <T variant="small" color={t.headerMuted} style={{ marginTop: 2 }}>{subtitle}</T> : null}
          </View>
          {right}
        </Row>
        {children}
      </View>
    </OnHeader>
  );
}

export function Segmented<K extends string>({ options, value, onChange }: { options: { key: K; label: string; icon?: IconName; count?: number }[]; value: K; onChange: (k: K) => void }) {
  const t = useTheme();
  // more than three: each tab as wide as its words, scrolling sideways (never cut-off labels)
  const scroll = options.length > 3;
  const bar = { flexDirection: 'row' as const, backgroundColor: t.dark ? '#0B110E' : '#E3DAC6', borderRadius: radius.pill, padding: 4, gap: 4 };
  const items = options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.key)}
            style={{ ...(scroll ? {} : { flex: 1 }), minHeight: 40, borderRadius: radius.pill, backgroundColor: on ? t.card : 'transparent', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: scroll ? 14 : 6,
              ...(on ? { shadowColor: t.shadow, shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 } : {}) }}>
            {o.icon ? <Ionicons name={o.icon} size={15} color={on ? t.primary : t.muted} /> : null}
            <T numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: on ? t.text : t.muted }}>{o.label}{o.count != null ? ` ${o.count}` : ''}</T>
          </Pressable>
        );
      });
  return scroll
    ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ borderRadius: radius.pill }} contentContainerStyle={bar}>{items}</ScrollView>
    : <View style={bar}>{items}</View>;
}

export function PurposePill({ purpose, guessed, onPress, small }: { purpose: Purpose; guessed?: boolean; onPress?: () => void; small?: boolean }) {
  const p = PURPOSES[purpose];
  return (
    <Pressable disabled={!onPress} onPress={onPress} hitSlop={8} accessibilityLabel={`Purpose: ${p.label}${guessed ? ' (suggested)' : ''}. ${onPress ? 'Tap to change' : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: small ? 7 : 9, paddingVertical: small ? 2 : 4, borderRadius: radius.pill,
        backgroundColor: guessed ? 'transparent' : p.color + '22', borderWidth: 1, borderColor: guessed ? p.color + '88' : 'transparent', borderStyle: guessed ? 'dashed' : 'solid' }}>
      <Ionicons name={p.icon as any} size={small ? 11 : 13} color={p.color} />
      <T style={{ fontSize: small ? 11 : 12, fontWeight: '800', color: p.color }}>{p.label}{guessed ? '?' : ''}</T>
    </Pressable>
  );
}

/** Honest labels: what is live, a preview in this test build, or still planned. */
export function StatusTag({ kind, label }: { kind: 'live' | 'preview' | 'planned' | 'test'; label?: string }) {
  const t = useTheme();
  const m = {
    live: { label: 'Available', color: t.primary },
    preview: { label: 'Test preview', color: '#8B5CF6' },
    planned: { label: 'Planned', color: t.muted },
    test: { label: 'Test catalogue', color: '#B7791F' },
  }[kind];
  return (
    <View style={{ borderRadius: radius.pill, borderWidth: 1, borderColor: m.color, paddingHorizontal: 7, paddingVertical: 1 }}>
      <T style={{ fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6, color: m.color, textTransform: 'uppercase' }}>{label ?? m.label}</T>
    </View>
  );
}

export function FilterChips<K extends string>({ options, value, onChange }: { options: { key: K; label: string; color?: string; icon?: IconName }[]; value: K; onChange: (k: K) => void }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
      {options.map((o) => {
        const on = o.key === value;
        const c = o.color ?? t.primary;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityState={{ selected: on }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: on ? c : t.card, borderWidth: 1, borderColor: on ? c : t.border }}>
            {o.icon ? <Ionicons name={o.icon} size={15} color={on ? (o.color ? '#fff' : t.primaryText) : c} /> : null}
            <T style={{ fontSize: 14, fontWeight: '700', color: on ? (o.color ? '#fff' : t.primaryText) : t.text }}>{o.label}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** A serif number with a small caption, for headline stats. */
export function BigStat({ value, label, color }: { value: string; label: string; color?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <T variant="serifNum" color={color} numberOfLines={1}>{value}</T>
      <T variant="small" numberOfLines={2}>{label}</T>
    </View>
  );
}

/** Equal-width pills that always fit on one line (no sideways scrolling). */
export function PillRow<K extends string>({ options, value, onChange }: { options: { key: K; label: string; color?: string }[]; value: K; onChange: (k: K) => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 16 }}>
      {options.map((o) => {
        const on = o.key === value;
        const c = o.color ?? t.primary;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ flex: 1, height: 38, borderRadius: radius.pill, backgroundColor: on ? c : t.card, borderWidth: 1, borderColor: on ? c : t.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5, paddingHorizontal: 6 }}>
            {o.color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: on ? '#fff' : c }} /> : null}
            <T numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 13.5, fontWeight: '800', color: on ? (o.color ? '#fff' : t.primaryText) : t.text }}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Keeps scrolled content from showing through behind the status bar. */
export function StatusShield() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: t.header, opacity: 0.98 }} />;
}
