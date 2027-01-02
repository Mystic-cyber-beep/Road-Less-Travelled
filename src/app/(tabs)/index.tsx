import { ASK, LIVE_PILOT, NAVIGATION, SHOW } from '../../config/release';
import { PostcardOffer } from '../../components/PostcardOffer';
import { PausedLine, RecordingNote } from '../../components/RecordingNote';
import { LiveMember, LiveSession, visible } from '../../core/live';
import { Gatherer, MapView, gatherer } from '../../core/mapPins';
import { busy, busyAbout } from '../../services/busy';
import { ClosedNote } from '../../components/ClosedNote';
import { isShut } from '../../services/closures';
import { closedByName } from '../../services/closedAsk';
import { PersonSheet } from '../../components/LiveParts';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { AskHere } from '../../components/Ask';
import { liveState, useLive } from '../../services/live';
import { useNow } from '../../services/liveUi';
import { LetsGoButton } from '../../components/LetsGoButton';
import { useSpotlight } from '../../services/spotlight';
import { FollowBar } from '../../components/FollowBar';
import { CarryOn } from '../../components/CarryOn';
import { Home } from '../../components/home/Home';
import { Rise, feel, useLift } from '../../components/motion';
import { useToastUnder } from '../../state/toastRoom';
import { PinButton, Sheet } from '../../components/PinButton';
import { EatCard } from '../../components/FoodNeeds';
import type { Eats } from '../../core/eat';
import { MapRangeSheet, MapRangeSummary } from '../../components/MapRangePicker';
import { ALL_TIME } from '../../core/mapRange';
import { setMapRange, useRangeMap } from '../../services/mapRange';
import { worldFC } from '../../services/worldSummary';
import { usePins } from '../../services/pins';
import { ReportPlaceButton } from '../../components/ReportPlace';
import { TierLine, VisitNote } from '../../components/TierLine';
import { WALK_COLOR } from '../../core/walk';
import { PURPOSE_KEYS, purposesShown, purposeColor, purposeLabel } from '../../core/purpose';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { curatedPhoto, placeParam } from '../../services/placeGallery';
import { useWanderer } from '../../services/wanderer';
import { suitability } from '../../core/quality';
import { isRecommendable } from '../../services/recommend';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, AppState, BackHandler, Image, Modal, Pressable, ScrollView, StyleProp, StyleSheet, View, ViewStyle, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExploreMap, ExploreMapHandle, MapPin } from '../../components/ExploreMap';
import { BrandMark, useStatusBar } from '../../components/brand';
import { BigRow, BigTitle, Button, Chip, IconButton, OnHeader, Row, SquareButton, T, holdsButtons, rowWords } from '../../components/ui';
import { Suggestion } from '../../core/explore';
import { LonLat, haversine } from '../../core/geo';
import { MapFocus, longAway, mapHold, mapSpace, movers, ownCard, spotBounds } from '../../core/mapSpot';
import { PLACE_KINDS, Place, PlaceKind, genericName, isSuggestable, kindsLabel, placeLabel, placeNotes } from '../../core/places';
import { newRoadWords } from '../../core/newRoad';
import { LifeSummary, lifeSummary, periodRange } from '../../core/lifeMapped';
import { lifeFacts } from '../../components/LifeMapped';
import { PlacePhoto } from '../../components/PlacePhoto';
import { ExplorationPlan } from '../../core/router';
import { getDb, kvGet, kvSet } from '../../data/db';
import { autoReadiness, autoTrackLabel, isAutoActive } from '../../services/autoTrack';
import { cachedPlaces, loadInView, nearestPlaces } from '../../services/places';
import { savePrefs } from '../../services/bootstrap';
import { listDiscoveries, Discovery } from '../../services/discoveries';
import { RoadInfo, explorationRoute, getHere, noLocationReason, roadInfoAt, surpriseMe } from '../../services/exploreActions';
import { ROADS_BUSY } from '../../services/roadData';
import { prefetchAround } from '../../services/roadPrefetch';
import { StartPanel } from '../../components/StartPanel';
import { StartChoice, chooseStart, openStart, putAwayStart } from '../../services/startTrip';
import { TRACING, answers, timed, touchWait, trace } from '../../services/trace';
import { newRoadM } from '../../services/stats';
import { afterFinish } from '../../services/afterFinish';
import { discardJourney, finishJourney, keepRecording, pauseJourney, resumeJourney, startJourney } from '../../services/tracking';
import { familyDiscoveries } from '../../services/sync';
import { mapState } from '../../state/mapState';
import { directionsTo, savePlaceForLater, showPlaceOnMap } from '../../services/placeActions';
import { openDirections } from '../../services/navigation';
import { useNoReception } from '../../services/online';
import { useMapStyle } from '../../services/mapStyle';
import { opensWandering } from '../../services/posterMap';
import { DOTS_FROM } from '../../components/ExploreMap';
import { MapGround, MapHaze, useOpening, useStems } from '../../components/MapOpening';
import { FAR_KM, MapName, boldness, kmAcross, offRoads } from '../../core/opening';
import { lateSky, skyLook } from '../../core/posterMap';
import { MapChips } from '../../components/PosterPicker';
import { Stem } from '../../services/stems';
import { onForget } from '../../state/forget';
import { store, toast, useApp } from '../../state/store';
import { useTripShape } from '../../state/trip';
import { followed, follower } from '../../services/followMe';
import { usePanelTheme } from '../../components/nightPanels';
import { WANDER, fmtClock, fmtDate, fmtDuration, fmtKm, radius, useTheme } from '../../theme';
import { usePanelBottom, useTabClearance } from '../../components/tabBar';
import { readStopWatch } from '../../core/stopWatch';
import { perAccount } from '../../components/perAccount';

type Panel =
  | { kind: 'none' }
  | { kind: 'surprise'; s: Suggestion }
  | { kind: 'destination' }
  | { kind: 'route'; plan: ExplorationPlan; from: LonLat }
  | { kind: 'road'; info: RoadInfo }
  | { kind: 'place'; place: Place; /** asked for on the map: a low card, so the map is what is seen */ brief?: boolean };

export default perAccount(ExploreScreen);
function ExploreScreen() {
  const t = usePanelTheme();
  const clear = useTabClearance();
  const bottom = usePanelBottom();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<ExploreMapHandle>(null);
  const me = useApp((s) => s.me);
  const members = useApp((s) => s.members);
  const viewMode = useApp((s) => s.viewMode);
  const showWalks = useApp((s) => s.showWalks);
  const showUnexplored = useApp((s) => s.showUnexplored);
  // positions don't redraw this screen: the trip's line, the marker and the card below listen for them themselves
  const recording = useTripShape();
  const processing = useApp((s) => (s.recording ? null : s.processing));
  const destination = useApp((s) => s.destination);
  const focus = useApp((s) => s.focus);
  const version = useApp((s) => s.dataVersion);
  const [panel, setPanel] = useState<Panel>({ kind: 'none' });
  // what somebody pressed "on the map" for. Nothing moves the map away from it by itself until they touch the map or ask for something else (core/mapSpot.ts)
  const [spot, setSpot] = useState<MapFocus | null>(null), [hold] = useState(mapHold);
  // every movement of the map goes through one of these: `go` when somebody asked for it, `itself` when nobody did
  const [{ go, itself }] = useState(() => movers(() => mapRef.current, hold));
  // Road loading never blocks the screen: it shows as a small strip with Cancel, and Start
  // drive, the map and the tabs all keep working meanwhile.
  const [loading, setLoading] = useState<{ what: 'surprise' | 'route'; message: string } | null>(null);
  const opId = useRef(0);
  const [follow, setFollowing] = useState(false), [follows] = useState(() => follower((on) => { if (on) hold.letGo(); setFollowing(on); })), setFollow = follows.set; // services/followMe.ts
  const [discoveries, setDiscoveries] = useState<Discovery[]>([]);
  const [famDisc, setFamDisc] = useState<any[]>([]);
  // Wander: no destination, unfamiliar roads stand out, places worth a stop appear nearby.
  const [wander, setWander] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [panelH, setPanelH] = useState(0); // the map's credit line sits just above whatever is open at the bottom
  // zoomed out to a country or the world: a light summary of real coverage and your pins
  const [zoomedOutFar, setZoomedOutFar] = useState(false);
  const pinsState = usePins();
  const rangeMap = useRangeMap();
  // fit the chosen day or period once its routes have loaded
  const fittedFor = useRef<string>('');
  // choosing one is asking for something else than the place being shown, the same one again too
  useEffect(() => {
    if (rangeMap.range.kind === 'range') hold.letGo();
    fittedFor.current = '';
  }, [rangeMap.range]);
  useEffect(() => {
    const r = rangeMap.range;
    if (r.kind !== 'range' || !rangeMap.map?.bounds.length) return;
    const key = `${r.start}-${r.end}`;
    if (fittedFor.current === key) return;
    fittedFor.current = key;
    if (hold.shown()) return; // a place was pressed while the day was still loading
    setFollow(false);
    itself.fitTo(rangeMap.map.bounds, { top: insets.top + 190, bottom: 220, left: 40, right: 40 });
  }, [rangeMap.map, rangeMap.range]);
  // the search, and under it Wandering, a board's name or the days chosen: a message comes in below them all
  const [topH, setTopH] = useState(0);
  const [cardSmall, setCardSmall] = useState(false);
  const [showPlaces, setShowPlaces] = useState(true);
  const [places, setPlaces] = useState<Place[]>([]);
  const [here, setHere] = useState<LonLat | null>(null);
  const [zoomedOut, setZoomedOut] = useState(false); // Wander's pink shows from suburb level
  const [myKm, setMyKm] = useState<number | null>(null); // null while loading: never show a false zero
  // from that high the map is their own life, lit. Our places are there when somebody presses Places, or has no roads of their own yet
  const [oursAsked, setOursAsked] = useState(false), ours = oursAsked || myKm === 0;
  const worldData = useMemo(() => (zoomedOutFar ? worldFC(pinsState.pins, ours) : null), [zoomedOutFar, pinsState.pins, ours]);
  const [week, setWeek] = useState<LifeSummary | null>(null);
  const autoTrack = useApp((s) => s.autoTrack);
  const autoReady = useAutoReady();
  const viewRef = useRef<{ bounds: [number, number, number, number]; zoom: number } | null>(null);
  const placeTapAt = useRef(0);
  // Home (components/home/Home.tsx) lies over the whole map. A parked cold launch opens to it, and its main button goes on into the map.
  const [home, setHome] = useState(true);
  const navigation = useNavigation();
  const { spotlight: featured, loading: photoLooking } = useSpotlight(null); // the photo of the week

  // Driving safety: when the driver is moving, only the essential controls are shown.
  const driverLocked = useDriverLocked();
  // people sharing with you (live sharing): drawn on the map, tap one for how old it is and the way there
  const sharing = useLive().sessions;
  const now = useNow(sharing.length ? 10_000 : 60_000);
  const [person, setPerson] = useState<{ s: string; m: string } | null>(null);
  const people = useMemo(() => (sharing.length ? { sessions: sharing, now, onPress: (s: LiveSession, m: LiveMember) => { placeTapAt.current = Date.now(); follows.touch(); if (!driverLocked) setPerson({ s: s.id, m: m.id }); } } : null), [sharing, now, driverLocked]);
  const group = useMemo((): LonLat[] => sharing.flatMap((s) => [...visible(s, now).filter((m) => !m.me).map((m): LonLat => [m.pos!.lon, m.pos!.lat]), ...(s.meeting ? [[s.meeting.lon, s.meeting.lat] as LonLat] : [])]), [sharing, now]);
  const personIn = person ? sharing.find((s) => s.id === person.s) ?? null : null;

  // everyone in view, in the part of the map that the buttons above and the card below leave free
  const bottomH = useRef(300);
  const { height, width, fontScale } = useWindowDimensions();
  useEffect(() => { trace('map-opened', { copies: ++copies }); return () => { copies--; }; }, []);
  const seeEveryone = () => {
    setFollow(false);
    const { track } = store.get().live, own = track.length ? track[track.length - 1] : here;
    const all = [...group, ...(own ? [own] : [])];
    // the trial's version only, until Kara has seen it: nobody under the card on a small phone, and the map lies flat for it
    if (LIVE_PILOT) go.fitTo(all, { ...mapSpace({ width, height, top: insets.top + 175, bottom: bottom + bottomH.current + 30 }), right: 84 }, true);
    else go.fitTo(all, { top: insets.top + 175, bottom: Math.min(bottomH.current + clear + 34, height * 0.62), left: 56, right: 84 });
  };
  const everyone = useApp((s) => s.mapEveryone), everyoneDone = useRef(0);
  // asked for now: the place gives way before the wait, so one pressed during the wait still wins
  useEffect(() => { if (everyone) { hold.letGo(); setHome(false); } }, [everyone]);
  useEffect(() => {
    if (everyone === everyoneDone.current || !group.length) return;
    everyoneDone.current = everyone;
    const timer = setTimeout(() => { if (!hold.shown()) seeRef.current(); }, 700); // once the card below has settled
    return () => clearTimeout(timer);
  }, [everyone, !group.length]);
  // while someone is on the map the card makes room; it goes back to how you keep it afterwards
  useEffect(() => { if (group.length) { setCardSmall(true); return () => { kvGet('explore:cardSmall', false).then(setCardSmall, () => {}); }; } }, [!group.length]);
  const seeRef = useRef(seeEveryone); seeRef.current = seeEveryone;
  const { ink, poster } = useMapStyle('sun'), palette = useApp((s) => s.palette);
  const atHome = home && !recording && !driverLocked;
  // Home lifts off the map and comes back over it (components/motion.tsx). Until it lies there whole, the map under it stays as it was
  const infront = useRef(navigation.isFocused());
  useEffect(() => { const a = navigation.addListener('focus' as any, () => { infront.current = true; }), b = navigation.addListener('blur' as any, () => { infront.current = false; }); return () => { a(); b(); }; }, [navigation]);
  const lift = useLift(atHome, () => !infront.current), under = lift.covered;
  // under Home the map waits on their own roads, lying ready for "Open my map"
  const opening = under && !!poster && height >= 560;
  const left = useRef<{ center: LonLat; zoom: number } | null>(null), jobs = useRef(false); // where the working map was, when it has something on it to go back to
  const goHome = useCallback(() => { hold.letGo(); if (jobs.current) left.current = { center: mapState.center, zoom: mapState.zoom }; setLayersOpen(false); setHome(true); }, []);
  const toMap = (back = true) => {
    const at = left.current; left.current = null;
    setHome(false);
    if (back && at) setTimeout(() => itself.flyTo(at.center, at.zoom), 60);
  };
  // leaving for the map: a destination from search, a journey "On the map", or recording
  useEffect(() => { if (destination) setHome(false); }, [destination]);
  const mapRequest = useApp((s) => s.mapRequest);
  useEffect(() => { if (mapRequest) setHome(false); }, [mapRequest]);
  useEffect(() => { if (rangeMap.range.kind === 'range') setHome(false); }, [rangeMap.range]);
  jobs.current = !!destination || !!spot || panel.kind !== 'none' || wander || rangeMap.range.kind === 'range';
  // the Home tab always means Home, from the map or from any other tab (the map keeps its place
  // underneath, and Open map returns to it); while recording it shows the live map. Android back on the map goes Home before leaving the app
  useEffect(() => navigation.addListener('tabPress' as any, () => { if (!store.get().recording) goHome(); }), [navigation, goHome]);
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (store.get().recording) return false;
      if (!home && panel.kind === 'none') { goHome(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [home, panel.kind, goHome]));
  const opened = useOpening({ on: opening, covered: bottom + Math.max(panelH, 150) + 20 });
  const view = opened === 'nowhere' ? null : opened;
  const [latest, setLatest] = useState<number | null>(null); // the start of the last day out there is to watch
  // photos stand on the map while it is zoomed out; closer in, places are dots
  const [seen, setSeen] = useState<{ center: LonLat; zoom: number } | null>(null);
  const wide = !opening && poster && seen && seen.zoom < DOTS_FROM && seen.zoom > 5.5 && !recording && !driverLocked && !group.length && !wander && (panel.kind === 'none' || panel.kind === 'place') && !atHome;
  const stemFree = useMemo(() => opening && view ? view.free : { left: 8, right: width - 8, top: insets.top + 74, bottom: height - bottom - panelH - 20 }, [opening, view, width, height, insets.top, bottom, panelH]);
  const stemCam = useMemo(() => (opening ? view?.cam ?? null : wide ? { center: seen!.center, zoom: seen!.zoom, bearing: mapState.bearing, pitch: mapState.pitch } : null), [opening, view, wide, seen]);
  // the towns named on the map now, asked for once it has settled: photos keep off them. Never during a trip
  const [names, setNames] = useState<MapName[] | null>(null), asking = useRef(0);
  const readNames = useCallback(() => {
    const turn = ++asking.current;
    let last = -1, tries = 0, waits = 0;
    const look = async () => {
      if (turn !== asking.current || store.get().recording) return;
      const got = await mapRef.current?.names().catch(() => []) ?? null;
      if (turn !== asking.current) return;
      if (!got) { // the map hasn't loaded: photos are placed without its names after a while, and it is asked again for a minute
        if (++waits === 7) setNames((was) => was ?? []);
        if (waits < 130) setTimeout(look, 450);
        return;
      }
      // tiles are still arriving while the count grows; without reception there may be no names at all
      const same = got.length > 0 && got.length === last;
      last = got.length; tries++;
      if (same || tries >= 7) setNames((was) => (was && was.map((n) => n.text).join() === got.map((n) => n.text).join() ? was : got));
      if (tries < 12) setTimeout(look, same ? 1500 : 450); // and again for the slow ones
    };
    look();
  }, []);
  useEffect(() => () => { asking.current++; }, []);
  useEffect(() => { if (wide && seen) readNames(); }, [wide, seen, readNames]);
  const cellsHeld = useRef(view?.cells); if (view) cellsHeld.current = view.cells;
  const { stems, onGone } = useStems(stemCam, stemFree, discoveries, cellsHeld.current, names, !opening, opening ? view?.you : null, !!wide && kmAcross(seen!.zoom, seen!.center[1], width) > FAR_KM);
  const noReception = useNoReception(!under && !driverLocked);
  useToastUnder(atHome || driverLocked || layersOpen ? 0 : 10 + topH + 8);
  useStatusBar((atHome ? t.dark || skyLook(palette, t.dark).night : ink.night) ? 'light' : 'dark');

  const openingRef = useRef(false); openingRef.current = opening;
  useEffect(() => {
    // one that begins by itself: once it is certain, and never while somebody is moving the map themselves
    follows.trip(recording);
    return follows.stop;
  }, [recording?.journeyId, followed(recording)]);

  useEffect(() => {
    // first visit with no saved view and no drives yet: start near you, not on a world map
    if (mapState.zoom < 3) {
      getHere({ ask: false }).then((p) => { if (p && mapState.zoom < 3) { setHere(p); if (!openingRef.current && !following.current) itself.flyTo(p, 12.5); } }).catch(() => {});
    }
    opensWandering().then(setWander).catch(() => {});
    kvGet('explore:cardSmall', false).then(setCardSmall).catch(() => {});
    kvGet('explore:places', true).then(setShowPlaces).catch(() => {});
  }, []);

  const refreshPlaces = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    // place pins only once zoomed in to a region: zoomed out to a country or the world they'd be
    // unreadable, and gathering them for the whole view is slow
    const now = v.zoom >= 8 ? timed('places', () => cachedPlaces(v.bounds)) : [];
    busyAbout('map places', { things: now.length });
    // the map settles after every position while it follows you: the same places aren't handed to it again
    setPlaces((was) => (was.length === now.length && was.every((p, i) => p.id === now[i].id && p.name === now[i].name) ? was : now));
  }, []);

  // told of a hand on the map at once: the map can come to rest before the screen is drawn again
  const following = useRef(follow); following.current = follow;
  const onFollowChange = useCallback((on: boolean) => { following.current = on; setFollow(on); }, []);
  // while it follows somebody the map says it has come to rest for every picture it draws: nothing slow happens in there (core/mapPins.ts)
  const gathering = useRef<Gatherer<MapView> | null>(null), gatheredAt = useRef(0);
  useEffect(() => {
    const g = gathering.current = gatherer<MapView>((v, waiting) => {
      if (!store.get().recording) setSeen({ center: mapState.center, zoom: v.zoom }); // only photos on the map use it, and there are none during a trip
      const t0 = Date.now();
      busy('map places', refreshPlaces, { waiting, zoom: Math.round(v.zoom) });
      trace('map-gather', { waiting, after: t0 - gatheredAt.current, ms: Date.now() - t0, zoom: Math.round(v.zoom), following: following.current, off: (() => { const l = store.get().live.track; return l.length ? Math.round(haversine(l[l.length - 1], mapState.center)) : null; })() }); gatheredAt.current = t0;
      if (store.get().onboarded && !openingRef.current) loadInView(v.bounds, v.zoom, g.again);
    });
    if (viewRef.current) g.settled(viewRef.current, false);
    return g.stop;
  }, [refreshPlaces]);
  // photos stand on the map again once a trip is over, for where it is now: it may not move again to say so
  useEffect(() => { if (!recording && viewRef.current) setSeen({ center: mapState.center, zoom: viewRef.current.zoom }); }, [!recording]);
  const onRegionIdle = useCallback((bounds: [number, number, number, number], zoom: number) => {
    const v = viewRef.current = { bounds, zoom };
    setZoomedOutFar(zoom < 8);
    setZoomedOut(zoom < 11.5);
    gathering.current?.settled(v, following.current);
  }, []);

  const toggleWander = async () => {
    const asked = hold.spot();
    Haptics.selectionAsync().catch(() => {});
    const on = !wander;
    setWander(on);
    if (on) setMapRange(ALL_TIME); // Wander needs every road you've ever explored
    kvSet('explore:wander', on).catch(() => {});
    if (on) {
      if (!showPlaces) { setShowPlaces(true); kvSet('explore:places', true).catch(() => {}); }
      // junction-level zoom around you, where unfamiliar roads are easiest to spot
      const p = await getHere();
      if (p && asked !== hold.spot()) { setHere(p); return; } // they asked to see a place meanwhile
      if (p) {
        setHere(p);
        if (!recording) { setFollow(false); go.flyTo(p, 13.5); }
      } else if ((viewRef.current?.zoom ?? 0) < 11) {
        // no location: wander around the area on screen instead, close enough to see roads
        const c = mapState.zoom > 4 ? mapState.center : null;
        if (c) { setFollow(false); go.flyTo(c, 13.5); }
        else toast('Location isn’t available: zoom in on an area to wander there', 'compass');
      }
    }
  };

  const toggleShowPlaces = () => {
    if (zoomedOutFar) { setOursAsked(!ours); if (!ours && !showPlaces) { setShowPlaces(true); kvSet('explore:places', true).catch(() => {}); } return; }
    const on = !showPlaces;
    setShowPlaces(on);
    kvSet('explore:places', on).catch(() => {});
    if (!on && panel.kind === 'place') setPanel({ kind: 'none' });
  };

  useFocusEffect(
    useCallback(() => {
      getHere({ ask: false }).then((p) => p && setHere(p)).catch(() => {});
      newRoadM(store.get().me.id)
        .then(setMyKm)
        .catch(() => {});
      const wk = periodRange('week');
      getDb()
        .then((db) => db.getAllAsync<any>('SELECT id, started_at, ended_at, status, distance_m, new_m, purpose, places, activity, steps FROM journeys WHERE user_id = ? AND started_at >= ?', store.get().me.id, wk.start))
        .then((rows) => setWeek(lifeSummary(rows, wk)))
        .catch(() => {});
      listDiscoveries().then(setDiscoveries).catch(() => {});
      if (SHOW.trips) getDb()
        .then((db) => db.getFirstAsync<{ at: number }>("SELECT started_at AS at FROM journeys WHERE user_id = ? AND status = 'complete' AND ended_at IS NOT NULL AND distance_m > 300 ORDER BY started_at DESC LIMIT 1", store.get().me.id))
        .then((r) => setLatest(r ? new Date(r.at).setHours(0, 0, 0, 0) : null)).catch(() => {});
      familyDiscoveries().then(setFamDisc).catch(() => {});
    }, [version]),
  );

  useEffect(() => {
    if (destination) {
      hold.show(null); setSpot(null);
      setPanel({ kind: 'destination' });
      setFollow(false);
      // a town, region or country is shown whole; a street or landmark up close
      const b = destination.bbox, wide = b && b[2] > b[0] && b[2] - b[0] < 180 && Math.max(b[2] - b[0], b[3] - b[1]) > 0.05;
      setTimeout(() => (wide ? itself.fitTo([[b[0], b[1]], [b[2], b[3]]], { top: insets.top + 150, bottom: 260, left: 40, right: 40 }) : itself.flyTo(destination.lonlat, 14)), 300);
      if (!store.get().showUnexplored) savePrefs({ showUnexplored: true });
    }
  }, [destination]);

  useEffect(() => {
    if (!focus) { hold.show(null); setSpot(null); if (spot && panel.kind === 'place' && ownCard(spot, panel.place)) setPanel({ kind: 'none' }); return; } // put away, or somebody else uses the app now
    // whatever was going on makes way: Home, the layers, a sheet, the start choices, roads being looked for. A trip being recorded goes on, and Wander stays on
    left.current = null; setHome(false); setLayersOpen(false); setRangeOpen(false); setMoreOpen(false); setAbout(null); setPerson(null); putAwayStart(); cancelLoading();
    setFollow(false);
    // a day's trips and an area are framed by their own pages; a place, a board or a person is held where it was put
    const pinned = focus.spots.length > 0;
    hold.show(pinned ? focus : null); setSpot(pinned || focus.title ? focus : null);
    if (focus.place) setPanel({ kind: 'place', place: focus.place, brief: true }); else setPanel({ kind: 'none' });
    if (!pinned) { const soon = setTimeout(() => go.flyTo(focus.lonlat, focus.zoom ?? 15), 300); return () => clearTimeout(soon); }
    const soon = setTimeout(() => frameSpot.current(), 350); // once its card is there to be measured
    return () => clearTimeout(soon);
  }, [focus]);
  // into the part of the map the search bar and the card leave free; again if the card turns out taller, or the map wasn't listening yet
  const frameSpot = useRef((_pace?: number) => {});
  frameSpot.current = (pace) => {
    const f = hold.spot(); if (!f || !hold.shown() || following.current) return; // a trip the map follows has it now
    const e = mapSpace({ width, height, top: insets.top + 74 + (wander || f.title ? 60 : 0) + 88, bottom: bottom + panelH + (noFollow ? 24 : 70) }); // room for the round button too, when it's there
    mapRef.current?.frame(spotBounds(f.spots.map((s) => s.lonlat), f.zoom ?? 15, { w: width - e.left - e.right, h: height - e.top - e.bottom }), e, pace);
  };
  const noFollow = panel.kind === 'place' && !driverLocked; // a driver's card isn't shown, so the button back to where they are stays
  const framedFor = useRef('');
  useEffect(() => {
    if (!spot || !hold.shown()) return;
    const k = `${spot.at}`; if (framedFor.current !== k) { framedFor.current = k; return; } // the first time is above
    const soon = setTimeout(() => frameSpot.current(400), 250); return () => clearTimeout(soon);
  }, [spot, panelH, width, height, !!recording]);
  // no card of its own (a board, an area): the map's card makes itself small while it is shown
  const bareSpot = !!spot && !spot.place;
  useEffect(() => { if (bareSpot) { setCardSmall(true); return () => { kvGet('explore:cardSmall', false).then(setCardSmall, () => {}); }; } }, [bareSpot]);
  // another card is something else asked for. And the pin of a place that has its own card goes when that is closed
  useEffect(() => {
    if (!spot) return;
    const own = panel.kind === 'place' && ownCard(spot, panel.place);
    if (!own && (spot.place || panel.kind !== 'none')) hold.letGo();
    if (!own && spot.place) store.set({ focus: null });
  }, [panel, spot]);
  useEffect(() => {
    let left: number | null = null;
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') { left ??= Date.now(); return; }
      if (left != null && longAway(left, Date.now()) && store.get().focus) store.set({ focus: null });
      left = null;
    });
    return () => sub.remove();
  }, []);

  const standingPins = stems.flatMap((s) => (s.pin ? [s.pin] : [])).join();
  const pins: MapPin[] = useMemo(() => {
    if (opening) return []; // only photos and roads to begin with
    const own = discoveries.filter((d) => !standingPins.split(',').includes(d.id)).map((d) => ({ id: d.id, lonlat: [d.lon, d.lat] as LonLat, category: d.category, onPress: () => router.push(`/discovery/${d.id}`) }));
    const fam = famDisc.map((d) => {
      const m = members.find((x) => x.userId === d.user_id);
      return { id: `f-${d.id}`, lonlat: [d.lon, d.lat] as LonLat, category: d.category, ring: m?.color, onPress: () => router.push({ pathname: '/discovery/[id]', params: { id: d.id, family: '1' } }) };
    });
    return [...own, ...fam];
  }, [discoveries, famDisc, members, opening, standingPins]);

  useEffect(() => {
    // fetch the roads around you in the background as soon as the map opens
    getHere({ ask: false }).then((p) => p && prefetchAround(p)).catch(() => {});
  }, []);

  const cancelLoading = () => {
    opId.current++;
    setLoading(null);
  };

  // a planned route, Surprise Me and an open card are this screen's own: they go when somebody else is to use the app
  useEffect(() => onForget(() => { left.current = null; opId.current++; setLoading(null); setPanel({ kind: 'none' }); setAbout(null); setPerson(null); }), []);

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
        Alert.alert('Nothing new nearby', 'You’ve explored every road we can find around here. Try somewhere new, or include unsealed roads in Profile → How it looks → Maps and distances.');
        return;
      }
      setFollow(false);
      setPanel({ kind: 'surprise', s });
      go.fitTo(s.lines.flat().concat([s.target]));
    } catch (e: any) {
      if (!current()) return;
      setLoading(null);
      Alert.alert('Couldn’t load roads', e?.message === ROADS_BUSY ? ROADS_BUSY : 'Surprise Me needs reception the first time you use it in an area (or download the area in Profile → How it looks → Maps and distances → Offline maps).');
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
    setFollow(false);
    go.fitTo(plan.explore.coords.concat(plan.fastest.coords));
  };

  const search = () => { follows.touch(); router.push('/search'); };
  const onPlacePress = (place: Place) => {
    if (driverLocked) return;
    placeTapAt.current = Date.now();
    Haptics.selectionAsync().catch(() => {});
    setFollow(false);
    setPanel({ kind: 'place', place });
  };

  const onStem = (s: Stem) => {
    if (driverLocked) return;
    placeTapAt.current = Date.now();
    if (s.place) { if (openingRef.current) toMap(false); return onPlacePress(s.place); }
    if (s.to) router.push(s.to as any);
  };

  const savePlace = (place: Place) => savePlaceForLater(place);

  const onMapPress = async (p: LonLat) => {
    if (driverLocked || Date.now() - placeTapAt.current < 600) return;
    if (openingRef.current) return toMap();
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

  const start = async (choice: StartChoice, wait: number | null) => {
    if (!(await chooseStart(choice, wait))) return;
    feel.thud();
    setHome(false); // when it is finished, the map with the new road on it
    setFollow(true);
    toast(choice === 'walk' ? 'Recording your walk. You can lock your phone.' : choice === 'driver' ? 'Recording. You can lock your phone or open Google Maps.' : 'Recording. Enjoy the ride!', choice === 'walk' ? 'walk' : 'radio-button-on');
  };

  const notYet = () => toast('Your phone couldn’t save that. Try again in a moment.', 'alert-circle');
  const finish = async () => {
    hold.letGo(); // it is this trip they want to see now
    const line = store.get().live.track, walk = recording?.activity === 'walk';
    const id = await finishJourney(); // throws only if it couldn't be saved: the card says so
    store.set({ focus: null }); // its card and pin make way for the trip
    setFollow(false);
    // the way they went lights up as soon as it has been worked out, and behind it the map is on it too
    if (id && afterFinish(id, { line, walk })) { router.push(`/lit/${id}`); go.fitTo(line, { top: insets.top + 130, bottom: 320, left: 50, right: 50 }); }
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

  // the same photo for everyone, all week, wherever they are
  const [about, setAbout] = useState<Place | null>(null);

  const route = panel.kind === 'route' ? panel.plan.explore.coords : null;
  const altRoute = panel.kind === 'route' ? panel.plan.fastest.coords : null;
  const highlight = panel.kind === 'surprise' ? panel.s.lines : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Animated.View style={[{ flex: 1 }, lift.under]}><ExploreMap
        bottomInset={bottom + (under ? 0 : panelH)}
        ref={mapRef}
        pins={pins}
        opening={opening ? view?.cam ?? null : null}
        onSettle={() => toMap(false)}
        stems={stems}
        onStem={onStem}
        onStemGone={onGone}
        highlight={opening ? undefined : highlight}
        route={opening ? null : route}
        altRoute={opening ? null : altRoute}
        destination={opening ? null : destination?.lonlat ?? null}
        track={recording ? 'live' : null}
        showExplored={opening || rangeMap.range.kind === 'all'}
        world={!zoomedOutFar || opening ? null : worldData && (wide || !ours) ? { ...worldData, features: offRoads(worldData.features.filter((f) => f.properties?.kind === 'pins'), cellsHeld.current ?? [], seen?.zoom ?? 4) } /* photos stand for places here; regions are for further out */ : worldData}
        onWorldPress={(b) => { setFollow(false); go.fitTo([[b[0], b[1]], [b[2], b[3]]], { top: insets.top + 150, bottom: 220, left: 40, right: 40 }); }}
        rangeLines={!opening && rangeMap.range.kind === 'range' ? rangeMap.map?.fc ?? null : null}
        follow={follow}
        onFollowChange={onFollowChange}
        onTouched={() => { hold.letGo(); follows.touch(); }}
        spots={opening ? undefined : spot?.spots}
        onSpot={(s) => { if (driverLocked) return; placeTapAt.current = Date.now(); if (s.place) setPanel({ kind: 'place', place: s.place, brief: true }); }}
        onReady={() => frameSpot.current(0)}
        onPress={onMapPress}
        onLongPress={onLongPress}
        wander={wander && !opening}
        places={opening ? NO_PLACES : visiblePlaces}
        onPlacePress={onPlacePress}
        onRegionIdle={onRegionIdle}
        people={people}
        bold={boldness(myKm)}
      /></Animated.View>

      {poster && !under ? <MapHaze look={lateSky(poster.look, t.dark)} show={!recording && !driverLocked} /> : null}
      {poster && !under && !recording && !driverLocked && panel.kind === 'none' && !wander && !layersOpen ? <MapGround look={poster.look} height={bottom + 118} /> : null}

      {/* Top: search, and one button for what the map shows (hidden for a driver on the move, and under Home) */}
      {!driverLocked && !under ? (
        <View pointerEvents="box-none" onLayout={(e) => setTopH(Math.round(e.nativeEvent.layout.height))} style={{ position: 'absolute', top: insets.top + 10, left: 12, right: 12, gap: 8 }}>
          <Row gap={8}>
            <Pressable accessibilityRole="search" accessibilityLabel="Search a place or address" {...holdsButtons} onPress={search} style={{ flex: 1, minWidth: 0, height: 56, borderRadius: 18, backgroundColor: t.card, flexDirection: 'row', alignItems: 'center', paddingLeft: 6, paddingRight: 14, gap: 10 }}>
              <Pressable onPress={goHome} disabled={!!recording} accessibilityRole="button" accessibilityLabel="Home" hitSlop={4} style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center' }}><BrandMark size={24} color={t.headerText} /></Pressable>
              <T cap={1.4} color={destination ? t.text : t.muted} numberOfLines={1} style={{ flex: 1, fontSize: 17, fontWeight: destination ? '700' : undefined }} {...rowWords(destination ? `Search. Going to ${destination.name}` : 'Search a place or address')}>{destination ? destination.name : 'Where to?'}</T>
              {destination ? (
                <Pressable hitSlop={12} accessibilityRole="button" accessibilityLabel="Clear destination" onPress={() => { store.set({ destination: null }); setPanel({ kind: 'none' }); }}>
                  <Ionicons name="close-circle" size={24} color={t.muted} />
                </Pressable>
              ) : <Ionicons name="search" size={22} color={t.text} />}
            </Pressable>
            <Pressable onPress={() => setLayersOpen(!layersOpen)} accessibilityRole="button" accessibilityLabel={viewMode.kind === 'me' ? 'What the map shows' : `What the map shows. Now: ${layersLabel}`} accessibilityState={{ expanded: layersOpen }}
              style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: layersOpen ? t.text : t.card, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={layersOpen ? 'close' : 'layers'} size={24} color={layersOpen ? t.bg : t.text} />
              {!layersOpen && viewMode.kind !== 'me' ? <View style={{ position: 'absolute', top: 11, right: 11, width: 10, height: 10, borderRadius: 5, backgroundColor: t.cta }} /> : null}
            </Pressable>
          </Row>
          {/* the map may be missing its streets, and they wonder about their trip. It goes by itself when reception is back */}
          {noReception && !layersOpen ? <Rise style={{ alignSelf: 'flex-start', backgroundColor: t.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}><View testID="map-no-reception" accessible accessibilityLiveRegion="polite"><T cap={1.4} style={{ fontSize: 15, lineHeight: 20, fontWeight: '700' }}>{recording ? 'No reception. Your trip still records.' : 'No reception.'}</T></View></Rise> : null}
          {/* wandering changes the whole map, so it says so and turns off with one press */}
          {wander && !layersOpen && panel.kind !== 'place' ? (
            <Pressable onPress={toggleWander} accessibilityRole="button" accessibilityLabel="Stop wandering" style={{ alignSelf: 'flex-start', minHeight: 48, borderRadius: 14, backgroundColor: WANDER.night, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 }}>
              <Ionicons name="compass" size={20} color="#1B1206" /><T cap={1.4} color="#1B1206" style={{ fontWeight: '700' }}>Wandering</T><Ionicons name="close" size={20} color="#1B1206" />
            </Pressable>
          ) : null}
          {/* a board, an area or a spot of your own has no card: its name is here, and one press puts its pins away */}
          {spot?.title && !layersOpen && panel.kind !== 'place' ? (
            <Pressable testID="map-shown" onPress={() => store.set({ focus: null })} accessibilityRole="button" accessibilityLabel={`${spot.title}, on the map. Put it away`} style={{ alignSelf: 'flex-start', maxWidth: '100%', minHeight: 48, borderRadius: 14, backgroundColor: t.card, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 }}>
              <Ionicons name="pin" size={20} color={t.text} /><T cap={1.4} numberOfLines={1} style={{ fontWeight: '700', flexShrink: 1 }}>{spot.title}</T><Ionicons name="close" size={20} color={t.text} />
            </Pressable>
          ) : null}
          {rangeMap.range.kind === 'range' && !wander ? <MapRangeSummary range={rangeMap.range} map={rangeMap.map} loading={rangeMap.loading} onChange={() => setRangeOpen(true)} /> : null}
          {layersOpen ? (
            <ScrollView style={{ backgroundColor: t.card, borderRadius: 22, flexGrow: 0, maxHeight: height - insets.top - bottom - (recording ? 330 : 96) }} contentContainerStyle={{ padding: 18, gap: 12 }}>
              <T variant="displaySm">On the map</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip label="Wander" icon="compass" selected={wander} color={WANDER.day} onPress={toggleWander} />
                <Chip label="Places" icon="location" selected={(zoomedOutFar ? ours : showPlaces) || wander} onPress={wander ? undefined : toggleShowPlaces} />
                {/* when: all time, or one day / period (Wander needs every road, so it's all time there) */}
                {!wander ? <Chip label={rangeMap.range.kind === 'range' ? rangeMap.range.label : 'All time'} spoken={`When: ${rangeMap.range.kind === 'range' ? rangeMap.range.label : 'All time'}. Change`} icon="calendar" selected={rangeMap.range.kind === 'range'} onPress={() => { setLayersOpen(false); setRangeOpen(true); }} /> : null}
              </View>
              <T variant="label" style={{ marginTop: 4 }}>Whose roads</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {viewChips.map((c) => (
                  <Chip key={c.key} label={c.label} dot={'dot' in c ? c.dot : undefined} icon={'icon' in c ? c.icon : undefined} selected={isMode(c.mode)} onPress={() => store.set({ viewMode: c.mode })} />
                ))}
                <Chip label="None" icon="eye-off" selected={viewMode.kind === 'none'} onPress={() => store.set({ viewMode: viewMode.kind === 'none' ? { kind: 'me' } : { kind: 'none' } })} />
              </View>
              <T variant="label" style={{ marginTop: 4 }}>Colour by trip purpose</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {PURPOSE_KEYS.filter((k) => k !== 'work' || purposesShown().includes(k)).map((k) => {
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
              <T variant="label" style={{ marginTop: 4 }}>On foot</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Chip label="My walks" icon="walk" selected={showWalks} color={WALK_COLOR} onPress={() => store.set({ showWalks: !showWalks })} />
              </View>
              {!wander ? (
                <>
                  <T variant="label" style={{ marginTop: 4 }}>Roads to explore</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <Chip label="Show them" icon="leaf" selected={showUnexplored} color={ink.toExplore} onPress={() => savePrefs({ showUnexplored: !showUnexplored })} />
                  </View>
                </>
              ) : null}
              {SHOW.posterMaps ? <><T variant="label" style={{ marginTop: 4 }}>Map look</T><MapChips /></> : null}
              <MapLegend wander={wander} mine={me.color} purpose={viewMode.kind === 'purpose'} />
            </ScrollView>
          ) : null}
        </View>
      ) : null}

      {/* Bottom area (not rendered under Home: on Android its shadowed cards would sit above Home and take its touches) */}
      {!under && !(layersOpen && !driverLocked && !recording) ? <View style={{ position: 'absolute', left: 0, right: 0, bottom, gap: 10 }} pointerEvents="box-none" onLayout={(e) => { const h = e.nativeEvent.layout.height - (group.length ? 116 : 58) + (noFollow ? 48 : 0); bottomH.current = h; setPanelH(Math.max(0, Math.round(h))); }}>
        <View style={{ alignSelf: 'flex-end', gap: 10, marginRight: 12 }}>
          {group.length ? (
            <IconButton icon="people" label="See everyone" color={t.primary} onPress={seeEveryone} />
          ) : null}
          {noFollow ? null : <IconButton
            testID="map-follow"
            icon={follow ? 'navigate' : 'navigate-outline'}
            label="Follow my location"
            color={follow ? t.primary : t.text}
            onPress={async () => {
              const here = await getHere({ now: true }), s = store.get(); // a trip has its own newest position, also in a tunnel
              if (!here && !(s.recording && s.live.track.length)) return Alert.alert('Location', await noLocationReason());
              setFollow(true);
              mapRef.current?.comeCloser(here ?? undefined);
            }}
          />}
        </View>
        {processing && !recording ? (
          <Row style={{ backgroundColor: t.card, borderRadius: radius.md, padding: 14, marginHorizontal: 12 }}>
            <ActivityIndicator color={t.primary} />
            <T variant="small" style={{ flex: 1 }}>{processing.message}</T>
          </Row>
        ) : null}

        {loading && !driverLocked ? (
          <Row style={{ backgroundColor: t.card, borderRadius: 18, paddingVertical: 8, paddingLeft: 16, paddingRight: 8, marginHorizontal: 12 }}>
            <ActivityIndicator color={t.primary} />
            <T variant="small" style={{ flex: 1 }} numberOfLines={2}>{loading.message}</T>
            <Button title="Cancel" kind="secondary" size="sm" onPress={cancelLoading} />
          </Row>
        ) : null}

        {!driverLocked ? <PanelView night={poster ? !!poster.lit : ink.night} panel={panel} setPanel={setPanel} destination={destination} wander={wander} onSurprise={doSurprise} onExploreRoute={doExploreRoute} routeLoading={loading?.what === 'route'} here={here} onSavePlace={savePlace} /> : null}

        {!driverLocked && panel.kind === 'none' ? <RecordingNote style={{ marginHorizontal: 12 }} /> : null}
        {!recording && !driverLocked && panel.kind === 'none' ? <PostcardOffer /> : null}
        {recording ? <PausedLine onResume={() => { resumeJourney().catch(notYet); }} /> : null}
        {recording ? (
          <RecordingBar locked={driverLocked}
            onPause={() => { pauseJourney().catch(notYet); }} onResume={() => { resumeJourney().catch(notYet); }} onFinish={finish} onDiscard={() => discardJourney()} onKeepGoing={(k) => { keepRecording(k).catch(() => {}); }}
            onKeep={() => startJourney(recording.role)} onNotDriving={() => { discardJourney().catch(notYet); }} />
        ) : panel.kind === 'none' ? (
          <MapPanel said={lift.words.under} bare={!!poster && !wander} wander={wander} attention={isAutoActive(autoTrack) && autoReady === false} zoomedOut={zoomedOut} km={myKm} small={cardSmall} nearby={nearby} showDistance={!!here} onPlace={onPlacePress}
            onStart={(e?: any) => openStart(touchWait(e))} onMore={() => setMoreOpen(true)}
            onToggleSmall={() => { setCardSmall(!cardSmall); kvSet('explore:cardSmall', !cardSmall).catch(() => {}); }} />
        ) : panel.kind === 'destination' || panel.kind === 'route' ? (
          // going somewhere: the trip there can still be recorded from here
          <View style={{ backgroundColor: t.card, marginTop: -10, paddingHorizontal: 20, paddingBottom: 16 }}>
            <Button testID="map-start" title="Start adventure" icon="play" kind="secondary" onPress={(e?: any) => openStart(touchWait(e))} />
          </View>
        ) : null}
        {/* a panel's colour goes on down to the screen's edge, under the floating bar */}
        {recording || panel.kind !== 'none' || !poster || wander ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '100%', height: bottom, backgroundColor: recording || panel.kind !== 'none' ? t.card : t.header }} /> : null}
      </View> : null}

      {/* a drive somebody passed on, being followed (services/followDrive.ts) */}
      {/* the empty corner across from "Follow my location", and there for a driver too. With a card open there's nothing to ask that isn't on it */}
      {ASK && !under && !(layersOpen && !driverLocked && !recording) && (panel.kind === 'none' || driverLocked) ? <View pointerEvents="box-none" style={{ position: 'absolute', left: 14, right: 76, bottom: bottom + panelH + 30, alignItems: 'flex-start' }}><AskHere side="right" /></View> : null}
      {!under && !layersOpen ? <FollowBar top={insets.top + (driverLocked ? 10 : wander || spot?.title || rangeMap.range.kind === 'range' ? 138 : 76)} onStart={(see) => { if (!see) { setFollow(true); return; } setFollow(false); go.fitTo(see, { top: insets.top + 230, bottom: 300, left: 50, right: 50 }); }} /> : null}

      {/* directions that were under way when the app was closed (builds with directions only) */}
      {NAVIGATION && !under && !layersOpen ? <CarryOn top={insets.top + 76} /> : null}

      {lift.on ? <Animated.View pointerEvents={atHome ? 'auto' : 'none'} accessibilityElementsHidden={!atHome} importantForAccessibility={atHome ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, { zIndex: 50, elevation: 50 }, lift.over]}>
        <Home words={lift.words.over} photo={featured} looking={photoLooking} onOpenMap={() => toMap()} onPlace={setAbout} />
      </Animated.View> : null}
      {/* the place in Home's photo, read without leaving Home */}
      <Sheet visible={!!about} onClose={() => setAbout(null)} title={about ? placeLabel(about) : ''} subtitle={about ? `${kindsLabel(about)}${here ? `, ${fmtKm(haversine(here, about.lonlat))} away` : ''}` : undefined}>
        {about ? <View style={{ paddingHorizontal: 20, gap: 14, flexShrink: 1 }}><PlaceAbout p={about} style={{ flexShrink: 1 }} onLeave={() => setAbout(null)}
          onMap={() => showPlaceOnMap(about)} /></View> : null}
      </Sheet>
      <MoreSheet visible={moreOpen} onClose={() => setMoreOpen(false)} featured={nearby[0] ?? null} showDistance={!!here} km={myKm} week={week} wander={wander}
        autoLabel={autoTrackLabel(autoTrack)} autoOn={isAutoActive(autoTrack)} autoReady={autoReady} surpriseLoading={loading?.what === 'surprise'}
        onWatch={SHOW.trips && latest != null ? () => router.push({ pathname: '/trip/play', params: { id: `day:${latest}` } }) : undefined}
        onPlace={onPlacePress} onWander={toggleWander} onSurprise={() => doSurprise(false)} />
      <StartPanel bottom={clear} onStart={start} />
      <PersonSheet s={driverLocked ? null : personIn} m={personIn?.members.find((m) => m.id === person?.m) ?? null} here={here} onClose={() => setPerson(null)} />
      <MapRangeSheet visible={rangeOpen} onClose={() => setRangeOpen(false)} value={rangeMap.range} />
    </View>
  );
}

const NO_PLACES: Place[] = [];

let copies = 0; // how many of this screen exist: always one (walkthrough builds check it)

/** What a place is like: its photo, what to know before going, and the two things to do about it (keep it, go). */
function PlaceAbout({ p, style, onMap, onLeave }: { p: Place; style: StyleProp<ViewStyle>; onMap?: () => void; /** close what this is shown in, before going somewhere else */ onLeave?: () => void }) {
  const t = usePanelTheme();
  const { width: winWidth, fontScale } = useWindowDimensions();
  const notes = placeNotes(p);
  return (
    <>
      <ScrollView style={style} contentContainerStyle={{ gap: 12, paddingBottom: 6 }} showsVerticalScrollIndicator>
          <PlacePhoto place={p} width={winWidth - 40} height={190} onlyPhoto radius={radius.photo} />
          {p.related?.length ? <T variant="small" numberOfLines={2}>{`Also here: ${p.related.map((r) => r.name).join(', ')}`}</T> : null}
          {p.info.description ? <T variant="small" numberOfLines={3}>{p.info.description}</T> : null}
          <ClosedNote place={p} noSave onLeave={onLeave} />
          <VisitNote p={p} />
          {notes.length ? (
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {notes.map((n) => (
                <View key={n} style={{ backgroundColor: t.cardAlt, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <T variant="small" color={t.text}>{n}</T>
                </View>
              ))}
            </Row>
          ) : null}
          <TierLine p={p} dated />
          <View>
            {p.source !== 'community' ? <LetsGoButton row place={p} onBefore={onLeave} /> : null}
            <BigRow icon="camera-outline" title={SHOW.community ? 'Photos · add yours' : 'Photos'} onPress={() => { onLeave?.(); router.push({ pathname: '/place-photos', params: { p: placeParam(p) } }); }} />
            {onMap ? <BigRow icon="map-outline" title="Show it on the map" onPress={onMap} /> : null}
            <ReportPlaceButton place={p} row />
          </View>
          <T variant="small" style={{ fontSize: 12, lineHeight: 16 }}>
            Check access, closures and fees before you go.
          </T>
      </ScrollView>
      {isShut(p) ? <PinButton source={{ kind: 'place', place: p }} title="Save it for when it opens" kind="cta" size="lg" onBefore={onLeave} />
        : <Row gap={8}>
            <Button title="Take me there" kind="cta" size="lg" icon={fontScale > 1.3 ? undefined : 'navigate'} style={{ flex: 1, paddingHorizontal: 12 }} onPress={() => { onLeave?.(); directionsTo(p); }} />
            <PinButton compact onLight source={{ kind: 'place', place: p }} style={{ width: 60, height: 60, borderRadius: 18, backgroundColor: t.cardAlt }} ink={t.text} savedInk={t.accentText} onBefore={onLeave} />
          </Row>}
    </>
  );
}

function PanelView({ night, panel: asked, setPanel, destination, wander, onSurprise, onExploreRoute, routeLoading, here, onSavePlace }: {
  /** the map is the lit one now: where they have been is gold, and nothing is green */ night: boolean; panel: Panel; setPanel: (p: Panel) => void; destination: { name: string; detail: string; lonlat: LonLat; eat?: { id: string; eats: Eats } } | null; wander: boolean;
  onSurprise: (again: boolean) => void; onExploreRoute: () => void; routeLoading: boolean;
  here: LonLat | null; onSavePlace: (p: Place) => void;
}) {
  const t = usePanelTheme();
  const { width: winWidth, height: winHeight, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const clear = useTabClearance();
  const box = panelBox(t);
  const close = <IconButton icon="close" label="Close" size={48} bg={t.cardAlt} onPress={() => setPanel({ kind: 'none' })} />;

  // somewhere they searched for that is closed: its own card (photo, why, open places by it), not a way there
  const shut = asked.kind === 'destination' && destination ? closedByName(destination.name, destination.lonlat) : null;
  const panel: Panel = shut ? { kind: 'place', place: shut.place } : asked;
  switch (panel.kind) {
    case 'place': {
      const p = panel.place;
      const k = PLACE_KINDS[p.kind];
      return (
        <View testID={`card-${p.id}`} style={box}>
          {/* never taller than the room between the search bar and the buttons below: with large text it scrolls, so its name and Close stay on screen */}
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              {/* Android gives a screen reader nothing that stands on the map itself, so its card says that it is there */}
              <BigTitle width={winWidth - 100} max={36} lines={2} label={panel.brief ? `${placeLabel(p)}, on the map` : undefined}>{placeLabel(p)}</BigTitle>
              <Row gap={6}><Ionicons name={k.icon as any} size={16} color={t.accentText} /><T cap={1.4} color={t.accentText} style={{ fontWeight: '700', flexShrink: 1 }}>{kindsLabel(p)}{here ? `, ${fmtKm(haversine(here, p.lonlat))} away` : ''}</T></Row>
            </View>
            {close}
          </Row>
          {panel.brief ? (
            <Row style={{ marginTop: 4 }}>
              <Button title="More about it" kind="secondary" style={{ flex: 1, paddingHorizontal: 10 }} onPress={() => setPanel({ kind: 'place', place: p })} />
              {isShut(p) ? null : <Button title="Take me there" kind="cta" icon={fontScale > 1.3 ? undefined : 'navigate'} style={{ flex: 1.2, paddingHorizontal: 10 }} onPress={() => directionsTo(p)} />}
            </Row>
          ) : <PlaceAbout p={p} style={{ maxHeight: Math.max(130, winHeight - insets.top - clear - (fontScale > 1.3 ? 310 : 270)), flexGrow: 0 }} />}
        </View>
      );
    }
    case 'surprise': {
      const s = panel.s;
      return (
        <View style={box}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <BigTitle width={winWidth - 100} max={36} lines={2}>{s.name}</BigTitle>
              <T variant="small">
                {fmtKm(s.unexploredLength)} unexplored · {fmtKm(s.distance)} away{s.unsealed ? ' · includes unsealed' : ''}
              </T>
            </View>
            {close}
          </Row>
          <Row>
            <Button title="Go there" icon="navigate" style={{ flex: 1 }} onPress={() => { openDirections(s.target, { names: [s.name || 'The start of the road'] }); }} />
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
              <BigTitle width={winWidth - 100} max={36} lines={2}>{destination.name}</BigTitle>
              {destination.detail ? <T variant="small" numberOfLines={2}>{destination.detail}</T> : null}
              <T variant="small" style={{ marginTop: 4 }}>
                {wander
                  ? <><T variant="small" color={t.dark ? WANDER.night : WANDER.day}>Pink</T> roads are new to you</>
                  : night ? 'Gold roads are where you’ve been · the rest are waiting'
                  : <><T variant="small" color={t.dark ? '#4ADE80' : '#15803D'}>Green</T> roads are unexplored · coloured roads are explored</>}
              </T>
            </View>
            {close}
          </Row>
          {destination.eat ? <EatCard at={{ name: destination.name, lonlat: destination.lonlat, id: destination.eat.id, eat: destination.eat.eats }} /> : null}
          <Row>
            <Button title={NAVIGATION ? 'Take me there' : 'Navigate'} kind="cta" icon="navigate" style={{ flex: 1 }} onPress={() => { openDirections(destination.lonlat, { names: [destination.name] }); }} />
            <Button title="Explore route" icon="git-branch" kind="secondary" style={{ flex: 1 }} loading={routeLoading} onPress={onExploreRoute} />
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
              <T variant="title">{fmtKm(explore.distance)} · {fmtDuration(explore.duration * 1000)}</T>
              <T variant="small">
                {fmtKm(explore.unexploredDistance)} of new roads
                {extra > 60 ? ` · ${fmtDuration(extra * 1000)} longer than the fastest way` : ' · about as quick as the fastest way'}
              </T>
              <T variant="small">Fastest (dashed): {fmtKm(fastest.distance)} · {fmtDuration(fastest.duration * 1000)}</T>
            </View>
            {close}
          </Row>
          <Button title="Drive this route" icon="navigate" onPress={() => { openDirections(destination!.lonlat, { waypoints, names: [...waypoints.map((_, i) => `Along the road ${i + 1}`), destination!.name] }); }} />
          <Button title="Take the fastest route" kind="ghost" size="sm" onPress={() => { openDirections(destination!.lonlat, { names: [destination!.name] }); }} />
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
              {e.own ? <T variant="small">{fmtDate(e.own.firstAt)}{e.own.times > 1 ? ` · ×${e.own.times}` : ''}</T> : null}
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
        {wander ? <Row gap={6}>{swatch(WANDER.night, 4)}<T variant="small" style={{ fontSize: 12 }}>Never driven</T></Row> : null}
      </View>
    );
  }
  return (
    <Row gap={14} style={{ flexWrap: 'wrap' }}>
      <Row gap={6}>{swatch(mine)}<T variant="small" style={{ fontSize: 12 }}>Your roads</T></Row>
      {wander ? <Row gap={6}>{swatch(WANDER.night, 4)}<T variant="small" style={{ fontSize: 12 }}>Never driven</T></Row> : null}
      <Row gap={6}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#7A5AA6' }} /><T variant="small" style={{ fontSize: 12 }}>Places</T></Row>
    </Row>
  );
}

/** A panel that runs across the screen and sits right on the tab bar. */
const panelBox = (t: ReturnType<typeof useTheme>) => ({ backgroundColor: t.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 16, gap: 12 });

/** Parked, not recording: a question worth answering, Start, and everything else one press away under More. */
/** "…", with a small mark while trips can't record by themselves. What to put right is the marked row inside. */
function MoreButton({ attention, onPress }: { attention: boolean; onPress: () => void }) {
  const t = usePanelTheme();
  return (
    <View>
      <SquareButton icon="ellipsis-horizontal" label={attention ? 'More ways to explore. Auto-recording needs attention' : 'More ways to explore'} kind="paper" tall onPress={onPress} />
      {attention ? <View testID="more-attention" pointerEvents="none" style={{ position: 'absolute', top: -7, right: -5, width: 25, height: 25, borderRadius: 13, backgroundColor: '#FFFDF8', alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Ionicons name="alert-circle" size={25} color={t.dark ? '#B3261E' : t.danger} /></View> : null}
    </View>
  );
}
function MapPanel({ said, bare, wander, attention, zoomedOut, km, small, nearby, showDistance, onPlace, onStart, onMore, onToggleSmall }: {
  /** a poster map: only the buttons, straight on the map */
  bare: boolean;
  /** how much of Start's words is there, while Home comes and goes over it */ said: Animated.AnimatedInterpolation<number>;
  /** trips can't record by themselves until something is put right */ attention: boolean;
  wander: boolean; zoomedOut: boolean; km: number | null; small: boolean; nearby: (Place & { distance: number })[]; showDistance: boolean;
  onPlace: (p: Place) => void; onStart: () => void; onMore: () => void; onToggleSmall: () => void;
}) {
  const t = usePanelTheme();
  const { width } = useWindowDimensions();
  const words = wander ? (zoomedOut ? 'Zoom in and they show up.' : 'You’ve never driven the pink ones. Pick any that look inviting.')
    : km == null ? 'Finding your roads…' : km > 0 ? `${newRoadWords(km)} of roads are yours. Go light up more.` : 'Every road you take lights up here.';
  const actions = (
    <Row gap={10}>
      <Button testID="map-start" title="Start adventure" icon="play" kind="paper" size="lg" words={said} onPress={onStart} style={{ flex: 1, paddingHorizontal: 12 }} />
      <MoreButton attention={attention} onPress={onMore} />
    </Row>
  );
  if (bare) {
    return (
      <View style={{ paddingHorizontal: 16, paddingBottom: 14, gap: 10 }}>
        <Row gap={10}>
          <Button testID="map-start" title="Start adventure" icon="play" kind="cta" size="lg" words={said} onPress={onStart} style={{ flex: 1, paddingHorizontal: 12 }} />
          <MoreButton attention={attention} onPress={onMore} />
        </Row>
      </View>
    );
  }
  return (
    <OnHeader>
      <View style={{ backgroundColor: t.header, paddingHorizontal: 20, paddingTop: small ? 14 : 20, paddingBottom: 14, gap: 14 }}>
        {small ? null : (
          <Row style={{ alignItems: 'flex-start' }} gap={6}>
            <View style={{ flex: 1 }}>
              <BigTitle width={width - 92} max={42} lines={2}>{wander ? 'Follow the pink\u00a0roads' : 'Where haven’t you been?'}</BigTitle>
              <T color={t.headerText} style={{ fontWeight: '700' }}>{words}</T>
            </View>
            <Pressable onPress={onToggleSmall} accessibilityRole="button" accessibilityLabel="Make the card smaller" style={{ width: 48, height: 48, marginRight: -12, marginTop: -4, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="chevron-down" size={26} color={t.headerText} />
            </Pressable>
          </Row>
        )}
        {!small && wander && nearby.length ? <View>{nearby.slice(0, 2).map((p) => <BigRow key={p.id} title={placeLabel(p)} sub={`${PLACE_KINDS[p.kind].label}${showDistance ? `, ${fmtKm(p.distance)} away` : ''}`} onPress={() => onPlace(p)} />)}</View> : null}
        {small ? (
          <Row gap={0}>
            <View style={{ flex: 1 }}>{actions}</View>
            <Pressable onPress={onToggleSmall} accessibilityRole="button" accessibilityLabel="Show the adventure card" style={{ width: 48, height: 60, marginRight: -14, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="chevron-up" size={26} color={t.headerText} />
            </Pressable>
          </Row>
        ) : actions}
      </View>
    </OnHeader>
  );
}

/** Everything else there is to do from the map. */
function MoreSheet({ visible, onClose, featured, showDistance, km, week, wander, autoLabel, autoOn, autoReady, surpriseLoading, onWatch, onPlace, onWander, onSurprise }: {
  /** play their last day out, when there is one */ onWatch?: () => void;
  visible: boolean; onClose: () => void; featured: (Place & { distance: number }) | null; showDistance: boolean; km: number | null; week: LifeSummary | null; wander: boolean;
  autoLabel: string; autoOn: boolean; autoReady: boolean | null; surpriseLoading: boolean; onPlace: (p: Place) => void; onWander: () => void; onSurprise: () => void;
}) {
  const t = usePanelTheme();
  const { width } = useWindowDimensions();
  const wanderer = useWanderer(); // the planner is part of Wanderer; without it, Discover has the free ways to find somewhere
  const go = (f: () => void) => () => { onClose(); f(); };
  const facts = week?.trips ? lifeFacts(week).slice(0, 2).join(', ') : km == null ? 'Loading…' : km > 0 ? `${newRoadWords(km)} explored so far` : 'Nothing yet this week';
  const attention = autoOn && autoReady === false;
  return (
    <Sheet visible={visible} onClose={onClose} title="More ways to explore">
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 10 }}>
        {featured ? (
          <View style={{ marginTop: 6, marginBottom: 6 }}>
            <PlacePhoto place={featured} width={width - 40} height={170} onlyPhoto radius={radius.photo} />
            <BigRow title={placeLabel(featured)} sub={`${PLACE_KINDS[featured.kind].label}${showDistance ? `, ${fmtKm(featured.distance)} away` : ''}`} onPress={go(() => onPlace(featured))} />
          </View>
        ) : null}
        <BigRow icon="diamond" title="Find an adventure" sub={wanderer ? 'A day out, made for you' : 'Good places near you'} onPress={go(() => (wanderer ? router.push('/plan') : router.dismissTo('/(tabs)/discoveries')))} />
        <BigRow icon="compass" title={wander ? 'Stop wandering' : 'Just wander'} sub={wander ? 'Back to the everyday map' : 'Roads you’ve never driven stand out in pink'} onPress={go(onWander)} />
        <BigRow icon="dice" title={surpriseLoading ? 'Finding…' : 'Surprise me'} sub="One new road, picked for you" onPress={go(onSurprise)} />
        <BigRow icon="bulb" title="Today’s unlit road" sub="One near you, to light up" onPress={go(() => router.push('/unlit'))} />
        {onWatch ? <BigRow icon="film" title="Watch a day out" sub="Your last one, played on the map" onPress={go(onWatch)} /> : null}
        <BigRow icon="map" title="Plan a day out" sub="A few stops, there and back" onPress={go(() => router.push('/plan'))} />
        <BigRow icon="stats-chart" title="Your week in numbers" sub={facts} label="My life mapped: your week in numbers" onPress={go(() => router.push({ pathname: '/life', params: { period: 'week' } }))} />
        <BigRow icon={attention ? 'alert-circle' : 'radio-button-on'} title="Record by itself" sub={autoOn ? (attention ? 'Auto-recording needs attention' : 'Auto-recording ready') : autoLabel.startsWith('Paused') ? autoLabel : 'Auto-recording is off. Set it up'} onPress={go(() => router.push('/auto-recording'))} />
      </ScrollView>
    </Sheet>
  );
}

/**
 * The recording card. Finish is confirmed inside the card (no system pop-up that might not open),
 * answers the tap at once, and says plainly if saving is slow or failed.
 */
type BarProps = {
  locked: boolean;
  onPause: () => void; onResume: () => void; onFinish: () => Promise<void>; onDiscard: () => Promise<void>; onKeepGoing: (keep: boolean) => void; onKeep: () => void; onNotDriving: () => void;
};
function RecordingBar(p: BarProps) {
  const recording = useApp((s) => s.recording), { distance, lastFixAt } = useApp((s) => s.live);
  return recording ? <RecordingCard {...p} recording={recording} distance={distance} lastFixAt={lastFixAt} /> : null;
}
function RecordingCard({ recording, distance, locked, lastFixAt, onPause, onResume, onFinish, onDiscard, onKeepGoing, onKeep, onNotDriving }: {
  recording: NonNullable<ReturnType<typeof store.get>['recording']>; distance: number; lastFixAt: number | null;
} & BarProps) {
  const t = usePanelTheme(), autoWalks = useApp((s) => !!s.autoTrack.walks), { fontScale } = useWindowDimensions();
  // the clock ticks here only, so the map and lists around it aren't redrawn every second
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    // (the emulator's screen reader only answers once the screen has been still for a second)
    const id = setInterval(() => setNow(Date.now()), process.env.EXPO_PUBLIC_SAMPLE_DATA === '1' ? 4000 : 1000);
    return () => clearInterval(id);
  }, []);
  const [ask, setAsk] = useState<'no' | 'finish' | 'discard' | 'saving' | 'failed'>('no');
  const [slow, setSlow] = useState(false);
  // walkthrough builds: Finish has answered once the question is drawn, and Save once this card has gone
  useEffect(() => { if (TRACING && ask === 'finish') requestAnimationFrame(() => answers.shown('rec-finish')); }, [ask]);
  useEffect(() => () => { if (TRACING) requestAnimationFrame(() => { answers.shown('rec-save-drive'); answers.shown('rec-save-walk'); }); }, []);
  useEffect(() => {
    if (ask !== 'saving') { setSlow(false); return; }
    const id = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(id);
  }, [ask]);
  const save = () => { feel.thud(); setAsk('saving'); onFinish().then(() => setAsk('no'), () => setAsk('failed')); };
  const drop = () => { setAsk('saving'); onDiscard().then(() => setAsk('no'), () => setAsk('failed')); };
  const paused = recording.state === 'paused';
  const gpsOk = lastFixAt && now - lastFixAt < 60_000;
  const walk = recording.activity === 'walk';
  const still = !paused && !recording.auto && recording.stop ? readStopWatch(recording.stop, now, walk) : null;
  // the car has been standing and somebody is on foot: one recording, and which it is isn't known yet
  const unsure = !paused && !walk && !!recording.auto?.parkedAt;
  const elapsed = (paused && recording.pausedAt ? recording.pausedAt : now) - recording.startedAt - (recording.breaks ?? []).reduce((n, b) => n + b.to - b.from, 0);
  if (recording.auto?.phase === 'checking') {
    // woken automatically: not yet known to be a drive
    return (
      <View style={panelBox(t)}>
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
    <View style={panelBox(t)}>
      {/* the distance is never broken in two: with large text or a long way it goes on a line of its own */}
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Row gap={10} style={{ flexGrow: 1, flexShrink: 1, flexBasis: Math.round(180 * Math.min(fontScale, 1.5)) }}>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: paused ? t.muted : t.record }} />
          <View style={{ flex: 1 }}>
            <T variant="h2">{unsure ? 'Parked? Still checking' : `${paused ? 'Paused' : 'Recording'} · ${fmtClock(Math.max(0, elapsed))}`}</T>
            <T variant="small">
              {[recording.auto ? 'Started by itself' : '', recording.activity === 'walk' ? 'Walking' : recording.role === 'driver' ? 'Driving' : 'Passenger', paused ? 'not recording' : gpsOk ? '' : lastFixAt ? 'can’t find you just now, still trying' : 'finding where you are…'].filter(Boolean).join(', ')}
            </T>
          </View>
        </Row>
        {unsure ? null : <T variant="stat" cap={1.4} numberOfLines={1} style={{ flexShrink: 0 }}>{fmtKm(distance)}</T>}
      </Row>
      {unsure ? <T variant="small">If you’ve walked off, your drive ends where you parked{autoWalks ? ' and your walk is saved from there' : ''}. If you drive on, it carries on.</T> : null}
      {locked ? <T variant="small" center>Eyes on the road. The rest is here once you’ve parked.</T> : (
        // passengers and parked: boards and the planner open over the map; recording carries on
        <Row gap={8}>
          <Button title="My Pins" icon="pin-outline" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => router.dismissTo('/boards')} />
          <Button title="Plan" icon="map-outline" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => router.push('/plan')} />
          {SHOW.live ? <Button title="Share" icon="navigate-circle-outline" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => router.push(liveState().sessions.length ? '/live' : { pathname: '/live/new', params: { kind: 'share' } })} /> : null}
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
          {/* above the others: it comes and goes as the car stops, and Save must not move under a finger */}
          {!locked ? <Button title={walk ? 'Discard this walk' : 'Discard this drive'} kind="ghost" size="sm" onPress={() => setAsk('discard')} /> : null}
          <T variant="h2" center>{walk ? 'Finish this walk?' : 'Finish this drive?'}</T>
          {unsure ? <T variant="small" center>It ends where you parked.{autoWalks ? ' The walk since then is saved as its own trip.' : ''}</T> : null}
          <Row>
            <Button testID="rec-not-yet" title="Not yet" size="xl" kind="secondary" style={{ flex: 1 }} onPress={() => setAsk('no')} />
            <Button testID={walk ? 'rec-save-walk' : 'rec-save-drive'} title={walk ? 'Save walk' : 'Save drive'} icon="checkmark" size="xl" style={{ flex: 1 }} kind="cta" onPress={save} />
          </Row>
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
            <Button testID="rec-try-again" title="Try again" size="lg" style={{ flex: 1 }} kind="cta" onPress={save} />
          </Row>
        </View>
      ) : (
        <Row>
          {paused ? (
            <Button title="Resume" icon="play" size="xl" style={{ flex: 1 }} onPress={onResume} />
          ) : (
            <Button title="Pause" icon="pause" size="xl" kind="secondary" style={{ flex: 1 }} onPress={onPause} />
          )}
          <Button testID="rec-finish" title="Finish" icon="flag" size="xl" style={{ flex: 1 }} kind="cta" onPress={() => setAsk('finish')} />
        </Row>
      )}
    </View>
  );
}

/** false when automatic recording is on but something would stop the next drive being recorded. */
function useAutoReady(): boolean | null {
  const auto = useApp((s) => s.autoTrack), watching = auto.enabled || !!auto.walks;
  const [ready, setReady] = React.useState<boolean | null>(null);
  useFocusEffect(React.useCallback(() => {
    if (!watching) { setReady(null); return; }
    let live = true, again: ReturnType<typeof setTimeout> | undefined;
    // the watch itself can still be on its way up just after opening: only that is asked once more before anything is said
    const look = (last = false) => { autoReadiness().then((items) => {
      if (!live) return;
      const bad = items.filter((i) => i.ok === false && i.key !== 'pause');
      if (!last && bad.length && bad.every((i) => i.key === 'watching')) { clearTimeout(again); again = setTimeout(() => look(true), 4000); return; }
      setReady(!bad.length);
    }).catch(() => { if (live) setReady(null); }); };
    look();
    // put right in the phone's own settings: looked at again as soon as they are back
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') look(); });
    return () => { live = false; clearTimeout(again); sub.remove(); };
  }, [watching, auto.pausedUntil]));
  return ready;
}
