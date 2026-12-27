import { LiveMember, LiveSession, visible } from '../../core/live';
import { PersonSheet } from '../../components/LiveParts';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { liveState, useLive } from '../../services/live';
import { useNow } from '../../services/liveUi';
import { useSpotlight } from '../../services/spotlight';
import { regionAt } from '../../core/spotlight';
import { PinButton } from '../../components/PinButton';
import { MapRangeSheet, MapRangeSummary } from '../../components/MapRangePicker';
import { ALL_TIME } from '../../core/mapRange';
import { setMapRange, useRangeMap } from '../../services/mapRange';
import { worldFC } from '../../services/worldSummary';
import { usePins } from '../../services/pins';
import { ReportPlaceButton } from '../../components/ReportPlace';
import { TierLine } from '../../components/TierLine';
import { WALK_COLOR } from '../../core/walk';
import { PURPOSE_KEYS, purposeColor, purposeLabel } from '../../core/purpose';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { curatedPhoto, hasKnownPhoto, placeParam } from '../../services/placeGallery';
import { asPlace, searchCatalogue } from '../../services/catalogue';
import { AdventureHome } from '../../components/AdventureHome';
import { suitability } from '../../core/quality';
import { isRecommendable } from '../../services/recommend';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Image, Linking, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExploreMap, ExploreMapHandle, MapPin } from '../../components/ExploreMap';
import { Patch } from '../../components/art';
import { BrandMark } from '../../components/brand';
import { Avatar, Button, Chip, IconButton, Row, T } from '../../components/ui';
import { Suggestion } from '../../core/explore';
import { LonLat, haversine } from '../../core/geo';
import { PLACE_KINDS, Place, PlaceKind, genericName, isSuggestable, kindsLabel, placeLabel, placeNotes, whyGo } from '../../core/places';
import { LifeSummary, lifeSummary, periodRange } from '../../core/lifeMapped';
import { LifeBar, lifeFacts } from '../../components/LifeMapped';
import { PlacePhoto } from '../../components/PlacePhoto';
import { ExplorationPlan, googleMapsUrl } from '../../core/router';
import { getDb, kvGet, kvSet } from '../../data/db';
import { autoReadiness, autoTrackLabel, isAutoActive } from '../../services/autoTrack';
import { cachedPlaces, loadPlacesFor, nearestPlaces } from '../../services/places';
import { savePrefs } from '../../services/bootstrap';
import { listDiscoveries, Discovery } from '../../services/discoveries';
import { RoadInfo, explorationRoute, getHere, noLocationReason, roadInfoAt, surpriseMe } from '../../services/exploreActions';
import { processJourney } from '../../services/processing';
import { prefetchAround } from '../../services/roadPrefetch';
import { discardJourney, finishJourney, keepRecording, pauseJourney, resumeJourney, startJourney } from '../../services/tracking';
import { familyDiscoveries } from '../../services/sync';
import { mapState } from '../../state/mapState';
import { savePlaceForLater } from '../../services/placeActions';
import { store, toast, useApp } from '../../state/store';
import { BRAND, WANDER_AMBER, cardShadow, fmtClock, fmtDate, fmtDuration, fmtKm, radius, useTheme } from '../../theme';
import { useTabClearance } from '../../components/tabBar';
import { readStopWatch } from '../../core/stopWatch';


type Panel =
  | { kind: 'none' }
  | { kind: 'surprise'; s: Suggestion }
  | { kind: 'destination' }
  | { kind: 'route'; plan: ExplorationPlan; from: LonLat }
  | { kind: 'road'; info: RoadInfo }
  | { kind: 'place'; place: Place };

export default function ExploreScreen() {
  const t = useTheme();
  const clear = useTabClearance();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<ExploreMapHandle>(null);
  const me = useApp((s) => s.me);
  const members = useApp((s) => s.members);
  const viewMode = useApp((s) => s.viewMode);
  const showWalks = useApp((s) => s.showWalks);
  const showUnexplored = useApp((s) => s.showUnexplored);
  const recording = useApp((s) => s.recording);
  const live = useApp((s) => s.live);
  const processing = useApp((s) => s.processing);
  const destination = useApp((s) => s.destination);
  const focus = useApp((s) => s.focus);
  const version = useApp((s) => s.dataVersion);
  const [panel, setPanel] = useState<Panel>({ kind: 'none' });
  // Road loading never blocks the screen: it shows as a small strip with Cancel, and Start
  // drive, the map and the tabs all keep working meanwhile.
  const [loading, setLoading] = useState<{ what: 'surprise' | 'route'; message: string } | null>(null);
  const opId = useRef(0);
  const [follow, setFollow] = useState(false);
  const [startOpen, setStartOpen] = useState(false);
  const [discoveries, setDiscoveries] = useState<Discovery[]>([]);
  const [famDisc, setFamDisc] = useState<any[]>([]);
  // Wander: no destination, unfamiliar roads stand out, places worth a stop appear nearby.
  const [wander, setWander] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  // zoomed out to a country or the world: a light summary of real coverage and your pins
  const [zoomedOutFar, setZoomedOutFar] = useState(false);
  const pinsState = usePins();
  const worldData = useMemo(() => (zoomedOutFar ? worldFC(pinsState.pins) : null), [zoomedOutFar, pinsState.pins]);
  const rangeMap = useRangeMap();
  // fit the chosen day or period once its routes have loaded
  const fittedFor = useRef<string>('');
  useEffect(() => {
    const r = rangeMap.range;
    if (r.kind !== 'range' || !rangeMap.map?.bounds.length) return;
    const key = `${r.start}-${r.end}`;
    if (fittedFor.current === key) return;
    fittedFor.current = key;
    setFollow(false);
    mapRef.current?.fitTo(rangeMap.map.bounds, { top: insets.top + 190, bottom: 220, left: 40, right: 40 });
  }, [rangeMap.map, rangeMap.range]);
  useEffect(() => { if (rangeMap.range.kind === 'all') fittedFor.current = ''; }, [rangeMap.range]);
  const [cardSmall, setCardSmall] = useState(false);
  const [showPlaces, setShowPlaces] = useState(true);
  const [places, setPlaces] = useState<Place[]>([]);
  const [here, setHere] = useState<LonLat | null>(null);
  const [zoomedOut, setZoomedOut] = useState(false); // Wander's amber shows from suburb level
  const [myKm, setMyKm] = useState<number | null>(null); // null while loading: never show a false zero
  const [week, setWeek] = useState<LifeSummary | null>(null);
  const autoTrack = useApp((s) => s.autoTrack);
  const autoReady = useAutoReady();
  const viewRef = useRef<{ bounds: [number, number, number, number]; zoom: number } | null>(null);
  const placeTapAt = useRef(0);
  // Home (the photo-led adventure hub) is what a parked cold launch opens to; the live map sits underneath.
  const [home, setHome] = useState(true);
  const navigation = useNavigation();

  // Driving safety: when the driver is moving, only the essential controls are shown.
  const driverLocked = useDriverLocked();
  // people sharing with you (live sharing): drawn on the map, tap one for how old it is and the way there
  const sharing = useLive().sessions;
  const now = useNow(sharing.length ? 10_000 : 60_000);
  const [person, setPerson] = useState<{ s: string; m: string } | null>(null);
  const people = useMemo(() => (sharing.length ? { sessions: sharing, now, onPress: (s: LiveSession, m: LiveMember) => { placeTapAt.current = Date.now(); if (!driverLocked) setPerson({ s: s.id, m: m.id }); } } : null), [sharing, now, driverLocked]);
  const group = useMemo((): LonLat[] => sharing.flatMap((s) => [...visible(s, now).filter((m) => !m.me).map((m): LonLat => [m.pos!.lon, m.pos!.lat]), ...(s.meeting ? [[s.meeting.lon, s.meeting.lat] as LonLat] : [])]), [sharing, now]);
  const personIn = person ? sharing.find((s) => s.id === person.s) ?? null : null;

  // everyone in view, in the part of the map that the buttons above and the card below leave free
  const bottomH = useRef(300);
  const { height } = useWindowDimensions();
  const seeEveryone = () => {
    setFollow(false);
    const own = live.track.length ? live.track[live.track.length - 1] : here;
    mapRef.current?.fitTo([...group, ...(own ? [own] : [])], { top: insets.top + 175, bottom: Math.min(bottomH.current + clear + 34, height * 0.62), left: 56, right: 84 });
  };
  const everyone = useApp((s) => s.mapEveryone), everyoneDone = useRef(everyone);
  useEffect(() => {
    if (everyone === everyoneDone.current || !group.length) return;
    everyoneDone.current = everyone;
    const timer = setTimeout(() => seeRef.current(), 700); // once the card below has settled
    return () => clearTimeout(timer);
  }, [everyone, !group.length]);
  // while someone is on the map the card makes room; it goes back to how you keep it afterwards
  useEffect(() => { if (group.length) { setCardSmall(true); return () => { kvGet('explore:cardSmall', false).then(setCardSmall, () => {}); }; } }, [!group.length]);
  const seeRef = useRef(seeEveryone); seeRef.current = seeEveryone;
  const showHome = home && !recording && !driverLocked;
  // leaving for the map: a destination from search, a journey "On the map", or recording
  useEffect(() => { if (destination) setHome(false); }, [destination]);
  useEffect(() => { if (focus) setHome(false); }, [focus]);
  const mapRequest = useApp((s) => s.mapRequest);
  useEffect(() => { if (mapRequest) setHome(false); }, [mapRequest]);
  // tapping the Home tab again returns to Home; Android back on the map goes Home before leaving the app
  useEffect(() => navigation.addListener('tabPress' as any, () => { if (navigation.isFocused() && !store.get().recording) setHome(true); }), [navigation]);
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!home && !store.get().recording && panel.kind === 'none') { setHome(true); return true; }
      return false;
    });
    return () => sub.remove();
  }, [home, panel.kind]));
  useFocusEffect(useCallback(() => {
    setStatusBarStyle(showHome || t.dark ? 'light' : 'dark');
    return () => setStatusBarStyle(t.dark ? 'light' : 'dark');
  }, [showHome, t.dark]));

  useEffect(() => {
    if (recording?.state === 'recording') setFollow(true);
  }, [recording?.state]);

  useEffect(() => {
    // first visit with no saved view and no drives yet: start near you, not on a world map
    if (mapState.zoom < 3) {
      getHere().then((p) => { if (p && mapState.zoom < 3) { setHere(p); mapRef.current?.flyTo(p, 12.5); } }).catch(() => {});
    }
    kvGet('explore:wander', false).then(setWander).catch(() => {});
    kvGet('explore:cardSmall', false).then(setCardSmall).catch(() => {});
    kvGet('explore:places', true).then(setShowPlaces).catch(() => {});
  }, []);

  const refreshPlaces = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    // place pins only once zoomed in to a region: zoomed out to a country or the world they'd be
    // unreadable, and gathering them for the whole view is slow
    setPlaces(v.zoom >= 8 ? cachedPlaces(v.bounds) : []);
  }, []);

  const onRegionIdle = useCallback((bounds: [number, number, number, number], zoom: number) => {
    viewRef.current = { bounds, zoom };
    setZoomedOutFar(zoom < 8);
    setZoomedOut(zoom < 11.5);
    refreshPlaces();
    if (store.get().onboarded) loadPlacesFor(bounds, zoom, refreshPlaces).catch(() => {});
  }, [refreshPlaces]);

  const toggleWander = async () => {
    Haptics.selectionAsync().catch(() => {});
    const on = !wander;
    setWander(on);
    if (on) setMapRange(ALL_TIME); // Wander needs every road you've ever explored
    kvSet('explore:wander', on).catch(() => {});
    if (on) {
      if (!showPlaces) { setShowPlaces(true); kvSet('explore:places', true).catch(() => {}); }
      // junction-level zoom around you, where unfamiliar roads are easiest to spot
      const p = await getHere();
      if (p) {
        setHere(p);
        if (!recording) { setFollow(false); mapRef.current?.flyTo(p, 13.5); }
      } else if ((viewRef.current?.zoom ?? 0) < 11) {
        // no location: wander around the area on screen instead, close enough to see roads
        const c = mapState.zoom > 4 ? mapState.center : null;
        if (c) mapRef.current?.flyTo(c, 13.5);
        else toast('Location isn’t available: zoom in on an area to wander there', 'compass');
      }
    }
  };

  const toggleShowPlaces = () => {
    const on = !showPlaces;
    setShowPlaces(on);
    kvSet('explore:places', on).catch(() => {});
    if (!on && panel.kind === 'place') setPanel({ kind: 'none' });
  };

  useFocusEffect(
    useCallback(() => {
      getHere().then((p) => p && setHere(p)).catch(() => {});
      getDb()
        .then((db) => db.getFirstAsync<{ m: number }>('SELECT COALESCE(SUM(len), 0) AS m FROM explored WHERE user_id = ?', store.get().me.id))
        .then((r) => setMyKm(r?.m ?? 0))
        .catch(() => {});
      const wk = periodRange('week');
      getDb()
        .then((db) => db.getAllAsync<any>('SELECT id, started_at, ended_at, status, distance_m, new_m, purpose, places, activity, steps FROM journeys WHERE user_id = ? AND started_at >= ?', store.get().me.id, wk.start))
        .then((rows) => setWeek(lifeSummary(rows, wk)))
        .catch(() => {});
      listDiscoveries().then(setDiscoveries).catch(() => {});
      familyDiscoveries().then(setFamDisc).catch(() => {});
    }, [version]),
  );

  useEffect(() => {
    if (destination) {
      setPanel({ kind: 'destination' });
      setFollow(false);
      // a town, region or country is shown whole; a street or landmark up close
      const b = destination.bbox, wide = b && b[2] > b[0] && b[2] - b[0] < 180 && Math.max(b[2] - b[0], b[3] - b[1]) > 0.05;
      setTimeout(() => (wide ? mapRef.current?.fitTo([[b[0], b[1]], [b[2], b[3]]], { top: insets.top + 150, bottom: 260, left: 40, right: 40 }) : mapRef.current?.flyTo(destination.lonlat, 14)), 300);
      if (!store.get().showUnexplored) savePrefs({ showUnexplored: true });
    }
  }, [destination]);

  useEffect(() => {
    if (focus) {
      setFollow(false);
      setTimeout(() => mapRef.current?.flyTo(focus.lonlat, focus.zoom ?? 15), 300);
    }
  }, [focus]);

  const pins: MapPin[] = useMemo(() => {
    const own = discoveries.map((d) => ({ id: d.id, lonlat: [d.lon, d.lat] as LonLat, category: d.category, onPress: () => router.push(`/discovery/${d.id}`) }));
    const fam = famDisc.map((d) => {
      const m = members.find((x) => x.userId === d.user_id);
      return { id: `f-${d.id}`, lonlat: [d.lon, d.lat] as LonLat, category: d.category, ring: m?.color, onPress: () => router.push({ pathname: '/discovery/[id]', params: { id: d.id, family: '1' } }) };
    });
    return [...own, ...fam];
  }, [discoveries, famDisc, members]);

  useEffect(() => {
    // fetch the roads around you in the background as soon as the map opens
    getHere().then((p) => p && prefetchAround(p)).catch(() => {});
  }, []);

  const cancelLoading = () => {
    opId.current++;
    setLoading(null);
  };

  const doSurprise = async (again = false) => {
    Haptics.selectionAsync().catch(() => {});
    const id = ++opId.current;
    const current = () => opId.current === id;
    setLoading({ what: 'surprise', message: 'Finding roads you haven’t explored…' });
    try {
      const s = await surpriseMe((m) => current() && setLoading({ what: 'surprise', message: m }), again, () => !current());
      if (!current()) return;
      setLoading(null);
      if (!s) {
        Alert.alert('Nothing new nearby', 'You’ve explored every road we can find around here. Try somewhere new, or include unsealed roads in Profile → Exploring preferences.');
        return;
      }
      setFollow(false);
      setPanel({ kind: 'surprise', s });
      mapRef.current?.fitTo(s.lines.flat().concat([s.target]));
    } catch (e: any) {
      if (!current()) return;
      setLoading(null);
      Alert.alert('Couldn’t load roads', 'Surprise Me needs reception the first time you use it in an area (or download the area in Profile → Offline maps).');
    }
  };

  const doExploreRoute = async () => {
    if (!destination) return;
    const id = ++opId.current;
    const current = () => opId.current === id;
    setLoading({ what: 'route', message: 'Planning an exploration route…' });
    const { plan, from, reason } = await explorationRoute(destination.lonlat, (m) => current() && setLoading({ what: 'route', message: m })).catch(() => ({ plan: null, from: destination.lonlat, reason: 'Couldn’t plan a route — check your reception.' }));
    if (!current()) return;
    setLoading(null);
    if (!plan) {
      Alert.alert('Exploration route', reason ?? 'No route found.');
      return;
    }
    setPanel({ kind: 'route', plan, from });
    mapRef.current?.fitTo(plan.explore.coords.concat(plan.fastest.coords));
  };

  const openGoogle = (url: string) => Linking.openURL(url).catch(() => Alert.alert('Google Maps', 'Couldn’t open Google Maps.'));

  const onPlacePress = (place: Place) => {
    if (driverLocked) return;
    placeTapAt.current = Date.now();
    Haptics.selectionAsync().catch(() => {});
    setFollow(false);
    setPanel({ kind: 'place', place });
  };

  const savePlace = (place: Place) => savePlaceForLater(place);

  const onMapPress = async (p: LonLat) => {
    if (driverLocked || Date.now() - placeTapAt.current < 600) return;
    const zoom = (await mapRef.current?.zoom()) ?? 14;
    const info = await roadInfoAt(p, zoom).catch(() => null);
    if (info) setPanel({ kind: 'road', info });
    else if (panel.kind === 'road') setPanel({ kind: 'none' });
  };

  const onLongPress = (p: LonLat) => {
    if (driverLocked) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    router.push({ pathname: '/discovery/[id]', params: { id: 'new', lat: String(p[1]), lon: String(p[0]) } });
  };

  const start = async (choice: 'driver' | 'passenger' | 'walk') => {
    setStartOpen(false);
    const role = choice === 'walk' ? 'passenger' : choice;
    const r = await startJourney(role, choice === 'walk' ? 'walk' : 'drive');
    if (!r.ok) {
      Alert.alert('Can’t start recording', r.reason ?? 'Unknown problem', [
        { text: 'Help', onPress: () => router.push('/tracking-help') },
        { text: 'OK' },
      ]);
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setFollow(true);
    toast(choice === 'walk' ? 'Recording your walk. You can lock your phone.' : role === 'driver' ? 'Recording. You can lock your phone or open Google Maps.' : 'Recording started — enjoy the ride!', choice === 'walk' ? 'walk' : 'radio-button-on');
  };

  const finish = async () => {
    const id = await finishJourney(); // throws only if it couldn't be saved: the card says so
    setFollow(false);
    if (id) processJourney(id).catch(() => toast('Journey saved — roads will be coloured shortly.', 'time'));
  };

  const viewChips = [
    { key: 'me', label: me.name ? me.name : 'Me', dot: me.color, mode: { kind: 'me' } as const },
    ...(members.length > 1 ? [{ key: 'family', label: 'Family', icon: 'people' as const, mode: { kind: 'family' } as const }] : []),
    ...members.filter((m) => m.userId !== me.id && m.sharing).map((m) => ({ key: m.userId, label: m.name, dot: m.color, mode: { kind: 'member', userId: m.userId } as const })),
  ];
  const isMode = (m: any) => JSON.stringify(m) === JSON.stringify(viewMode);
  const layersLabel = viewMode.kind === 'purpose' ? 'By purpose' : viewMode.kind === 'none' ? 'Roads hidden' : viewMode.kind === 'family' ? 'Family' : viewMode.kind === 'member' ? (members.find((m) => m.userId === (viewMode as any).userId)?.name ?? 'Layers') : 'Layers';

  const visiblePlaces = useMemo(() => (showPlaces || wander ? places : []), [showPlaces, wander, places]);
  // nearest to you, or (no location fix) nearest the middle of the map, without distances
  const origin = here ?? ((viewRef.current?.zoom ?? 0) >= 11 ? mapState.center : null);
  // the same ranking as the widget: worth the trip and checked first, then closeness
  // (worked out only when the places or the spot change: it is a lot of work to repeat for every fix)
  const originKey = origin ? `${origin[0].toFixed(3)},${origin[1].toFixed(3)}` : '';
  const nearby = useMemo(() => (origin && !recording && visiblePlaces.length
    ? nearestPlaces(visiblePlaces, origin, 40).filter((p) => p.distance < 25_000)
      .map((p) => ({ p, s: (isRecommendable(p) ? suitability(p, !!curatedPhoto(p), isSuggestable, genericName) : -Infinity) - (p.distance / 25_000) * 0.6 }))
      .filter((x) => Number.isFinite(x.s)).sort((a, b) => b.s - a.s).slice(0, 3).map((x) => x.p)
    : []),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [originKey, visiblePlaces, !recording]);

  // Home: more nearby ideas, and a hero that is always a real licensed photo of an actual place
  const nearbyWide = useMemo(() => (origin && !recording && places.length
    ? nearestPlaces(places, origin, 60).filter((p) => p.distance < 40_000)
      .map((p) => ({ p, s: (isRecommendable(p) ? suitability(p, !!curatedPhoto(p), isSuggestable, genericName) : -Infinity) - (p.distance / 40_000) * 0.6 + (hasKnownPhoto(p) ? 0.4 : 0) }))
      .filter((x) => Number.isFinite(x.s)).sort((a, b) => b.s - a.s).slice(0, 10).map((x) => x.p)
    : []),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [originKey, places, !recording]);
  const spotRegion = here ? regionAt(here)?.id ?? null : null;
  const { spotlight } = useSpotlight(spotRegion);
  const homeHero = useMemo(() => {
    if (spotlight && (spotlight.asset || spotlight.uri)) {
      const place: Place = { id: spotlight.place.id, name: spotlight.place.name, kind: spotlight.place.kind as PlaceKind, lonlat: spotlight.place.lonlat, source: 'osm', info: {} };
      return {
        place, label: spotlight.kind === 'member' ? 'PHOTO OF THE WEEK' : 'FEATURED THIS WEEK',
        sub: spotlight.regionLabel.replace(/^Featured: |^Photo of the week · /, '') + (spotlight.sharedBy ? ` · shared by ${spotlight.sharedBy}` : ''),
        photo: { source: spotlight.asset ?? { uri: spotlight.uri! }, credit: spotlight.credit, link: spotlight.link },
      };
    }
    const near = nearbyWide.find((p) => hasKnownPhoto(p));
    if (near) return { place: near, label: 'NEARBY · WORTH THE DETOUR' };
    const ed = editorialHero(origin);
    return ed ? { place: ed.place, label: 'FEATURED ADVENTURE', sub: ed.sub } : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearbyWide.map((p) => p.id).join(','), origin?.[0] != null, spotlight?.key]);

  const route = panel.kind === 'route' ? panel.plan.explore.coords : null;
  const altRoute = panel.kind === 'route' ? panel.plan.fastest.coords : null;
  const highlight = panel.kind === 'surprise' ? panel.s.lines : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ExploreMap
        bottomInset={clear}
        ref={mapRef}
        pins={pins}
        highlight={highlight}
        route={route}
        altRoute={altRoute}
        destination={destination?.lonlat ?? null}
        track={recording ? live.track : null}
        showExplored={rangeMap.range.kind === 'all'}
        world={zoomedOutFar ? worldData : null}
        onWorldPress={(b) => { setFollow(false); mapRef.current?.fitTo([[b[0], b[1]], [b[2], b[3]]], { top: insets.top + 150, bottom: 220, left: 40, right: 40 }); }}
        rangeLines={rangeMap.range.kind === 'range' ? rangeMap.map?.fc ?? null : null}
        follow={follow}
        onFollowChange={setFollow}
        onPress={onMapPress}
        onLongPress={onLongPress}
        wander={wander}
        places={visiblePlaces}
        onPlacePress={onPlacePress}
        onRegionIdle={onRegionIdle}
        people={people}
      />

      {/* Top: search + view chips (hidden for a driver on the move, and under Home) */}
      {!driverLocked && !showHome ? (
        <View style={{ position: 'absolute', top: insets.top + 10, left: 12, right: 12, gap: 10 }}>
          <Pressable accessibilityRole="search" accessibilityLabel="Search a place or address" onPress={() => router.push('/search')} style={[{ height: 54, borderRadius: radius.pill, backgroundColor: t.overlay, flexDirection: 'row', alignItems: 'center', paddingLeft: 7, paddingRight: 11, gap: 10, borderWidth: 1, borderColor: t.border }, cardShadow(t)]}>
            <Pressable onPress={() => setHome(true)} disabled={!!recording} accessibilityRole="button" accessibilityLabel="Home" hitSlop={6} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}><BrandMark size={22} color={t.headerText} /></Pressable>
            <T color={destination ? t.text : t.muted} numberOfLines={1} style={{ flex: 1 }}>{destination ? destination.name : 'Search places, towns or roads'}</T>
            {!destination ? <Ionicons name="search" size={20} color={t.muted} /> : null}
            {destination ? (
              <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear destination" onPress={() => { store.set({ destination: null }); setPanel({ kind: 'none' }); }}>
                <Ionicons name="close-circle" size={22} color={t.muted} />
              </Pressable>
            ) : (
              <Avatar emoji={me.emoji} color={me.color} size={32} />
            )}
          </Pressable>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Chip label="Wander" icon="compass" selected={wander} color={WANDER_AMBER} onPress={toggleWander} />
            <Chip label="Places" icon="location" selected={showPlaces || wander} onPress={wander ? undefined : toggleShowPlaces} />
            <Chip label={layersLabel} icon="layers" selected={layersOpen} onPress={() => setLayersOpen(!layersOpen)} />
            {/* My Pins from the map, recording or not (a passenger or parked: hidden for a moving driver) */}
            <Chip label="My Pins" icon="bookmarks" selected={false} onPress={() => router.navigate('/boards')} />
            {/* when: all time, or one day / period (Wander needs every road, so it's all time there) */}
            {!wander ? <Chip label={rangeMap.range.kind === 'range' ? rangeMap.range.label : 'All time'} icon="calendar" selected={rangeMap.range.kind === 'range'} onPress={() => setRangeOpen(true)} /> : null}
          </Row>
          {rangeMap.range.kind === 'range' && !wander ? <MapRangeSummary range={rangeMap.range} map={rangeMap.map} loading={rangeMap.loading} onChange={() => setRangeOpen(true)} /> : null}
          {layersOpen ? (
            <View style={[{ backgroundColor: t.overlay, borderRadius: 20, padding: 14, gap: 10, borderWidth: 1, borderColor: t.border }, cardShadow(t)]}>
              {!wander ? (
                <Pressable onPress={() => { setLayersOpen(false); setRangeOpen(true); }} accessibilityRole="button" accessibilityLabel={`When: ${rangeMap.range.kind === 'range' ? rangeMap.range.label : 'All time'}. Change`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="calendar-outline" size={16} color={t.primary} />
                  <T style={{ flex: 1, fontWeight: '700' }}>{`When: ${rangeMap.range.kind === 'range' ? rangeMap.range.label : 'All time'}`}</T>
                  <T variant="small" style={{ fontWeight: '800', color: t.primary }}>Change</T>
                </Pressable>
              ) : null}
              <T variant="label" style={{ fontSize: 11 }}>Whose roads</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {viewChips.map((c) => (
                  <Chip key={c.key} label={c.label} dot={'dot' in c ? c.dot : undefined} icon={'icon' in c ? c.icon : undefined} selected={isMode(c.mode)} onPress={() => store.set({ viewMode: c.mode })} />
                ))}
                <Chip label="None" icon="eye-off" selected={viewMode.kind === 'none'} onPress={() => store.set({ viewMode: viewMode.kind === 'none' ? { kind: 'me' } : { kind: 'none' } })} />
              </View>
              <T variant="label" style={{ fontSize: 11 }}>Colour by trip purpose</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {PURPOSE_KEYS.map((k) => {
                  const on = viewMode.kind === 'purpose' && viewMode.show.includes(k);
                  return (
                    <Chip key={k} label={purposeLabel(k)} dot={purposeColor(k)} selected={on} onPress={() => {
                      const cur = viewMode.kind === 'purpose' ? viewMode.show : [];
                      const show = on ? cur.filter((x) => x !== k) : [...cur, k];
                      store.set({ viewMode: show.length ? { kind: 'purpose', show } : { kind: 'me' } });
                    }} />
                  );
                })}
              </View>
              <T variant="label" style={{ fontSize: 11 }}>On foot</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip label="My walks" icon="walk" selected={showWalks} color={WALK_COLOR} onPress={() => store.set({ showWalks: !showWalks })} />
              </View>
              {!wander ? (
                <>
                  <T variant="label" style={{ fontSize: 11 }}>Roads to explore</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <Chip label="Show in green" icon="leaf" selected={showUnexplored} color="#16A34A" onPress={() => savePrefs({ showUnexplored: !showUnexplored })} />
                  </View>
                </>
              ) : null}
              <MapLegend wander={wander} mine={me.color} purpose={viewMode.kind === 'purpose'} />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Bottom area (not rendered under Home: on Android its shadowed cards would sit above Home and take its touches) */}
      {!showHome ? <View style={{ position: 'absolute', left: 12, right: 12, bottom: clear - 2, gap: 10 }} pointerEvents="box-none" onLayout={(e) => { bottomH.current = e.nativeEvent.layout.height - (group.length ? 116 : 58); }}>
        <View style={{ alignSelf: 'flex-end', gap: 10 }}>
          {group.length ? (
            <IconButton icon="people" label="See everyone" color={t.primary} onPress={seeEveryone} />
          ) : null}
          <IconButton
            icon={follow ? 'navigate' : 'navigate-outline'}
            label="Follow my location"
            color={follow ? t.primary : t.text}
            onPress={async () => {
              const here = await getHere();
              if (!here) return Alert.alert('Location', await noLocationReason());
              setFollow(true);
              mapRef.current?.flyTo(here, 15);
            }}
          />
        </View>
        {processing && !recording ? (
          <Row style={[{ backgroundColor: t.overlay, borderRadius: radius.md, padding: 12 }, cardShadow(t)]}>
            <ActivityIndicator color={t.primary} />
            <T variant="small" style={{ flex: 1 }}>{processing.message}</T>
          </Row>
        ) : null}

        {loading && !driverLocked ? (
          <Row style={[{ backgroundColor: t.overlay, borderRadius: radius.pill, paddingVertical: 8, paddingLeft: 16, paddingRight: 8 }, cardShadow(t)]}>
            <ActivityIndicator color={t.primary} />
            <T variant="small" style={{ flex: 1 }} numberOfLines={2}>{loading.message}</T>
            <Button title="Cancel" kind="secondary" size="sm" onPress={cancelLoading} />
          </Row>
        ) : null}

        {!driverLocked ? <PanelView panel={panel} setPanel={setPanel} destination={destination} wander={wander} onSurprise={doSurprise} onExploreRoute={doExploreRoute} routeLoading={loading?.what === 'route'} openGoogle={openGoogle} here={here} onSavePlace={savePlace} /> : null}

        {recording ? (
          <RecordingBar recording={recording} distance={live.distance} locked={driverLocked} lastFixAt={live.lastFixAt}
            onPause={() => pauseJourney()} onResume={() => resumeJourney()} onFinish={finish} onDiscard={() => discardJourney()} onKeepGoing={(k) => { keepRecording(k).catch(() => {}); }}
            onKeep={() => startJourney(recording.role)} onNotDriving={() => discardJourney()} />
        ) : panel.kind === 'none' ? (
          <AdventureCard
            wander={wander} zoomedOut={zoomedOut} km={myKm} nearby={nearby} showDistance={!!here} autoLabel={autoTrackLabel(autoTrack)} autoOn={isAutoActive(autoTrack)}
            surpriseLoading={loading?.what === 'surprise'}
            onStart={() => setStartOpen(true)} onSurprise={() => doSurprise(false)} onPlace={onPlacePress} week={week} onWander={toggleWander}
            small={cardSmall} onToggleSmall={() => { setCardSmall(!cardSmall); kvSet('explore:cardSmall', !cardSmall).catch(() => {}); }} mine={me.color}
          />
        ) : (
          <Row gap={10}>
            <Button title="Start adventure" icon="play" size="lg" onPress={() => setStartOpen(true)} style={{ flex: 1 }} />
            <Button title={loading?.what === 'surprise' ? 'Finding…' : 'Surprise me'} icon="dice" size="lg" kind="secondary" loading={loading?.what === 'surprise'} onPress={() => doSurprise(false)} style={{ flex: 1 }} />
          </Row>
        )}
      </View> : null}

      {showHome ? (
        <AdventureHome hero={homeHero} nearby={nearbyWide} here={here} version={version} week={week} km={myKm}
          autoLine={{ label: isAutoActive(autoTrack) ? (autoReady === false ? 'Auto-recording needs attention' : 'Auto-recording ready') : autoTrackLabel(autoTrack).startsWith('Paused') ? autoTrackLabel(autoTrack) : 'Auto-recording off · set up', warn: isAutoActive(autoTrack) && autoReady === false }}
          onOpenMap={() => setHome(false)} onStart={() => setStartOpen(true)}
          onWander={() => { setHome(false); if (!wander) toggleWander(); }}
          onPlace={(p) => { setHome(false); onPlacePress(p); setTimeout(() => mapRef.current?.flyTo(p.lonlat, 14), 250); }} />
      ) : null}
      <StartSheet open={startOpen} onClose={() => setStartOpen(false)} onStart={start} />
      <PersonSheet s={driverLocked ? null : personIn} m={personIn?.members.find((m) => m.id === person?.m) ?? null} here={here} onClose={() => setPerson(null)} />
      <MapRangeSheet visible={rangeOpen} onClose={() => setRangeOpen(false)} value={rangeMap.range} />
    </View>
  );
}

/** With no nearby photo yet (no location, or places still loading): a reviewed catalogue photo, rotating weekly. */
function editorialHero(near: LonLat | null): { place: Place; sub: string } | null {
  const scenic: PlaceKind[] = ['waterfall', 'beach', 'lookout', 'reserve', 'scenic'];
  const list = searchCatalogue({ kinds: scenic, photo: true, tier: 'verified', ...(near ? { near } : {}) }, 40);
  if (!list.length) return null;
  const week = Math.floor(Date.now() / (7 * 86_400_000));
  const pick = near ? list[week % Math.min(5, list.length)] : list[week % list.length];
  return { place: asPlace(pick), sub: `Editorial pick · ${PLACE_KINDS[pick.kind].label}` };
}

function PanelView({ panel, setPanel, destination, wander, onSurprise, onExploreRoute, routeLoading, openGoogle, here, onSavePlace }: {
  panel: Panel; setPanel: (p: Panel) => void; destination: { name: string; detail: string; lonlat: LonLat } | null; wander: boolean;
  onSurprise: (again: boolean) => void; onExploreRoute: () => void; routeLoading: boolean; openGoogle: (u: string) => void;
  here: LonLat | null; onSavePlace: (p: Place) => void;
}) {
  const t = useTheme();
  const { width: winWidth } = useWindowDimensions();
  const box = [{ backgroundColor: t.overlay, borderRadius: radius.lg, padding: 16, gap: 12 }, cardShadow(t)];
  const close = <IconButton icon="close" label="Close" size={34} bg={t.cardAlt} onPress={() => setPanel({ kind: 'none' })} />;

  switch (panel.kind) {
    case 'place': {
      const p = panel.place;
      const k = PLACE_KINDS[p.kind];
      const notes = placeNotes(p);
      return (
        <View style={box}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Row gap={12} style={{ flex: 1, alignItems: 'flex-start' }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: k.color, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={k.icon as any} size={22} color="#fff" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="label" color={k.color}>{kindsLabel(p)}{here ? ` · ${fmtKm(haversine(here, p.lonlat))} away` : ''}</T>
                <T variant="displaySm" numberOfLines={2}>{placeLabel(p)}</T>
              </View>
            </Row>
            {close}
          </Row>
          <PlacePhoto place={p} width={Math.min(winWidth, 560) - 64} height={150} onlyPhoto radius={14} />
          {p.related?.length ? <T variant="small" numberOfLines={2}>{`Also here: ${p.related.map((r) => r.name).join(', ')}`}</T> : null}
          {p.info.description ? <T variant="small" numberOfLines={3}>{p.info.description}</T> : null}
          {notes.length ? (
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {notes.map((n) => (
                <View key={n} style={{ backgroundColor: t.cardAlt, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <T variant="small" color={t.text}>{n}</T>
                </View>
              ))}
            </Row>
          ) : null}
          <Row>
            <PinButton source={{ kind: 'place', place: p }} kind="secondary" style={{ flex: 1 }} />
            <Button title="Directions" icon="navigate" style={{ flex: 1 }} onPress={() => openGoogle(googleMapsUrl(p.lonlat, { navigate: true }))} />
          </Row>
          <Button title="Photos · add yours" icon="camera-outline" kind="ghost" size="sm" onPress={() => router.push({ pathname: '/place-photos', params: { p: placeParam(p) } })} />
          <TierLine p={p} />
          <ReportPlaceButton place={p} compact />
          <T variant="small" style={{ fontSize: 11, lineHeight: 15 }}>
            Check access, closures and fees before you go.
          </T>
        </View>
      );
    }
    case 'surprise': {
      const s = panel.s;
      return (
        <View style={box}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="label" color={t.accent}>Surprise road</T>
              <T variant="title" numberOfLines={2}>{s.name}</T>
              <T variant="small">
                {fmtKm(s.unexploredLength)} unexplored · {fmtKm(s.distance)} away{s.unsealed ? ' · includes unsealed' : ''}
              </T>
            </View>
            {close}
          </Row>
          <Row>
            <Button title="Go in Google Maps" icon="navigate" style={{ flex: 1 }} onPress={() => openGoogle(googleMapsUrl(s.target, { navigate: true }))} />
            <IconButton icon="shuffle" label="Another suggestion" bg={t.cardAlt} onPress={() => onSurprise(true)} />
          </Row>
        </View>
      );
    }
    case 'destination':
      if (!destination) return null;
      return (
        <View style={box}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T variant="displaySm" numberOfLines={2}>{destination.name}</T>
              {destination.detail ? <T variant="small" numberOfLines={2}>{destination.detail}</T> : null}
              <T variant="small" style={{ marginTop: 4 }}>
                {wander
                  ? <><T variant="small" color={WANDER_AMBER}>Amber</T> roads are new to you · coloured roads are explored</>
                  : <><T variant="small" color="#16A34A">Green</T> roads are unexplored · coloured roads are explored</>}
              </T>
            </View>
            {close}
          </Row>
          <Row>
            <Button title="Navigate" icon="navigate" style={{ flex: 1 }} onPress={() => openGoogle(googleMapsUrl(destination.lonlat, { navigate: true }))} />
            <Button title="Explore route" icon="git-branch" kind="accent" style={{ flex: 1 }} loading={routeLoading} onPress={onExploreRoute} />
          </Row>
        </View>
      );
    case 'route': {
      const { explore, fastest, waypoints } = panel.plan;
      const extra = explore.duration - fastest.duration;
      return (
        <View style={box}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="label" color={t.accent}>Exploration route</T>
              <T variant="h2">{fmtKm(explore.distance)} · {fmtDuration(explore.duration * 1000)}</T>
              <T variant="small">
                {fmtKm(explore.unexploredDistance)} of new roads
                {extra > 60 ? ` · ${fmtDuration(extra * 1000)} longer than the fastest way` : ' · about as quick as the fastest way'}
              </T>
              <T variant="small">Fastest (dashed): {fmtKm(fastest.distance)} · {fmtDuration(fastest.duration * 1000)}</T>
            </View>
            {close}
          </Row>
          <Button title="Drive this route in Google Maps" icon="navigate" onPress={() => openGoogle(googleMapsUrl(destination!.lonlat, { waypoints, navigate: true }))} />
          <Button title="Fastest route in Google Maps" kind="ghost" size="sm" onPress={() => openGoogle(googleMapsUrl(destination!.lonlat, { navigate: true }))} />
        </View>
      );
    }
    case 'road':
      return (
        <View style={box}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="h2" numberOfLines={1} style={{ flex: 1 }}>{panel.info.name}</T>
            {close}
          </Row>
          {panel.info.explorers.map((e) => (
            <Row key={e.userId}>
              <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: e.color }} />
              <T style={{ flex: 1 }}>{e.emoji ? `${e.emoji} ` : ''}{e.name}</T>
              <T variant="small">{fmtDate(e.firstAt)}{e.times > 1 ? ` · ×${e.times}` : ''}</T>
            </Row>
          ))}
        </View>
      );
    default:
      return null;
  }
}

function MapLegend({ wander, mine, purpose }: { wander: boolean; mine: string; purpose?: boolean }) {
  const swatch = (c: string, w = 5, o = 1) => <View style={{ width: 22, height: w, borderRadius: 3, backgroundColor: c, opacity: o }} />;
  if (purpose) {
    return (
      <View style={{ gap: 6 }}>
        <T variant="small" style={{ fontSize: 12 }}>
          Your roads in the colour of why you drove them. A road driven for several purposes shows the most adventurous. Only you see this view; work-only roads are never shown to family.
        </T>
        {wander ? <Row gap={6}>{swatch(WANDER_AMBER, 4, 0.85)}<T variant="small" style={{ fontSize: 12 }}>Never driven</T></Row> : null}
      </View>
    );
  }
  return (
    <Row gap={14} style={{ flexWrap: 'wrap' }}>
      <Row gap={6}>{swatch(mine)}<T variant="small" style={{ fontSize: 12 }}>Your roads</T></Row>
      {wander ? <Row gap={6}>{swatch(WANDER_AMBER, 4, 0.85)}<T variant="small" style={{ fontSize: 12 }}>Never driven</T></Row> : null}
      <Row gap={6}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#7A5AA6' }} /><T variant="small" style={{ fontSize: 12 }}>Places</T></Row>
    </Row>
  );
}

function AdventureCard({ wander, zoomedOut, km, nearby, showDistance, autoLabel, autoOn, surpriseLoading, onStart, onSurprise, onPlace, small, onToggleSmall, mine, week, onWander }: {
  wander: boolean; zoomedOut?: boolean; km: number | null; nearby: (Place & { distance: number })[]; showDistance: boolean; autoLabel: string; autoOn: boolean; surpriseLoading: boolean;
  onStart: () => void; onSurprise: () => void; onPlace: (p: Place) => void; small: boolean; onToggleSmall: () => void; mine: string;
  week: LifeSummary | null; onWander: () => void;
}) {
  const t = useTheme();
  const autoReady = useAutoReady();
  const placesLine = nearby.length ? ` · ${nearby.length === 3 ? '3+' : nearby.length} place${nearby.length === 1 ? '' : 's'} nearby` : '';
  if (small) {
    return (
      <View style={[{ backgroundColor: t.overlay, borderRadius: 22, padding: 8, paddingLeft: 16, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: t.border }, cardShadow(t)]}>
        <Pressable onPress={onToggleSmall} accessibilityRole="button" accessibilityLabel="Show the adventure card" style={{ flex: 1 }}>
          <T variant="displaySm" numberOfLines={1}>{wander ? 'Wandering' : 'See what’s out there'}</T>
          <T variant="small" numberOfLines={1} style={{ fontSize: 12 }}>{wander ? (zoomedOut ? 'Zoom in to see new roads in amber' : 'Amber roads are new to you') : km == null ? 'Loading your roads…' : `${fmtKm(km)} explored`}</T>
        </Pressable>
        <Button title="Start" icon="play" onPress={onStart} />
        <Pressable onPress={onToggleSmall} hitSlop={10} accessibilityLabel="Show more" style={{ padding: 6 }}>
          <Ionicons name="chevron-up" size={22} color={t.muted} />
        </Pressable>
      </View>
    );
  }
  if (!wander) {
    return <WelcomeCard km={km} featured={nearby[0] ?? null} showDistance={showDistance} week={week} autoLabel={autoLabel} autoOn={autoOn} autoReady={autoReady}
      surpriseLoading={surpriseLoading} onStart={onStart} onSurprise={onSurprise} onPlace={onPlace} onToggleSmall={onToggleSmall} onWander={onWander} />;
  }
  return (
    <View style={[{ backgroundColor: t.overlay, borderRadius: 26, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 12, gap: 12, borderWidth: 1, borderColor: t.border }, cardShadow(t)]}>
      <Pressable onPress={onToggleSmall} hitSlop={12} accessibilityLabel="Make the card smaller" style={{ position: 'absolute', right: 12, top: 10, padding: 6, zIndex: 2 }}>
        <Ionicons name="chevron-down" size={22} color={t.muted} />
      </Pressable>
      <View style={{ gap: 3, paddingRight: 30 }}>
        <T variant="label" color={wander ? WANDER_AMBER : t.primary} style={{ fontSize: 11 }}>
          {wander ? 'Wandering · no destination needed' : 'Adventure is closer than you think'}
        </T>
        <T variant="display" numberOfLines={1}>{wander ? 'Follow the amber roads' : 'Where to next?'}</T>
        <T variant="small" numberOfLines={2}>
          {wander ? 'Amber roads are ones you’ve never driven. Pick any that look inviting.' : km == null ? 'Loading your explored roads…' : `${fmtKm(km)} of roads explored${placesLine}`}
        </T>
      </View>

      {wander && nearby.length ? (
        <View style={{ gap: 6 }}>
          {nearby.slice(0, 2).map((p) => {
            const k = PLACE_KINDS[p.kind];
            return (
              <Pressable key={p.id} onPress={() => onPlace(p)} accessibilityRole="button" accessibilityLabel={`${placeLabel(p)}, ${k.label}`}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: t.cardAlt, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }, pressed && { opacity: 0.8 }]}>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: k.color, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={k.icon as any} size={15} color="#fff" />
                </View>
                <T numberOfLines={1} style={{ flex: 1, fontWeight: '600', fontSize: 15 }}>{placeLabel(p)}</T>
                <T variant="small">{showDistance ? fmtKm(p.distance) : k.label}</T>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Row gap={10}>
        <Button title="Start adventure" icon="play" size="lg" onPress={onStart} style={{ flex: 1.35 }} />
        <Button title={surpriseLoading ? 'Finding…' : wander ? 'New road' : 'Surprise me'} icon="dice" size="lg" kind="secondary" loading={surpriseLoading} onPress={onSurprise} style={{ flex: 1 }} />
      </Row>

      {wander ? <MapLegend wander mine={mine} /> : null}

      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable onPress={() => router.push('/auto-recording')} accessibilityRole="button" hitSlop={6}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: autoOn ? (autoReady === false ? '#C4553F' : t.primary) : t.muted }} />
          <T variant="small" numberOfLines={1} style={{ fontSize: 12, flexShrink: 1, fontWeight: autoOn && autoReady === false ? '800' : undefined }}>
            {autoOn ? (autoReady === false ? 'Auto-recording needs attention' : 'Auto-recording ready') : autoLabel.startsWith('Paused') ? autoLabel : 'Auto-recording off · set up'}
          </T>
        </Pressable>
        <Pressable onPress={() => router.push('/plan')} accessibilityRole="button" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Ionicons name="sparkles" size={14} color={WANDER_AMBER} />
          <T variant="small" style={{ fontSize: 12, fontWeight: '800', color: t.dark ? WANDER_AMBER : '#B5650F' }}>Plan a trip</T>
        </Pressable>
      </Row>
    </View>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? 'Night owl' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Parked, not recording: a warm, photo-led welcome with one real nearby idea. Collapsible; never blocks the map. */
function WelcomeCard({ km, featured, showDistance, week, autoLabel, autoOn, autoReady, surpriseLoading, onStart, onSurprise, onPlace, onToggleSmall, onWander }: {
  km: number | null; featured: (Place & { distance: number }) | null; showDistance: boolean; week: LifeSummary | null; autoLabel: string; autoOn: boolean; autoReady: boolean | null;
  surpriseLoading: boolean; onStart: () => void; onSurprise: () => void; onPlace: (p: Place) => void; onToggleSmall: () => void; onWander: () => void;
}) {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const w = Math.min(width, 560) - 24 - 28;
  const facts = week ? lifeFacts(week).slice(0, 2) : [];
  return (
    <View style={[{ backgroundColor: t.overlay, borderRadius: 24, padding: 10, gap: 10, borderWidth: 1, borderColor: t.border }, cardShadow(t)]}>
      <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: t.header }}>
        {featured ? <PlacePhoto place={featured} width={w + 8} height={170} onPress={() => onPlace(featured)} /> : <View style={{ height: 120 }} />}
        <LinearGradient pointerEvents="none" colors={['rgba(16,35,29,0.0)', 'rgba(16,35,29,0.55)', 'rgba(16,35,29,0.92)']} locations={[0, 0.45, 1]}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 14, right: 14, top: 12, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(16,35,29,0.7)', alignItems: 'center', justifyContent: 'center' }}><BrandMark size={16} color={BRAND.ivory} /></View>
          <T variant="label" color={BRAND.ivory} style={{ fontSize: 11, flex: 1, textShadowColor: '#0008', textShadowRadius: 4 }}>{greeting()}</T>
          <Pressable onPress={onToggleSmall} hitSlop={12} accessibilityLabel="Make the card smaller" style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(16,35,29,0.7)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-down" size={20} color={BRAND.ivory} />
          </Pressable>
        </View>
        <Pressable onPress={() => featured && onPlace(featured)} disabled={!featured} accessibilityRole="button"
          accessibilityLabel={featured ? `Featured nearby: ${placeLabel(featured)}. ${whyGo(featured)}` : 'See what’s out there'}
          style={{ position: 'absolute', left: 14, right: 14, bottom: featured ? 30 : 12, gap: 2 }}>
          <T style={{ fontFamily: 'BarlowCondensed_700Bold', fontSize: 30, lineHeight: 32, letterSpacing: 0.6, color: BRAND.ivory, textTransform: 'uppercase' }} numberOfLines={1} adjustsFontSizeToFit>See what’s out there</T>
          {featured ? (
            <T style={{ color: BRAND.ivory, fontSize: 13.5, fontWeight: '700' }} numberOfLines={1}>
              {placeLabel(featured)}<T style={{ color: '#E8E2D4', fontSize: 13, fontWeight: '400' }}>{` · ${PLACE_KINDS[featured.kind].label}${showDistance ? ` · ${fmtKm(featured.distance)}` : ''}`}</T>
            </T>
          ) : <T style={{ color: '#E8E2D4', fontSize: 13 }}>No places nearby yet: zoom in on an area or let the planner suggest one.</T>}
        </Pressable>
      </View>
      {featured ? <T variant="small" numberOfLines={2} style={{ paddingHorizontal: 6, marginTop: -2 }}>{whyGo(featured)}</T> : null}

      <Button title="Find an adventure" icon="arrow-forward" kind="cta" size="lg" onPress={() => router.push('/plan')} />
      <Row gap={10}>
        <Button title="Just wander" icon="compass" kind="secondary" onPress={onWander} style={{ flex: 1 }} />
        <Button title="Start recording" icon="play" onPress={onStart} style={{ flex: 1 }} />
      </Row>

      <Pressable onPress={() => router.push('/life')} accessibilityRole="button" accessibilityLabel="My life mapped: your week in numbers" style={{ gap: 6, paddingHorizontal: 4 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="small" style={{ fontWeight: '800', fontSize: 12 }} color={t.text}>Your week in numbers</T>
          <T variant="small" style={{ fontSize: 12 }} numberOfLines={1}>{week?.trips ? facts.join(' · ') : km == null ? 'Loading…' : km > 0 ? `${fmtKm(km)} explored so far` : 'Nothing yet this week'}</T>
        </Row>
        {week?.trips ? <LifeBar s={week} height={7} /> : null}
      </Pressable>

      <Row style={{ justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <Pressable onPress={() => router.push('/auto-recording')} accessibilityRole="button" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: autoOn ? (autoReady === false ? '#C4553F' : t.primary) : t.muted }} />
          <T variant="small" numberOfLines={1} style={{ fontSize: 12, flexShrink: 1, fontWeight: autoOn && autoReady === false ? '800' : undefined }}>
            {autoOn ? (autoReady === false ? 'Auto-recording needs attention' : 'Auto-recording ready') : autoLabel.startsWith('Paused') ? autoLabel : 'Auto-recording off · set up'}
          </T>
        </Pressable>
        <Pressable onPress={onSurprise} accessibilityRole="button" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {surpriseLoading ? <ActivityIndicator size="small" color={t.primary} /> : <Ionicons name="dice" size={14} color={t.primary} />}
          <T variant="small" style={{ fontSize: 12, fontWeight: '800' }} color={t.primary}>Surprise road</T>
        </Pressable>
      </Row>
    </View>
  );
}

/**
 * The recording card. Finish is confirmed inside the card (no system pop-up that might not open),
 * answers the tap at once, and says plainly if saving is slow or failed.
 */
function RecordingBar({ recording, distance, locked, lastFixAt, onPause, onResume, onFinish, onDiscard, onKeepGoing, onKeep, onNotDriving }: {
  recording: NonNullable<ReturnType<typeof store.get>['recording']>; distance: number; locked: boolean; lastFixAt: number | null;
  onPause: () => void; onResume: () => void; onFinish: () => Promise<void>; onDiscard: () => Promise<void>; onKeepGoing: (keep: boolean) => void; onKeep: () => void; onNotDriving: () => void;
}) {
  const t = useTheme();
  // the clock ticks here only, so the map and lists around it aren't redrawn every second
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    // (the emulator's screen reader only answers once the screen has been still for a second)
    const id = setInterval(() => setNow(Date.now()), process.env.EXPO_PUBLIC_SAMPLE_DATA === '1' ? 4000 : 1000);
    return () => clearInterval(id);
  }, []);
  const [ask, setAsk] = useState<'no' | 'finish' | 'discard' | 'saving' | 'failed'>('no');
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (ask !== 'saving') { setSlow(false); return; }
    const id = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(id);
  }, [ask]);
  const save = () => { setAsk('saving'); onFinish().then(() => setAsk('no'), () => setAsk('failed')); };
  const drop = () => { setAsk('saving'); onDiscard().then(() => setAsk('no'), () => setAsk('failed')); };
  const paused = recording.state === 'paused';
  const gpsOk = lastFixAt && now - lastFixAt < 60_000;
  const walk = recording.activity === 'walk';
  const still = !paused && !recording.auto && recording.stop ? readStopWatch(recording.stop, now, walk) : null;
  const elapsed = (paused && recording.pausedAt ? recording.pausedAt : now) - recording.startedAt - (recording.breaks ?? []).reduce((n, b) => n + b.to - b.from, 0);
  if (recording.auto?.phase === 'checking') {
    // woken automatically: not yet known to be a drive
    return (
      <View style={[{ backgroundColor: t.overlay, borderRadius: radius.lg, padding: 16, gap: 12 }, cardShadow(t)]}>
        <Row gap={10}>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: t.accent }} />
          <View style={{ flex: 1 }}>
            <T variant="h2">Checking for a drive…</T>
            <T variant="small">If you’re not driving, this is deleted by itself in a few minutes.</T>
          </View>
        </Row>
        <Row>
          <Button title="Record it" icon="radio-button-on" style={{ flex: 1 }} color={t.record} onPress={onKeep} />
          <Button title="Not driving" icon="walk" kind="secondary" style={{ flex: 1 }} onPress={onNotDriving} />
        </Row>
      </View>
    );
  }
  return (
    <View style={[{ backgroundColor: t.overlay, borderRadius: radius.lg, padding: 16, gap: 14 }, cardShadow(t)]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={10}>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: paused ? t.muted : t.record }} />
          <View>
            <T variant="h2">{paused ? 'Paused' : 'Recording'} · {fmtClock(Math.max(0, elapsed))}</T>
            <T variant="small">
              {recording.auto ? 'Automatic · ' : ''}{recording.activity === 'walk' ? 'Walking' : recording.role === 'driver' ? 'Driver' : 'Passenger'} · {paused ? 'not recording' : gpsOk ? 'GPS good' : lastFixAt ? 'no GPS signal just now' : 'waiting for GPS…'}
            </T>
          </View>
        </Row>
        <T variant="stat">{fmtKm(distance)}</T>
      </Row>
      {locked ? <T variant="small" center>Eyes on the road — exploring controls are for passengers or when parked.</T> : (
        // passengers and parked: boards and the planner open over the map; recording carries on
        <Row gap={8}>
          <Button title="My Pins" icon="bookmarks-outline" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => router.navigate('/boards')} />
          <Button title="Plan" icon="map-outline" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => router.push('/plan')} />
          <Button title="Share" icon="navigate-circle-outline" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => router.push(liveState().sessions.length ? '/live' : { pathname: '/live/new', params: { kind: 'share' } })} />
        </Row>
      )}
      {still?.state === 'stopped' || recording.stop?.keep ? (
        <Row gap={8} style={{ alignItems: 'center' }}>
          <Ionicons name={recording.stop?.keep ? 'infinite' : 'time-outline'} size={18} color={t.muted} />
          <T variant="small" style={{ flex: 1 }}>
            {recording.stop?.keep ? 'Recording through stops until you press Finish.' : `Stopped for ${Math.floor(still!.stoppedMs / 60_000)} min. Saves by itself in ${Math.max(1, Math.ceil(still!.endsInMs! / 60_000))} min.`}
          </T>
          <Button title={recording.stop?.keep ? 'Finish when I stop' : 'Keep going'} kind="secondary" size="sm" onPress={() => onKeepGoing(!recording.stop?.keep)} />
        </Row>
      ) : null}
      {ask === 'finish' ? (
        <View style={{ gap: 10 }}>
          <T variant="h2" center>{walk ? 'Finish this walk?' : 'Finish this drive?'}</T>
          <Row>
            <Button title="Not yet" size="xl" kind="secondary" style={{ flex: 1 }} onPress={() => setAsk('no')} />
            <Button title={walk ? 'Save walk' : 'Save drive'} icon="checkmark" size="xl" style={{ flex: 1 }} color={t.record} onPress={save} />
          </Row>
          {!locked ? <Button title={walk ? 'Discard this walk' : 'Discard this drive'} kind="ghost" size="sm" onPress={() => setAsk('discard')} /> : null}
        </View>
      ) : ask === 'discard' ? (
        <View style={{ gap: 10 }}>
          <T variant="small" center>{walk ? 'This walk won’t be saved. This can’t be undone.' : 'This drive won’t be saved. This can’t be undone.'}</T>
          <Row>
            <Button title="Cancel" size="lg" kind="secondary" style={{ flex: 1 }} onPress={() => setAsk('finish')} />
            <Button title="Discard" size="lg" style={{ flex: 1 }} color={t.record} onPress={drop} />
          </Row>
        </View>
      ) : ask === 'saving' ? (
        <View accessibilityLiveRegion="polite" style={{ gap: 10, minHeight: 60, justifyContent: 'center' }}>
          <Row style={{ justifyContent: 'center' }}><ActivityIndicator color={t.primary} /><T variant="h2">Saving…</T></Row>
          {slow ? <T variant="small" center>This is taking longer than it should. Everything recorded so far is already on this phone.</T> : null}
          {slow ? <Button title="Try again" kind="secondary" onPress={save} /> : null}
        </View>
      ) : ask === 'failed' ? (
        <View accessibilityLiveRegion="assertive" style={{ gap: 10 }}>
          <T variant="small" center>That didn’t save, so it’s still recording and nothing is lost. If your phone’s storage is full, free some space, then try again.</T>
          <Row>
            <Button title="Keep recording" kind="secondary" size="lg" style={{ flex: 1 }} onPress={() => setAsk('no')} />
            <Button title="Try again" size="lg" style={{ flex: 1 }} color={t.record} onPress={save} />
          </Row>
        </View>
      ) : (
        <Row>
          {paused ? (
            <Button title="Resume" icon="play" size="xl" style={{ flex: 1 }} onPress={onResume} />
          ) : (
            <Button title="Pause" icon="pause" size="xl" kind="secondary" style={{ flex: 1 }} onPress={onPause} />
          )}
          <Button title="Finish" icon="flag" size="xl" style={{ flex: 1 }} color={t.record} onPress={() => setAsk('finish')} />
        </Row>
      )}
    </View>
  );
}

function StartSheet({ open, onClose, onStart }: { open: boolean; onClose: () => void; onStart: (r: 'driver' | 'passenger' | 'walk') => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const choice = (role: 'driver' | 'passenger' | 'walk', icon: any, title: string, text: string) => (
    <Pressable onPress={() => onStart(role)} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [{ flex: 1, backgroundColor: t.cardAlt, borderRadius: radius.md, paddingVertical: 16, paddingHorizontal: 8, gap: 8, alignItems: 'center' }, pressed && { opacity: 0.8 }]}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: role === 'walk' ? WALK_COLOR : t.primary, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={28} color={t.primaryText} />
      </View>
      <T variant="h2" center numberOfLines={1} adjustsFontSizeToFit>{title}</T>
      <T variant="small" center>{text}</T>
    </Pressable>
  );
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: '#0006' }} onPress={onClose} />
      <View style={{ backgroundColor: t.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: insets.bottom + 20, gap: 16 }}>
        <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: t.border }} />
        <T variant="title" center>Who’s exploring?</T>
        <Row gap={12} style={{ alignItems: 'stretch' }}>
          {choice('driver', 'car-sport', 'I’m driving', 'Big simple buttons while you drive')}
          {choice('passenger', 'happy', 'Passenger', 'Explore the map while you ride')}
          {choice('walk', 'walk', 'Walking', 'A walk, kept apart from your drives')}
        </Row>
        <Row style={{ backgroundColor: t.primary + '14', padding: 12, borderRadius: radius.sm }}>
          <Ionicons name="lock-closed" size={18} color={t.primary} />
          <T variant="small" style={{ flex: 1 }}>Recording keeps going with your screen locked and while Google Maps is navigating.</T>
        </Row>
      </View>
    </Modal>
  );
}

/** false when automatic recording is on but something would stop the next drive being recorded. */
function useAutoReady(): boolean | null {
  const auto = useApp((s) => s.autoTrack);
  const [ready, setReady] = React.useState<boolean | null>(null);
  useFocusEffect(React.useCallback(() => {
    if (!auto.enabled) { setReady(null); return; }
    autoReadiness().then((items) => setReady(!items.some((i) => i.ok === false && i.key !== 'pause'))).catch(() => setReady(null));
  }, [auto.enabled, auto.pausedUntil]));
  return ready;
}
