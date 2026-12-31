import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { ReactNode, useMemo } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { minutes, shortCredit, signFor } from '../../core/bigFeed';
import { LonLat, haversine } from '../../core/geo';
import { Pin, pinAsPlace, pinLabel } from '../../core/pins';
import { quickPin } from '../../services/feedMix';
import type { Lead } from '../../services/leads';
import { directionsTo } from '../../services/placeActions';
import { hasKnownPhoto, leadPhoto } from '../../services/placeGallery';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';
import { Paper, placeOf } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { PinPicture, usePinPhoto } from '../PinPicture';
import { BIG, usePage } from '../PosterPage';
import { useStatusBar } from '../brand';
import { Button, T } from '../ui';
import { driveTo } from '../../services/curation';
import { MapBy, SpotPrint, TakeMe, firstName, useFirstScreen } from './parts';
import { PlaceRow, RoadStop, picW } from './RoadPost';

/** My Pins, laid out as calmly as the Feed: one place at a time, the closest first. Ideas are always said to be ideas, and are never mixed in. */
export function LookPins({ pins, most, here, width: w, all, onOpen, add, box, clear, plan }: { /** the board a day can be made from, named when there is more than one */ plan: { id: string; name: string | null } | null; pins: Pin[]; /** how many are put up so far */ most: number; /** the button that adds one */ add: ReactNode; /** how tall the space for the page is, and how much of its foot the floating bar covers */ box: number; clear: number; here: LonLat | null; width: number; all: Lead[]; onOpen: (p: Pin) => void }) {
  const t = useTheme(), pw = picW(w), first = useFirstScreen(clear + 46, pw * 0.9, box), h = Math.min(first.h, Math.round(pw * 1.2));
  const m = (p: { lonlat: LonLat }) => (here ? haversine(here, p.lonlat) : null), mins = (p: Pin) => minutes(m(p.place), driveTo(pinAsPlace(p)), here) ?? 9e9;
  const list = useMemo(() => [...pins].sort((a, b) => mins(a) - mins(b) || (m(a.place) ?? 0) - (m(b.place) ?? 0)), [pins, here]);
  const ideas = useMemo(() => {
    const saved = new Set(pins.map((p) => p.place.id)), names = new Set(pins.map((p) => pinLabel(p).split(',')[0])), from = list[0]?.place.lonlat ?? here;
    const free = all.filter((x) => !x.pinned && !saved.has(x.placeId) && !names.has(firstName(x)));
    return (from ? [...free].sort((a, b) => (list.length ? haversine(from, placeOf(a)!.lonlat) - haversine(from, placeOf(b)!.lonlat) : a.lead - b.lead)) : free).slice(0, 4);
  }, [pins, all, list, here]);
  const why = (p: Pin) => all.find((x) => x.placeId === p.place.id || firstName(x) === pinLabel(p).split(',')[0])?.why;
  const pic = (p: Pin) => { const place = pinAsPlace(p), own = leadPhoto(place); return p.photo || hasKnownPhoto(place) ? <PinPicture pin={p} width={pw} height={h} rounded={0} /> : own ? <FeedPhoto photo={own} place={place} name={pinLabel(p)} width={pw} height={h} /> : <SpotPrint pin={p} w={pw} h={h} />; };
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
        <RoadStop key={p.id} w={w} onLayout={i ? undefined : first.measure('first', h)}
          picture={<Pressable onPress={() => onOpen(p)} accessibilityRole="button" accessibilityLabel={`${pinLabel(p)}. Opens it`} style={{ width: pw, height: h, borderRadius: 14, overflow: 'hidden' }}>{pic(p)}</Pressable>}>
          <View style={{ gap: 2 }}>
            <T variant="display" cap={1.4} style={{ fontSize: 25, lineHeight: 29 }}>{pinLabel(p)}</T>
            {why(p) ? <T cap={1.7} style={{ fontSize: 17.5, lineHeight: 24 }}>{why(p)}</T> : null}
            {here ? <T cap={1.6} color={t.muted} style={{ fontSize: 16, lineHeight: 22 }}>{signFor(m(p.place), false, driveTo(pinAsPlace(p)), here)}</T> : null}
            <Taken pin={p} />
          </View>
          <TakeMe name={pinLabel(p)} m={m(p.place)} at={driveTo(pinAsPlace(p))} from={here} quiet={i > 0} go={() => directionsTo(pinAsPlace(p))} />
        </RoadStop>
      ))}
      {up.length === list.length ? <>
        {plan ? <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 16, gap: 10 }}><T variant="display" cap={1.4}>{pins.length > 1 ? 'Ready to go?' : 'Make it a day out'}</T><Button title={plan.name ? `Make a day of ${plan.name}` : pins.length > 1 ? 'Make a day of these' : 'Plan a day around it'} icon="calendar-outline" kind="secondary" size="lg" onPress={() => router.push({ pathname: '/pins/plan', params: { id: plan.id } })} /></View> : null}
        {more}
      </> : null}
    </View>
  );
}

/** Who took the picture, or whose map it is, under every one. The licence is on the place's own page of photos. */
function Taken({ pin }: { pin: Pin }) {
  const t = useTheme(), place = pinAsPlace(pin), known = usePinPhoto(pin), own = known ? null : leadPhoto(place), g = known ?? own;
  if (!g) return <MapBy p={{ soft: t.muted } as Paper} />;
  const c = shortCredit(g.short, g.credit);
  return <Pressable disabled={!c.more} onPress={() => router.push({ pathname: '/place-photos', params: { p: JSON.stringify(place) } })} accessibilityRole={c.more ? 'button' : 'text'} accessibilityLabel={c.more ? `${g.credit}. Photo details` : g.credit} hitSlop={{ top: 14, bottom: 14 }} style={{ alignSelf: 'flex-start' }}><T cap={1.6} color={t.muted} style={{ fontSize: 12.5, lineHeight: 17 }}>{c.more ? c.text.replace('© ', 'Photo: ') : c.text}</T></Pressable>;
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
