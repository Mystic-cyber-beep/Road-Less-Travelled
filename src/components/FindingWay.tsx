import React, { ReactNode, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { LonLat } from '../core/geo';
import { mapPoint } from '../core/tripStory';
import { useReduceMotion } from '../services/reduceMotion';
import { MOVE } from './motion';

/**
 * While the way is being worked out: a soft gold line goes from where they are to the flag, over and over. It isn't the way, and it
 * has gone before the real one is drawn. The phone is busy with the roads just then, so nothing here is worked out as it moves: a
 * window slides along a line that stays where it is, and the phone does that by itself.
 */
export function FindingWay({ from, to, view, width, height, flag }: { from: LonLat; to: LonLat; /** how the map stands */ view: { center: LonLat; zoom: number }; width: number; height: number; /** the one on the map, over the line and there before the map is */ flag: ReactNode }) {
  const still = useReduceMotion(), [at] = useState(() => new Animated.Value(0)), [come] = useState(() => new Animated.Value(0));
  const size = { width, height }, a = mapPoint(from, view, size), b = mapPoint(to, view, size), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  useEffect(() => {
    const c = Animated.timing(come, { toValue: 1, duration: MOVE.map, delay: 120, useNativeDriver: true }); c.start();
    if (still) { at.setValue(1); return () => c.stop(); }
    const step = (toValue: number, duration: number, delay = 0) => Animated.timing(at, { toValue, duration, delay, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const l = Animated.loop(Animated.sequence([step(1, 1300, 150), step(2, 900, 450)])); l.start();
    return () => { c.stop(); l.stop(); };
  }, [still]);
  const line = useMemo(() => `M${PAD} ${WIDE / 2} Q${PAD + len / 2} ${WIDE / 2 - Math.min(70, len * 0.24)} ${PAD + len} ${WIDE / 2}`, [len]);
  if (len < 24) return null;
  const w = len + PAD * 2, turn = `${Math.atan2(b[1] - a[1], b[0] - a[0])}rad`, slide = (k: number) => at.interpolate({ inputRange: [0, 1, 2], outputRange: [-w * k, 0, w * k] });
  return (
    <Animated.View testID="finding-way" pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', opacity: come }]}>
      <View style={{ position: 'absolute', left: (a[0] + b[0]) / 2 - w / 2, top: (a[1] + b[1]) / 2 - WIDE / 2, width: w, height: WIDE, overflow: 'hidden', transform: [{ rotate: turn }] }}>
        <Animated.View style={{ width: w, height: WIDE, overflow: 'hidden', transform: [{ translateX: slide(1) }] }}>
          <Animated.View style={{ width: w, height: WIDE, transform: [{ translateX: slide(-1) }] }}>
            <Svg width={w} height={WIDE}>
              <Path d={line} stroke="#FFC94D" strokeOpacity={0.28} strokeWidth={18} strokeLinecap="round" fill="none" />
              <Path d={line} stroke="#FFC94D" strokeOpacity={0.5} strokeWidth={10} strokeLinecap="round" fill="none" />
              <Path d={line} stroke="#FFD976" strokeWidth={5} strokeLinecap="round" fill="none" />
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>
      <Svg width={26} height={26} style={{ position: 'absolute', left: a[0] - 13, top: a[1] - 13 }}><Circle cx={13} cy={13} r={9} fill="#0B7F8C" stroke="#FFFFFF" strokeWidth={4} /></Svg>
      <View style={{ position: 'absolute', left: b[0] - 23, top: b[1] - 60 }}>{flag}</View>
    </Animated.View>
  );
}
const PAD = 14, WIDE = 190;
