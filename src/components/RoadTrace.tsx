import React, { memo, useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { fitLine } from '../core/feedWords';
import { LonLat } from '../core/geo';
import { ON_PHOTO } from '../theme';

const Drawn = Animated.createAnimatedComponent(Path);

/**
 * A real road drawing itself in white across a photo, from its start to its end. `on`: the photo has arrived.
 * `still` (reduce motion): simply there. Decoration: the words beside it say what it is.
 */
export const RoadTrace = memo(function RoadTrace({ line, width, height, on, still }: { line: LonLat[]; width: number; height: number; on: boolean; still: boolean }) {
  const fit = useMemo(() => fitLine(line, width, height, 12), [line, width, height]);
  const go = useRef(new Animated.Value(still ? 1 : 0)).current;
  useEffect(() => {
    if (still) { go.setValue(1); return; }
    if (!on) { go.setValue(0); return; }
    // drawn from script (a line's dashes can't move natively), so only the photo in front of you ever runs this
    const run = Animated.timing(go, { toValue: 1, duration: 2200, delay: 250, easing: Easing.bezier(0.5, 0, 0.2, 1), useNativeDriver: false });
    run.start();
    return () => run.stop();
  }, [on, still, go]);
  if (!fit) return null;
  // a little longer than the line, or its round end shows as a dot before it sets off
  const dash = Math.ceil(fit.length) + 16;
  const offset = go.interpolate({ inputRange: [0, 1], outputRange: [dash, 0] });
  const stroke = (color: string, w: number) => <Drawn d={fit.d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={[dash, dash]} strokeDashoffset={offset} />;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        {stroke(ON_PHOTO.shade(0.36), 11)}
        {stroke('#FFFFFF', 5.5)}
      </Svg>
    </View>
  );
});
