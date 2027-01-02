import React, { ReactNode, useEffect, useState } from 'react';
import Svg, { Path } from 'react-native-svg';
import { Veil } from './motion';

/** Not any town's streets: only the look of some, so a map on its way is never one flat colour. */
const STREETS = ['M-10 58 L170 34 L410 70', 'M-10 150 L120 138 L260 160 L410 142', 'M-10 236 L150 222 L410 250', 'M-10 322 L210 306 L410 330', 'M52 -10 L64 150 L40 410', 'M138 -10 L128 138 L150 410', 'M226 -10 L240 160 L214 410', 'M318 -10 L304 150 L330 410', 'M170 34 L304 150', 'M40 322 L128 226'].join(' ');
/** A map that hasn't said it is there (no reception, say) still shows what it has after this long. */
const LONG_ENOUGH = 2500;

/**
 * What stands over a map until its own streets are there, and then fades off it: put `over` after the map and give the map `came`
 * as its onDidFinishLoadingMap. Only for a map that would be empty: one with their own roads on it shows those at once.
 * It lies over the map because Android's map can't be faded itself, and it takes no touches.
 */
export function useMapVeil(land: string, night: boolean, on = true): { came: () => void; over: ReactNode } {
  const [here, setHere] = useState(!on);
  useEffect(() => { if (here) return; const id = setTimeout(() => setHere(true), LONG_ENOUGH); return () => clearTimeout(id); }, [here]);
  return {
    came: () => setHere(true),
    over: <Veil gone={here} style={{ backgroundColor: land }}>
      <Svg width="100%" height="100%" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice"><Path d={STREETS} stroke={night ? '#DCE4EA' : '#8A7B5A'} strokeOpacity={0.3} strokeWidth={4} strokeLinecap="round" fill="none" /></Svg>
    </Veil>,
  };
}
