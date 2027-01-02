import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import React, { ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, Keyboard, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { Shapes } from '../Shapes';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LonLat, haversine } from '../../core/geo';
import { usePlaceSearch } from '../../hooks/usePlaceSearch';
import { Area, Around, CREDIT_ROOM, KINDS, KindId, Listing, Spot, areaOf, around, boardFor, keepSpots, listed, openWith, spotArea, viewFor } from '../../services/discoverMap';
import { getHere, lastKnownPlace, noLocationReason } from '../../services/exploreActions';
import { feedLookUp } from '../../services/feedPlaces';
import { useReports } from '../../services/placeReports';
import { onForget } from '../../state/forget';
import { mapState } from '../../state/mapState';
import { toast, useApp } from '../../state/store';
import { useTheme } from '../../theme';
import { PinButton } from '../PinButton';
import { Go, PAGE_TOP, PageSky, usePage, useSkyClock } from '../PosterPage';
import { useSpotLook } from '../../services/placeMaps';
import { useReduceMotion } from '../TripMap';
import { useTabClearance } from '../tabBar';
import { SquareButton, T } from '../ui';
import { OnePlace, drawSoon } from './OnePlace';
import { PlaceRow, goTo } from './PlaceRow';
import { PostcardMap, View4 } from './PostcardMap';
import { Results, SearchBox } from './SearchBox';
import { Words } from './parts';

/** what it showed last, so coming back here never starts from nothing */
let last: { near: Around | null; spots: Spot[]; /** were they chosen knowing where the person was? */ known: boolean } = { near: null, spots: [], known: false };
/** Emptied, not changed: what is still being worked out for the one before is written in theirs, never in the next one's. */
onForget(() => { last = { near: null, spots: [], known: false }; });
const SIDE = 16, LIP = 24, /** how many of the list come at once */ FEW = 6, /** and how many of their maps are drawn ahead */ SOON = 5;

/**
 * Discover: one search box, one row of kinds, the map with a mark on each place, and one place to go. The words at its foot
 * say there is more: under them is the list of all the places the map chose from. The search and the kinds stay where they are.
 * A press on a mark opens its place; anywhere else on the map, the places become those near that spot, until they go back to their own.
 * A finger on the map moves the map, one on the place turns to the next, and anywhere else scrolls (the map keeps its own touches).
 */
export function DiscoverFront({ more }: { more: () => void }) {
  const t = useTheme(), c = usePage(), insets = useSafeAreaInsets(), { width, height, fontScale } = useWindowDimensions(), clear = useTabClearance();
  const version = useApp((s) => s.dataVersion), wheels = useApp((s) => s.settings.allow4wd), reports = useReports();
  const [me, setMe] = useState<LonLat | null>(() => mapState.userPos), [looked, setLooked] = useState(!!mapState.userPos), [finding, setFinding] = useState(false), [focused, setFocused] = useState(false);
  const [near, setNear] = useState<Around | null>(last.near), [noNear, setNoNear] = useState(false), [area, setArea] = useState<Area | null>(null), [kind, setKind] = useState<KindId | null>(null);
  const [view, setView] = useState<{ box: View4; zoom: number } | null>(null), [spots, setSpots] = useState<Spot[]>(last.spots), [on, setOn] = useState<string | null>(last.spots[0]?.id ?? null), [round, setRound] = useState(0), [fit, setFit] = useState<Spot[]>(last.spots), [bad, setBad] = useState<string[]>([]);
  const [opened, setOpened] = useState(!!last.spots.length), [trouble, setTrouble] = useState<'slow' | 'failed' | 'none' | null>(null), [tries, setTries] = useState(0);
  /** round the spot they pressed: whose places are shown, and how many of them are close to it; and whether they have moved the map since */
  const [close1, setClose1] = useState<{ area: Area; kind: KindId | null; near: number | null } | null>(null), [moved, setMoved] = useState(false);
  const [all, setAll] = useState<{ l: Listing; rows: Spot[]; kind: KindId | null; area: string | null; view: boolean } | null>(null), page = useRef<ComponentRef<typeof FlatList<Spot>>>(null), rowsNow = useRef<Spot[]>([]), asking = useRef(false);
  const [q, setQ] = useState(''), [typing, setTyping] = useState(false), box = useRef<ComponentRef<typeof TextInput>>(null), pager = useRef<ComponentRef<typeof ScrollView>>(null), open = useRef(on), now = useRef(spots), stays = useRef<string[]>(spots.map((x) => x.id)), asked = useRef('|'), nearFor = useRef('');
  open.current = on; now.current = spots; rowsNow.current = all?.rows ?? [];
  // an iPhone's page would scroll under a finger that is moving the map; Android's map says so itself. Every touch settles it anew, so it can't stay stuck
  const [onMap, setOnMap] = useState(false), onMapNow = useRef(false), touched = useRef(false), ios = Platform.OS === 'ios';
  const settle = (yes: boolean) => { if (onMapNow.current !== yes) { onMapNow.current = yes; setOnMap(yes); } };
  const still = useReduceMotion();
  useSkyClock();

  // pressing its button in the bar opens it at its top; coming back from one of its places leaves it where it was
  const nav = useNavigation(), top = () => page.current?.scrollToOffset({ offset: 0, animated: false });
  useEffect(() => nav.addListener('tabPress' as any, top), [nav]);

  // the map is as tall as the page leaves it. What is under it only ever grows, so the map doesn't jump about from place to place
  const [topH, setTopH] = useState(insets.top + 194), [panelH, setPanelH] = useState(0), [saidH, setSaidH] = useState(56);
  // on a small phone, or with large text, the reason to go is left to the place's own page, so there is still a map.
  // With both, so is the pin button: it is on that page too
  const body = height - topH, small = (body - clear) / Math.min(1.4, fontScale) < 400, cardH = small ? 92 /* its photo; longer words make it taller */ : Math.round(152 * Math.max(1, Math.min(1.4, fontScale)));
  const peek = Math.round(50 * Math.max(1, Math.min(1.4, fontScale))), mapH = Math.max(small ? 114 : 150, body - clear - peek - (panelH || cardH + 104) + LIP), size = useMemo(() => ({ width, height: mapH - LIP }), [width, mapH]);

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
    Promise.resolve(soon).then((p) => openWith(me ?? p ?? at, size).then((o) => ({ ...o, known: !!(me ?? p) }))).then((o) => { if (!live || now.current.length || !o.spots.length) return; last.known = o.known; stays.current = o.stay; setSpots(o.spots); setOn(o.spots[0].id); setFit(o.spots); setRound((r) => r + 1); }).catch(() => {}).finally(() => live && setOpened(true));
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const what = `${area ? `${area.name}${area.lonlat}` : ''}|${kind ?? ''}`, // chosen before the phone knew where it was: now that it does, these are swapped for what is near, once. They would stay for good, under "More near you"
      lost = !!me && !last.known && !area && !view && (noNear || near?.me === me), fresh = asked.current !== what || !now.current.length || lost;
    if (!opened || (!fresh && !view && (me ? !noNear && near?.me !== me : !looked))) return; // nothing more is known yet
    let live = true;
    const mine = last;
    // what they are looking at stays, and so does the map, when it is only that more is known
    const was = now.current, stay = !fresh && !view && !area && open.current ? [open.current, ...stays.current.filter((x) => x !== open.current)] : undefined;
    boardFor({ near: noNear ? null : near, me, area, at, kind, size, stay, ...(stay ? { seen: viewFor(fit, size) } : {}), ...(view ? { view: { ...view, keep: open.current ?? undefined } } : {}) }, () => !live).then(async ({ spots: l, list: under }) => {
      if (!live || (!l.length && was.length && !area?.spot)) return; // nothing where they have moved it: what was there stays below
      // the list under it is ready with it. When it is only that more is known, those already in it keep their places
      const had = rowsNow.current;
      if (under && !fresh && !view) { const old = had.map((x) => under.rows.find((y) => y.p.id === x.id)).filter((x): x is Listing['rows'][number] => !!x); under.rows = [...old, ...under.rows.filter((x) => !old.includes(x))]; under.far = under.rows.findIndex((x) => x.far); }
      const firstFew = under ? await listed(under, 0, fresh || view ? FEW : Math.max(FEW, had.length), () => !live) : [];
      if (!live) return;
      if (area?.spot) setClose1({ area, kind, near: under?.near === undefined ? 0 : under.near });
      if (!l.length) { if (area?.spot) { asked.current = what; setSpots([]); setAll(null); setTrouble('none'); } else setTrouble('failed'); return; }
      const held = !fresh || !!view, old = held ? was.map((x) => l.find((y) => y.id === x.id)).filter((x): x is Spot => !!x) : [], list = [...old, ...l.filter((x) => !old.includes(x))];
      const kept = held && list.some((x) => x.id === open.current), first = kept ? open.current! : list[0].id;
      asked.current = what; stays.current = list.map((x) => x.id); setTrouble(null);
      if (!area && !view) mine.known = !!me;
      if (!area && !kind && !view) { mine.spots = list; const from = me ?? at; if (from) keepSpots(from, [...list].sort((a, b) => Number(b.id === first) - Number(a.id === first))).catch(() => {}); }
      setSpots(list); setOn(first);
      setAll(under && { l: under, rows: firstFew, kind, area: area?.name ?? null, view: !!view });
      if (fresh) top();
      const i = list.findIndex((x) => x.id === first);
      if (!kept || i !== was.findIndex((x) => x.id === first)) requestAnimationFrame(() => pager.current?.scrollTo({ x: i * width, animated: false }));
      if (!view && !kept) { setFit(list); setRound((r) => r + 1); }
    }).catch(() => { if (live && (fresh || !was.length)) { setSpots([]); setTrouble('failed'); } });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, looked, near, noNear, me, area, kind, view, size, tries]);
  const empty = !spots.length;
  useEffect(() => { if (!empty || trouble) return; const w = setTimeout(() => setTrouble('slow'), 8000); return () => clearTimeout(w); }, [empty, trouble]);
  const again = () => { setTrouble(null); setView(null); setTries((x) => x + 1); };
  // a photo that won't load: its place stays, as a pin and a piece of map
  const failed = useCallback((id: string) => setBad((b) => (b.includes(id) ? b : [...b, id])), []), shown = useMemo(() => spots.map((s) => (bad.includes(s.id) ? { ...s, photo: null } : s)), [spots, bad]);
  const s = shown.find((x) => x.id === on) ?? shown[0] ?? null;

  const rows = useMemo(() => (all?.rows ?? []).map((x) => (bad.includes(x.id) ? { ...x, photo: null } : x)), [all, bad]);
  // the map of the place that is open is drawn next, then those in view, then the few after them, before anybody gets there. Other lists wait
  const look = useSpotLook(), looking = useRef({ rows, look, s, at: 0 }); looking.current.rows = rows; looking.current.look = look; looking.current.s = s;
  const drawFrom = (at: number) => { const { rows: r, look: l } = looking.current; looking.current.at = at; drawSoon([...(looking.current.s ? [looking.current.s] : []), ...r.slice(at, at + SOON)].filter((x) => !x.photo), l); };
  const inView = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => { const i = viewableItems[0]?.index; if (i != null) drawFrom(i); }).current;
  useEffect(() => { drawFrom(all?.rows.length === FEW ? 0 : looking.current.at); }, [all, look, s?.id]);
  const nextFew = () => {
    if (!all || asking.current || all.rows.length >= all.l.rows.length) return;
    asking.current = true;
    listed(all.l, all.rows.length, FEW).then((l) => setAll((a) => (a === all ? { ...a, rows: [...a.rows, ...l] } : a))).catch(() => {}).finally(() => { asking.current = false; });
  };
  const known = KINDS.find((k) => k.id === all?.kind)?.title.toLowerCase(), whole = !!all && all.rows.length >= all.l.rows.length, close = all?.l.near ?? null;
  // said as it is: how many there are when there are only a few, never made up to look like more
  const heading = !all ? null : rows.length ? (all.view ? 'More on this map' : known ? `More ${known}` : all.area ? `More around ${all.area}` : 'More near you') : known ? `Only one ${all.view ? 'here' : 'so far'}` : null;
  const ending = !all || !whole || all.view || close === null ? null : close < 1 ? 'We don’t have any close by yet, so these are the nearest.' : close === 1 ? 'That’s the only one we have around here so far.' : `That’s all ${close} we have around here so far.`;

  const search = usePlaceSearch(q, { me, ask: feedLookUp, off: !typing });
  const done = () => { setTyping(false); setQ(''); box.current?.blur(); Keyboard.dismiss(); };
  useEffect(() => { if (!typing) return; const b = BackHandler.addEventListener('hardwareBackPress', () => { done(); return true; }); return () => b.remove(); }, [typing]);
  const nearSpot = (p: LonLat) => { if (typing) done(); setTrouble(null); setView(null); setMoved(false); setArea(spotArea(p)); };
  const nearMe = async (ask: boolean) => {
    if (view || area?.spot) asked.current = ''; // they moved the map away: it goes back
    setArea(null); setView(null);
    if (!ask || finding) return;
    setFinding(true);
    const p = await getHere().catch(() => null);
    setFinding(false);
    // pressed a good way from where the places were chosen: they are chosen again
    if (p) { if (!me || haversine(me, p) >= 1500) last.known = false; moveTo(p); setLooked(true); } else toast(await noLocationReason(), 'alert-circle');
  };
  const pick = (id: string) => { const i = shown.findIndex((x) => x.id === id); setOn(id); pager.current?.scrollTo({ x: Math.max(0, i) * width, animated: false }); };

  // said over the map while it is about the spot they pressed, with the way back
  const at1 = close1 && close1.area === area && close1.kind === kind ? close1 : null, what1 = KINDS.find((k) => k.id === kind)?.title.toLowerCase();
  const said = !area?.spot ? null : trouble === 'failed' ? 'Your spot' : !at1 ? 'Looking near your spot' : at1.near === 0 ? `No ${what1 ?? 'places'} near your spot.${empty ? '' : ' These are the nearest.'}` : `${KINDS.find((k) => k.id === kind)?.title ?? 'Places'} near your spot`;

  // on a low map it would hide the map: there it stands under it
  const low = mapH < 200, about = said ? <View onLayout={(e) => setSaidH(Math.round(e.nativeEvent.layout.height) + 8)} style={{ ...(low ? { marginHorizontal: SIDE } : { position: 'absolute', left: 8, right: 8, top: 8 }), minHeight: 48, borderRadius: 16, backgroundColor: t.card, flexDirection: 'row', alignItems: 'center' }}>
        <View testID="discover-spot" accessible accessibilityLiveRegion="polite" style={{ flex: 1, paddingLeft: 14, paddingVertical: 6 }}><T cap={1.3} style={{ fontSize: 16, lineHeight: 20, fontWeight: '800' }}>{said}</T></View>
        <Pressable testID="discover-near-me" onPress={() => nearMe(true)} accessibilityRole="button" accessibilityLabel="Back to places near me" style={({ pressed }) => ({ minHeight: 48, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.6 : 1 })}>
          <Ionicons name="locate" size={20} color={t.primary} />
          <T cap={1.3} color={t.primary} style={{ fontSize: 16, lineHeight: 20, fontWeight: '800' }}>Near me</T>
        </Pressable>
      </View> : null;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View onLayout={(e) => setTopH(Math.round(e.nativeEvent.layout.height))} style={{ paddingTop: insets.top + PAGE_TOP, paddingBottom: 12, gap: 12, overflow: 'hidden' }}>
        <PageSky words={topH} />
        <View style={{ paddingHorizontal: SIDE, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <SearchBox box={box} q={q} name={area ? (area.spot ? 'Your spot' : area.name) : null} typing={typing} busy={typing && search.state === 'busy'} finding={finding} onType={setQ} onFocus={() => { setQ(''); setTyping(true); }} onSearch={() => { if (q.trim().length > 1) search.press(); else done(); }}
            onClear={() => { const was = typing; done(); if (!was) nearMe(false); }} onHere={() => nearMe(true)} />
          <SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={() => { done(); more(); }} />
        </View>
        <Pressable testID="discover-find" onPress={() => { done(); router.push('/find'); }} accessibilityRole="button" accessibilityLabel="Find somewhere to go" accessibilityHint="How long, from where, whereabouts and what"
          style={({ pressed }) => ({ marginHorizontal: SIDE, minHeight: 50, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.primary, opacity: pressed ? 0.85 : 1 })}>
          <Ionicons name="compass" size={22} color={t.primaryText} />
          <T cap={1.2} color={t.primaryText} numberOfLines={1} style={{ flex: 1, fontSize: 18, lineHeight: 23, fontWeight: '800' }}>Find somewhere to go</T>
          <Ionicons name="chevron-forward" size={20} color={t.primaryText} />
        </Pressable>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: SIDE, gap: 8 }}>
          {KINDS.map((k) => { const yes = kind === k.id; return (
            <Pressable key={k.id} testID={`discover/${k.id}`} onPress={() => { done(); setView(null); setMoved(false); setKind(yes ? null : k.id); }} accessibilityRole="button" accessibilityLabel={k.title} accessibilityState={{ selected: yes }}
              style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 14, backgroundColor: yes ? t.primary : t.card, opacity: pressed ? 0.8 : 1 })}>
              <T cap={1.4} color={yes ? t.primaryText : t.text} style={{ fontSize: 16, lineHeight: 21, fontWeight: '800' }}>{k.title}</T>
            </Pressable>
          ); })}
        </ScrollView>
      </View>
      <View style={{ flex: 1 }} {...(ios ? { onTouchStart: () => { settle(touched.current); touched.current = false; }, onTouchEnd: () => settle(false), onTouchCancel: () => settle(false) } : {})}>
        <FlatList ref={page} testID="discover-page" scrollEnabled={!onMap} data={rows} keyExtractor={(x) => x.id} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: clear + 8 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          initialNumToRender={2} maxToRenderPerBatch={2} windowSize={5} removeClippedSubviews={false /* the map in its header is never taken down */} onEndReached={nextFew} onEndReachedThreshold={1.2} onViewableItemsChanged={inView}
          ListHeaderComponent={<>
            <View onTouchStart={ios ? () => { touched.current = true; } : undefined}>
              <PostcardMap me={me} start={me ? { center: me, zoom: 9 } : { center: mapState.center, zoom: Math.min(9, mapState.zoom) }} spots={shown} on={s?.id ?? null} round={round} fit={fit} held={!!view || (!!area?.spot && moved)} size={{ width, height: mapH }} foot={LIP} pin={area?.spot ? area.lonlat : null} top={at1 && !low ? saidH : 0} onPick={pick} onSpot={nearSpot} onMoved={(b, zoom) => (area?.spot ? setMoved(true) /* to look round: the places stay those near the spot */ : setView({ box: [b[0], b[1] + ((b[3] - b[1]) * (LIP + CREDIT_ROOM)) / mapH /* none behind the makers' names, or under the place below */, b[2], b[3]], zoom }))} />
              {low ? null : about}
            </View>
            <View onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height) - (low && said ? saidH + 4 : 0); setPanelH((was) => Math.max(was, h)); }} style={{ marginTop: -LIP, minHeight: panelH, backgroundColor: t.bg, borderTopLeftRadius: LIP, borderTopRightRadius: LIP, paddingTop: 16, gap: 12 }}>
              {low ? about : null}
              {s ? <>
                <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={32} onScroll={(e) => { const x = shown[Math.round(e.nativeEvent.contentOffset.x / width)]; if (x && x.id !== open.current) setOn(x.id); }}>
                  {shown.map((x) => <View key={x.id} style={{ width, paddingHorizontal: SIDE }}><OnePlace s={x} width={width - SIDE * 2} small={small} tall={cardH} open={x.id === s.id} onFailed={() => failed(x.id)} /></View>)}
                </ScrollView>
                <View style={{ paddingHorizontal: SIDE, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}><Go title={s.shut ? 'See what’s open' : 'Take me there'} icon={s.shut ? 'compass-outline' : s.foot ? 'walk' : 'navigate'} hint={s.shut ? 'Says why it’s closed, with places open near it' : `Opens directions to ${s.name}`} onPress={() => goTo(s)} /></View>
                  {s.place && !(small && fontScale > 1.4) ? <PinButton compact onLight source={{ kind: 'place', place: s.place }} style={{ width: 60, height: 60, borderRadius: 18, backgroundColor: c.soft }} ink={c.ink} savedInk={t.accentText} /> : null}
                </View>
              </> : <View style={{ paddingHorizontal: SIDE, minHeight: cardH + 76, justifyContent: 'center', gap: 14 }}>
                {trouble === 'none' ? <Words size={25}>We don’t have any we can send you to from there</Words> : trouble ? <><Words size={25}>{trouble === 'slow' ? 'This is taking a while' : 'We couldn’t find places just now'}</Words><Go title="Try again" icon="refresh" onPress={again} /></> : <Shapes kind="rows" n={1} label="Finding places near you" />}
              </View>}
            </View>
            {heading ? <View style={{ minHeight: peek, paddingHorizontal: SIDE, paddingBottom: 10 }}>
              <Pressable testID="discover-below" disabled={!rows.length} onPress={() => page.current?.scrollToOffset({ offset: mapH - LIP + panelH, animated: !still })} accessibilityRole="button" accessibilityLabel={heading} accessibilityHint={rows.length ? 'Goes down to the list' : undefined} style={{ minHeight: peek, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}><Words size={22} cap={1.4}>{heading}</Words></View>
                {rows.length ? <Ionicons name="chevron-down" size={24} color={c.ink} /> : null}
              </Pressable>
              {all?.kind === 'dirt' ? <T style={{ fontSize: 16, lineHeight: 21, paddingBottom: 6 }}>Dirt roads change with the weather. Check conditions first, and again after rain.</T> : null}
            </View> : null}
          </>}
          renderItem={({ item, index }) => <>
            {index > 0 && index === all?.l.far ? <T style={{ paddingHorizontal: SIDE, paddingBottom: 18, fontSize: 17, lineHeight: 23, fontWeight: '800' }}>Further away</T> : null}
            <PlaceRow s={item} width={width - SIDE * 2} onFailed={failed} />
          </>}
          ListFooterComponent={ending ? <T color={t.muted} style={{ paddingHorizontal: SIDE, paddingBottom: 12, fontSize: 16, lineHeight: 21 }}>{ending}</T> : undefined} />
        {typing && q.trim().length > 1 ? <Results s={search} me={me} foot={clear} onSpelling={(w) => { setQ(w); search.press(); }} onPick={(p) => { done(); setView(null); setKind(null); setArea(areaOf(p)); }} /> : null}
      </View>
    </View>
  );
}
