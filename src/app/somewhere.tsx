import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ClosedNote } from '../components/ClosedNote';
import { PinButton } from '../components/PinButton';
import { Go, Quiet, Sky, usePage } from '../components/PosterPage';
import { MapCredit } from '../components/Sky';
import { Photo, WayMap, Words, OpenStyle } from '../components/discover/parts';
import { SquareButton, T } from '../components/ui';
import { LonLat } from '../core/geo';
import { getHere } from '../services/exploreActions';
import { Pick, discoverPicks, knownPick, goodPhoto } from '../services/discoverPicks';
import { sayBeen } from '../services/closer';
import { directionsTo } from '../services/placeActions';
import { placeFromParam, usePlaceGallery } from '../services/placeGallery';
import { isShut } from '../services/closures';
import { useTheme } from '../theme';
import { bumpData } from '../state/store';

/** One place, opened from Discover: enough to decide, and one button to go. `v`: photo first, or where it is first. */
export default function Somewhere() {
  const { p: param, v = 'photo' } = useLocalSearchParams<{ p: string; v?: OpenStyle }>(), given = useMemo(() => placeFromParam(param), [param]);
  const c = usePage(), t = useTheme(), insets = useSafeAreaInsets(), { width, height } = useWindowDimensions();
  const [here, setHere] = useState<LonLat | null>(null), [found, setFound] = useState<Pick | null>(() => knownPick(given?.id));
  useEffect(() => { let live = true; getHere({ ask: false }).then(async (h) => { if (!live || !h || !given) return; setHere(h); const x = (await discoverPicks(h)).all.find((y) => y.place.id === given.id); if (live && x) setFound(x); }).catch(() => {}); return () => { live = false; }; }, [given]);
  const place = found?.place ?? given, gallery = usePlaceGallery(place).filter((g) => !g.unseen), lead = found?.photo ?? (place ? goodPhoto(place)?.photo : null) ?? null;
  if (!place) return null;
  const name = place.name ?? '', others = gallery.filter((g) => g.key !== lead?.key && g.uri !== lead?.uri).slice(0, 5), shut = isShut(place), back = () => (router.canGoBack() ? router.back() : router.dismissTo('/discoveries'));
  const foot = 84 + insets.bottom, mapH = v === 'map' ? Math.round(height * 0.48) : 250;
  const map = <View><WayMap still here={here} to={place.lonlat} width={width} height={mapH} top={v === 'map' ? insets.top + 190 : 30} bottom={v === 'map' ? 30 : 16} /><MapCredit bottom={v === 'map' ? 30 : 4} /></View>;
  const when = found ? `${found.when}. ${found.today ?? ''}`.trim() : null;
  const facts = found?.easy.filter((x) => x !== 'Best in daylight') ?? [];
  const photos = (first: boolean) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, gap: 12 }}>
      {[...(first && lead ? [lead] : []), ...others].map((g) => <View key={g.key} style={{ width: first ? width * 0.78 : 230 }}><Photo photo={g} height={first ? width * 0.62 : 170} label={`Photo of ${name}`} style={{ borderRadius: 16 }} /></View>)}
    </ScrollView>
  );
  const words = (
    <View style={{ paddingHorizontal: 18, gap: 8 }}>
      {v === 'photo' ? <Words size={name.length > 24 ? 31 : 40}>{name}</Words> : null}
      {when ? <T color={t.accentText} style={{ fontWeight: '800', fontSize: 17, lineHeight: 23 }}>{when}</T> : null}
      <T color={c.ink} style={{ fontSize: 19, lineHeight: 26, fontWeight: '600' }}>{found?.why ?? place.info.description ?? ''}</T>
      {facts.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>{facts.map((f) => <View key={f} style={{ backgroundColor: c.soft, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7 }}><T color={c.ink} style={{ fontWeight: '800' }}>{f}</T></View>)}</View> : null}
      {shut ? <ClosedNote place={place} /> : null}
    </View>
  );
  const know = (
    <View style={{ paddingHorizontal: 18, gap: 8 }}>
      <Words size={24}>Before you go</Words>
      {(found?.notes ?? []).map((n) => <T key={n} color={c.ink}>{n}</T>)}
      <T color={c.ink}>{found?.arrival ? `Directions go to ${found.arrival}.` : 'Directions go to the place itself. We haven’t checked where to park.'} The time is worked out from the distance, so your maps app may say something different. Check the weather, tides and closures on the day.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginLeft: -10 }}>
        <Quiet title="I’ve been here" onPress={async () => { await sayBeen(place.id).catch(() => {}); bumpData(); back(); }} />
        {lead?.link ? <Quiet title="About the photo" onPress={() => Linking.openURL(lead.link!).catch(() => {})} /> : null}
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.panel }}>
      <ScrollView contentContainerStyle={{ paddingBottom: foot + 20, gap: 18 }}>
        {v === 'map' ? (
          <>
            <View>{map}<Sky width={width} height={insets.top + 190} />
              <View style={{ position: 'absolute', left: 84, right: 16, top: insets.top + 8 }}><Words size={name.length > 20 ? 30 : 40} color={c.look.skyText}>{name}</Words></View>
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: -1, height: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: c.panel }} />
            </View>
            {words}{photos(true)}{know}
          </>
        ) : (
          <>
            {lead ? <View><Photo photo={lead} height={Math.round(Math.min(height * 0.5, width * 1.12)) + insets.top} label={`Photo of ${name}`} credit={false} /><T cap={1.4} color={c.ink} style={{ fontSize: 11.5, lineHeight: 15, opacity: 0.78, paddingHorizontal: 18, paddingTop: 6 }}>{lead.credit}</T></View> : <View style={{ height: insets.top + 60 }} />}
            {words}
            {map}
            {others.length ? photos(false) : null}
            {know}
          </>
        )}
        <View style={{ position: 'absolute', left: 12, top: insets.top + 8 }}><SquareButton icon="chevron-back" label="Back" kind="paper" onPress={back} /></View>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 10, flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.panel }}>
        <View style={{ flex: 1 }}><Go title={shut ? 'See what’s open' : 'Take me there'} icon="navigate" onPress={() => directionsTo(place, false, !!found?.foot)} /></View>
        <PinButton compact onLight source={{ kind: 'place', place }} style={{ width: 64, height: 64, borderRadius: 18, backgroundColor: c.soft }} ink={c.ink} />
      </View>
    </View>
  );
}
