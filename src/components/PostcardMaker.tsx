import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Image, Keyboard, Pressable, ScrollView, Share, TextInput, View, useWindowDimensions } from 'react-native';
import { BackButton } from './BackButton';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg from 'react-native-svg';
import { SHOW } from '../config/release';
import * as C from '../core/communityPosts';
import { haversine } from '../core/geo';
import { CARD_W, markDay } from '../core/postcard';
import { KEPT, WORDS_MOST, captionFor, hasPosition, isSecret, saysWhere, secretPlace, tidyWords } from '../core/postWords';
import { wayThere } from '../core/router';
import { deviceLocale } from '../core/units';
import { act, submit, useCommunity } from '../services/communityTest';
import { PlaceAddress } from '../services/geocode';
import { regionForTaggedPlace } from '../services/postRegion';
import { Drawn, clearOld, makePicture, sendPicture } from '../services/postcard';
import { TripCard, cardRoad, pickForCard, tripCard, tripsWithCards } from '../services/tripCard';
import { PhotoSaysWhere, copyToShare } from '../services/photoSafety';
import { mapState } from '../state/mapState';
import { toast, useApp } from '../state/store';
import { BIG_FONT, HAND_FONT, cardShadow, useTheme } from '../theme';
import { FeatureChoice, FeatureConsent } from './FeatureConsent';
import { KeyboardScroll, KeyboardScrollHandle, revealOnFocus } from './KeyboardScroll';
import { POST } from './look/RoadPost';
import { Sky, useLook } from './Sky';
import { StampLook, stampLook } from './PostcardArt';
import { PublicPlaceFinder } from './PublicPlaceFinder';
import { CardMap, CardPhoto, CardWords, MapFacts, Shape, TripCardArt, tripCardHeight } from './TripCardArt';
import { useReduceMotion } from './TripMap';
import { Segmented } from './brand';
import { NO_CHOICE, SocialChoice, SocialConsent, finished } from './SocialConsent';
import { BigTitle, Button, SquareButton, T, ToggleRow } from './ui';

/** The card is laid out this wide and shown smaller, so an iPhone's picture of it is sharp (services/postcard.ts). */
const LAID = 500;
type Step = 'start' | 'card' | 'post' | 'done';
const sized = (uri: string) => new Promise<CardPhoto>((ok) => Image.getSize(uri, (w, h) => ok({ uri, ratio: h ? w / h : 1.5 }), () => ok({ uri, ratio: 1.5 })));

/** The words on it, in the voice of whoever sends it. */
function wordsFor(card: TripCard | null, place: C.PostPlace | null, line: string, at: number | null, road = true): CardWords {
  const name = place?.name ?? card?.name ?? null, figure = (road && card?.figure) || null;
  return { kept: isSecret(place), figure, name: name ?? (figure ? null : card?.walk ? 'A good walk' : 'A day out'), tail: figure ? card!.tail : null, line: line.trim(), day: at ? markDay(at, deviceLocale()) : null };
}
/** An evening trip is on the night map, whatever colours the app is in. */
const lookAt = (look: StampLook, at: number | null): StampLook => { const h = at == null ? 12 : new Date(at).getHours(); return h >= 19 || h < 5 ? 'dark' : look; };
const mapFor = (card: TripCard | null, place: C.PostPlace | null): CardMap | null => {
  const stop = place ?? card?.stops[0] ?? null;
  if (card?.way.length) return { by: card.walk ? 'walk' : 'car', way: card.way, fresh: card.fresh, pin: stop && card.way.some((l) => l.some((p) => haversine(p, stop.lonlat) < 5000)) ? stop : null };
  return place ? { way: [], fresh: [], pin: place } : null;
};

/**
 * Making a postcard: from a finished trip (`journey`), or from a photo. It is theirs alone until they send it, or
 * choose to post it. `feed`: they came to post, so that button is the big one.
 */
export function PostcardMaker({ journey, feed, find, lead: first }: { journey?: string; feed?: boolean; /** the name of a place to begin with */ find?: string; lead?: 'photo' | 'map' }) {
  const t = useTheme(), insets = useSafeAreaInsets(), { width, height, fontScale } = useWindowDimensions(), sky = useLook(), still = useReduceMotion(), look = stampLook(useApp((s) => s.palette));
  const { s: community, actor } = useCommunity(), who = actor === 'moderator' ? 'explorer-a' : actor;
  const [step, setStep] = useState<Step>(journey ? 'card' : 'start'), [card, setCard] = useState<TripCard | null>(null), [ready, setReady] = useState(!journey);
  const [photos, setPhotos] = useState<CardPhoto[]>([]), [place, setPlace] = useState<C.PostPlace | null>(null), [address, setAddress] = useState<PlaceAddress | undefined>();
  const [line, setLine] = useState(''), [shape, setShape] = useState<Shape>('post'), [lead, setLead] = useState<'photo' | 'map' | null>(first ?? null), [busy, setBusy] = useState(false), [finding, setFinding] = useState(!!find);
  const [promise, setPromise] = useState(false), [road, setRoad] = useState(true), [feature, setFeature] = useState<FeatureChoice>({ feature: false, rights: false }), [social, setSocial] = useState<SocialChoice>(NO_CHOICE);
  /** what they say with the post: it begins as the line on the card, and is theirs to change or leave empty */
  const [said, setSaid] = useState<string | null>(null), own = tidyWords(said ?? line), [secret, setSecret] = useState(false), [spot, setSpot] = useState<{ place: C.PostPlace; address?: PlaceAddress } | null>(null);
  /** how tall the finished page's words are, so the sky is always behind all of them */
  const [told, setTold] = useState(0);
  const [mapReady, setMapReady] = useState(false), [taken, setTaken] = useState<number | null>(null), svg = useRef<Svg>(null), loaded = useRef(new Set<string>()), facts = useRef<MapFacts | null>(null), scroll = useRef<KeyboardScrollHandle>(null), drop = useRef(new Animated.Value(0)).current;

  /** every yes was for the picture that was there: another photo, or the next postcard, is asked for by itself */
  const askAgain = () => { setPromise(false); setFeature({ feature: false, rights: false }); setSocial(NO_CHOICE); };
  useEffect(() => { clearOld(); }, []);
  const openTrip = async (id: string, with_?: CardPhoto[]) => {
    const c = await tripCard(id).catch(() => null);
    setCard(c);
    if (c && !with_) setPhotos(await Promise.all(c.photos.slice(0, 4).map(sized)));
    if (c?.stops[0]) setPlace(asPost(c.stops[0]));
    setReady(true);
    return c;
  };
  useEffect(() => { if (journey) openTrip(journey); }, [journey]);
  // it lands on the table
  useEffect(() => {
    if (step !== 'card' && step !== 'done') return;
    if (still) { drop.setValue(1); return; }
    drop.setValue(0); Animated.spring(drop, { toValue: 1, friction: 6, tension: 55, useNativeDriver: true }).start();
  }, [step, ready]);

  const at = card?.at ?? taken, written = step === 'card' ? line : own.length <= 70 && !own.includes('\n') ? own : '',
    // a secret spot is only ever a town: no way there, no figures and no map, on the page and on the picture
    words = wordsFor(secret ? null : card, place, written, at, step === 'card' || road), whole = secret ? null : mapFor(card, place), night = lookAt(look, card?.at ?? null);
  const map = step !== 'card' && !road && whole ? (place ? { way: [], fresh: [], pin: place } : null) : whole;
  const side = map ? lead ?? (photos.length ? 'photo' : 'map') : 'photo', nothing = !photos.length && !map;
  const mapKey = JSON.stringify([side, !!photos.length, map?.pin?.lonlat, map?.way.length]);
  useEffect(() => { setMapReady(false); }, [mapKey, step, shape]);
  useEffect(() => { loaded.current.clear(); }, [side, step, shape]); // a new drawing: its photos have to come in again

  const choose = async () => {
    try {
      const got = await pickForCard();
      if (!got) return;
      loaded.current.clear();
      if (step === 'start') { if (got.trip) await openTrip(got.trip, got.photos); else setReady(true); setStep('card'); }
      setPhotos(got.photos); setTaken(got.at); askAgain();
      if (!lead) setLead(null);
    } catch (e) { toast(e instanceof PhotoSaysWhere ? e.message : 'That photo couldn’t be used. Try another.', 'alert-circle'); }
  };
  const H = tripCardHeight(shape), state = useRef({ mapReady, photos, map }); state.current = { mapReady, photos, map };
  const send = async () => {
    if (busy) return;
    Keyboard.dismiss(); setBusy(true); scroll.current?.top(); // it has to be on the screen to be drawn
    try {
      const set = () => (!state.current.map || state.current.mapReady) && state.current.photos.slice(0, side === 'map' ? 1 : 4).every((p) => loaded.current.has(p.uri));
      const figure = () => loaded.current.has('figure');
      for (let i = 0; i < 120 && !set(); i++) await new Promise((r) => setTimeout(r, 100));
      if (!set()) throw new Error('not ready');
      for (let i = 0; i < 25 && state.current.map && !figure(); i++) await new Promise((r) => setTimeout(r, 100)); // their little car or walker; never a reason not to send
      await new Promise((r) => setTimeout(r, 120));
      const file = await makePicture(svg.current as unknown as Drawn, { height: H, laid: { width: LAID, height: (LAID * H) / CARD_W }, photo: photos.length > 0 });
      // the emulator's walkthrough finds home and both ends on the finished picture with this (tools/widget-host/postcard-check.sh)
      if (process.env.EXPO_PUBLIC_SAMPLE_DATA === '1' && SHOW.testTools) console.log(`[postcard] ${JSON.stringify({ height: H, lead: side, shape, ...facts.current, on: map?.way.flat().filter((_, i, a) => i % Math.ceil(a.length / 30) === 0) ?? [] })}`);
      await sendPicture(file);
    } catch { toast('The postcard couldn’t be made. Please try again.', 'alert-circle'); } finally { setBusy(false); }
  };
  const sendWay = () => place && Share.share({ message: wayThere(place.name, place.lonlat) }).catch(() => {});
  const post = async () => {
    if (!place || !photos[0] || busy) return;
    setBusy(true);
    try {
      const l = road && !secret && card ? cardRoad(card) : null, towns = card?.towns ?? [], from = towns[0] ?? place.name, to = towns[towns.length - 1] ?? place.name;
      const name = community.profiles[who]?.name ?? C.TEST_ACCOUNTS[who].defaultName;
      if (!community.profiles[who]) await act((st) => C.setProfile(st, who, name));
      let m = 0; if (l) for (let i = 1; i < l.length; i++) m += haversine(l[i - 1], l[i]);
      const region = regionForTaggedPlace(place, address);
      const more = []; for (const p of photos.slice(1, 4)) more.push({ uri: (await copyToShare(p.uri)).uri, ratio: p.ratio });
      const made = await submit({
        place, caption: captionFor(own, { place, card: words }), photo: (await copyToShare(photos[0].uri)).uri, photoRatio: photos[0].ratio, photoCredit: `Photo: ${name}`,
        card: { figure: words.figure, tail: words.tail, line: written, ...(card && !secret ? { by: card.walk ? 'walk' as const : 'car' as const } : {}), way: (road && !secret && card?.kept.way) || [], fresh: (road && !secret && card?.kept.fresh) || [], at: place.lonlat, ...(more.length ? { photos: more } : {}) },
        ...(l ? { route: { line: l, from: `near ${from}`, to: `near ${to}`, km: Math.round(m / 1000) } } : {}), ...(l && card ? { trip: card.id } : {}), consentPublic: promise, consentRoute: promise && road, ...(region ? { region } : {}),
      });
      if (feature.feature) await (require('../services/spotlight') as typeof import('../services/spotlight')).setFeatureConsent(made.id, feature.feature, feature.rights).catch(() => {});
      const yes = finished(social); // its own choice: whatever becomes of it, the postcard is posted
      if (yes) await (require('../services/socialShare') as typeof import('../services/socialShare')).sayYes(made.id, yes).catch(() => {});
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setStep('done');
    } catch (e: any) { Alert.alert('Not posted', e.message); } finally { setBusy(false); }
  };
  const back = () => (step === 'post' ? setStep('card') : step === 'card' && !journey ? (setStep('start'), setCard(null), setPhotos([]), setPlace(null), setLine(''), setSaid(null), setSecret(false), setSpot(null), askAgain()) : router.canGoBack() ? router.back() : router.dismissTo('/'));

  const art = (w: number, live = true) => (
    <View style={{ width: w, height: (w * H) / CARD_W, borderRadius: 6, backgroundColor: '#FFFDF8', ...cardShadow(t), shadowOpacity: 0.3, elevation: 10 }}>
      <View style={{ width: LAID, height: (LAID * H) / CARD_W, transformOrigin: 'top left', transform: [{ scale: w / LAID }] }}>
        <TripCardArt shape={shape} look={night} lead={side} words={words} map={map} photos={photos} width={LAID} drawing={live ? svg : undefined} onMap={(m) => { facts.current = m; setMapReady(true); }} onFigure={() => { loaded.current.add('figure'); }} onPhoto={(u) => { loaded.current.add(u); }} onPhotoFailed={(u) => setPhotos((x) => x.filter((p) => p.uri !== u))} />
      </View>
    </View>
  );
  const says = ['Your postcard', words.name, secret ? KEPT : null, words.figure && `${words.figure} ${words.tail}`, written, map?.way.length ? 'A map of the way you went, without where you started and finished' : null].filter(Boolean).join('. ');
  const landing = { transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-60, 0] }) }, { rotate: drop.interpolate({ inputRange: [0, 1], outputRange: ['-9deg', '-1.2deg'] }) }] };
  const top = (right?: ReactNode) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 6 }}>
      <BackButton onPress={back} />{right}
    </View>
  );
  const foot = (x: ReactNode) => <View style={{ paddingHorizontal: 18, paddingTop: 10, paddingBottom: Math.max(14, insets.bottom + 6), gap: 8, backgroundColor: t.bg }}>{x}</View>;

  if (step === 'start') return <Start onTrip={(id) => { setReady(false); setStep('card'); openTrip(id); }} onPhoto={choose} top={top()} />;
  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }}>{top()}</View>;

  if (step === 'done') {
    const w = Math.max(200, Math.min(width - 72, ((height - insets.top - 400) * CARD_W) / H, 480)), rise = { transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) }, landing.transform[1]] };
    // the card comes after the words on the page, never beside or behind them: when both don't fit, the page scrolls
    return (
      <View style={{ flex: 1, backgroundColor: sky.land }}>
        <ScrollView testID="posted" style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
          <Sky look={sky} height={Math.max(300, insets.top + 290, told + 90)}>{null}</Sky>
          <View onLayout={(e) => setTold(Math.round(e.nativeEvent.layout.height))}>
            {top()}
            <View style={{ paddingHorizontal: 22 }}><BigTitle color={sky.skyText} max={64} lines={1}>There it is!</BigTitle><T color={sky.skyText} style={{ fontWeight: '700' }}>Only you can see it for now.</T></View>
          </View>
          <View style={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 30, paddingBottom: 26 }}><Animated.View accessible accessibilityRole="image" accessibilityLabel={says} style={rise}>{art(w)}</Animated.View></View>
        </ScrollView>
        {foot(<>
          <Button title="Send it to someone too" icon="paper-plane" kind="cta" size="lg" loading={busy} onPress={send} />
          <View style={{ flexDirection: 'row', gap: 10 }}>{place && !secret ? <Button title="Send the way there" icon="navigate" kind="secondary" style={{ flex: 1 }} onPress={sendWay} /> : null}<Button title="Done" kind="secondary" style={{ flex: 1 }} onPress={() => router.dismissTo(journey && !feed ? '/' : '/feed')} /></View>
        </>)}
      </View>
    );
  }

  if (step === 'post') {
    const some = secret ? [] : card?.stops ?? [], ok = !!place && promise;
    const tells = secret ? saysWhere(own, [spot?.place.name, card?.name, ...(card?.stops ?? []).map((x) => x.name)], place?.name ?? '') : null;
    const keep = (on: boolean) => { if (on === secret) return; setSecret(on); if (on) { setSpot(place && { place, address }); setPlace(null); setAddress(undefined); setFinding(true); } else { setPlace(spot?.place ?? null); setAddress(spot?.address); setSpot(null); setFinding(!spot); } };
    // why it can't be pressed yet, said right above it
    const missing = !place || finding ? (secret ? 'First, choose the closest town.' : 'First, choose the place it shows.') : C.CONTACT.test(own) ? 'Take emails, phone numbers and links out of your words.' : secret && hasPosition(own) ? 'Take the map numbers out of your words, so the spot stays secret.' : !promise ? 'Turn on “It’s mine, and it’s fine to show” to post it.' : '';
    const choice = <SpotChoice secret={secret} onChange={keep} />;
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {top()}
        <KeyboardScroll key="post" ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 20 }}>
          <View style={{ gap: 6 }}><BigTitle max={44} lines={2}>Your post</BigTitle>{SHOW.community ? <T>Only you can see it for now. We’re still trying out the Feed, so it stays on this phone.</T> : null}</View>
          <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center' }}>
            <View style={{ transform: [{ rotate: '-2.5deg' }] }}>{art(!place || finding ? 84 : 122)}</View>
            <View style={{ flex: 1, gap: 8 }}>
              {place && !finding ? (
                <><View><T variant="display" cap={1.4} style={POST.name}>{place.name}</T>{secret ? <T variant="small">{KEPT}</T> : null}</View><Quiet icon="swap-horizontal" label="Not here?" onPress={() => { setFinding(true); }} /></>
              ) : <T style={{ fontFamily: BIG_FONT, fontSize: 25, lineHeight: 30 }}>{secret ? 'What’s the closest town?' : 'Where is it?'}</T>}
              {card?.way.length && !secret && !finding ? <Quiet icon={road ? 'eye-off-outline' : 'eye-outline'} label={road ? 'Leave my road off' : 'Put my road back'} onPress={() => setRoad((x) => !x)} /> : null}
            </View>
          </View>
          {!place || finding ? (
            <View style={{ gap: 10 }}>
              {choice}
              {some.length > 1 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{some.map((x) => <Pressable key={x.id} onPress={() => { setPlace(asPost(x)); setAddress(undefined); setFinding(false); }} accessibilityRole="button" style={{ minHeight: 50, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 15, backgroundColor: t.cardAlt }}><T style={{ fontWeight: '700' }}>{x.name}</T></Pressable>)}</View> : null}
              <PublicPlaceFinder key={secret ? 'town' : 'place'} towns={secret} here={card?.stops[0]?.lonlat ?? card?.way[0]?.[0] ?? mapState.userPos ?? null} first={secret ? '' : find} onPick={(p, a) => { setPlace(secret ? secretPlace(p) : p); setAddress(a); setFinding(false); Keyboard.dismiss(); }} />
            </View>
          ) : (
            <View style={{ gap: 4 }}>
              {choice}
              <View style={{ gap: 8, paddingTop: 16, paddingBottom: 12 }}>
                <T style={{ fontSize: 18, lineHeight: 24, fontWeight: '800' }}>Want to say something?</T>
                <TextInput testID="post-words" value={said ?? line} onChangeText={setSaid} multiline maxLength={WORDS_MOST} maxFontSizeMultiplier={1.8} placeholder="What’s in the photo, a tip, how it felt. Or leave it empty." placeholderTextColor={t.muted} accessibilityLabel="Your words, if you’d like to add some" {...revealOnFocus(scroll)}
                  style={{ minHeight: Math.round(118 * Math.min(1.8, Math.max(1, fontScale || 1))), borderRadius: 16, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, color: t.text, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12, fontSize: 17, lineHeight: 24, textAlignVertical: 'top' }} />
                {tells ? <T variant="small" style={{ fontWeight: '700' }}>{`Your words say “${tells}”. Take it out to keep the spot secret.`}</T> : null}
                {own.length > WORDS_MOST - 80 ? <T variant="small" color={t.muted}>{`${WORDS_MOST - own.length} letters left`}</T> : null}
              </View>
              <ToggleRow title="It’s mine, and it’s fine to show" value={promise} onChange={setPromise}
                subtitle={`I took it. Anyone you’d recognise is an adult who said yes. No children, homes or number plates, and nowhere unsafe or private.${card?.way.length && road && !secret ? ' My road is fine to show too: it leaves out where I started, where I finished and home.' : ''}`} />
              <FeatureConsent short value={feature} onChange={setFeature} />
              <SocialConsent value={social} onChange={setSocial} />
              <T variant="small" style={{ paddingTop: 6 }}>It shows your photo, your words, {community.profiles[who]?.name ?? C.TEST_ACCOUNTS[who].defaultName}, {secret ? 'the town' : 'the place'} and the month. Never where you are. You can take it back any time.</T>
            </View>
          )}
        </KeyboardScroll>
        {foot(<><View accessibilityLiveRegion="polite">{missing ? <T variant="small" style={{ fontWeight: '700' }}>{missing}</T> : null}</View><Button title={!place || finding ? (secret ? 'Pick the town' : 'Pick the place') : 'Post it'} icon="paper-plane" kind="cta" size="lg" disabled={!ok || !!missing} loading={busy} hint={missing || undefined} onPress={post} /></>)}
      </View>
    );
  }

  // small enough that the line to write on it is there too, without scrolling
  const w = Math.max(220, Math.min(width - 48, 520, ((height - insets.top - Math.max(14, insets.bottom + 6) - 62 - 14 - 40 - 58 - 62 - (feed || SHOW.community ? 136 : 84)) * CARD_W) / H)), canPost = SHOW.community && photos.length > 0;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {top(<View style={{ flexDirection: 'row', gap: 10 }}>
        {photos.length && whole ? <Tool icon="sync" label={side === 'photo' ? 'Map first' : 'Photo first'} onPress={() => setLead(side === 'photo' ? 'map' : 'photo')} /> : null}
        <Tool icon="image" label={photos.length ? 'Photo' : 'Add a photo'} onPress={choose} />
      </View>)}
      <KeyboardScroll key="card" ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 14, paddingBottom: 26, gap: 20 }}>
        {nothing ? <View style={{ gap: 14, paddingTop: 30 }}><BigTitle max={44}>This one needs a photo</BigTitle><T>It was close to where you start from, so its map stays yours. Add a photo and it’s a postcard.</T><Button title="Add a photo" icon="image" kind="cta" size="lg" onPress={choose} /></View> : (
          <>
            <Animated.View accessible accessibilityRole="image" accessibilityLabel={says} style={[{ alignSelf: 'center' }, landing]}>{art(w)}</Animated.View>
            <Segmented<Shape> options={[{ key: 'post', label: 'Post or message' }, { key: 'story', label: 'Story' }]} value={shape} onChange={setShape} />
            <TextInput maxFontSizeMultiplier={1.25} value={line} onChangeText={setLine} maxLength={70} placeholder="Write a line, if you like" placeholderTextColor={t.muted} accessibilityLabel="A line on the card, in handwriting" returnKeyType="done" {...revealOnFocus(scroll)}
              style={{ fontFamily: HAND_FONT, fontSize: 28, color: t.text, minHeight: 58, borderBottomWidth: 2, borderColor: t.border, paddingVertical: 8 }} />
            <T variant="small">Only you have it until you send it.{whole?.way.length ? ' Where you started and finished, and home, are left off the map.' : ''}</T>
          </>
        )}
      </KeyboardScroll>
      {nothing ? null : foot(feed && canPost ? <><Button title="Next" icon="arrow-forward" kind="cta" size="lg" onPress={() => { setShape('post'); setStep('post'); }} /><Button title="Just send it to someone" kind="ghost" loading={busy} onPress={send} /></>
        : <><Button title="Send the postcard" icon="paper-plane" kind="cta" size="lg" loading={busy} onPress={send} />{SHOW.community && canPost ? <Button title="Post it in the Feed" kind="ghost" onPress={() => { setShape('post'); setStep('post'); }} /> : null}</>)}
    </View>
  );
}
const asPost = (s: TripCard['stops'][number]): C.PostPlace => ({ id: s.id, name: s.name, kind: (C.POST_KINDS as string[]).includes(s.kind) ? (s.kind as C.PostKind) : 'scenic', lonlat: s.lonlat, verified: true });

/** Before there is a card: the trips that already have one waiting, and a photo. */
function Start({ onTrip, onPhoto, top }: { onTrip: (id: string) => void; onPhoto: () => void; top: ReactNode }) {
  const t = useTheme(), insets = useSafeAreaInsets(), sky = useLook(), look = stampLook(useApp((s) => s.palette)), [cards, setCards] = useState<{ c: TripCard; photos: CardPhoto[] }[] | null>(null);
  useEffect(() => {
    let on = true;
    (async () => {
      const out = [];
      for (const id of await tripsWithCards(5)) { const c = await tripCard(id); if (c && (c.way.length || c.photos.length)) out.push({ c, photos: await Promise.all(c.photos.slice(0, 1).map(sized)) }); }
      if (on) setCards(out);
    })().catch(() => { if (on) setCards([]); });
    return () => { on = false; };
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: sky.land }}>
      <Sky look={sky} height={insets.top + 330}>
        {top}
        <View style={{ paddingHorizontal: 22, gap: 4 }}><BigTitle color={sky.skyText} max={58} lines={2}>Where did you get to?</BigTitle><T color={sky.skyText} style={{ fontSize: 18, lineHeight: 24, fontWeight: '700' }}>Your photo becomes a postcard, with the road that got you there.</T></View>
      </Sky>
      <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: 12 }}>
        {cards?.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 26, paddingVertical: 24, gap: 22, alignItems: 'flex-end' }}>
            {cards.map(({ c, photos }, i) => {
              const words = wordsFor(c, null, '', c.at), map = mapFor(c, null), lead = photos.length ? 'photo' : 'map', h = tripCardHeight(), w = Math.min(230, (360 * CARD_W) / h);
              return (
                <Pressable key={c.id} onPress={() => onTrip(c.id)} accessibilityRole="button" accessibilityLabel={`Postcard: ${[words.name, words.figure && `${words.figure} ${words.tail}`, words.day?.join(' ')].filter(Boolean).join(', ')}`}
                  style={({ pressed }) => ({ width: w, height: (w * h) / CARD_W, borderRadius: 4, backgroundColor: '#FFFDF8', transform: [{ rotate: `${[-2.5, 2, -1.5][i % 3]}deg` }], opacity: pressed ? 0.85 : 1, ...cardShadow(t), shadowOpacity: 0.3 })}>
                  <TripCardArt look={lookAt(look, c.at)} lead={lead} words={words} map={map} photos={photos} width={w} />
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 18, paddingTop: 12, paddingBottom: Math.max(18, insets.bottom + 8), backgroundColor: t.bg }}><Button title="Choose a photo" icon="images" kind="cta" size="xl" onPress={onPhoto} /></View>
    </View>
  );
}
function Tool({ icon, label, onPress }: { icon: any; label: string; onPress: () => void }) {
  const t = useTheme(), small = useWindowDimensions().width < 360;
  return <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ height: 48, paddingHorizontal: small ? 12 : 16, borderRadius: 24, flexDirection: 'row', gap: 7, alignItems: 'center', backgroundColor: t.cardAlt, opacity: pressed ? 0.7 : 1 })}>{small ? null : <Ionicons name={icon} size={19} color={t.text} />}<T cap={small ? 1.1 : 1.3} numberOfLines={1} style={{ fontWeight: '700' }}>{label}</T></Pressable>;
}
/** Two ways to post, side by side and just as easy to take: nobody is steered to either. Sharing the spot is how it starts. */
function SpotChoice({ secret, onChange }: { secret: boolean; onChange: (secret: boolean) => void }) {
  const t = useTheme(), big = useWindowDimensions().fontScale > 1.2; // larger words get a line each
  const one = (on: boolean, icon: 'location' | 'lock-closed', label: string, value: boolean) => (
    <Pressable onPress={() => onChange(value)} accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }} accessibilityLabel={label}
      style={({ pressed }) => ({ flexGrow: 1, flexBasis: big ? '100%' : 138, minHeight: 62, borderRadius: 16, borderWidth: 2, borderColor: on ? t.primary : t.border, backgroundColor: t.card, paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 9, opacity: pressed ? 0.7 : 1 })}>
      <Ionicons name={on ? 'checkmark-circle' : icon} size={22} color={on ? t.primary : t.muted} /><T cap={1.6} style={{ flexShrink: 1, fontSize: 16, lineHeight: 20, fontWeight: '800' }}>{label}</T>
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      <View accessibilityRole="radiogroup" accessibilityLabel="The exact spot" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {one(!secret, 'location', 'Share the exact spot', false)}
        {one(secret, 'lock-closed', 'Keep the spot to myself', true)}
      </View>
      <T variant="small">{secret ? 'People only see the closest town. No pin, map or road.' : 'People see where it is and can get there.'}</T>
    </View>
  );
}
function Quiet({ icon, label, onPress }: { icon: any; label: string; onPress: () => void }) {
  const t = useTheme();
  return <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', gap: 7, alignItems: 'center', opacity: pressed ? 0.6 : 1 })}><Ionicons name={icon} size={19} color={t.primary} /><T style={{ fontWeight: '700' }} color={t.primary}>{label}</T></Pressable>;
}
