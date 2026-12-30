import React, { useEffect, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { Marker, onFoot, spriteOf } from '../core/vehicleMarkers';
import { artOf, useFigures } from '../services/figures';

/** How far down its square picture a map figure's feet are (tools/markers: 1.1 below the middle, seen from 42 degrees). */
export const MAP_FEET = 0.655;

/**
 * Your little person or vehicle, drawn over a map rather than by it. The middle of its box is the spot: a person's feet
 * (or the middle of a vehicle) are exactly there, whichever way the map leans, so centre it, or use a Marker with anchor="center". A person has a small shadow
 * lying on the ground, so they stand on a leaning map instead of floating over it.
 *
 *   <Marker lngLat={here} anchor="center"><MapFigure marker={walkerOf(look)} heading={h} size={58} /></Marker>
 */
export function MapFigure({ marker, heading, bearing = 0, walking = false, size, lean = 0 }: {
  marker: Exclude<Marker, 'dot'> | 'train' | 'ferry'; heading: number | null; /** how far the map is turned */ bearing?: number; walking?: boolean; size: number; /** how far the map leans back, in degrees */ lean?: number;
}) {
  useFigures(marker);
  const last = useRef<number | null>(null), [step, setStep] = useState(false);
  if (heading != null) last.current = heading;
  const foot = onFoot(marker), steps = walking && foot;
  useEffect(() => { if (!steps) return; const id = setInterval(() => setStep((x) => !x), 420); return () => clearInterval(id); }, [steps]);
  const pic = spriteOf(marker, last.current, bearing, steps ? (step ? 1 : 2) : 0), w = size * 0.32, h = w * Math.cos((Math.max(lean, 42) * Math.PI) / 180);
  const tall = foot ? size * MAP_FEET * 2 : size;
  return (
    <View pointerEvents="none" style={{ width: size, height: tall }}>
      {foot ? <View style={{ position: 'absolute', left: (size - w) / 2, top: (tall - h) / 2, width: w, height: h, borderRadius: w, backgroundColor: '#14201A4D' }} /> : null}
      <Image source={artOf(marker)[pic.n]} resizeMode="contain" fadeDuration={0} style={{ position: 'absolute', left: 0, top: 0, width: size, height: size, transform: [{ rotate: `${pic.turn}deg` }] }} />
    </View>
  );
}
