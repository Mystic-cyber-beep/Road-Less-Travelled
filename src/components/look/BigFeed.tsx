import React, { ReactElement, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { shapeOf } from '../../services/feedShape';
import type { Lead } from '../../services/leads';
import { LonLat } from '../../core/geo';
import { useTheme } from '../../theme';
import { Actions, CardDo, Go, usePage } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { useTabClearance } from '../tabBar';
import { T } from '../ui';
import { By, Finish, MapBy, MapStrip, ThenNow, Why, Yours, far, firstName } from './parts';

type Part = { key: string; at: 'big'; s: Lead } | { key: string; at: 'soon'; xs: Lead[] } | { key: string; at: 'road'; s: Lead } | { key: string; at: 'set'; s: Lead } | { key: string; at: 'which'; xs: [Lead, Lead] } | { key: string; at: 'map' } | { key: string; at: 'yours' } | { key: string; at: 'end' };

/** The running order: a great photo, then something different, never the same shape twice running. Each place once. */
export function program(all: Lead[], map: boolean): Part[] {
  const left = [...all], out: Part[] = [];
  const take = (ok: (s: Lead) => boolean = () => true) => { const i = left.findIndex(ok); return i < 0 ? null : left.splice(i, 1)[0]; };
  const big = () => { const s = take(); if (s) out.push({ key: s.key, at: 'big', s }); };
  const road = take((s) => s.road?.what === 'in' && s.road.km > 15), set = take((s) => s.photos.length > 2);
  big();
  const soon = left.filter((s) => (s.m ?? 9e9) < 32_000).sort((a, b) => a.m! - b.m!).slice(0, 5); if (soon.length > 2) { soon.forEach((s) => left.splice(left.indexOf(s), 1)); out.push({ key: 'soon', at: 'soon', xs: soon }); }
  big();
  if (road) out.push({ key: road.key, at: 'road', s: road });
  if (set) out.push({ key: set.key, at: 'set', s: set });
  if (map) out.push({ key: 'map', at: 'map' });
  const a = take(), b = take(); if (a && b) out.push({ key: 'which', at: 'which', xs: [a, b] });
  big(); out.push({ key: 'yours', at: 'yours' });
  while (left.length) big();
  return [...out, { key: 'end', at: 'end' }];
}

/** Direction A, "Big": the photo is the page, edge to edge, and what comes next is never the same shape. */
export function BigFeed({ all, map, on, still, bar }: { all: Lead[]; map: { then: LonLat[][]; now: LonLat[][] } | null; on: CardDo; still: boolean; bar: ReactElement }) {
  const t = useTheme(), p = usePage(), clear = useTabClearance(), { width, height } = useWindowDimensions(), w = Math.min(width, 640), pad = 18;
  const parts = useMemo(() => program(all, !!map), [all.map((x) => x.key).join(), !!map]), now = (s: Lead) => all.find((x) => x.key === s.key) ?? s;
  const foot = (s: Lead) => <><View style={{ flexDirection: 'row' }}><Go s={s} p={p} /></View><Actions s={s} on={on} still={still} p={p} /></>;
  const row = ({ item: x }: { item: Part }) => {
    if (x.at === 'end') return <Finish p={p} w={w} />;
    if (x.at === 'yours') return <View style={{ alignItems: 'center', paddingBottom: 44 }}><Yours w={w - pad * 2} p={p} /></View>;
    if (x.at === 'map') return map ? <View style={{ alignItems: 'center', paddingBottom: 48 }}><ThenNow m={map} w={w - pad * 2} p={p} /></View> : null;
    if (x.at === 'soon') return (
      <View style={{ paddingBottom: 46 }}>
        <T variant="display" cap={1.4} style={{ paddingHorizontal: pad, paddingBottom: 12, fontSize: 30, lineHeight: 35 }}>Got an hour?</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: pad }}>
          {x.xs.map((s) => (
            <Pressable key={s.key} onPress={() => on.open(now(s))} accessibilityRole="button" accessibilityLabel={`${s.name}, about ${far(s)} from you`} style={{ width: w * 0.56, gap: 6 }}>
              <FeedPhoto photo={s.photos[0]} name={s.name} width={w * 0.56} height={Math.round(w * 0.78)} still={still} />
              <T variant="display" cap={1.4} color={t.accentText}>{far(s)}</T>
              <T cap={1.6} style={{ fontSize: 17, lineHeight: 22, fontWeight: '800', marginTop: -4 }}>{firstName(s)}</T>
              <By s={s} g={s.photos[0]} p={p} />
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );
    if (x.at === 'which') { const [a, b] = x.xs.map(now), half = Math.floor((w - 4) / 2); return (
      <View style={{ paddingBottom: 46 }}>
        <T variant="display" cap={1.4} style={{ paddingHorizontal: pad, paddingBottom: 12, fontSize: 30, lineHeight: 35 }}>Which one this weekend?</T>
        <View style={{ flexDirection: 'row', gap: 4 }}>{[a, b].map((s) => (
          <Pressable key={s.key} onPress={() => on.open(s)} accessibilityRole="button" accessibilityLabel={`${s.name}. ${s.why}`} style={{ width: half, gap: 7 }}>
            <FeedPhoto photo={s.photos[0]} name={s.name} width={half} height={Math.round(half * 1.7)} still={still} />
            <View style={{ paddingHorizontal: 12, gap: 2 }}><T cap={1.5} style={{ fontSize: 18, lineHeight: 22, fontWeight: '800' }}>{firstName(s)}</T><T cap={1.6} color={p.soft} style={{ fontSize: 15, lineHeight: 20 }}>{far(s) ? `About ${far(s)}` : s.where}</T><By s={s} g={s.photos[0]} p={p} /></View>
          </Pressable>
        ))}</View>
      </View>
    ); }
    const s = now(x.s), g = s.photos[0], open = () => on.open(s);
    if (x.at === 'road') return (
      <View style={{ paddingBottom: 46 }}>
        <T variant="display" cap={1.4} style={{ paddingHorizontal: pad, paddingBottom: 12, fontSize: 30, lineHeight: 35 }}>Follow this road</T>
        <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`The road to ${s.name}. Opens it`}><MapStrip s={s} w={w} h={Math.round(w * 0.62)} /><View style={{ height: 4 }} /><FeedPhoto photo={g} name={s.name} width={w} height={Math.round(w / Math.max(1.3, shapeOf(g)))} still={still} /></Pressable>
        <View style={{ paddingHorizontal: pad, paddingTop: 12, gap: 10 }}><View><Why s={s} p={p} /><By s={s} g={g} p={p} /><MapBy p={p} /></View>{foot(s)}</View>
      </View>
    );
    if (x.at === 'set') { const c = Math.floor((w - 4) / 2); return (
      <View style={{ paddingBottom: 46 }}>
        <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${s.photos.length} photos of ${s.name}`} style={{ gap: 4 }}>
          <FeedPhoto photo={g} name={s.name} width={w} height={Math.round(w * 0.74)} still={still} />
          <View style={{ flexDirection: 'row', gap: 4 }}>{s.photos.slice(1, 3).map((q) => <FeedPhoto key={q.key} photo={q} name={s.name} width={c} height={c} still={still} />)}</View>
        </Pressable>
        <View style={{ paddingHorizontal: pad, paddingTop: 12, gap: 10 }}><View><Why s={s} p={p} />{s.photos.slice(0, 3).filter((q, i, xs) => xs.findIndex((y) => y.short === q.short) === i).map((q) => <By key={q.key} s={s} g={q} p={p} />)}</View>{foot(s)}</View>
      </View>
    ); }
    return (
      <View style={{ paddingBottom: 46 }}>
        <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`Photo of ${s.name}. Opens it`}><FeedPhoto photo={g} name={s.name} width={w} height={Math.round(Math.min(height * 0.62, Math.max(w / shapeOf(g), w * 1.28)))} still={still} /></Pressable>
        <View style={{ paddingHorizontal: pad, paddingTop: 13, gap: 10 }}><View><Why s={s} p={p} size={31} /><By s={s} g={g} p={p} /></View>{foot(s)}</View>
      </View>
    );
  };
  return <View style={{ flex: 1, backgroundColor: t.bg }}>{bar}<FlatList testID="feed-list" data={parts} keyExtractor={(x) => x.key} renderItem={row} style={{ width: w, alignSelf: 'center' }} contentContainerStyle={{ paddingBottom: clear }} showsVerticalScrollIndicator={false} initialNumToRender={2} maxToRenderPerBatch={2} windowSize={5} /></View>;
}
