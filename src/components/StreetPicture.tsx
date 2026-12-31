import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { LonLat, bearing, haversine } from '../core/geo';
import { RoadNetwork } from '../core/roads';
import { usePanelTheme } from './nightPanels';

/**
 * The streets around someone as a picture: thin for new to them, solid for theirs, and the loop to try as a thick line
 * with arrows. Drawn on the phone from roads it already holds, so no map service is asked about where they are.
 */
export function StreetPicture({ net, here, done, loop, spot, width, height, top = 0, label }: {
  net: RoadNetwork; here: LonLat; done: Set<string>; loop: LonLat[] | null; /** the street to try when there's no loop */ spot: LonLat | null; width: number; height: number; /** kept clear for the buttons above */ top?: number; label: string;
}) {
  const t = usePanelTheme();
  const pic = useMemo(() => {
    const kx = Math.cos((here[1] * Math.PI) / 180), show = [here, ...(loop ?? []), ...(spot ? [spot] : [])];
    const xs = show.map((p) => (p[0] - here[0]) * kx), ys = show.map((p) => here[1] - p[1]);
    const min = 500 / 111_320, x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.min((width - 64) / Math.max(min, x1 - x0), (height - top - 64) / Math.max(min, y1 - y0));
    const at = (p: LonLat): [number, number] => [width / 2 + ((p[0] - here[0]) * kx - (x0 + x1) / 2) * k, top + (height - top) / 2 + (here[1] - p[1] - (y0 + y1) / 2) * k];
    const f = (n: number) => n.toFixed(1);
    let thin = '', mine = '';
    for (const p of net.pieces) {
      const [ax, ay] = at(p.a), [bx, by] = at(p.b);
      if (Math.max(ax, bx) < 0 || Math.min(ax, bx) > width || Math.max(ay, by) < 0 || Math.min(ay, by) > height) continue;
      const d = `M${f(ax)} ${f(ay)}L${f(bx)} ${f(by)}`;
      if (done.has(p.id)) mine += d; else thin += d;
    }
    const line = loop ? loop.map((p, i) => `${i ? 'L' : 'M'}${at(p).map(f).join(' ')}`).join('') : null;
    const arrows: { x: number; y: number; r: number }[] = [];
    if (loop) {
      const total = loop.reduce((m, p, i) => (i ? m + haversine(loop[i - 1], p) : 0), 0);
      let m = 0, next = total * 0.12;
      for (let i = 1; i < loop.length; i++) {
        const d = haversine(loop[i - 1], loop[i]);
        while (d && m + d >= next && next < total * 0.95) { const q = (next - m) / d, [x, y] = at([loop[i - 1][0] + (loop[i][0] - loop[i - 1][0]) * q, loop[i - 1][1] + (loop[i][1] - loop[i - 1][1]) * q]); arrows.push({ x, y, r: bearing(loop[i - 1], loop[i]) }); next += total * 0.15; }
        m += d;
      }
    }
    return { thin, mine, line, arrows, me: at(here), spot: spot ? at(spot) : null };
  }, [net, here, done, loop, spot, width, height, top]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={width} height={height}>
        <Path d={pic.thin} stroke={t.headerText} strokeOpacity={0.3} strokeWidth={1.6} strokeLinecap="round" fill="none" />
        <Path d={pic.mine} stroke={t.headerText} strokeWidth={3.6} strokeLinecap="round" fill="none" />
        {pic.line ? <><Path d={pic.line} stroke={t.header} strokeWidth={14} strokeLinejoin="round" strokeLinecap="round" fill="none" /><Path d={pic.line} stroke={t.onBand} strokeWidth={8} strokeLinejoin="round" strokeLinecap="round" fill="none" /></> : null}
        {pic.arrows.map((a, i) => <Path key={i} d="M0 -5.5L4.6 4L0 1.6L-4.6 4Z" fill={t.onBandText} transform={`translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) rotate(${a.r.toFixed(0)})`} />)}
        {pic.spot && !pic.line ? <><Circle cx={pic.spot[0]} cy={pic.spot[1]} r={15} fill={t.onBand} stroke={t.header} strokeWidth={3} /><Circle cx={pic.spot[0]} cy={pic.spot[1]} r={5} fill={t.onBandText} /></> : null}
        <Circle cx={pic.me[0]} cy={pic.me[1]} r={11} fill={t.header} stroke={t.headerText} strokeWidth={4} />
      </Svg>
    </View>
  );
}
