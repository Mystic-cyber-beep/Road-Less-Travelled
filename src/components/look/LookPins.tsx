import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { ReactNode, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { clock, minutes } from '../../core/bigFeed';
import { LonLat, haversine } from '../../core/geo';
import { Pin, pinAsPlace, pinLabel } from '../../core/pins';
import type { FeedLook } from '../../config/feedLook';
import { quickPin } from '../../services/feedMix';
import type { Lead } from '../../services/leads';
import { directionsTo } from '../../services/placeActions';
import { hasKnownPhoto, leadPhoto } from '../../services/placeGallery';
import { publicSpot } from '../../services/stamp';
import { toast } from '../../state/store';
import { cardShadow, useTheme } from '../../theme';
import { placeOf } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { PinPicture } from '../PinPicture';
import { INK, PAPER_WHITE } from '../PostcardArt';
import { Button, T } from '../ui';
import { By, RoadBit, Sign, SpotArt, firstName } from './parts';

/** My Pins to go with each bolder Feed. Pins you made are solid; ideas are always said to be ideas, and are never mixed in. */
export function LookPins({ look, pins, here, width: w, all, onOpen }: { look: FeedLook; pins: Pin[]; here: LonLat | null; width: number; all: Lead[]; onOpen: (p: Pin) => void }) {
  const t = useTheme(), roadside = look === 'road';
  const m = (p: { lonlat: LonLat }) => (here ? haversine(here, p.lonlat) : null), time = (x: number | null) => { const n = minutes(x); return n == null ? null : clock(n); };
  const pictured = (p: Pin) => !!p.photo || hasKnownPhoto(pinAsPlace(p)) || !!leadPhoto(pinAsPlace(p));
  // the closest one with a picture leads; on the road they are all simply in order
  const list = useMemo(() => { const by = [...pins].sort((a, b) => (minutes(m(a.place)) ?? 9e9) - (minutes(m(b.place)) ?? 9e9) || (m(a.place) ?? 0) - (m(b.place) ?? 0)); if (roadside) return by; const i = by.findIndex(pictured); return i > 0 ? [by[i], ...by.filter((_, k) => k !== i)] : by; }, [pins, here, roadside]);
  const ideas = useMemo(() => {
    const saved = new Set(pins.map((p) => p.place.id)), names = new Set(pins.map((p) => pinLabel(p).split(',')[0])), from = list[0]?.place.lonlat ?? here;
    const free = all.filter((x) => !x.pinned && !saved.has(x.placeId) && !names.has(firstName(x)));
    return (from ? [...free].sort((a, b) => (list.length ? haversine(from, placeOf(a)!.lonlat) - haversine(from, placeOf(b)!.lonlat) : a.lead - b.lead)) : free).slice(0, 4);
  }, [pins, all, list, here]);
  const pic = (p: Pin, pw: number, ph: number) => { const place = pinAsPlace(p), own = leadPhoto(place); return p.photo || hasKnownPhoto(place) ? <PinPicture pin={p} width={pw} height={ph} rounded={0} /> : own ? <FeedPhoto photo={own} place={place} name={pinLabel(p)} width={pw} height={ph} /> : <SpotArt spot={publicSpot(place)} w={pw} h={ph} label={`Map of ${pinLabel(p)}`} />; };
  const go = (p: Pin, wide?: boolean) => (
    <Pressable onPress={() => directionsTo(pinAsPlace(p))} accessibilityRole="button" accessibilityLabel={`Take me there: ${pinLabel(p)}`} style={({ pressed }) => [{ minHeight: 48, borderRadius: 14, paddingHorizontal: wide ? 18 : 0, width: wide ? undefined : 48, backgroundColor: wide ? t.primary : 'transparent', flexDirection: 'row', gap: 9, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.7 }]}>
      <Ionicons name="navigate" size={wide ? 20 : 23} color={wide ? t.primaryText : roadside ? '#0A6A75' : t.accentText} />{wide ? <T cap={1.5} color={t.primaryText} style={{ fontSize: 16.5, lineHeight: 21, fontWeight: '800' }}>Take me there</T> : null}
    </Pressable>
  );
  const paper = { padding: 5, backgroundColor: PAPER_WHITE, borderRadius: 3, ...cardShadow(t) }, dark = '#5F4A40';
  const idea = (x: Lead, pw: number, ph: number) => (
    <View key={x.key} style={{ width: pw, gap: 5 }}>
      <Pressable onPress={() => router.push({ pathname: '/place-photos', params: { p: JSON.stringify(placeOf(x)) } })} accessibilityRole="button" accessibilityLabel={`Idea, not saved: ${x.name}. ${x.why}`}><FeedPhoto photo={x.photos[0]} name={x.name} width={pw} height={ph} /></Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><View style={{ flex: 1 }}><T cap={1.5} style={{ fontSize: 16, lineHeight: 20, fontWeight: '800' }}>{firstName(x)}</T>{time(x.m) ? <T cap={1.5} color={t.muted} style={{ fontSize: 14, lineHeight: 18 }}>{time(x.m)}</T> : null}</View>
        <Pressable onPress={() => quickPin(x.pin).then(() => toast('Saved to My Pins')).catch(() => toast('That didn’t save. Try again.'))} accessibilityRole="button" accessibilityLabel={`Save ${x.name}`} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="bookmark-outline" size={26} color={t.text} /></Pressable></View>
      <By s={x} g={x.photos[0]} p={{ soft: t.muted } as any} />
    </View>
  );
  const half = Math.floor((w - 44) / 2), title = !pins.length ? 'Start with one of these' : `Ideas near ${pinLabel(list[0]).split(',')[0]}`;
  const more: ReactNode = ideas.length ? (
    <View style={{ paddingHorizontal: 16, paddingTop: 26, gap: 12 }}>
      <View><T variant="display" cap={1.4}>{title}</T>{pins.length ? <T cap={1.6} color={t.muted} style={{ fontSize: 15, lineHeight: 20 }}>Not saved yet. Tap the bookmark to keep one.</T> : null}</View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{ideas.map((x) => idea(x, half, Math.round(half * 1.15)))}</View>
    </View>
  ) : null;
  if (!pins.length) return (
    <View style={{ paddingBottom: 20 }}>
      {roadside ? <><View style={{ paddingHorizontal: 18, gap: 4 }}><T variant="display" cap={1.4} style={{ fontSize: 32, lineHeight: 37 }}>Your road starts here</T><T cap={1.6} color={t.muted} style={{ fontSize: 17, lineHeight: 23 }}>Pin a place and it goes on the map of what’s next.</T></View><RoadBit w={w} h={96} from={0.2} to={0.62} /><RoadBit w={w} h={64} from={0.62} to={0.5} dashed /></>
        : <View style={{ paddingHorizontal: 18, gap: 4 }}><T variant="display" cap={1.4} style={{ fontSize: 34, lineHeight: 39 }}>Where have you always wanted to go?</T><T cap={1.6} color={t.muted} style={{ fontSize: 17, lineHeight: 23 }}>Save it and it lives here.</T></View>}
      {more}
      <View style={{ padding: 16 }}><Button title="Find somewhere else" icon="search" kind="secondary" size="lg" onPress={() => router.dismissTo('/(tabs)/discoveries')} /></View>
    </View>
  );
  if (roadside) { let at = 0.5; return (
    <View style={{ paddingBottom: 20 }}>
      <View style={{ paddingHorizontal: 18 }}><T variant="display" cap={1.4} style={{ fontSize: 29, lineHeight: 34 }}>The road ahead</T></View>
      {list.map((p, i) => { const from = at, side = i % 2 ? 'left' : 'right', to = side === 'left' ? 0.2 : 0.8; at = to; const cw = w - 52, pw = cw - 10, tm = time(m(p.place)); return (
        <View key={p.id}>
          <RoadBit w={w} h={i ? 96 : 84} from={from} to={to} />
          {tm ? <View style={{ position: 'absolute', top: i ? 22 : 12, left: 18, right: 18 }}><Sign side={side === 'left' ? 'right' : 'left'}>{tm}</Sign></View> : null}
          <View style={{ ...paper, width: cw, marginHorizontal: 10, alignSelf: side === 'left' ? 'flex-start' : 'flex-end' }}>
            <Pressable onPress={() => onOpen(p)} accessibilityRole="button" accessibilityLabel={`${pinLabel(p)}${tm ? `, about ${tm}` : ''}`}>{pic(p, pw, Math.round(pw / (list.length > 3 ? 1.6 : 1.35)))}</Pressable>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 9 }}><T variant="display" cap={1.4} color={INK} style={{ flex: 1, minWidth: 120, fontSize: 22, lineHeight: 26 }}>{pinLabel(p)}</T>{go(p, true)}</View>
          </View>
        </View>
      ); })}
      <RoadBit w={w} h={80} from={at} to={0.5} dashed />
      <View style={{ marginTop: -14 }}>{more}</View>
    </View>
  ); }
  const [top, ...rest] = list, tm = time(m(top.place));
  return (
    <View style={{ paddingBottom: 20 }}>
      <Pressable onPress={() => onOpen(top)} accessibilityRole="button" accessibilityLabel={`${pinLabel(top)}${tm ? `, about ${tm}` : ''}`}>{pic(top, w, Math.round(w * 1.12))}</Pressable>
      <View style={{ paddingHorizontal: 18, paddingTop: 13, paddingBottom: 26, gap: 12 }}>
        <View><T variant="display" cap={1.4} style={{ fontSize: 33, lineHeight: 38 }}>{pinLabel(top)}</T>{tm ? <T cap={1.6} color={t.muted} style={{ fontSize: 17, lineHeight: 23 }}>{`About ${tm} from you`}</T> : null}</View>{go(top, true)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
        {rest.map((p, i) => { const wide = (rest.length % 2 === 1 && i === 0), pw = wide ? w : Math.floor((w - 4) / 2), tt = time(m(p.place)); return (
          <View key={p.id} style={{ width: pw, paddingBottom: 14 }}>
            <Pressable onPress={() => onOpen(p)} accessibilityRole="button" accessibilityLabel={`${pinLabel(p)}${tt ? `, about ${tt}` : ''}`}>{pic(p, pw, Math.round(wide ? w * 0.66 : pw * 1.25))}</Pressable>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: wide ? 18 : 12, paddingRight: wide ? 12 : 2, paddingTop: 6 }}><View style={{ flex: 1 }}><T cap={1.5} style={{ fontSize: 17, lineHeight: 21, fontWeight: '800' }}>{pinLabel(p)}</T>{tt ? <T cap={1.5} color={t.muted} style={{ fontSize: 15, lineHeight: 19 }}>{tt}</T> : null}</View>{go(p)}</View>
          </View>
        ); })}
      </View>
      {more}
    </View>
  );
}
