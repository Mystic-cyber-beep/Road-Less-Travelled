import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import { Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Purpose, PURPOSES } from '../core/purpose';
import { segmentPlan } from '../core/segments';
import { BarStyle, askStatusBar } from '../state/statusBar';
import { radius, useTheme } from '../theme';
import { Topo } from './art';
import { IconName, OnHeader, Row, T } from './ui';

/** The approved mark: the two-piece R with the winding, forked road as negative space (docs/brand/approved-mark-reference.svg). */
export const MARK_PIECES = [
  'M0 1 H116 C175 1 211 27 211 74 C211 111 193 134 159 143 L213 213 H134 C112 191 72 174 71 159 C69 143 88 133 105 126 C131 113 142 101 153 84 C164 71 177 64 191 61 C166 61 147 71 136 81 C128 88 123 89 113 82 C84 64 43 65 0 65 Z',
  'M0 73 C30 73 62 78 81 86 C106 98 91 109 66 118 C43 127 29 139 22 154 C12 175 25 195 43 213 H0 Z',
];
export function BrandMark({ size = 28, color }: { size?: number; color?: string }) {
  const t = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 213 213" accessibilityLabel="Road Less Travelled">
      {MARK_PIECES.map((d, i) => <Path key={i} d={d} fill={color ?? t.primary} />)}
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
        <T style={{ fontFamily: 'BarlowCondensed_700Bold', color: c, fontSize: size * 0.5, lineHeight: size * 0.52, letterSpacing: 0.8 }} cap={1}>ROAD LESS</T>
        <T style={{ fontFamily: 'BarlowCondensed_700Bold', color: c, fontSize: size * 0.5, lineHeight: size * 0.52, letterSpacing: 0.8 }} cap={1}>TRAVELLED</T>
        {tagline ? <T style={{ fontFamily: 'BarlowCondensed_500Medium', color: c, fontSize: 10, letterSpacing: 2.4, marginTop: 2 }} cap={1}>LIFE, MAPPED.</T> : null}
      </View>
    </View>
  );
}

/** The colour of the phone's own clock, signal and battery while this screen is showing (state/statusBar.ts). */
export function useStatusBar(style: BarStyle, footer?: BarStyle) {
  useFocusEffect(React.useCallback(() => askStatusBar(style, footer), [style, footer]));
}

/** Status bar text that suits the theme (dark text on light screens): for screens without the forest header. */
export function useThemeStatusBar() {
  useStatusBar(useTheme().dark ? 'light' : 'dark');
}

/** Light status-bar icons while a dark brand header is on screen. */
export const useLightStatusBar = () => useStatusBar('light');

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
              {eyebrow ? <T variant="eyebrow" cap={1.4} color={t.headerMuted} style={{ flexShrink: 1 }}>{eyebrow}</T> : null}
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

/** Tabs in a rounded track. Every word shows, whatever the screen or text size (core/segments.ts). */
export function Segmented<K extends string>({ options, value, onChange }: { options: { key: K; label: string; icon?: IconName; count?: number }[]; value: K; onChange: (k: K) => void }) {
  const t = useTheme();
  const { width: screen, fontScale } = useWindowDimensions();
  const [width, setWidth] = React.useState(screen - 40);
  const words = options.map((o) => `${o.label}${o.count != null ? ` ${o.count}` : ''}`);
  const plan = segmentPlan({ words, icons: options.some((o) => o.icon), width, scale: Math.min(fontScale, 1.4) });
  const basis = plan.perRow < options.length ? (width - 8 - (plan.perRow - 1) * 4) / plan.perRow - 1 : undefined;
  return (
    <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
      style={{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: t.dark ? t.bg : t.cardAlt, borderRadius: 28, padding: 4, gap: 4 }}>
      {options.map((o, i) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.key)}
            style={{ flexGrow: 1, flexShrink: 1, ...(basis ? { flexBasis: basis } : {}), minHeight: 48, borderRadius: 24, backgroundColor: on ? t.card : 'transparent', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: plan.pad,
              ...(on ? { shadowColor: t.shadow, shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 } : {}) }}>
            {o.icon && plan.icons ? <Ionicons name={o.icon} size={15} color={on ? t.primary : t.tabInactive} /> : null}
            <T cap={1.4} center style={{ fontSize: plan.font, fontWeight: '700', color: on ? t.text : t.tabInactive }}>{words[i]}</T>
          </Pressable>
        );
      })}
    </View>
  );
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
    preview: { label: 'Test preview', color: t.dark ? '#CDBBFF' : '#6D3FD6' },
    planned: { label: 'Planned', color: t.muted },
    test: { label: 'Test', color: t.accentText },
  }[kind];
  return (
    <View style={{ borderRadius: radius.pill, borderWidth: 1, borderColor: m.color, paddingHorizontal: 7, paddingVertical: 1 }}>
      <T cap={1.6} style={{ fontSize: 11, fontWeight: '800', letterSpacing: 0.6, color: m.color, textTransform: 'uppercase' }}>{label ?? m.label}</T>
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
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="radio" accessibilityLabel={o.label} accessibilityState={{ selected: on }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: on ? c : t.card, borderWidth: 1, borderColor: on ? c : t.border }}>
            {o.icon ? <Ionicons name={o.icon} size={15} color={on ? (o.color ? '#fff' : t.primaryText) : c} /> : null}
            <T style={{ fontSize: 14, fontWeight: '700', color: on ? (o.color ? '#fff' : t.primaryText) : t.text }}>{o.label}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** A serif number with a small caption, for headline stats. */
export function BigStat({ value, label, color, wraps }: { value: string; label: string; color?: string; /** in a Row that wraps: goes to the next line rather than cutting the number short with large text */ wraps?: boolean }) {
  const { fontScale } = useWindowDimensions();
  return (
    <View style={{ flex: 1, minWidth: wraps && fontScale > 1.15 ? 78 * fontScale : 0 }}>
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

/** The strip behind Android's own buttons on screens that scroll to the bottom edge: always plain, so the buttons can be seen. */
export function FooterShield() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'ios' || !insets.bottom) return null; // an iPhone colours its own line to suit
  return <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: insets.bottom, backgroundColor: t.bg }} />;
}
