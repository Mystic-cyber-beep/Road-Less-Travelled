import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { ReactNode, useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { minutes, signFor } from '../../core/bigFeed';
import { LonLat, haversine } from '../../core/geo';
import { Pin, pinAsPlace, pinLabel } from '../../core/pins';
import { quickPin } from '../../services/feedMix';
import type { Lead } from '../../services/leads';
import { directionsTo } from '../../services/placeActions';
import { hasKnownPhoto, leadPhoto } from '../../services/placeGallery';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';
import { placeOf } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { PinPicture } from '../PinPicture';
import { RoadsTop } from '../PosterTops';
import { Button, T } from '../ui';
import { SpotPrint, firstName, useFirstScreen } from './parts';
import { PlaceRow, RoadStop, picW } from './RoadPost';

const NONE: LonLat[][] = [];
/** My Pins on the same road as the Feed: one place at a time, the closest first. Ideas are always said to be ideas, and are never mixed in. */
export function LookPins({ pins, most, here, width: w, all, onOpen, add, box, clear }: { pins: Pin[]; /** how many are put up so far */ most: number; /** the button that adds one */ add: ReactNode; /** how tall the space for the page is, and how much of its foot the floating bar covers */ box: number; clear: number; here: LonLat | null; width: number; all: Lead[]; onOpen: (p: Pin) => void }) {
  const t = useTheme(), pw = picW(w), first = useFirstScreen(clear + 46, pw * 0.9, box), h = Math.min(first.h, Math.round(pw * 1.2));
  const m = (p: { lonlat: LonLat }) => (here ? haversine(here, p.lonlat) : null), mins = (p: Pin) => minutes(m(p.place), p.place.lonlat) ?? 9e9;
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
  // nothing saved: the sky page Journeys has too (PosterTops), with the way to a first pin on it, and some ideas under it
  if (!pins.length) return (
    <View style={{ paddingBottom: 20 }}>
      <RoadsTop lines={NONE} title="Where do you want to go?" line="Pin it, and your road starts here." right={add}>
        <View style={{ gap: 10 }}><Button title="Find places" icon="compass" kind="cta" size="xl" onPress={() => router.dismissTo('/(tabs)/discoveries')} /><Button title="Paste a link" icon="link" kind="secondary" onPress={() => router.push('/add-link')} /></View>
      </RoadsTop>
      {more}
    </View>
  );
  const up = list.slice(0, most);
  return (
    <View style={{ paddingBottom: 20 }}>
      {up.map((p, i) => (
        <RoadStop key={p.id} w={w} last={i === list.length - 1} onLayout={i ? undefined : first.measure('first', h)} sign={here ? signFor(m(p.place), false, p.place.lonlat) : null}
          picture={<Pressable onPress={() => onOpen(p)} accessibilityRole="button" accessibilityLabel={`${pinLabel(p)}. Opens it`} style={{ width: pw, height: h, borderRadius: 14, overflow: 'hidden', marginBottom: 10 }}>{pic(p)}</Pressable>}>
          <View style={{ gap: 2 }}><T variant="display" cap={1.4} style={{ fontSize: 25, lineHeight: 29 }}>{pinLabel(p)}</T>{why(p) ? <T cap={1.7} style={{ fontSize: 17.5, lineHeight: 24 }}>{why(p)}</T> : null}</View>
          <Pressable onPress={() => directionsTo(pinAsPlace(p))} accessibilityRole="button" accessibilityLabel={`Take me there: ${pinLabel(p)}`} accessibilityHint="Directions in your maps app" style={({ pressed }) => [{ minHeight: 52, borderRadius: 14, paddingHorizontal: 16, backgroundColor: t.primary, flexDirection: 'row', gap: 11, alignItems: 'center' }, pressed && { opacity: 0.8 }]}>
            <Ionicons name="navigate" size={21} color={t.primaryText} /><T cap={1.6} color={t.primaryText} style={{ fontSize: 16.5, lineHeight: 20, fontWeight: '800' }}>Take me there</T>
          </Pressable>
        </RoadStop>
      ))}
      {up.length === list.length ? more : null}
    </View>
  );
}
