import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Polyline, Text as SvgText, Rect } from 'react-native-svg';
import { LonLat } from '../core/geo';
import { OutingStop } from '../core/outings';
import { PLACE_KINDS } from '../core/places';
import { useTheme } from '../theme';
import { T } from './ui';

/**
 * A simple picture of the outing's shape: home, each stop in order, and back. Straight lines
 * between points (and along a scenic road's own waypoints), not the roads Google will choose.
 */
export function RoutePreview({ from, to, stops, width, height = 170 }: { from: LonLat; to?: LonLat; stops: OutingStop[]; width: number; height?: number }) {
  const end = to ?? from;
  const t = useTheme();
  const legs: LonLat[][] = [];
  let prev = from;
  const pts: { ll: LonLat; n: number; color: string; main: boolean }[] = [];
  stops.forEach((s, i) => {
    const r = s.place.route;
    const path: LonLat[] = r ? (s.reversed ? [r.to, ...[...r.via].reverse(), s.place.lonlat] : [s.place.lonlat, ...r.via, r.to]) : [s.place.lonlat];
    legs.push([prev, path[0]]);
    if (path.length > 1) legs.push(path);
    pts.push({ ll: path[0], n: i + 1, color: s.main ? t.accent : PLACE_KINDS[s.place.kind].color, main: s.main });
    prev = path[path.length - 1];
  });
  legs.push([prev, end]);
  const all = [from, end, ...legs.flat()];
  const lat0 = (from[1] * Math.PI) / 180;
  const xs = all.map((p) => p[0] * Math.cos(lat0)), ys = all.map((p) => -p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 22, sx = (width - pad * 2) / Math.max(maxX - minX, 1e-4), sy = (height - pad * 2) / Math.max(maxY - minY, 1e-4);
  const k = Math.min(sx, sy);
  const ox = (width - (maxX - minX) * k) / 2, oy = (height - (maxY - minY) * k) / 2;
  const P = (p: LonLat) => [ox + (p[0] * Math.cos(lat0) - minX) * k, oy + (-p[1] - minY) * k];
  const line = (l: LonLat[]) => l.map((p) => P(p).join(',')).join(' ');
  const [hx, hy] = P(from);
  const [fx, fy] = P(end);
  return (
    <View style={{ borderRadius: 14, overflow: 'hidden', backgroundColor: t.cardAlt }} accessible accessibilityLabel={`Route preview: from your start through ${stops.length} stop${stops.length === 1 ? '' : 's'} ${to ? 'to your finish' : 'and back'}`}>
      <Svg width={width} height={height}>
        {legs.map((l, i) => <Polyline key={i} points={line(l)} fill="none" stroke={l.length > 2 ? '#4E7D5B' : t.muted} strokeWidth={l.length > 2 ? 4 : 2} strokeDasharray={l.length > 2 ? undefined : '6,5'} strokeLinejoin="round" />)}
        <Circle cx={hx} cy={hy} r={7} fill={t.text} />
        <SvgText x={hx > width - 50 ? hx - 11 : hx + 10} textAnchor={hx > width - 50 ? 'end' : 'start'} y={hy + 4} fontSize={11} fill={t.text}>Start</SvgText>
        {to ? <Rect x={fx - 7} y={fy - 7} width={14} height={14} fill={t.text} /> : null}
        {to ? <SvgText x={fx > width - 50 ? fx - 11 : fx + 10} textAnchor={fx > width - 50 ? 'end' : 'start'} y={fy + 4} fontSize={11} fill={t.text}>Finish</SvgText> : null}
        {pts.map((p) => {
          const [x, y] = P(p.ll);
          return [
            <Circle key={`c${p.n}`} cx={x} cy={y} r={p.main ? 11 : 9} fill={p.color} stroke="#fff" strokeWidth={2} />,
            <SvgText key={`t${p.n}`} x={x} y={y + 4} fontSize={11} fontWeight="bold" fill="#fff" textAnchor="middle">{String(p.n)}</SvgText>,
          ];
        })}
      </Svg>
      <T variant="small" color={t.muted} style={{ paddingHorizontal: 10, paddingBottom: 8 }}>The shape of the outing, not the exact roads. Green is a scenic drive.</T>
    </View>
  );
}
