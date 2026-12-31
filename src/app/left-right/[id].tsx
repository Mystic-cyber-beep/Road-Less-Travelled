import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { BIG, Go, Quiet, Sky, usePage } from '../../components/PosterPage';
import { FEET, Figure } from '../../components/SmallSteps';
import { IconButton, T } from '../../components/ui';
import { LonLat, bboxOf } from '../../core/geo';
import { shapeShare, shapeWords } from '../../core/leftRight';
import { Shape, shapeOf } from '../../services/leftRight';
import { useApp } from '../../state/store';
import { fmtKm } from '../../theme';

/** The shape a trip made, as big as the screen allows and with no map behind it. */
function Drawing({ line, width, height, walk }: { line: LonLat[]; width: number; height: number; walk: boolean }) {
  const c = usePage();
  const xy = useMemo(() => {
    if (line.length < 2) return null;
    const l = line, b = bboxOf(l), kx = Math.cos((((b.minLat + b.maxLat) / 2) * Math.PI) / 180), w = Math.max(1e-7, (b.maxLon - b.minLon) * kx), h = Math.max(1e-7, b.maxLat - b.minLat);
    const pad = 56, s = Math.min((width - pad * 2) / w, (height - pad * 2) / h), ox = (width - w * s) / 2, oy = (height - h * s) / 2;
    return l.map((p) => [ox + (p[0] - b.minLon) * kx * s, oy + (b.maxLat - p[1]) * s] as const);
  }, [line, width, height]);
  if (!xy) return <View style={{ height }} />;
  const d = xy.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' '), a = xy[0], z = xy[xy.length - 1];
  return (
    <View style={{ width, height }} accessible accessibilityRole="image" accessibilityLabel="The shape your trip made, as one thick line">
      <Svg width={width} height={height}>
        <Path d={d} stroke={c.look.skyText} strokeOpacity={0.18} strokeWidth={22} fill="none" strokeLinecap="round" strokeLinejoin="round" transform="translate(3 6)" />
        <Path d={d} stroke={c.edge} strokeWidth={22} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Path d={d} stroke={c.line} strokeWidth={13} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx={a[0]} cy={a[1]} r={12} fill={c.edge} stroke={c.line} strokeWidth={6} />
      </Svg>
      <View style={{ position: 'absolute', left: z[0] - 52, top: z[1] - (walk ? 104 * FEET : 52) }}><Figure walk={walk} size={104} /></View>
    </View>
  );
}

export default function LeftRightPicture() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePage(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions(), wide = width > height;
  const version = useApp((s) => s.dataVersion), working = useApp((s) => s.processing?.journeyId === id);
  const [s, setS] = useState<Shape | null | undefined>(undefined);
  useEffect(() => { let on = true; shapeOf(id, () => !on).then((x) => { if (on) setS(x); }).catch(() => { if (on) setS(null); }); return () => { on = false; }; }, [id, version]);
  if (s === undefined) return <View style={{ flex: 1, backgroundColor: c.look.land }} />;
  const roads = s?.newRoads?.length ?? 0, named = [...new Set((s?.newRoads ?? []).map((r) => r.name).filter(Boolean) as string[])], w = wide ? width * 0.5 : width;
  const share = () => {
    const message = shapeShare(s!.turns, roads);
    Alert.alert('Share these words?', `“${message}”\n\nThat’s all that is sent. No map, place, road name, date or time.`, [{ text: 'Not now', style: 'cancel' }, { text: 'Choose who', onPress: () => { Share.share({ message }).catch(() => {}); } }]);
  };
  const ink = c.look.text, land = height * (wide ? 0.6 : 0.5);
  const words = s ? (
    <View style={{ width: w, paddingHorizontal: 20, gap: 12 }}>
      <T cap={1.2} color={ink} style={{ ...BIG, fontSize: 54, lineHeight: 54, letterSpacing: -1.7 }}>{shapeWords(s.turns)}</T>
      <T color={ink} style={{ fontSize: 20, lineHeight: 27, fontWeight: '700' }}>
        {[fmtKm(s.meters), s.walk ? 'on foot, no plan' : s.newRoads === null ? (s.waiting && !working ? 'new roads are counted once there’s reception' : 'counting new roads…') : roads ? `${roads === 1 ? 'one road' : `${roads} roads`} new to you` : 'all on roads you know'].join(', ')}
      </T>
      <Go title="See it on the map" icon="map" onPress={() => router.push(`/journey/${id}`)} />
      {named.length || s.finds.length || s.newRoads?.some((r) => r.dirt) ? (
        <View style={{ backgroundColor: c.panel, borderRadius: 18, padding: 16, gap: 10 }}>
          {named.length ? <View><T color={c.ink} style={{ fontFamily: BIG.fontFamily, fontSize: 19, lineHeight: 26 }}>First time along</T><T color={c.ink} style={{ fontSize: 17, lineHeight: 25 }}>{named.slice(0, 6).join(', ')}{named.length > 6 ? ` and ${named.length - 6} more` : ''}{s.newRoads?.some((r) => r.dirt) ? '. Some of it is dirt, says the map' : ''}</T></View> : null}
          {s.finds.length ? <View><T color={c.ink} style={{ fontFamily: BIG.fontFamily, fontSize: 19, lineHeight: 26 }}>Along the way</T>{s.finds.map((f) => <T key={f.name} color={c.ink} style={{ fontSize: 17, lineHeight: 25 }}>{f.name}{f.what === 'passed' ? ', close by' : ''}</T>)}</View> : null}
        </View>
      ) : null}
      <View style={{ alignSelf: 'center' }}><Quiet title="Share the words" ink={ink} onPress={share} /></View>
      <T variant="small" center color={ink}>Turns are counted from the line, so they’re about right. The picture is only on this phone.</T>
    </View>
  ) : null;
  return (
    <View style={{ flex: 1, backgroundColor: c.look.land }}>
      <Sky width={width} height={land} fade={false} />
      <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Circle cx={width - 62} cy={insets.top + 74} r={32} fill={c.look.sun} />
        <Path d={`M0 ${land + 6}C${width * 0.3} ${land - 34} ${width * 0.72} ${land - 30} ${width} ${land + 14}V${height}H0Z`} fill={c.look.wood} />
        <Path d={`M0 ${land + 58}C${width * 0.34} ${land + 6} ${width * 0.7} ${land + 34} ${width} ${land + 74}V${height}H0Z`} fill={c.look.land} />
      </Svg>
      {!s ? <View style={{ flex: 1, padding: 20, paddingTop: insets.top + 80 }}><T color={c.look.skyText} style={BIG}>This trip is no longer on this phone.</T></View> : wide ? (
        <View style={{ flex: 1, flexDirection: 'row' }}><Drawing line={s.line} width={w} height={height} walk={s.walk} /><ScrollView contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 16 }}>{words}</ScrollView></View>
      ) : <ScrollView contentContainerStyle={{ paddingTop: insets.top + 50, paddingBottom: insets.bottom + 20 }}><Drawing line={s.line} width={w} height={Math.min(width * 1.12, height * 0.52)} walk={s.walk} />{words}</ScrollView>}
      <IconButton icon="close" label="Close" size={52} bg={c.panel} color={c.ink} onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} style={{ position: 'absolute', left: insets.left + 14, top: insets.top + 10 }} />
    </View>
  );
}
