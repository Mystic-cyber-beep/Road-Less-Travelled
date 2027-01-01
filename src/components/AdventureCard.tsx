import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Polyline, Text as SvgText } from 'react-native-svg';
import { SharedAdventure, estimate, routePoints } from '../core/adventures';
import { REGIONS, regionOf } from '../core/community';
import { LonLat } from '../core/geo';
import { fmtDuration } from '../core/outings';
import { PLACE_KINDS, Place } from '../core/places';
import { fmtKm, radius, useTheme } from '../theme';
import { PlacePhoto } from './PlacePhoto';
import { Card, Row, T } from './ui';

export const THEME_LABEL: Record<SharedAdventure['theme'], string> = { hills: 'Hills', coast: 'Coast', nature: 'Nature & waterfalls', country: 'Country' };

/** A stop as a place, so it gets its reviewed photo (matched by kind, place and name). */
export function stopPlace(s: { id: string; name: string; kind: Place['kind']; lonlat: LonLat; photoId?: string }): Place {
  return { id: `curated:${s.photoId ?? s.id}`, kind: s.kind, name: s.name, lonlat: s.lonlat, source: 'curated', info: {} } as Place;
}

export function heroPlace(a: SharedAdventure): Place | null {
  const s = a.stops.find((x) => x.photoId === a.heroPhotoId) ?? a.stops[0];
  return s ? stopPlace(s) : null;
}

/** The route's shape: start, the line through each stop (and scenic stretch), the finish. */
export function AdventureMap({ a, skip, width, height = 170 }: { a: SharedAdventure; skip?: Set<string>; width: number; height?: number }) {
  const t = useTheme();
  const pts = routePoints(a, skip);
  if (pts.length < 2) return null;
  const lat0 = (pts[0][1] * Math.PI) / 180;
  const xs = pts.map((p) => p[0] * Math.cos(lat0)), ys = pts.map((p) => -p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 22, k = Math.min((width - pad * 2) / Math.max(maxX - minX, 1e-4), (height - pad * 2) / Math.max(maxY - minY, 1e-4));
  const ox = (width - (maxX - minX) * k) / 2, oy = (height - (maxY - minY) * k) / 2;
  const P = (p: LonLat) => [ox + (p[0] * Math.cos(lat0) - minX) * k, oy + (-p[1] - minY) * k];
  const stops = a.line ? [] : a.stops.filter((s) => !(s.optional && skip?.has(s.id)));
  const [sx, sy] = P(pts[0]);
  const [ex, ey] = P(pts[pts.length - 1]);
  return (
    <View style={{ borderRadius: 14, overflow: 'hidden', backgroundColor: t.cardAlt }} accessible
      accessibilityLabel={`Route map: ${a.loop ? 'a loop' : 'one way'} through ${stops.length} stops`}>
      <Svg width={width} height={height}>
        <Polyline points={pts.map((p) => P(p).join(',')).join(' ')} fill="none" stroke="#4E7D5B" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx={sx} cy={sy} r={7} fill={t.text} />
        <SvgText x={sx + 10} y={sy + 4} fontSize={11} fill={t.text}>{a.loop ? 'Start & finish' : 'Start'}</SvgText>
        {!a.loop ? [<Circle key="e" cx={ex} cy={ey} r={7} fill={t.text} stroke="#fff" strokeWidth={2} />, <SvgText key="et" x={ex + 10} y={ey + 4} fontSize={11} fill={t.text}>Finish</SvgText>] : null}
        {stops.map((s, i) => {
          const [x, y] = P(s.lonlat);
          return [
            <Circle key={`c${s.id}`} cx={x} cy={y} r={9} fill={PLACE_KINDS[s.kind].color} stroke="#fff" strokeWidth={2} />,
            <SvgText key={`t${s.id}`} x={x} y={y + 4} fontSize={11} fontWeight="bold" fill="#fff" textAnchor="middle">{String(i + 1)}</SvgText>,
          ];
        })}
      </Svg>
      <T variant="small" color={t.muted} style={{ paddingHorizontal: 10, paddingBottom: 8 }}>
        {a.line ? 'The line others would see, trimmed and simplified.' : 'The shape of the route, not the exact roads.'}
      </T>
    </View>
  );
}

/** A shared adventure in the Inspiration feed: photo first, then the route and what it involves. */
export function AdventureCard({ a, saved }: { a: SharedAdventure; saved: boolean }) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const e = estimate(a);
  const hero = heroPlace(a);
  const label = a.draft ? 'YOUR DRAFT · PRIVATE' : 'SAMPLE ADVENTURE';
  return (
    <Pressable onPress={() => router.push({ pathname: '/route/[id]', params: { id: a.id } })} accessibilityRole="button" accessibilityLabel={`${a.title}. ${label.toLowerCase()}. Open the route`}>
      <Card style={{ marginHorizontal: 16, padding: 0, overflow: 'hidden' }}>
        {hero ? <PlacePhoto place={hero} width={width - 32} height={200} /> : <AdventureMap a={a} width={width - 32} height={200} />}
        <View style={{ padding: 14, gap: 8 }}>
          <Row gap={8}>
            <View style={{ backgroundColor: a.draft ? t.primary : t.accent, borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 2 }}>
              <T style={{ color: '#fff', fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>{label}</T>
            </View>
            <T variant="small" color={t.primary} style={{ fontWeight: '700', flex: 1 }}>{THEME_LABEL[a.theme]} · {REGIONS[regionOf(a.start.lonlat)]}</T>
            {saved ? <Ionicons name="pin" size={16} color={t.primary} /> : null}
          </Row>
          <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 20, lineHeight: 25 }}>{a.title}</T>
          {a.line && !a.line.length ? null : <Row gap={14} style={{ flexWrap: 'wrap' }}>
            <Row gap={4}><Ionicons name={a.activity === 'walk' ? 'walk-outline' : 'car-outline'} size={14} color={t.muted} /><T variant="small">{a.loop ? 'Loop' : 'One way'} · {fmtKm(e.km * 1000)}</T></Row>
            <Row gap={4}><Ionicons name="time-outline" size={14} color={t.muted} /><T variant="small">about {fmtDuration(e.totalMin)} with stops</T></Row>
            {!a.line ? <Row gap={4}><Ionicons name="flag-outline" size={14} color={t.muted} /><T variant="small">{a.stops.length} stops</T></Row> : null}
          </Row>}
          <T numberOfLines={3}>{a.summary}</T>
          <AdventureMap a={a} width={width - 60} height={110} />
        </View>
      </Card>
    </Pressable>
  );
}
