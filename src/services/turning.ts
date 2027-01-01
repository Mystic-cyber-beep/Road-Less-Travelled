import { useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import type { Poster } from './posterMap';

/** The dark coming in, the map changed beneath it, and out again. */
export const TURN = { in: 380, hold: 520, out: 850 } as const;
/**
 * From one map to another while a trip plays: a map given other colours starts again, and is bare for a moment. So the ground of the new one is laid over it
 * first, and lifted once it has drawn. The phone does the fading by itself; whoever is travelling stays in front of it all and never stops.
 * Dragged back before it was dark: nothing is changed at all. With less movement asked for, it simply changes.
 */
export function useTurning(want: Poster | null, still: boolean): { shown: Poster | null; veil: Animated.Value; veilColor: string } {
  const [shown, setShown] = useState(want), veil = useRef(new Animated.Value(0)).current, wanted = useRef(want), up = useRef(false); wanted.current = want;
  const color = useRef('#000000'); if (want !== shown && want) color.current = want.look.land;
  useEffect(() => {
    const to = (toValue: number, duration: number) => Animated.timing(veil, { toValue, duration, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
    if (want === shown) {
      if (!up.current) return;
      const id = setTimeout(() => to(0, TURN.out).start(({ finished }) => { if (finished) up.current = false; }), TURN.hold);
      return () => clearTimeout(id);
    }
    if (still || !want || !shown) { setShown(want); return; }
    up.current = true;
    to(1, TURN.in).start(({ finished }) => { if (finished) setShown(wanted.current); });
  }, [want, shown, still]);
  return { shown, veil, veilColor: color.current };
}
