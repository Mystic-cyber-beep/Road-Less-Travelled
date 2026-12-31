import { useFocusEffect } from 'expo-router';
import React, { ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LonLat, haversine } from '../../core/geo';
import { usePlaceSearch } from '../../hooks/usePlaceSearch';
import { Area, Around, KINDS, KindId, Spot, areaOf, around, spotsFor } from '../../services/discoverMap';
import { getHere, noLocationReason } from '../../services/exploreActions';
import { feedLookUp } from '../../services/feedPlaces';
import { openDirections } from '../../services/navigation';
import { directionsTo } from '../../services/placeActions';
import { useReports } from '../../services/placeReports';
import { mapState } from '../../state/mapState';
import { toast, useApp } from '../../state/store';
import { useTheme } from '../../theme';
import { PinButton } from '../PinButton';
import { Go, usePage } from '../PosterPage';
import { useLightStatusBar } from '../brand';
import { useTabClearance } from '../tabBar';
import { SquareButton, T } from '../ui';
import { OnePlace } from './OnePlace';
import { PostcardMap, View4 } from './PostcardMap';
import { Results, SearchBox } from './SearchBox';
import { Words } from './parts';

/** what it showed last, so coming back here never starts from nothing */
let last: { near: Around | null; spots: Spot[] } = { near: null, spots: [] };
const SIDE = 16, LIP = 24;

/**
 * Discover: one search box, one row of kinds, the map with photos standing on it, and one place to go. It is one screen
 * and doesn't scroll, so it always opens at its top. Everything else is behind the one button beside the search box.
 */
export function DiscoverFront({ more }: { more: () => void }) {
  const t = useTheme(), c = usePage(), insets = useSafeAreaInsets(), { width, height, fontScale } = useWindowDimensions(), clear = useTabClearance();
  const version = useApp((s) => s.dataVersion), wheels = useApp((s) => s.settings.allow4wd), reports = useReports();
  const [me, setMe] = useState<LonLat | null>(() => mapState.userPos), [looked, setLooked] = useState(!!mapState.userPos), [finding, setFinding] = useState(false);
  const [near, setNear] = useState<Around | null>(last.near), [area, setArea] = useState<Area | null>(null), [kind, setKind] = useState<KindId | null>(null);
  const [view, setView] = useState<{ box: View4; zoom: number } | null>(null), [spots, setSpots] = useState<Spot[]>(last.spots), [on, setOn] = useState<string | null>(last.spots[0]?.id ?? null), [round, setRound] = useState(0), [bad, setBad] = useState<string[]>([]);
  const [q, setQ] = useState(''), [typing, setTyping] = useState(false), box = useRef<ComponentRef<typeof TextInput>>(null), pager = useRef<ComponentRef<typeof ScrollView>>(null), open = useRef(on);
  open.current = on;
  useLightStatusBar();

  // a small move is no reason to work it all out again
  const moveTo = (p: LonLat | null) => setMe((m) => (p && m && haversine(m, p) < 300 ? m : p ?? m));
  useFocusEffect(useCallback(() => { let live = true; getHere({ ask: false }).then((p) => { if (live) { moveTo(p); setLooked(true); } }).catch(() => live && setLooked(true)); return () => { live = false; }; }, []));
  useEffect(() => { if (!me) return; let live = true; around(me).then((n) => { last.near = n; if (live) setNear(n); }).catch(() => {}); return () => { live = false; }; }, [me, version, reports.length, wheels]);

  // the map is as tall as the page leaves it. What is under it only ever grows, so the map doesn't jump about from place to place
  const [topH, setTopH] = useState(insets.top + 128), [panelH, setPanelH] = useState(0);
  const body = height - topH, mapH = Math.max(90, body - (panelH || clear + 250) + LIP), size = useMemo(() => ({ width, height: mapH - LIP }), [width, mapH]);
  const at = !me && mapState.zoom >= 9 ? mapState.center : null;
  useEffect(() => {
    if (!looked || (me && !near) || !panelH) return;
    let live = true;
    spotsFor({ near, me, area, at, kind, size, ...(view ? { view: { ...view, keep: open.current ?? undefined } } : {}) }).then((l) => {
      if (!live || (view && !l.length)) return; // nothing where they have moved it: what was there stays below
      if (!area && !kind && !view) last.spots = l;
      setSpots(l); setOn(l[0]?.id ?? null); pager.current?.scrollTo({ x: 0, animated: false });
      if (!view) setRound((r) => r + 1);
    }).catch(() => {});
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looked, near, me, area, kind, view, size, !panelH]);
  // a photo that won't load: its place stays, as a pin and a piece of map
  const failed = (id: string) => setBad((b) => (b.includes(id) ? b : [...b, id])), shown = useMemo(() => spots.map((s) => (bad.includes(s.id) ? { ...s, photo: null } : s)), [spots, bad]);
  const s = shown.find((x) => x.id === on) ?? shown[0] ?? null;

  const search = usePlaceSearch(q, { me, ask: feedLookUp, off: !typing });
  const done = () => { setTyping(false); setQ(''); box.current?.blur(); Keyboard.dismiss(); };
  useEffect(() => { if (!typing) return; const b = BackHandler.addEventListener('hardwareBackPress', () => { done(); return true; }); return () => b.remove(); }, [typing]);
  const nearMe = async (ask: boolean) => {
    setArea(null); setView(null);
    if (!ask || finding) return;
    setFinding(true);
    const p = await getHere().catch(() => null);
    setFinding(false);
    if (p) { moveTo(p); setLooked(true); } else toast(await noLocationReason(), 'alert-circle');
  };
  const pick = (id: string) => { const i = shown.findIndex((x) => x.id === id); setOn(id); pager.current?.scrollTo({ x: Math.max(0, i) * width, animated: false }); };

  // on a small phone, or with large text, the reason to go is left to the place's own page, so there is still a map.
  // With both, so is the pin button: it is on that page too
  const small = (body - clear) / Math.min(1.4, fontScale) < 400;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View onLayout={(e) => setTopH(Math.round(e.nativeEvent.layout.height))} style={{ backgroundColor: t.header, paddingTop: insets.top + 8, paddingBottom: 12, gap: 12 }}>
        <View style={{ paddingHorizontal: SIDE, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <SearchBox box={box} q={q} name={area?.name ?? null} typing={typing} busy={typing && search.state === 'busy'} finding={finding} onType={setQ} onFocus={() => { setQ(''); setTyping(true); }} onSearch={() => { if (q.trim().length > 1) search.press(); else done(); }}
            onClear={() => { const was = typing; done(); if (!was) nearMe(false); }} onHere={() => nearMe(true)} />
          <SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={() => { done(); more(); }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: SIDE, gap: 8 }}>
          {KINDS.map((k) => { const yes = kind === k.id; return (
            <Pressable key={k.id} testID={`discover/${k.id}`} onPress={() => { done(); setView(null); setKind(yes ? null : k.id); }} accessibilityRole="button" accessibilityLabel={k.title} accessibilityState={{ selected: yes }}
              style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 14, backgroundColor: yes ? t.card : '#FFFFFF26', opacity: pressed ? 0.8 : 1 })}>
              <T cap={1.4} color={yes ? t.text : t.headerText} style={{ fontSize: 16, lineHeight: 21, fontWeight: '800' }}>{k.title}</T>
            </Pressable>
          ); })}
        </ScrollView>
      </View>
      <View style={{ flex: 1 }}>
        <PostcardMap me={me} start={me ? { center: me, zoom: 9 } : { center: mapState.center, zoom: Math.min(9, mapState.zoom) }} spots={shown} on={s?.id ?? null} round={round} held={!!view} size={{ width, height: mapH }} foot={LIP} onPick={pick} onMoved={(b, zoom) => setView({ box: b, zoom })} onFailed={failed} />
        <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); setPanelH((was) => Math.max(was, h)); }} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: panelH, backgroundColor: t.bg, borderTopLeftRadius: LIP, borderTopRightRadius: LIP, paddingTop: 16, paddingBottom: clear, gap: 12 }}>
          {s ? <>
            <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={32} onScroll={(e) => { const x = shown[Math.round(e.nativeEvent.contentOffset.x / width)]; if (x && x.id !== open.current) setOn(x.id); }}>
              {shown.map((x) => <View key={x.id} style={{ width, paddingHorizontal: SIDE }}><OnePlace s={x} width={width - SIDE * 2} small={small} onFailed={() => failed(x.id)} /></View>)}
            </ScrollView>
            <View style={{ paddingHorizontal: SIDE, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}><Go title={s.shut ? 'See what’s open' : 'Take me there'} icon={s.shut ? 'compass-outline' : s.foot ? 'walk' : 'navigate'} hint={s.shut ? 'Says why it’s closed, with places open near it' : `Opens directions to ${s.name}`} onPress={() => (s.place ? directionsTo(s.place, false, s.foot) : openDirections(s.lonlat, { names: [s.name] }))} /></View>
              {s.place && !(small && fontScale > 1.4) ? <PinButton compact onLight source={{ kind: 'place', place: s.place }} style={{ width: 60, height: 60, borderRadius: 18, backgroundColor: c.soft }} ink={c.ink} /> : null}
            </View>
          </> : <View style={{ paddingHorizontal: SIDE, minHeight: small ? 150 : 200, justifyContent: 'center' }}><Words size={25}>Finding somewhere good</Words></View>}
        </View>
        {typing && q.trim().length > 1 ? <Results s={search} me={me} foot={clear} onSpelling={(w) => { setQ(w); search.press(); }} onPick={(p) => { done(); setView(null); setKind(null); setArea(areaOf(p)); }} /> : null}
      </View>
    </View>
  );
}
