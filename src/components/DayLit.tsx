import { Image } from 'expo-image';
import React, { memo, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LonLat, bboxOf, simplifySteps } from '../core/geo';
import { Day, keptLine } from '../core/journeyDays';
import { LAMP, lampSpots } from '../core/lamp';
import { glowOf, lookOf, roadColor } from '../core/posterMap';
import { walkerOf } from '../core/vehicleMarkers';
import { useLook } from '../services/mapLook';
import { inSteps } from '../services/pauses';
import { frameOf, tripLines, useFrameMap } from '../services/placeMaps';
import { useApp } from '../state/store';
import { Lamp } from './Lamp';
import { LittleScene } from './LittleScene';
import { T } from './ui';

interface Lines { drives: LonLat[][]; walks: LonLat[][] }
/** The last few days read: coming back to the page draws them at once. Never more than two are on it. */
const read = new Map<string, Promise<Lines>>();
const keyOf = (day: Day, w: number) => [w, ...day.items.map((j) => `${j.id},${j.status},${Math.round(j.distance_m)}`)].join(';');
function linesOfDay(day: Day, w: number): Promise<Lines> {
  const key = keyOf(day, w), had = read.get(key);
  if (had) return had;
  const job = (async () => {
    const of = (walk: boolean) => { const own = day.items.filter((j) => j.ended_at && (j.activity === 'walk') === walk); return tripLines(own, (id) => keptLine(own.find((j) => j.id === id)!)); };
    const drives = await of(false), walks = await of(true), pts = [...drives, ...walks].flat();
    if (!pts.length) return { drives: [], walks: [] };
    // as fine as the picture can show, and no finer
    const b = bboxOf(pts), lat = ((b.minLat + b.maxLat) / 2) * (Math.PI / 180), across = Math.max(b.maxLat - b.minLat, (b.maxLon - b.minLon) * Math.cos(lat)) * 111_320, thin = Math.max(3, (across / w) * 0.6);
    const thinned = async (ls: LonLat[][]) => { const out: LonLat[][] = []; for (const l of ls) { const x = await inSteps('measuring a trip', simplifySteps(l, thin)); if (x && x.length > 1) out.push(x); } return out; };
    return { drives: await thinned(drives), walks: await thinned(walks) };
  })();
  read.set(key, job);
  job.catch(() => read.delete(key));
  if (read.size > 4) read.delete(read.keys().next().value!);
  return job;
}

/**
 * Where a day went, at night, with its street lights on: drives as one bright line, walks as a dotted one. Only what was
 * recorded is drawn. A gap stays a gap, and nothing marks where it started, because a start can be missed.
 */
export const DayLit = memo(function DayLit({ day, width, height, big }: { day: Day; width: number; height: number; big?: boolean }) {
  const mine = useApp((s) => s.me.color), me = walkerOf(useLook()), look = lookOf('dark'), road = roadColor(look, mine), glow = glowOf(look);
  const [lines, setLines] = useState<Lines | null>(null);
  useEffect(() => {
    let live = true;
    linesOfDay(day, width).then((x) => { if (live) setLines(x); }, () => { if (live) setLines({ drives: [], walks: [] }); });
    return () => { live = false; };
  }, [day, width]);
  const f = useMemo(() => { const p = lines ? [...lines.drives, ...lines.walks].flat() : []; return p.length ? frameOf(p, width, height, big ? 46 : 34) : null; }, [lines, width, height, big]);
  const map = useFrameMap(f, width, height, 'dark');
  const art = useMemo(() => {
    if (!f || !lines) return null;
    const px = (ls: LonLat[][]) => ls.map((l) => l.map(f.at)), all = [...px(lines.drives), ...px(lines.walks)];
    const path = (ls: [number, number][][]) => ls.map((l) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('')).join('');
    const long = (l: [number, number][]) => l.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
    const lamps: { x: number; y: number; lean: 1 | -1 }[] = [], most = big ? 16 : 8, apart = big ? 40 : 34;
    for (const [l] of all.map((l) => [l, long(l)] as const).sort((a, b) => b[1] - a[1]).slice(0, 10))
      for (const s of lampSpots(l, { most: 10, apart, off: 9, lines: all })) if (lamps.length < most && s.y > 34 && s.x > 12 && s.x < width - 12 && !lamps.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < apart)) lamps.push(s);
    return { drives: path(px(lines.drives)), walks: path(px(lines.walks)), lamps: lamps.sort((a, b) => a.y - b.y) };
  }, [f, lines, big, width]);
  // read, and there is no line to show (still recording, or none was kept): the road that is waiting, never a made-up one
  if (lines && !f) return <LittleScene width={width} height={height} marker={me === 'dot' ? 'walk' : me} color={road} horizon={0.42} feet={0.9} lit={false} size={height * 0.5} />;
  const round = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <View style={{ width, height, backgroundColor: look.land }}>
      {map ? <Image source={{ uri: map }} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} contentFit="cover" transition={250} /> : null}
      {art ? <View style={{ position: 'absolute', left: 0, top: 0 }}><Svg width={width} height={height}>
        {[22, 14, 9].map((n, i) => <Path key={n} d={art.drives + art.walks} stroke={glow.tint ?? road} strokeOpacity={[0.12, 0.18, 0.3][i]} strokeWidth={n} {...round} />)}
        {art.drives ? <Path d={art.drives} stroke={road} strokeWidth={big ? 4 : 3.2} {...round} /> : null}
        {art.walks ? <Path d={art.walks} stroke={LAMP.core} strokeWidth={big ? 4 : 3.2} strokeDasharray="0.1 7" {...round} /> : null}
        {art.lamps.map((l, i) => <Lamp key={i} x={l.x} y={l.y} lean={l.lean} h={big ? 30 : 24} on={1} />)}
      </Svg></View> : null}
      {map ? <T cap={1.2} color={look.text} style={{ position: 'absolute', right: 12, bottom: 8, fontSize: 10.5, lineHeight: 14 }}>© OpenStreetMap</T> : null}
    </View>
  );
});
