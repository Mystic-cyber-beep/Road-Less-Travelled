import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { ReactNode, memo, useMemo, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { LayoutChangeEvent, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAP_BY, minutes, signFor, underPicture } from '../../core/bigFeed';
import { LonLat, haversine } from '../../core/geo';
import { pictureUp } from '../../core/pinWall';
import { Pin, pinAsPlace, pinLabel } from '../../core/pins';
import type { Place } from '../../core/places';
import { quickPin } from '../../services/feedMix';
import type { Lead } from '../../services/leads';
import { directionsTo } from '../../services/placeActions';
import { hasKnownPhoto } from '../../services/placeGallery';
import { WallScroll, useUp } from '../../services/wallScroll';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';
import { placeOf } from '../FeedCard';
import { PinPhoto, PinPicture, usePinPhoto } from '../PinPicture';
import { BIG, usePage } from '../PosterPage';
import { useStatusBar } from '../brand';
import { Button, T } from '../ui';
import { driveTo } from '../../services/curation';
import { SpotPrint, TakeMe, firstName, useFirstScreen } from './parts';
import { PlaceRow, ROUND, RoadStop, picW } from './RoadPost';

/** My Pins, laid out as calmly as the Feed: one place at a time, the closest first. Ideas are always said to be ideas, and are never mixed in. */
export function LookPins({ pins, most, here, width: w, all, onOpen, add, box, clear, plan, scroll, top }: { /** where the page is scrolled to, and how far down it this starts: pictures far from the screen are put down */ scroll: WallScroll; top: number; /** the board a day can be made from, named when there is more than one */ plan: { id: string; name: string | null } | null; pins: Pin[]; /** how many are put up so far */ most: number; /** the button that adds one */ add: ReactNode; /** how tall the space for the page is, and how much of its foot the floating bar covers */ box: number; clear: number; here: LonLat | null; width: number; all: Lead[]; onOpen: (p: Pin) => void }) {
  const t = useTheme(), pw = picW(w), first = useFirstScreen(clear + 46, pw * 0.9, box), h = Math.min(first.h, Math.round(pw * 1.2));
  const list = useMemo(() => pins.map((p) => { const m = here ? haversine(here, p.place.lonlat) : null; return { p, m: m ?? 0, mins: minutes(m, driveTo(pinAsPlace(p)), here) ?? 9e9 }; }).sort((a, b) => a.mins - b.mins || a.m - b.m).map((x) => x.p), [pins, here]);
  const ideas = useMemo(() => {
    const saved = new Set(pins.map((p) => p.place.id)), names = new Set(pins.map((p) => pinLabel(p).split(',')[0])), from = list[0]?.place.lonlat ?? here;
    const free = all.filter((x) => !x.pinned && !saved.has(x.placeId) && !names.has(firstName(x)));
    return (from ? [...free].sort((a, b) => (list.length ? haversine(from, placeOf(a)!.lonlat) - haversine(from, placeOf(b)!.lonlat) : a.lead - b.lead)) : free).slice(0, 4);
  }, [pins, all, list, here]);
  const why = useMemo(() => new Map(list.map((p) => { const name = pinLabel(p).split(',')[0]; return [p.id, all.find((x) => x.placeId === p.place.id || firstName(x) === name)?.why]; })), [list, all]);
  const more: ReactNode = ideas.length ? (
    <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 14 }}>
      <View><T variant="display" cap={1.4}>{pins.length ? `Ideas near ${pinLabel(list[0]).split(',')[0]}` : 'Start with one of these'}</T><T cap={1.6} color={t.muted} style={{ fontSize: 15, lineHeight: 20 }}>Not saved yet. Press the pin to keep one.</T></View>
      {ideas.map((x) => <PlaceRow key={x.key} s={x} sub={x.why} label={`Idea, not saved: ${x.name}. ${x.why}`} onPress={() => router.push({ pathname: '/place-photos', params: { p: JSON.stringify(placeOf(x)) } })}
        end={<Pressable onPress={() => quickPin(x.pin).then(() => toast('Saved to My Pins')).catch(() => toast('That didn’t save. Try again.'))} accessibilityRole="button" accessibilityLabel={`Save ${x.name}`} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="pin-outline" size={27} color={t.text} /></Pressable>} />)}
    </View>
  ) : null;
  if (!pins.length) return <View style={{ paddingBottom: 20 }}><Sky w={w} add={add} /><View style={{ paddingHorizontal: 16, paddingTop: 16, gap: 10 }}><Button title="Find places" icon="compass" kind="cta" size="lg" onPress={() => router.dismissTo('/(tabs)/discoveries')} /><Button title="Paste a link" icon="link" kind="secondary" onPress={() => router.push('/add-link')} /></View>{more}</View>;
  const up = list.slice(0, most);
  return (
    <View style={{ paddingBottom: 20 }}>
      {up.map((p, i) => (
        <Stop key={p.id} p={p} i={i} w={w} h={h} why={why.get(p.id)} here={here} onOpen={onOpen} scroll={scroll} top={top} onWords={i ? undefined : first.measure('first', ROUND.stop)} />
      ))}
      {up.length === list.length ? <>
        {plan ? <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 16, gap: 10 }}><T variant="display" cap={1.4}>{pins.length > 1 ? 'Ready to go?' : 'Make it a day out'}</T><Button title={plan.name ? `Make a day of ${plan.name}` : pins.length > 1 ? 'Make a day of these' : 'Plan a day around it'} icon="calendar-outline" kind="secondary" size="lg" onPress={() => router.push({ pathname: '/pins/plan', params: { id: plan.id } })} /></View> : null}
        {more}
      </> : null}
    </View>
  );
}

/** One place. Its picture is there while it is on the screen or near it; further off, a plain space of the same size keeps its room, as in the other walls. */
const Stop = memo(function Stop({ p, i, w, h, why, here, onOpen, scroll, top, onWords }: { p: Pin; i: number; w: number; h: number; why?: string; here: LonLat | null; onOpen: (p: Pin) => void; scroll: WallScroll; top: number; onWords?: (e: LayoutChangeEvent) => void }) {
  const t = useTheme(), pw = picW(w), place = pinAsPlace(p), m = here ? haversine(here, p.place.lonlat) : null, name = pinLabel(p), photo = usePinPhoto(p), at = useRef<{ y: number; h: number } | null>(null);
  const [instead, setInstead] = useState<string | null>(null); // kept while the picture is put down
  const up = useUp(scroll, () => pictureUp(i, at.current && { y: top + at.current.y, h: at.current.h }, scroll.screen));
  // one that is still being looked for is a plain map until it comes, with no stamp on it
  const pic = !up ? null : photo || hasKnownPhoto(place) ? <PinPicture pin={p} photo={photo} width={pw} height={h} rounded={0} onMap={(yes) => setInstead(yes ? MAP_BY : null)} /> : <SpotPrint pin={p} w={pw} h={h} />;
  return (
    <RoadStop w={w} onLayout={(e) => { const l = e.nativeEvent.layout; at.current = { y: l.y, h: l.height }; scroll.tell(); }} onWords={onWords}
      picture={<Pressable onPress={() => onOpen(p)} accessibilityRole="button" accessibilityLabel={`${name}. Opens it`} style={{ width: pw, height: h, borderRadius: 14, overflow: 'hidden', backgroundColor: up ? undefined : t.header }}>{pic}</Pressable>}>
      <View style={{ gap: 2 }}>
        <T variant="display" cap={1.4} style={{ fontSize: 25, lineHeight: 29 }}>{name}</T>
        {why ? <T cap={1.7} style={{ fontSize: 17.5, lineHeight: 24 }}>{why}</T> : null}
        {here ? <T cap={1.6} color={t.muted} style={{ fontSize: 16, lineHeight: 22 }}>{signFor(m, false, driveTo(place), here)}</T> : null}
        <Taken place={place} photo={photo} instead={instead} />
      </View>
      <TakeMe name={name} m={m} at={driveTo(place)} from={here} quiet={i > 0} go={() => directionsTo(place)} />
    </RoadStop>
  );
});

/** Who took the picture, or whose map it is, under every one. The licence is on the place's own page of photos. */
function Taken({ place, photo: g, instead }: { place: Place; photo: PinPhoto | null; /** what is there because the photo wouldn't load */ instead: string | null }) {
  const t = useTheme(), c = underPicture(g, instead);
  return <Pressable disabled={!c.more} onPress={() => router.push({ pathname: '/place-photos', params: { p: JSON.stringify(place) } })} accessibilityRole={c.more ? 'button' : 'text'} accessibilityLabel={c.more ? `${g!.credit}. Photo details` : c.text} hitSlop={{ top: 14, bottom: 14 }} style={{ alignSelf: 'flex-start' }}><T cap={1.6} color={t.muted} style={{ fontSize: 12.5, lineHeight: 17 }}>{c.text}</T></Pressable>;
}
/** Nothing pinned yet: the big sky the other first pages have, down to a horizon, and the page starts right under it. */
function Sky({ w, add }: { w: number; add: ReactNode }) {
  const c = usePage().scene, top = useSafeAreaInsets().top, size = w < 350 ? 40 : 52, sun = Math.round(Math.min(34, w * 0.085));
  useStatusBar(c.id === 'gulf' ? 'dark' : 'light');
  return (
    <LinearGradient colors={[c.sky[0], c.sky[1], c.sky[2]]} style={{ width: w, paddingTop: top + 18, paddingLeft: 20, paddingRight: 16, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <T cap={1.15} color={c.skyText} header style={{ ...BIG, flex: 1, fontSize: size, lineHeight: size, letterSpacing: -1.6 }}>Where do you want to go?</T>{add}
      </View>
      <T cap={1.35} color={c.skyText} style={{ fontSize: 17, lineHeight: 23, fontWeight: '700', marginTop: 4, marginRight: 90 }}>Pin it, and it’s waiting here for you.</T>
      <View style={{ height: sun, marginTop: 6 }}><View style={{ position: 'absolute', right: w * 0.1, top: 0, width: sun * 2, height: sun * 2, borderRadius: sun, backgroundColor: c.night ? '#F6EBC8' : '#FFFFFF' }} /></View>
    </LinearGradient>
  );
}
