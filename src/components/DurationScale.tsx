import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { AccessibilityActionEvent, LayoutChangeEvent, PanResponder, Pressable, View } from 'react-native';
import { BUDGET_SHORTCUTS, BUDGET_STEPS, fmtBudget, snapBudget, stepBudget } from '../core/outings';
import { radius, useTheme } from '../theme';
import { Row, T } from './ui';

/**
 * "How long have you got?": a horizontal time scale (15 min to 12 h) in plain React Native, no
 * native slider. Drag or tap along the track, use − and +, or a shortcut. Each step on the scale
 * takes the same room, so the short end (15-minute steps) is as easy to pick as the long end.
 * Screen readers get one adjustable control that steps up and down.
 */
export function DurationScale({ value, onChange }: { value: number; onChange: (minutes: number) => void }) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const last = BUDGET_STEPS.length - 1;
  const idx = BUDGET_STEPS.indexOf(snapBudget(value));
  // the responder is made once: read the latest width, value and callback through refs
  const live = useRef({ width, onChange, value });
  live.current = { width, onChange, value };
  const pick = (x: number) => {
    const { width: w, onChange: f, value: v } = live.current;
    if (w <= 0) return;
    const i = Math.max(0, Math.min(last, Math.round((x / w) * last)));
    if (BUDGET_STEPS[i] !== v) f(BUDGET_STEPS[i]);
  };
  const startX = useRef(0);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false, // keep the drag when the page would like to scroll
    onPanResponderGrant: (e) => { startX.current = e.nativeEvent.locationX; pick(startX.current); },
    onPanResponderMove: (_e, g) => pick(startX.current + g.dx),
  })).current;

  const label = fmtBudget(BUDGET_STEPS[idx]);
  const pct = (i: number) => `${(i / last) * 100}%` as const;
  const ticks = [15, 120, 240, 480, 720];
  const onAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment') onChange(stepBudget(value, 1));
    if (e.nativeEvent.actionName === 'decrement') onChange(stepBudget(value, -1));
  };
  const Step = ({ dir }: { dir: 1 | -1 }) => {
    const off = dir < 0 ? idx === 0 : idx === last;
    return (
      <Pressable onPress={() => onChange(stepBudget(value, dir))} disabled={off} hitSlop={6}
        accessibilityRole="button" accessibilityLabel={dir < 0 ? 'Less time' : 'More time'} accessibilityState={{ disabled: off }}
        style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: t.card, borderWidth: 1, borderColor: t.border, opacity: off ? 0.4 : pressed ? 0.75 : 1 })}>
        <Ionicons name={dir < 0 ? 'remove' : 'add'} size={26} color={t.primary} />
      </Pressable>
    );
  };

  return (
    <View style={{ gap: 12 }}>
      <Row gap={12} style={{ alignItems: 'center' }}>
        <Step dir={-1} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <T style={{ fontSize: 30, lineHeight: 36, fontWeight: '800', color: t.primary }}>{label}</T>
          <T variant="small" center>there and back, stops included</T>
        </View>
        <Step dir={1} />
      </Row>

      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="How long have you got"
        accessibilityValue={{ text: label, min: 0, max: last, now: idx }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAction}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        {...pan.panHandlers}
        style={{ height: 48, justifyContent: 'center' }}
      >
        <View pointerEvents="none" style={{ height: 8, borderRadius: radius.pill, backgroundColor: t.border }}>
          <View style={{ width: pct(idx), height: 8, borderRadius: radius.pill, backgroundColor: t.primary }} />
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', left: pct(idx), marginLeft: -16, width: 32, height: 32, borderRadius: 16, backgroundColor: t.primary, borderWidth: 3, borderColor: t.card }} />
      </View>
      <View pointerEvents="none" style={{ height: 16, marginTop: -6 }}>
        {ticks.map((m, k) => {
          const i = BUDGET_STEPS.indexOf(m);
          const edge = k === 0 ? { left: 0 } : k === ticks.length - 1 ? { right: 0 } : { left: pct(i), marginLeft: -20, width: 40 };
          return <T key={m} cap={1.15} variant="small" color={t.muted} style={{ position: 'absolute', fontSize: 12, textAlign: k === 0 ? 'left' : k === ticks.length - 1 ? 'right' : 'center', ...edge }}>{fmtBudget(m)}</T>;
        })}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {BUDGET_SHORTCUTS.map((s) => {
          const on = BUDGET_STEPS[idx] === s.minutes;
          return (
            <Pressable key={s.label} onPress={() => onChange(s.minutes)} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={s.label === fmtBudget(s.minutes) ? s.label : `${s.label}, ${fmtBudget(s.minutes)}`}
              style={({ pressed }) => ({ flexGrow: 1, minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? t.primary : t.card, borderWidth: 1, borderColor: on ? t.primary : t.border, opacity: pressed ? 0.8 : 1 })}>
              <T style={{ fontWeight: '700', fontSize: 14, color: on ? '#fff' : t.text }}>{s.label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
