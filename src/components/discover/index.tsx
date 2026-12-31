import { useFocusEffect } from 'expo-router';
import React, { ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LonLat, haversine } from '../../core/geo';
import { usePlaceSearch } from '../../hooks/usePlaceSearch';
import { Area, Around, KINDS, KindId, Spot, areaOf, around, keepSpots, openWith, spotsFor, viewFor } from '../../services/discoverMap';
import { getHere, lastKnownPlace, noLocationReason } from '../../services/exploreActions';
import { feedLookUp } from '../../services/feedPlaces';
import { openDirections } from '../../services/navigation';
import { directionsTo } from '../../services/placeActions';
import { useReports } from '../../services/placeReports';
import { onForget } from '../../state/forget';
import { mapState } from '../../state/mapState';
import { toast, useApp } from '../../state/store';
import { useTheme } from '../../theme';
import { PinButton } from '../PinButton';
import { Go, PAGE_TOP, PageSky, usePage, useSkyClock } from '../PosterPage';
import { useTabClearance } from '../tabBar';
import { SquareButton, T } from '../ui';
import { OnePlace } from './OnePlace';
import { PostcardMap, View4 } from './PostcardMap';
import { Results, SearchBox } from './SearchBox';
import { Words } from './parts';

/** what it showed last, so coming back here never starts from nothing */
let last: { near: Around | null; spots: Spot[] } = { near: null, spots: [] };
/** Emptied, not changed: what is still being worked out for the one before is written in theirs, never in the next one's. */
onForget(() => { last = { near: null, spots: [] }; });
const SIDE = 16, LIP = 24;

/**
 * Discover: one search box, one row of kinds, the map with photos standing on it, and one place to go. It is one screen
 * and doesn't scroll, so it always opens at its top. Everything else is behind the one button beside the search box.
 */
export function DiscoverFront({ more }: { more: () => void }) {
  const t = useTheme(), c = usePage(), insets = useSafeAreaInsets(), { width, height, fontScale } = useWindowDimensions(), clear = useTabClearance();
  const version = useApp((s) => s.dataVersion), wheels = useApp((s) => s.settings.allow4wd), reports = useReports();
  const [me, setMe] = useState<LonLat | null>(() => mapState.userPos), [looked, setLooked] = useState(!!mapState.userPos), [finding, setFinding] = useState(false), [focused, setFocused] = useState(false);
  const [near, setNear] = useState<Around | null>(last.near), [noNear, setNoNear] = useState(false), [area, setArea] = useState<Area | null>(null), [kind, setKind] = useState<KindId | null>(null);
  const [view, setView] = useState<{ box: View4; zoom: number } | null>(null), [spots, setSpots] = useState<Spot[]>(last.spots), [on, setOn] = useState<string | null>(last.spots[0]?.id ?? null), [round, setRound] = useState(0), [fit, setFit] = useState<LonLat[]>(() => last.spots.map((x) => x.lonlat)), [bad, setBad] = useState<string[]>([]);
  const [opened, setOpened] = useState(!!last.spots.length), [trouble, setTrouble] = useState<'slow' | 'failed' | null>(null), [tries, setTries] = useState(0);
  const [q, setQ] = useState(''), [typing, setTyping] = useState(false), box = useRef<ComponentRef<typeof TextInput>>(null), pager = useRef<ComponentRef<typeof ScrollView>>(null), open = useRef(on), now = useRef(spots), stays = useRef<string[]>(spots.map((x) => x.id)), asked = useRef('|'), nearFor = useRef('');
  open.current = on; now.current = spots;
  useSkyClock();

  // the map is as tall as the page leaves it. What is under it only ever grows, so the map doesn't jump about from place to place
  const [topH, setTopH] = useState(insets.top + 132), [panelH, setPanelH] = useState(0);
  // on a small phone, or with large text, the reason to go is left to the place's own page, so there is still a map.
  // With both, so is the pin button: it is on that page too
  const body = height - topH, small = (body - clear) / Math.min(1.4, fontScale) < 400, cardH = Math.round((small ? 92 : 178) * Math.max(1, Math.min(1.4, fontScale)));
  const mapH = Math.max(90, body - (panelH || clear + cardH + 92) + LIP), size = useMemo(() => ({ width, height: mapH - LIP }), [width, mapH]);

  // where they are: the last place the phone knew at once, then a fresh answer. A small move is no reason to work it all out again
  const moveTo = (p: LonLat | null) => setMe((m) => (p && m && haversine(m, p) < 1500 ? m : p ?? m));
  useFocusEffect(useCallback(() => {
    let live = true; setFocused(true);
    if (!mapState.userPos) lastKnownPlace().then((p) => { if (live) setMe((m) => m ?? p); }).catch(() => {});
    getHere({ ask: false }).then((p) => { if (live) { moveTo(p); setLooked(true); } }).catch(() => live && setLooked(true));
    return () => { live = false; setFocused(false); };
  }, []));
  useEffect(() => {
    const what = [me, version, reports.length, wheels, tries].join();
    if (!me || !focused || nearFor.current === what) return;
    let live = true;
    const mine = last;
    around(me).then((n) => { mine.near = n; if (live) { nearFor.current = what; setNear(n); setNoNear(false); } }).catch(() => live && setNoNear(true));
    return () => { live = false; };
  }, [me, version, reports.length, wheels, focused, tries]);

  // something to look at first, from what is on the phone. Everything else is worked out while they look at it
  const at = !me && mapState.zoom >= 9 ? mapState.center : null;
  useEffect(() => {
    if (opened) return;
    let live = true;
    const soon = me ? null : Promise.race([lastKnownPlace().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 150))]);
    Promise.resolve(soon).then((p) => openWith(me ?? p ?? at, size)).then((o) => { if (!live || now.current.length || !o.spots.length) return; stays.current = o.stay; setSpots(o.spots); setOn(o.spots[0].id); setFit(o.spots.map((x) => x.lonlat)); setRound((r) => r + 1); }).catch(() => {}).finally(() => live && setOpened(true));
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const what = `${area ? `${area.name}${area.lonlat}` : ''}|${kind ?? ''}`, fresh = asked.current !== what || !now.current.length;
    if (!opened || (!fresh && !view && (me ? !noNear && near?.me !== me : !looked))) return; // nothing more is known yet
    let live = true;
    const mine = last;
    // what they are looking at stays, and so does the map, when it is only that more is known
    const was = now.current, stay = !fresh && !view && !area && open.current ? [open.current, ...stays.current.filter((x) => x !== open.current)] : undefined;
    spotsFor({ near: noNear ? null : near, me, area, at, kind, size, stay, ...(stay ? { seen: viewFor(fit, size) } : {}), ...(view ? { view: { ...view, keep: open.current ?? undefined } } : {}) }, () => !live).then((l) => {
      if (!live || (!l.length && was.length)) return; // nothing where they have moved it: what was there stays below
      if (!l.length) { setTrouble('failed'); return; }
      const held = !fresh || !!view, old = held ? was.map((x) => l.find((y) => y.id === x.id)).filter((x): x is Spot => !!x) : [], list = [...old, ...l.filter((x) => !old.includes(x))];
      const kept = held && list.some((x) => x.id === open.current), first = kept ? open.current! : list[0].id;
      asked.current = what; stays.current = list.map((x) => x.id); setTrouble(null);
      if (!area && !kind && !view) { mine.spots = list; const from = me ?? at; if (from) keepSpots(from, [...list].sort((a, b) => Number(b.id === first) - Number(a.id === first))).catch(() => {}); }
      setSpots(list); setOn(first);
      const i = list.findIndex((x) => x.id === first);
      if (!kept || i !== was.findIndex((x) => x.id === first)) requestAnimationFrame(() => pager.current?.scrollTo({ x: i * width, animated: false }));
      if (!view && !kept) { setFit(list.map((x) => x.lonlat)); setRound((r) => r + 1); }
    }).catch(() => { if (live && (fresh || !was.length)) { setSpots([]); setTrouble('failed'); } });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, looked, near, noNear, me, area, kind, view, size, tries]);
  const empty = !spots.length;
  useEffect(() => { if (!empty || trouble) return; const w = setTimeout(() => setTrouble('slow'), 8000); return () => clearTimeout(w); }, [empty, trouble]);
  const again = () => { setTrouble(null); setView(null); setTries((x) => x + 1); };
  // a photo that won't load: its place stays, as a pin and a piece of map
  const failed = (id: string) => setBad((b) => (b.includes(id) ? b : [...b, id])), shown = useMemo(() => spots.map((s) => (bad.includes(s.id) ? { ...s, photo: null } : s)), [spots, bad]);
  const s = shown.find((x) => x.id === on) ?? shown[0] ?? null;

  const search = usePlaceSearch(q, { me, ask: feedLookUp, off: !typing });
  const done = () => { setTyping(false); setQ(''); box.current?.blur(); Keyboard.dismiss(); };
  useEffect(() => { if (!typing) return; const b = BackHandler.addEventListener('hardwareBackPress', () => { done(); return true; }); return () => b.remove(); }, [typing]);
  const nearMe = async (ask: boolean) => {
    if (view) asked.current = ''; // they moved the map away: it goes back
    setArea(null); setView(null);
    if (!ask || finding) return;
    setFinding(true);
    const p = await getHere().catch(() => null);
    setFinding(false);
    if (p) { moveTo(p); setLooked(true); } else toast(await noLocationReason(), 'alert-circle');
  };
  const pick = (id: string) => { const i = shown.findIndex((x) => x.id === id); setOn(id); pager.current?.scrollTo({ x: Math.max(0, i) * width, animated: false }); };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View onLayout={(e) => setTopH(Math.round(e.nativeEvent.layout.height))} style={{ paddingTop: insets.top + PAGE_TOP, paddingBottom: 12, gap: 12, overflow: 'hidden' }}>
        <PageSky words={topH} />
        <View style={{ paddingHorizontal: SIDE, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <SearchBox box={box} q={q} name={area?.name ?? null} typing={typing} busy={typing && search.state === 'busy'} finding={finding} onType={setQ} onFocus={() => { setQ(''); setTyping(true); }} onSearch={() => { if (q.trim().length > 1) search.press(); else done(); }}
            onClear={() => { const was = typing; done(); if (!was) nearMe(false); }} onHere={() => nearMe(true)} />
          <SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={() => { done(); more(); }} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: SIDE, gap: 8 }}>
          {KINDS.map((k) => { const yes = kind === k.id; return (
            <Pressable key={k.id} testID={`discover/${k.id}`} onPress={() => { done(); setView(null); setKind(yes ? null : k.id); }} accessibilityRole="button" accessibilityLabel={k.title} accessibilityState={{ selected: yes }}
              style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 14, backgroundColor: yes ? t.primary : t.card, opacity: pressed ? 0.8 : 1 })}>
              <T cap={1.4} color={yes ? t.primaryText : t.text} style={{ fontSize: 16, lineHeight: 21, fontWeight: '800' }}>{k.title}</T>
            </Pressable>
          ); })}
        </ScrollView>
      </View>
      <View style={{ flex: 1 }}>
        <PostcardMap me={me} start={me ? { center: me, zoom: 9 } : { center: mapState.center, zoom: Math.min(9, mapState.zoom) }} spots={shown} on={s?.id ?? null} round={round} fit={fit} held={!!view} size={{ width, height: mapH }} foot={LIP} onPick={pick} onMoved={(b, zoom) => setView({ box: b, zoom })} onFailed={failed} />
        <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); setPanelH((was) => Math.max(was, h)); }} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: panelH, backgroundColor: t.bg, borderTopLeftRadius: LIP, borderTopRightRadius: LIP, paddingTop: 16, paddingBottom: clear, gap: 12 }}>
          {s ? <>
            <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={32} onScroll={(e) => { const x = shown[Math.round(e.nativeEvent.contentOffset.x / width)]; if (x && x.id !== open.current) setOn(x.id); }}>
              {shown.map((x) => <View key={x.id} style={{ width, paddingHorizontal: SIDE }}><OnePlace s={x} width={width - SIDE * 2} small={small} tall={cardH} open={x.id === s.id} onFailed={() => failed(x.id)} /></View>)}
            </ScrollView>
            <View style={{ paddingHorizontal: SIDE, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}><Go title={s.shut ? 'See what’s open' : 'Take me there'} icon={s.shut ? 'compass-outline' : s.foot ? 'walk' : 'navigate'} hint={s.shut ? 'Says why it’s closed, with places open near it' : `Opens directions to ${s.name}`} onPress={() => (s.place ? directionsTo(s.place, false, s.foot) : openDirections(s.lonlat, { names: [s.name] }))} /></View>
              {s.place && !(small && fontScale > 1.4) ? <PinButton compact onLight source={{ kind: 'place', place: s.place }} style={{ width: 60, height: 60, borderRadius: 18, backgroundColor: c.soft }} ink={c.ink} savedInk={t.accentText} /> : null}
            </View>
          </> : <View style={{ paddingHorizontal: SIDE, minHeight: cardH + 76, justifyContent: 'center', gap: 14 }}>
            {trouble ? <><Words size={25}>{trouble === 'slow' ? 'This is taking a while' : 'We couldn’t find places just now'}</Words><Go title="Try again" icon="refresh" onPress={again} /></> : null}
          </View>}
        </View>
        {typing && q.trim().length > 1 ? <Results s={search} me={me} foot={clear} onSpelling={(w) => { setQ(w); search.press(); }} onPick={(p) => { done(); setView(null); setKind(null); setArea(areaOf(p)); }} /> : null}
      </View>
    </View>
  );
}
