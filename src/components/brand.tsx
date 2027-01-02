import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Purpose, PURPOSES } from '../core/purpose';
import { FIGURE_CAP, figureRows } from '../core/figures';
import { readable } from '../core/posterMap';
import { segmentPlan } from '../core/segments';
import { BarStyle, askStatusBar } from '../state/statusBar';
import { usePanelTheme } from './nightPanels';
import { radius, useTheme } from '../theme';
import { BigTitle, IconName, OffHeader, OnHeader, Row, T } from './ui';

/** The approved mark: the two-piece R with the winding, forked road as negative space (docs/brand/approved-mark-reference.svg). */
export const MARK_PIECES = [
  'M0 1 H116 C175 1 211 27 211 74 C211 111 193 134 159 143 L213 213 H134 C112 191 72 174 71 159 C69 143 88 133 105 126 C131 113 142 101 153 84 C164 71 177 64 191 61 C166 61 147 71 136 81 C128 88 123 89 113 82 C84 64 43 65 0 65 Z',
  'M0 73 C30 73 62 78 81 86 C106 98 91 109 66 118 C43 127 29 139 22 154 C12 175 25 195 43 213 H0 Z',
];
export function BrandMark({ size = 28, color }: { size?: number; color?: string }) {
  const t = usePanelTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 213 213" accessibilityLabel="Road Less Travelled">
      {MARK_PIECES.map((d, i) => <Path key={i} d={d} fill={color ?? t.primary} />)}
    </Svg>
  );
}

/**
 * Mark + condensed wordmark, as on the approved board. `tagline`: "Life, mapped." under the name, spread to the name's own width.
 * `line`: the name on one line, for a wide, low place (Home).
 */
export function BrandLockup({ color, size = 34, tagline, line }: { color?: string; size?: number; tagline?: boolean; line?: boolean }) {
  const t = usePanelTheme();
  const c = color ?? t.primary;
  const big = size * (line ? 0.66 : 0.5), small = Math.max(10, size * (line ? 0.33 : 0.25)), apart = line ? big * 0.035 : 0.8;
  const name = { fontFamily: 'BarlowCondensed_700Bold', color: c, fontSize: big, lineHeight: big * 1.04, letterSpacing: apart } as const;
  // on one line the small words keep their own spacing; under the two-line name they end where it ends (the widths are the letters' own, in parts of their size)
  const spread = line ? small * 0.32 : Math.max(1, (big * 4.042 + apart * 8 - small * 4.818) / 12);
  return (
    <View accessible accessibilityLabel={`Road Less Travelled${tagline ? '. Life, mapped.' : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.26 }}>
      <BrandMark size={size} color={c} />
      <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: c, opacity: 0.35 }} />
      <View>
        {(line ? ['ROAD LESS TRAVELLED'] : ['ROAD LESS', 'TRAVELLED']).map((w) => <T key={w} style={name} cap={1}>{w}</T>)}
        {tagline ? <T style={{ fontFamily: 'BarlowCondensed_500Medium', color: c, fontSize: small, lineHeight: small * 1.2, letterSpacing: spread, marginTop: 2 }} cap={1}>LIFE, MAPPED.</T> : null}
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
 * The top of a screen: its name, as big as it fits, on a flat band of the theme's colour, with one plain line under it
 * and room for one control. Text inside defaults to the header colours.
 */
export function ScreenHeader({ eyebrow, title, subtitle, right, back, plain, children }: {
  /** a page you go into: the way back, before its name, as on every other one (PageBar.tsx) */
  back?: ReactNode;
  /** on the page's own paper instead of a coloured band: dark lettering, for screens whose pictures bring the colour */
  plain?: boolean;
  /** said under the name when there is no subtitle */
  eyebrow?: string; title: string; subtitle?: string; right?: ReactNode; seed?: number; children?: ReactNode;
}) {
  const t = usePanelTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [taken, setTaken] = React.useState(0);
  const line = subtitle ?? eyebrow;
  useStatusBar(plain && !t.dark ? 'dark' : 'light');
  const Band = plain ? OffHeader : OnHeader, ink = plain ? t.text : t.headerText;
  return (
    <Band>
      <View style={{ backgroundColor: plain ? t.bg : t.header, paddingTop: insets.top + (back ? 8 : 20), paddingHorizontal: back ? 16 : 20, paddingBottom: plain ? 4 : 20 }}>
        <Row style={{ alignItems: back ? 'center' : 'flex-start' }} gap={12}>
          {back}
          <View style={{ flex: 1 }}><BigTitle width={width - (back ? 92 : 40) - (right ? taken + 12 : 0)} max={back ? 34 : plain ? 64 : 56} lines={2} color={ink}>{title}</BigTitle></View>
          {right ? <View onLayout={(e) => setTaken(Math.ceil(e.nativeEvent.layout.width))}>{right}</View> : null}
        </Row>
        {line ? <T color={ink} style={{ marginTop: back ? 8 : 2, marginHorizontal: back ? 4 : 0, fontSize: 17, lineHeight: 23, fontWeight: '700' }}>{line}</T> : null}
        {children}
      </View>
    </Band>
  );
}

/** Tabs in a rounded track. Every word shows, whatever the screen or text size (core/segments.ts). */
export function Segmented<K extends string>({ options, value, onChange }: { options: { key: K; label: string; icon?: IconName; count?: number }[]; value: K; onChange: (k: K) => void }) {
  const t = usePanelTheme();
  const { width: screen, fontScale } = useWindowDimensions();
  const [width, setWidth] = React.useState(screen - 40);
  const words = options.map((o) => `${o.label}${o.count != null ? ` ${o.count}` : ''}`);
  const plan = segmentPlan({ words, icons: options.some((o) => o.icon), width, scale: Math.min(fontScale, 1.4) });
  const basis = plan.perRow < options.length ? (width - 8 - (plan.perRow - 1) * 4) / plan.perRow - 1 : undefined;
  return (
    <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
      style={{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: t.dark ? t.bg : t.cardAlt, borderRadius: 18, padding: 4, gap: 4 }}>
      {options.map((o, i) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.key)}
            style={{ flexGrow: 1, flexShrink: 1, ...(basis ? { flexBasis: basis } : {}), minHeight: 48, borderRadius: 14, backgroundColor: on ? t.text : 'transparent', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: plan.pad }}>
            {o.icon && plan.icons ? <Ionicons name={o.icon} size={15} color={on ? t.bg : t.tabInactive} /> : null}
            <T cap={1.4} center style={{ fontSize: plan.font, fontWeight: '700', color: on ? t.bg : t.tabInactive }}>{words[i]}</T>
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
  const t = usePanelTheme();
  const m = {
    live: { label: 'Available', color: t.primary },
    preview: { label: 'Test preview', color: t.dark ? '#CDBBFF' : '#6D3FD6' },
    planned: { label: 'Planned', color: t.muted },
    test: { label: 'Test', color: t.accentText },
  }[kind];
  return (
    <View style={{ borderRadius: radius.pill, borderWidth: 1, borderColor: m.color, paddingHorizontal: 7, paddingVertical: 1 }}>
      <T cap={1.6} style={{ fontSize: 12, fontWeight: '800', color: m.color }}>{label ?? m.label}</T>
    </View>
  );
}

export function FilterChips<K extends string>({ options, value, onChange }: { options: { key: K; label: string; color?: string; icon?: IconName }[]; value: K; onChange: (k: K) => void }) {
  const t = usePanelTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
      {options.map((o) => {
        const on = o.key === value;
        const c = o.color ?? t.primary;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="radio" accessibilityLabel={o.label} accessibilityState={{ selected: on }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, paddingHorizontal: 15, borderRadius: 14, backgroundColor: on ? c : t.cardAlt }}>
            {o.icon ? <Ionicons name={o.icon} size={15} color={on ? (o.color ? '#fff' : t.primaryText) : c} /> : null}
            <T style={{ fontSize: 15, fontWeight: '700', color: on ? (o.color ? '#fff' : t.primaryText) : t.text }}>{o.label}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Big figures with a small caption each: side by side while they fit whole, else on lines of their own (core/figures.ts). Never cut. */
export function BigStats({ items, gap = 12, max, ink, muted }: { items: { value: string; label: string; color?: string }[]; gap?: number; max?: number; /** on a coloured band */ ink?: string; muted?: string }) {
  const { width: screen, fontScale } = useWindowDimensions(), t = usePanelTheme(), lit = (c?: string) => (c && !ink ? readable(c, [t.card]) : c ?? ink);
  const [seen, setSeen] = useState<{ w: number; screen: number } | null>(null);
  const width = seen?.screen === screen ? seen.w : screen - 64; // a card on a page, until it has been laid out
  return (
    <View onLayout={(e) => { const w = Math.floor(e.nativeEvent.layout.width); if (w > 0 && (w !== seen?.w || screen !== seen.screen)) setSeen({ w, screen }); }} style={{ gap }}>
      {figureRows(items, width, gap, fontScale, max).map((row) => (
        <View key={row[0].i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap }}>
          {row.map(({ i, size }) => (
            <View key={i} style={{ flex: 1 }}>
              <T variant="serifNum" color={lit(items[i].color)} cap={FIGURE_CAP} style={{ fontSize: size, ...(max ? { lineHeight: Math.round(max * 1.12) } : {}) }}>{items[i].value}</T>
              <T variant="small" color={muted}>{items[i].label}</T>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Equal-width pills that always fit on one line (no sideways scrolling). */
export function PillRow<K extends string>({ options, value, onChange }: { options: { key: K; label: string; color?: string }[]; value: K; onChange: (k: K) => void }) {
  const t = usePanelTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 16 }}>
      {options.map((o) => {
        const on = o.key === value;
        const c = o.color ?? t.primary;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ flex: 1, minHeight: 48, borderRadius: 14, backgroundColor: on ? c : t.cardAlt, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5, paddingHorizontal: 6 }}>
            {o.color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: on ? '#fff' : c }} /> : null}
            <T numberOfLines={1} fit style={{ fontSize: 13.5, fontWeight: '800', color: on ? (o.color ? '#fff' : t.primaryText) : t.text }}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Keeps scrolled content from showing through behind the status bar. */
export function StatusShield({ plain }: { plain?: boolean } = {}) {
  const t = usePanelTheme();
  const insets = useSafeAreaInsets();
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: plain ? t.bg : t.header, opacity: 0.98 }} />;
}

/** The strip behind Android's own buttons on screens that scroll to the bottom edge: always plain, so the buttons can be seen. */
export function FooterShield() {
  const t = usePanelTheme();
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'ios' || !insets.bottom) return null; // an iPhone colours its own line to suit
  return <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: insets.bottom, backgroundColor: t.bg }} />;
}
