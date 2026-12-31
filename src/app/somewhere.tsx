import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ClosedNote } from '../components/ClosedNote';
import { PinButton } from '../components/PinButton';
import { BIG, Go, PAGE_TOP, PageSky, Quiet, usePage, useSkyClock } from '../components/PosterPage';
import { MapCredit } from '../components/Sky';
import { Photo, WayMap, Words } from '../components/discover/parts';
import { BigTitle, SquareButton, T } from '../components/ui';
import { LonLat } from '../core/geo';
import { getHere } from '../services/exploreActions';
import { Known, discoverPicks, knownPick, goodPhoto } from '../services/discoverPicks';
import { sayBeen } from '../services/closer';
import { directionsTo } from '../services/placeActions';
import { placeFromParam, usePlaceGallery } from '../services/placeGallery';
import { isShut } from '../services/closures';
import { radius, useSky, useTheme } from '../theme';
import { mapState } from '../state/mapState';
import { bumpData } from '../state/store';

/** One place, opened from Discover: enough to decide, and one button to go. Where it is comes first, then its photos. */
export default function Somewhere() {
  const { p: param } = useLocalSearchParams<{ p: string }>(), given = useMemo(() => placeFromParam(param), [param]);
  const c = usePage(), sky = useSky(), t = useTheme(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const [here, setHere] = useState<LonLat | null>(() => mapState.userPos), [found, setFound] = useState<Known | null>(() => knownPick(given?.id));
  const [titleH, setTitleH] = useState(46), [past, setPast] = useState(false);
  useSkyClock(past);
  useEffect(() => { let live = true; getHere({ ask: false }).then(async (h) => { if (!live || !h || !given) return; setHere(h); await discoverPicks(h); const x = knownPick(given.id); if (live && x) setFound(x); }).catch(() => {}); return () => { live = false; }; }, [given]);
  const place = found?.place ?? given, gallery = usePlaceGallery(place).filter((g) => !g.unseen), lead = found?.photo ?? (place ? goodPhoto(place)?.photo : null) ?? null;
  if (!place) return null;
  const name = place.name ?? '', others = gallery.filter((g) => g.key !== lead?.key && g.uri !== lead?.uri).slice(0, 5), shut = isShut(place), back = () => (router.canGoBack() ? router.back() : router.dismissTo('/discoveries'));
  const foot = 84 + insets.bottom, words0 = insets.top + PAGE_TOP + 56 + titleH, skyH = words0 + 56, /* room for two lines of name, whatever this one takes: the map is never resized */ mapH = Math.max(Math.round(height * 0.44), insets.top + PAGE_TOP + 56 + 92 + 56 + (height < 700 ? 116 : 160));
  // the same words as on Discover: "20 min away". Only a closed place is red (ClosedNote)
  const when = found?.when.replace(/^About (\d+) minutes’ (drive|walk)$/, (_, m, w) => `${m} min ${w === 'walk' ? 'walk' : 'away'}`), dark = !!found?.today?.startsWith('It’ll be dark');
  const facts = found?.easy.filter((x) => x !== 'Best in daylight') ?? [];
  const words = (
    <View style={{ paddingHorizontal: 16, gap: 8, marginTop: -25 /* 16 under the panel's edge, which is 23 up over the map */ }}>
      {when ? <T color={t.muted} style={{ fontSize: 17, lineHeight: 23 }}>{when}</T> : null}
      {found?.today ? <T color={dark ? c.ink : t.muted} style={{ fontSize: 17, lineHeight: 23, fontWeight: dark ? '800' : '400' }}>{found.today}</T> : null}
      <T color={c.ink} style={{ fontSize: 19, lineHeight: 26, fontWeight: '600' }}>{found?.why ?? place.info.description ?? ''}</T>
      {facts.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>{facts.map((f) => <View key={f} style={{ backgroundColor: c.soft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7 }}><T color={c.ink} style={{ fontWeight: '800' }}>{f}</T></View>)}</View> : null}
      {shut ? <ClosedNote place={place} /> : null}
    </View>
  );
  const know = (
    <View style={{ paddingHorizontal: 16, gap: 8 }}>
      <Words size={24}>Before you go</Words>
      {(found?.notes ?? []).map((n) => <T key={n} color={c.ink}>{n}</T>)}
      <T color={c.ink}>{found?.arrival ? `Directions go to ${found.arrival}.` : 'Directions go to the place itself. We haven’t checked where to park.'} {found?.min === 999 ? 'That is in a straight line: the road is longer. Your maps app has the real drive.' : 'The time is worked out from the distance, so your maps app may say something different.'} Check the weather, tides and closures on the day.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginLeft: -10 }}>
        <Quiet title="I’ve been here" onPress={async () => { await sayBeen(place.id).catch(() => {}); bumpData(); back(); }} />
        {lead?.link ? <Quiet title="About the photo" onPress={() => Linking.openURL(lead.link!).catch(() => {})} /> : null}
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.panel }}>
      <ScrollView scrollEventThrottle={100} onScroll={(e) => setPast(e.nativeEvent.contentOffset.y > mapH - insets.top - 20)} contentContainerStyle={{ paddingBottom: foot + 20, gap: 18 }}>
        <View>
          <WayMap still here={here} to={place.lonlat} width={width} height={mapH} top={Math.min(skyH, mapH - 34 - 90)} bottom={34} />
          <PageSky words={words0} fade={56} over />
          <View onLayout={(e) => setTitleH(Math.round(e.nativeEvent.layout.height))} style={{ position: 'absolute', left: 16, right: 16, top: insets.top + PAGE_TOP + 56 }}><BigTitle width={width - 32} max={BIG.fontSize} lines={2} color={sky.skyText}>{name}</BigTitle></View>
          <MapCredit bottom={28} />
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: -1, height: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: c.panel }} />
        </View>
        {words}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
          {[...(lead ? [lead] : []), ...others].map((g) => <View key={g.key} style={{ width: others.length ? width * 0.8 : width - 32 }}><Photo photo={g} height={Math.round(width * 0.66)} label={`Photo of ${name}`} style={{ borderRadius: radius.photo }} /></View>)}
        </ScrollView>
        {know}
        <View style={{ position: 'absolute', left: 16, top: insets.top + PAGE_TOP }}><SquareButton icon="chevron-back" label="Back" onPress={back} /></View>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 10, flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: c.panel }}>
        <View style={{ flex: 1 }}><Go title={shut ? 'See what’s open' : 'Take me there'} icon="navigate" onPress={() => directionsTo(place, false, !!found?.foot)} /></View>
        <PinButton compact onLight source={{ kind: 'place', place }} style={{ width: 60, height: 60, borderRadius: 18, backgroundColor: c.soft }} ink={c.ink} savedInk={t.accentText} />
      </View>
    </View>
  );
}
