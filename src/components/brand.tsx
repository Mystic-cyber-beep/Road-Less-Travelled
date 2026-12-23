import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Purpose, PURPOSES } from '../core/purpose';
import { radius, useTheme } from '../theme';
import { Topo } from './art';
import { IconName, Row, T } from './ui';

/**
 * Shared pieces of the outdoor-journal look: a paper header with contour lines and a serif
 * title, segmented tabs, purpose pills and small "status" tags that say honestly whether
 * something is live, a preview or planned.
 */
export function ScreenHeader({ eyebrow, title, subtitle, right, seed = 3, children }: {
  eyebrow?: string; title: string; subtitle?: string; right?: ReactNode; seed?: number; children?: ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [h, setH] = React.useState(170);
  return (
    <View onLayout={(e) => setH(Math.ceil(e.nativeEvent.layout.height))}
      style={{ backgroundColor: t.paper, paddingTop: insets.top + 14, paddingHorizontal: 20, paddingBottom: 18, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden' }}>
      <Topo width={width} height={h} seed={seed} color={t.contour} opacity={t.dark ? 0.22 : 0.2} />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          {eyebrow ? <T variant="eyebrow">{eyebrow}</T> : null}
          <T variant="displayLg">{title}</T>
          {subtitle ? <T variant="small" style={{ marginTop: 2 }}>{subtitle}</T> : null}
        </View>
        {right}
      </Row>
      {children}
    </View>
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
            {o.icon ? <Ionicons name={o.icon} size={15} color={on ? '#fff' : c} /> : null}
            <T style={{ fontSize: 14, fontWeight: '700', color: on ? '#fff' : t.text }}>{o.label}</T>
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
            <T numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 13.5, fontWeight: '800', color: on ? '#fff' : t.text }}>{o.label}</T>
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
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: t.paper, opacity: 0.97 }} />;
}
