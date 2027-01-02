import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { DAY_MS, Friend, MOST_DAYS } from '../core/bigTrip';
import type { Pin } from '../core/pins';
import { deviceLocale } from '../core/units';
import { HAND_FONT, cardShadow, useTheme } from '../theme';
import { PinCredit, PinPicture } from './PinPicture';
import { ME, PinHead } from './PinUp';
import { INK, PAPER_WHITE } from './PostcardArt';
import { IconButton, T } from './ui';

/** Small pieces of the Trip page (src/app/trip). Dates are whole days, as midnight UTC. */
const utc = { timeZone: 'UTC' } as const;
export const dayWords = (ms: number) => new Date(ms).toLocaleDateString(deviceLocale(), { weekday: 'short', day: 'numeric', month: 'short', ...utc });
const plainDay = (ms: number) => new Date(ms).toLocaleDateString(deviceLocale(), { day: 'numeric', month: 'short', ...utc });
/** "1 Jul to 12 Jul", or "Until Mon, 12 Jul" when only the last day is known. */
export const whenWords = (from: number | null | undefined, to?: number | null): string | null => (from == null ? (to == null ? null : `Until ${dayWords(to)}`) : to == null || to === from ? dayWords(from) : `${plainDay(from)} to ${plainDay(to)}`);
export const todayUtc = () => { const n = new Date(); return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()); };

/** Who is coming: a pin of each one's colour, and the name. */
export function WhoKey({ people, ink }: { people: Friend[]; ink?: string }) {
  const t = useTheme(), all = [ME, ...people];
  return (
    <View accessible accessibilityLabel={`Travelling: ${all.map((p) => p.name).join(', ')}`} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 2 }}>
      {all.map((p) => <View key={p.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' }}><PinHead color={p.color} size={22} /><T cap={1.5} color={ink ?? t.text} style={{ fontFamily: HAND_FONT, fontSize: 23, lineHeight: 27, flexShrink: 1 }}>{p.name}</T></View>)}
    </View>
  );
}

/** The trip as a postcard: a place there, and under the photo its name and when. Nothing is written on the photo; who took it is below the card. */
export function TripCard({ pin, title, sub, width }: { pin: Pin; title: string; sub: string | null; width: number }) {
  const t = useTheme(), edge = 9, w = width - edge * 2, [map, setMap] = useState(false);
  return (
    <View style={{ gap: 10, alignItems: 'center' }}>
      <View style={{ width, padding: edge, paddingBottom: 6, backgroundColor: PAPER_WHITE, borderRadius: 4, transform: [{ rotate: '-1.4deg' }], ...cardShadow(t) }}>
        <PinPicture pin={pin} width={w} height={Math.round(w * 0.6)} rounded={2} onMap={setMap} />
        <View style={{ paddingHorizontal: 6, paddingVertical: 6 }}>
          <T cap={1.4} numberOfLines={3} color={INK} style={{ fontFamily: HAND_FONT, fontSize: 34, lineHeight: 37 }}>{title}</T>
          {sub ? <T cap={1.4} color="#5F4A40" style={{ fontFamily: HAND_FONT, fontSize: 22, lineHeight: 26 }}>{sub}</T> : null}
        </View>
      </View>
      <PinCredit pin={pin} map={map} />
    </View>
  );
}

/** A month to press the first day in, then the last. Pressing again begins again. */
export function PickDays({ from, to, onChange, min, open }: { from: number | null; to: number | null; onChange: (from: number, to: number | null) => void; /** no day before this */ min?: number; /** the month to open on when no day is chosen */ open?: number | null }) {
  const t = useTheme(), L = deviceLocale(), start = new Date(from ?? open ?? todayUtc()), [m, setM] = useState({ y: start.getUTCFullYear(), m: start.getUTCMonth() });
  const first = Date.UTC(m.y, m.m, 1), n = new Date(Date.UTC(m.y, m.m + 1, 0)).getUTCDate(), lead = (new Date(first).getUTCDay() + 6) % 7, cell = { width: `${100 / 7}%` as const, height: 48 };
  const names = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(L, { weekday: 'narrow', ...utc })), [L]);
  const step = (by: number) => setM((x) => { const d = new Date(Date.UTC(x.y, x.m + by, 1)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; });
  const press = (d: number) => (from == null && to != null && d <= to ? onChange(d, Math.min(to, d + (MOST_DAYS - 1) * DAY_MS)) : from == null || to != null || d < from ? onChange(d, null) : onChange(from, Math.min(d, from + (MOST_DAYS - 1) * DAY_MS)));
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <IconButton icon="chevron-back" label="The month before" onPress={() => step(-1)} />
        <T center variant="displaySm" style={{ flex: 1 }}>{new Date(first).toLocaleDateString(L, { month: 'long', year: 'numeric', ...utc })}</T>
        <IconButton icon="chevron-forward" label="The month after" onPress={() => step(1)} />
      </View>
      <View style={{ flexDirection: 'row' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{names.map((x, i) => <T key={i} center cap={1.2} color={t.muted} style={{ flex: 1, fontWeight: '700' }}>{x}</T>)}</View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: lead }, (_, i) => <View key={`e${i}`} style={cell} />)}
        {Array.from({ length: n }, (_, i) => {
          const d = first + i * DAY_MS, end = d === from || d === to, on = end || (from != null && to != null && d > from && d < to), past = min != null && d < min;
          return (
            <Pressable key={i} disabled={past} onPress={() => press(d)} accessibilityRole="button" accessibilityState={{ selected: on, disabled: past }} accessibilityLabel={dayWords(d)} style={{ ...cell, alignItems: 'center', justifyContent: 'center', opacity: past ? 0.35 : 1 }}>
              <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: end ? t.primary : on ? t.cardAlt : 'transparent' }}><T cap={1.2} color={end ? t.primaryText : t.text} style={{ fontWeight: on ? '800' : '500' }}>{String(i + 1)}</T></View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** One line that can be pressed to change it: a small word, and what is chosen. */
export function PickLine({ icon, word, value, onPress }: { icon: keyof typeof Ionicons.glyphMap; word: string; value: React.ReactNode; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, borderBottomWidth: 1, borderColor: t.border, opacity: pressed ? 0.7 : 1 })}>
      <Ionicons name={icon} size={24} color={t.primary} />
      <T cap={1.5} color={t.muted} style={{ minWidth: 58, flexShrink: 0, fontWeight: '700' }}>{word}</T>
      <View style={{ flex: 1, paddingVertical: 8 }}>{typeof value === 'string' ? <T cap={1.6} style={{ fontSize: 18, lineHeight: 24, fontWeight: '800' }}>{value}</T> : value}</View>
      <Ionicons name="chevron-forward" size={20} color={t.muted} />
    </Pressable>
  );
}
