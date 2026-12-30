import React, { ReactElement, useMemo } from 'react';
import { FlatList, Pressable, View, useWindowDimensions } from 'react-native';
import { Stop, clock, road } from '../../core/bigFeed';
import { LonLat } from '../../core/geo';
import { shapeOf } from '../../services/feedShape';
import type { Lead } from '../../services/leads';
import { cardShadow, useTheme } from '../../theme';
import { Actions, CardDo, Go, Paper, placeOf, usePage } from '../FeedCard';
import { FeedPhoto } from '../FeedPhoto';
import { INK, PAPER_WHITE } from '../PostcardArt';
import { useTabClearance } from '../tabBar';
import { T } from '../ui';
import { By, Finish, MapBy, MapStrip, RoadBit, Sign, ThenNow, Why, Yours, credits, far, firstName, strip } from './parts';

type Part = { key: string; from: number; to: number } & ({ stop: Stop<Lead> } | { also: 'start' | 'map' | 'yours' | 'end' });
/** The whole way out, with a bend between each stop: the road comes out of one print and goes in behind the next. */
export function route(all: Lead[], map: boolean): Part[] {
  const xs: ({ stop: Stop<Lead> } | { also: 'start' | 'map' | 'yours' | 'end' })[] = [{ also: 'start' }, ...road(all).map((stop) => ({ stop }))];
  const third = (n: number) => { let k = 0; for (let i = 0; i < xs.length; i++) { const x = xs[i]; if ('stop' in x && x.stop.kind !== 'sign' && ++k === n) return i + 1; } return xs.length; };
  if (map) xs.splice(third(4), 0, { also: 'map' });
  xs.splice(third(7), 0, { also: 'yours' }); xs.push({ also: 'end' });
  let at = 0.5;
  return xs.map((x, i) => { const from = at, s = 'stop' in x ? x.stop : null; at = s?.kind === 'big' ? (s.side === 'left' ? 0.2 : 0.8) : s?.kind === 'sign' ? (i % 4 < 2 ? 0.72 : 0.3) : 0.5; return { ...x, key: s ? (s.kind === 'sign' ? `sign${s.min}` : s.kind === 'two' ? s.xs[0].key : s.x.key) : (x as { also: string }).also, from, to: at } as Part; });
}

/** Direction B, "The road": you scroll outwards from where you are. The further down, the further away. */
export function RoadFeed({ all, map, on, still, bar }: { all: Lead[]; map: { then: LonLat[][]; now: LonLat[][] } | null; on: CardDo; still: boolean; bar: ReactElement }) {
  const t = useTheme(), page = usePage(), clear = useTabClearance(), { width } = useWindowDimensions(), w = Math.min(width, 640), known = all.some((x) => x.m != null);
  const parts = useMemo(() => route(all, !!map), [all.map((x) => x.key).join(), !!map]), now = (s: Lead) => all.find((x) => x.key === s.key) ?? s;
  const p: Paper = { ...page, bg: PAPER_WHITE, ink: INK, soft: '#5F4A40', act: t.dark ? '#0A6A75' : t.primary, onAct: t.dark ? '#FFFFFF' : t.primaryText, rule: '#EADFCF', red: '#D92D3A', star: '#A32B16' };
  const paper = { padding: 5, backgroundColor: PAPER_WHITE, borderRadius: 3, ...cardShadow(t) };
  const row = ({ item: x }: { item: Part }) => {
    const gap = 60, bend = <RoadBit w={w} h={gap} from={x.from} to={x.to} />;
    // the road goes on behind whatever is here
    const over = (c: ReactElement, h = 0) => <View>{x.key === 'start' ? null : bend}<View><View style={{ position: 'absolute', left: w * x.to - 15, top: -2, bottom: -2, width: 30, backgroundColor: t.dark ? '#4A5550' : '#3E3A37', alignItems: 'center' }}><View style={{ width: 0, flex: 1, borderLeftWidth: 3, borderStyle: 'dashed', borderColor: '#FFF6DF' }} /></View>{c}</View></View>;
    if ('also' in x) {
      if (x.also === 'end') return <View>{bend}<Finish p={page} w={w} /></View>;
      if (x.also === 'start') return <View style={{ paddingHorizontal: 18, paddingTop: 2 }}><T variant="display" cap={1.4} style={{ fontSize: 31, lineHeight: 36 }}>{known ? 'You’re here. How far today?' : 'How far today?'}</T><T cap={1.6} color={page.soft} style={{ fontSize: 16, lineHeight: 22 }}>The further you scroll, the further you go.</T></View>;
      const c = x.also === 'map' ? (map ? <ThenNow m={map} w={w - 64} p={page} /> : null) : <Yours w={w - 36} p={page} />;
      return over(<View style={{ marginHorizontal: x.also === 'map' ? 18 : 18, backgroundColor: t.bg, ...(x.also === 'map' ? { padding: 14, borderRadius: 6, ...cardShadow(t), backgroundColor: t.card } : null) }}>{c}</View>);
    }
    const st = x.stop;
    if (st.kind === 'sign') return over(<View style={{ paddingHorizontal: 18, paddingVertical: 4 }}><Sign side={x.to > 0.5 ? 'left' : 'right'}>{st.min == null ? 'One day' : `${clock(st.min)} from you`}</Sign></View>);
    if (st.kind === 'two') { const pw = Math.floor((w - 34) / 2) - 10; return over(
      <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 12 }}>{st.xs.map(now).map((s, i) => (
        <Pressable key={s.key} onPress={() => on.open(s)} accessibilityRole="button" accessibilityLabel={`${s.name}, about ${far(s)}. ${s.why}`} style={{ ...paper, marginTop: i ? 26 : 0, alignSelf: 'flex-start', transform: [{ rotate: i ? '1.4deg' : '-1.4deg' }] }}>
          <FeedPhoto photo={s.photos[0]} name={s.name} width={pw} height={Math.round(pw * 1.2)} still={still} />
          <View style={{ width: pw, padding: 6, gap: 1 }}><T cap={1.5} color={INK} style={{ fontSize: 16.5, lineHeight: 20, fontWeight: '800' }}>{firstName(s)}</T><T cap={1.5} color={p.act} style={{ fontSize: 15, lineHeight: 19, fontWeight: '800' }}>{far(s)}</T><By s={s} g={s.photos[0]} p={p} /></View>
        </Pressable>
      ))}</View>); }
    const s = now(st.x), g = s.photos[0], cw = w - 52, pw = cw - 10;
    return over(
      <View style={{ ...paper, width: cw, alignSelf: st.side === 'left' ? 'flex-start' : 'flex-end', marginHorizontal: 10, transform: [{ rotate: still ? '0deg' : st.side === 'left' ? '-0.8deg' : '0.8deg' }] }}>
        <Pressable onPress={() => on.open(s)} accessibilityRole="button" accessibilityLabel={`Photo of ${s.name}. Opens it`}><FeedPhoto photo={g} name={s.name} width={pw} height={Math.round(pw / Math.min(1.5, Math.max(0.8, shapeOf(g))))} still={still} />
          {/* the last of the road there, where it is known; otherwise a few more photos of it */}
          {strip(s) ? <View style={{ marginTop: 4 }}><MapStrip s={s} w={pw} h={78} /></View> : s.photos.length > 2 ? <View style={{ flexDirection: 'row', gap: 4, marginTop: 4 }}>{s.photos.slice(1, 3).map((q) => <FeedPhoto key={q.key} photo={q} place={placeOf(s)} name={s.name} width={Math.floor((pw - 4) / 2)} height={Math.round(pw * 0.36)} still={still} />)}</View> : null}</Pressable>
        <View style={{ padding: 9, paddingBottom: 0, gap: 9 }}><View><Why s={s} p={p} size={25} />{credits(s).map((q) => <By key={q.key} s={s} g={q} p={p} />)}{strip(s) ? <MapBy p={p} /> : null}</View><View style={{ flexDirection: 'row' }}><Go s={s} p={p} /></View><Actions s={s} on={on} still={still} p={p} /></View>
      </View>);
  };
  return <View style={{ flex: 1, backgroundColor: t.bg }}>{bar}<FlatList testID="feed-list" data={parts} keyExtractor={(x) => x.key} renderItem={row} style={{ width: w, alignSelf: 'center' }} contentContainerStyle={{ paddingBottom: clear }} showsVerticalScrollIndicator={false} initialNumToRender={4} maxToRenderPerBatch={3} windowSize={5} /></View>;
}
