import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { BIG, Figure } from '../../components/SmallSteps';
import { Topo } from '../../components/art';
import { Button, IconButton, T } from '../../components/ui';
import { LonLat, bboxOf, simplify } from '../../core/geo';
import { shapeShare, shapeWords } from '../../core/leftRight';
import { Shape, shapeOf } from '../../services/leftRight';
import { useApp } from '../../state/store';
import { fmtKm, useTheme } from '../../theme';

/** The shape a trip made, as big as the screen allows and with no map behind it. */
function Drawing({ line, width, height, walk }: { line: LonLat[]; width: number; height: number; walk: boolean }) {
  const t = useTheme();
  const xy = useMemo(() => {
    if (line.length < 2) return null;
    const l = simplify(line, 6), b = bboxOf(l), kx = Math.cos((((b.minLat + b.maxLat) / 2) * Math.PI) / 180), w = Math.max(1e-7, (b.maxLon - b.minLon) * kx), h = Math.max(1e-7, b.maxLat - b.minLat);
    const pad = 54, s = Math.min((width - pad * 2) / w, (height - pad * 2) / h), ox = (width - w * s) / 2, oy = (height - h * s) / 2;
    return l.map((p) => [ox + (p[0] - b.minLon) * kx * s, oy + (b.maxLat - p[1]) * s] as const);
  }, [line, width, height]);
  if (!xy) return <View style={{ height }} />;
  const d = xy.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' '), a = xy[0], z = xy[xy.length - 1];
  return (
    <View style={{ width, height }} accessible accessibilityRole="image" accessibilityLabel="The shape your trip made, as one thick line">
      <Svg width={width} height={height}>
        <Path d={d} stroke={t.cta} strokeOpacity={0.2} strokeWidth={34} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Path d={d} stroke={t.cta} strokeWidth={13} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx={a[0]} cy={a[1]} r={11} fill={t.header} stroke={t.headerText} strokeWidth={5} />
      </Svg>
      <View style={{ position: 'absolute', left: z[0] - 42, top: z[1] - (walk ? 78 : 42) }}><Figure walk={walk} size={84} /></View>
    </View>
  );
}

export default function LeftRightPicture() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), wide = width > height;
  const version = useApp((s) => s.dataVersion), working = useApp((s) => s.processing?.journeyId === id);
  const [s, setS] = useState<Shape | null | undefined>(undefined);
  useEffect(() => { shapeOf(id).then(setS).catch(() => setS(null)); }, [id, version]);
  if (s === undefined) return <View style={{ flex: 1, backgroundColor: t.header }} />;
  const roads = s?.newRoads?.length ?? 0, named = [...new Set((s?.newRoads ?? []).map((r) => r.name).filter(Boolean) as string[])], w = wide ? width * 0.5 : width;
  const share = () => {
    const message = shapeShare(s!.turns, roads);
    Alert.alert('Share these words?', `“${message}”\n\nThat’s all that is sent. No map, place, road name, date or time.`, [{ text: 'Not now', style: 'cancel' }, { text: 'Choose who', onPress: () => { Share.share({ message }).catch(() => {}); } }]);
  };
  const words = s ? (
    <View style={{ width: w, padding: 24, paddingTop: 4, gap: 14 }}>
      <T color={t.headerText} style={{ ...BIG, fontSize: 52, lineHeight: 53, letterSpacing: -1.5 }}>{shapeWords(s.turns)}</T>
      <T color={t.headerText} style={{ fontSize: 20, lineHeight: 28 }}>
        {[fmtKm(s.meters), s.walk ? 'on foot, no plan' : s.newRoads === null ? (s.waiting && !working ? 'new roads are counted once there’s reception' : 'counting new roads…') : roads ? `${roads === 1 ? 'one road' : `${roads} roads`} new to you` : 'all on roads you know'].join(', ')}
      </T>
      {named.length ? <View style={{ gap: 4 }}><T color={t.headerMuted} style={{ fontWeight: '700' }}>First time along</T><T color={t.headerText} style={{ fontSize: 18, lineHeight: 26 }}>{named.slice(0, 6).join(', ')}{named.length > 6 ? ` and ${named.length - 6} more` : ''}</T></View> : null}
      {s.newRoads?.some((r) => r.dirt) ? <T color={t.headerText} style={{ fontSize: 16, lineHeight: 22 }}>Some of it is dirt, says the map.</T> : null}
      {s.finds.length ? <View style={{ gap: 4 }}><T color={t.headerMuted} style={{ fontWeight: '700' }}>Along the way</T>{s.finds.map((f) => <T key={f.name} color={t.headerText} style={{ fontSize: 18, lineHeight: 26 }}>{f.name}{f.what === 'passed' ? ', close by' : ''}</T>)}</View> : null}
      <Button title="See it on the map" icon="map" kind="cta" size="lg" style={{ marginTop: 6 }} onPress={() => router.push(`/journey/${id}`)} />
      <Button title="Share the words" icon="share-outline" kind="ghost" style={{ borderColor: t.headerText + '55' }} color={t.headerText} onPress={share} />
      <T variant="small" color={t.headerMuted}>Turns are counted from the line, so they’re about right. The picture is only on this phone.</T>
    </View>
  ) : null;
  return (
    <View style={{ flex: 1, backgroundColor: t.header }}>
      <View style={{ position: 'absolute' }}><Topo width={width} height={height} seed={31} opacity={0.12} color={t.headerText} /></View>
      {!s ? <View style={{ flex: 1, justifyContent: 'center', padding: 28 }}><T color={t.headerText} style={BIG}>This trip is no longer on this phone.</T></View> : wide ? (
        <View style={{ flex: 1, flexDirection: 'row' }}><Drawing line={s.line} width={w} height={height} walk={s.walk} /><ScrollView contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 16 }}>{words}</ScrollView></View>
      ) : <ScrollView contentContainerStyle={{ paddingTop: insets.top + 56, paddingBottom: insets.bottom + 20 }}><Drawing line={s.line} width={w} height={Math.min(width * 1.05, height * 0.5)} walk={s.walk} />{words}</ScrollView>}
      <IconButton icon="close" label="Close" size={52} bg={t.headerText + '1F'} color={t.headerText} onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} style={{ position: 'absolute', left: insets.left + 14, top: insets.top + 12 }} />
    </View>
  );
}
