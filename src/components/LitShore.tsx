import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GOLD } from '../core/litMap';
import { LampPicture } from './Lamp';
import { useReduceMotion } from '../services/reduceMotion';

const Line = Animated.createAnimatedComponent(Path);
/** How much of the photo the water takes. */
export const SHORE = 46;
/** The very wave Home's photo ends in (components/home/Home.tsx), as wide as the screen is. */
const wave = (w: number, up: number) => { const x = (v: number) => ((v * w) / 390).toFixed(1), y = (v: number) => (v + up).toFixed(1); return `M0 ${y(30)}C${x(70)} ${y(6)} ${x(130)} ${y(14)} ${x(195)} ${y(28)}S${x(330)} ${y(50)} ${x(390)} ${y(24)}`; };

/**
 * Where a photo ends in the sea, as on Home, and what the app does, shown instead of told: the edge of it lights up gold from one side to the
 * other, and a street light comes on at the end. Once, and then it stays lit. With movement turned off it is simply lit.
 */
export function LitShore({ width, ground, lamp = 62 }: { width: number; ground: string; lamp?: number }) {
  const still = useReduceMotion(), [k] = useState(() => new Animated.Value(0)), [on] = useState(() => new Animated.Value(0)), up = lamp * 1.5, tall = up + SHORE + 4, d = useMemo(() => wave(width, up), [width, up]), long = Math.ceil(width * 1.06);
  useEffect(() => {
    if (still) { k.setValue(1); on.setValue(1); return; }
    const to = (toValue: number, duration: number) => Animated.timing(on, { toValue, duration, useNativeDriver: true });
    const a = Animated.sequence([Animated.timing(k, { toValue: 1, duration: 1400, delay: 500, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }), to(0.4, 70), to(0.15, 90), to(1, 290)]);
    a.start();
    return () => a.stop();
  }, [still]);
  const off = k.interpolate({ inputRange: [0, 1], outputRange: [long, 0] }) as any, line = { d, fill: 'none', strokeLinecap: 'butt' as const, strokeDasharray: `${long} ${long}`, strokeDashoffset: off };
  // it stands where the water is highest on the right, its foot in the gold
  const box = { position: 'absolute', left: width * 0.9 - lamp * 0.9, top: up + 34 - lamp * 1.79 } as const;
  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: 0, bottom: -5, width, height: tall }}>
      <Svg width={width} height={tall} style={{ position: 'absolute' }}>
        <Path d={`${d}V${tall}H0Z`} fill={ground} />
        {[18, 11].map((w, i) => <Line key={w} {...line} stroke={GOLD.glow} strokeOpacity={[0.2, 0.4][i]} strokeWidth={w} />)}
        <Line {...line} stroke={GOLD.road} strokeWidth={5} /><Line {...line} stroke={GOLD.middle} strokeOpacity={0.9} strokeWidth={2} />
      </Svg>
      <View style={box}><LampPicture h={lamp} lean={-1} on={0} /></View>
      <Animated.View style={[box, { opacity: on }]}><LampPicture h={lamp} lean={-1} on={1} /></Animated.View>
    </View>
  );
}
