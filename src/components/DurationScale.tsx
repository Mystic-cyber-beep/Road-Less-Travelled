import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useRef, useState } from 'react';
import { AccessibilityActionEvent, GestureResponderEvent, PanResponder, Pressable, View } from 'react-native';
import { BUDGET_STEPS, MAX_BUDGET, fmtBudget, snapBudget } from '../core/outings';
import { radius, useTheme } from '../theme';
import { Row, T } from './ui';

/**
 * One bar to drag, with the answer in big letters over it: the only control the app has for "how long". Press anywhere
 * along it, drag it with one thumb, or use − and + for one step. Every step takes the same room, so the short end is as
 * easy to hit as the long one. It only takes hold of a finger that moves sideways: a finger going up or down scrolls the page.
 * A screen reader gets one control it can turn up and down.
 */
export function ScaleBar({ at, count, onChange, big, small, label, said, ticks, less, more, id = 'time' }: {
  /** which step, from 0 */ at: number; count: number; onChange: (step: number) => void;
  /** the answer, and a line under it */ big: string; small?: string; /** for a screen reader: what it is, and the answer in words */ label: string; said: string;
  /** words under the bar, each at its step */ ticks: { at: number; text: string }[]; less: string; more: string; /** for the tests: `time-bar`, `time-says` */ id?: string;
}) {
  const t = useTheme(), [width, setWidth] = useState(0), last = count - 1;
  const live = useRef({ width, at, onChange, last }); live.current = { width, at, onChange, last }; // the responder is made once
  const go = (i: number) => {
    const l = live.current, to = Math.max(0, Math.min(l.last, i));
    if (to === l.at) return;
    l.at = to; // two moves can come before the next drawing
    Haptics.selectionAsync?.()?.catch?.(() => {});
    l.onChange(to);
  };
  const press = (x: number) => { if (live.current.width > 0 && Number.isFinite(x)) go(Math.round((x / live.current.width) * live.current.last)); };
  const from = useRef(0);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 3 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderTerminationRequest: () => false, // once it is being dragged, the page waits
    onPanResponderGrant: (e) => { from.current = e.nativeEvent.locationX; press(from.current); },
    onPanResponderMove: (_e, g) => press(from.current + g.dx),
  })).current;
  const pct = (i: number) => `${(i / Math.max(1, last)) * 100}%` as const;
  const step = (dir: 1 | -1) => {
    const off = dir < 0 ? at <= 0 : at >= last;
    return (
      <Pressable onPress={() => go(at + dir)} disabled={off} hitSlop={6} accessibilityRole="button" accessibilityLabel={dir < 0 ? less : more} accessibilityState={{ disabled: off }}
        style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: t.cardAlt, opacity: off ? 0.35 : pressed ? 0.75 : 1 })}>
        <Ionicons name={dir < 0 ? 'remove' : 'add'} size={26} color={t.text} />
      </Pressable>
    );
  };
  return (
    <View style={{ gap: 6 }}>
      <Row gap={10} style={{ alignItems: 'center' }}>
        {step(-1)}
        <View testID={`${id}-says`} style={{ flex: 1, alignItems: 'center' }}>
          <T center cap={1.3} style={{ fontFamily: 'Barlow_700Bold', fontSize: 42, lineHeight: 50, color: t.text }}>{big.replace(' ', '\u00a0')}</T>
          {small ? <T center cap={1.5} style={{ fontSize: 15, lineHeight: 20, color: t.muted }}>{small}</T> : null}
        </View>
        {step(1)}
      </Row>
      <View {...pan.panHandlers}>
        <Pressable testID={`${id}-bar`} onPress={(e: GestureResponderEvent) => press(e.nativeEvent.locationX ?? (e.nativeEvent as unknown as { offsetX: number }).offsetX /* in a browser */)} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: said, min: 0, max: last, now: at }} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e: AccessibilityActionEvent) => go(live.current.at + (e.nativeEvent.actionName === 'increment' ? 1 : e.nativeEvent.actionName === 'decrement' ? -1 : 0))}
          style={{ height: 60, justifyContent: 'center' }}>
          <View pointerEvents="none" style={{ height: 14, borderRadius: radius.pill, backgroundColor: t.cardAlt, overflow: 'hidden' }}><View style={{ width: pct(at), height: 14, backgroundColor: t.primary }} /></View>
          <View pointerEvents="none" style={{ position: 'absolute', left: pct(at), marginLeft: -20, width: 40, height: 40, borderRadius: 20, backgroundColor: t.cta, borderWidth: 4, borderColor: t.card, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 4 }} />
        </Pressable>
      </View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ height: 20, marginTop: -8 }}>
        {ticks.map(({ at: i, text }) => (
          <T key={text} cap={1.15} numberOfLines={1} style={{ position: 'absolute', fontSize: 13, lineHeight: 18, color: t.muted, width: 70, textAlign: i === 0 ? 'left' : i === last ? 'right' : 'center', ...(i === 0 ? { left: 0 } : i === last ? { right: 0 } : { left: pct(i), marginLeft: -35 }) }}>{text}</T>
        ))}
      </View>
    </View>
  );
}

const TICKS = [15, 60, 120, 240, MAX_BUDGET].map((m) => ({ at: BUDGET_STEPS.indexOf(m), text: m === MAX_BUDGET ? 'All day' : fmtBudget(m) }));
/** "How long have you got?", from 15 minutes to a whole day (12 hours). The steps are in core/outings.ts. */
export function DurationScale({ value, onChange, small = 'there and back, stops included', shown, label = 'How long have you got' }: {
  value: number; onChange: (minutes: number) => void; small?: string; /** the time in words, when some of it has gone by already */ shown?: string; label?: string;
}) {
  // the far end of the bar is "All day", so the dot reaches the words under it
  const at = BUDGET_STEPS.indexOf(snapBudget(value)), whole = value >= MAX_BUDGET && !shown, said = whole ? 'All day' : shown ?? fmtBudget(value);
  return <ScaleBar at={at} count={BUDGET_STEPS.length} onChange={(i) => onChange(BUDGET_STEPS[i])} big={said} said={whole ? `All day, up to ${fmtBudget(value)}` : said} small={small} label={label} ticks={TICKS} less="Less time" more="More time" />;
}
