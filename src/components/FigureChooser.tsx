import React from 'react';
import { DimensionValue, Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Ellipse } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Figure, WHO, WHO_LABEL } from '../core/figure';
import { Marker } from '../core/vehicleMarkers';
import { BigFigure, FEET, usePoster } from './LittleScene';
import { T } from './ui';

/** The two of you, side by side on the road, exactly as tall as each other. The one that's you has the ring round its feet. */
export function BothFigures({ width, height, feet, top, who: you, id, onPick }: {
  width: number; height: number; /** how far down the picture they stand */ feet: number; /** what is already taken at the top */ top?: number;
  /** null: neither, for somebody who still has the older figure */ who: Figure['who'] | null; id: (who: Figure['who']) => Marker; onPick: (who: Figure['who']) => void;
}) {
  const c = usePoster(), insets = useSafeAreaInsets();
  const col = Math.min(width / 2, 190), size = Math.min(280, (height - (top ?? insets.top)) * 0.66), at = height * feet;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Which one is you?" style={{ position: 'absolute', left: width / 2 - col, top: 0, width: col * 2, height, flexDirection: 'row' }}>
      {WHO.map((who) => {
        const on = you === who;
        return (
          <Pressable key={who} onPress={() => onPick(who)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={WHO_LABEL[who]} style={{ width: col, height, overflow: 'visible' }}>
            {on ? <Svg pointerEvents="none" width={col} height={col * 0.34} style={{ position: 'absolute', left: 0, top: at - col * 0.2 }}><Ellipse cx={col / 2} cy={col * 0.17} rx={col * 0.38} ry={col * 0.13} fill={c.panel} stroke={c.go} strokeWidth={5} /></Svg> : null}
            <View pointerEvents="none" style={{ position: 'absolute', left: (col - size) / 2, top: at - size * FEET }}><BigFigure marker={id(who)} size={size} steps={on ? 4 : 0} /></View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** How wide each of four tiles is: two by two on a small screen or with larger text, so "Backpack" stays one word. */
export function useFour(): DimensionValue {
  const { width, fontScale } = useWindowDimensions();
  return fontScale > 1.05 || width < 360 ? '47%' : '22.5%';
}

/** A choice you can see: the picture, its name, and a thick edge on the one that's yours. */
export function PictureTile({ on, label, said, onPress, children, wide, picture = true, colors }: { /** the page's own colours, where it isn't a poster */ colors?: { ink: string; soft: string; go: string }; on: boolean; label: string; said?: string; onPress: () => void; children?: React.ReactNode; wide?: DimensionValue; picture?: boolean }) {
  const poster = usePoster(), c = colors ?? poster;
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={said ?? label}
      style={({ pressed }) => [{ borderRadius: 18, borderWidth: 3, borderColor: on ? c.go : 'transparent', backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center', minHeight: picture ? undefined : 60, paddingBottom: 8, paddingTop: picture ? 4 : 8, overflow: 'hidden', opacity: pressed ? 0.8 : 1 }, wide ? { width: wide, flexGrow: 1 } : { width: 104 }]}>
      {children}
      <T center cap={1.2} color={c.ink} style={{ fontSize: 14, lineHeight: 17, fontWeight: '800', paddingHorizontal: 2 }} numberOfLines={2}>{label}</T>
    </Pressable>
  );
}
