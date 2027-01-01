import { Images, Layer } from '@maplibre/maplibre-react-native';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { FIRST_NAME } from '../core/posterMap';
import { LAMPS_FROM } from '../core/replayLamps';
import { PICTURE, POP, StandingLamp, TALL, grownBy, justOne, popAt } from '../core/standingLamps';
import { REPLAY_LAMP_PICS } from '../data/lampArt';
import { UNDER_PLACES } from '../services/mapStyle';
import { MapSource } from './MapSource';

const size = (k: string) => ['interpolate', ['linear'], ['zoom'], ...TALL.flatMap(([z, h]) => [z, ['*', ['get', k], h / PICTURE]])];
const stands = { 'icon-anchor': 'bottom', 'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', 'icon-allow-overlap': true, 'icon-ignore-placement': true } as const;
/** How often a lamp that is popping up is drawn. Nothing is drawn in between two lamps. */
const FRAME = 95;
/**
 * The street lamps of a trip watched again (core/standingLamps.ts): only where they have been, each popping up as it is passed. Their
 * light lies beneath the trail, so the trail keeps its own colour; the lamps themselves stand in front. `still`: nothing grows, they are simply there.
 */
export const ReplayLamps = memo(function ReplayLamps({ id, lamps, night, still }: { id: string; lamps: StandingLamp[]; night: boolean; still: boolean }) {
  const time = night ? 'night' : 'day', newest = lamps[lamps.length - 1], had = useRef<StandingLamp | undefined>(undefined), [pop, setPop] = useState<{ of: StandingLamp; ms: number } | null>(null);
  // one more than a moment ago, on the same road: that one pops up. After a leap along the trip, or another height, they are all simply there
  const fresh = !still && justOne(had.current, lamps);
  const now = grownBy(pop, newest, fresh);
  useEffect(() => {
    had.current = newest;
    if (!fresh) { setPop(null); return; }
    const t0 = Date.now(), timer = setInterval(() => { const ms = Date.now() - t0; setPop({ of: newest, ms }); if (ms >= POP) clearInterval(timer); }, FRAME);
    setPop({ of: newest, ms: 0 });
    return () => clearInterval(timer);
  }, [newest]);
  const data = useMemo((): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: lamps.map((l) => {
    const { k, glow } = l === newest ? popAt(now) : popAt(POP), side = l.lean > 0 ? 'r' : 'l';
    return { type: 'Feature', id: l.id, properties: { k, glow, icon: `rlt-lampon-${time}-${side}`, light: `rlt-lampglow-${time}-${side}` }, geometry: { type: 'Point', coordinates: l.p } };
  }) }), [lamps, time, now]);
  return (
    <>
      <Images images={REPLAY_LAMP_PICS} />
      <MapSource id={id} data={data}>
        <Layer id={`${id}-light`} type="symbol" minzoom={LAMPS_FROM} beforeId={FIRST_NAME} layout={{ ...stands, 'icon-image': ['get', 'light'] as any, 'icon-offset': [0, 3], 'icon-size': size('glow') as any }} />
        <Layer id={`${id}-icons`} type="symbol" minzoom={LAMPS_FROM} beforeId={UNDER_PLACES} layout={{ ...stands, 'icon-image': ['get', 'icon'] as any, 'icon-offset': [0, 3], 'icon-size': size('k') as any }} />
      </MapSource>
    </>
  );
});
