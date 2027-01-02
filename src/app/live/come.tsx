import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { BackButton } from '../../components/BackButton';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ComeMap } from '../../components/ComeMap';
import { Around, BigPhoto, Fact, Flash, Panel, Round, WayArrow } from '../../components/ComeParts';
import { Sky, useLook as useSky } from '../../components/Sky';
import { AdultGate, EyesOnRoad, MarkerBadge, said, sendInvite } from '../../components/LiveParts';
import { Sheet } from '../../components/PinButton';
import { BigTitle, Button, Chip, Empty, IconButton, Input, Row, T } from '../../components/ui';
import { SHOW } from '../../config/release';
import { APART, COME_MIN, Spot, Together, heard, howExact, howFarTo, isCome, metInCar, smsUrl, spotOf, stage, stepTogether, textFor, whichWay } from '../../core/comeGetMe';
import { LonLat, haversine } from '../../core/geo';
import { LiveSession, aboutMinutes, ago, clock, leftLabel } from '../../core/live';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { carryOn, comeOver, setNote, setPhoto, startCome, stopCome, takePhoto, useCome } from '../../services/comeGetMe';
import { checkLive, doneMeeting, readSpotPhoto, refreshLiveSessions, startSharing, useLive } from '../../services/live';
import { PREVIEW_PEOPLE } from '../../services/livePreview';
import { useNow } from '../../services/liveUi';
import { onFoot, readMarker, walkerOf } from '../../core/vehicleMarkers';
import { useLook } from '../../services/mapLook';
import { openDirections } from '../../services/navigation';
import { screenOn } from '../../services/screenOn';
import { toast, useApp } from '../../state/store';
import { BIG_FONT, useTheme } from '../../theme';
import { mapState } from '../../state/mapState';
import { useWords } from '../../components/CloseWithPage';

const WORDS = ['Under the shelter', 'By the main doors', 'In the car park', 'Across the road', 'Next to the bus stop'];
const SAFETY = 'This isn’t an emergency service. If you feel unsafe, call your local emergency number.';
const first = (n: string) => n.replace(/ \(made up\)$/, '');

/**
 * Come and get me. One screen for both people: the one waiting (choose who, press once, watch them come),
 * and the one coming (`side=driver`, or joined from the invitation), who is brought right to them.
 */
export default function ComeScreen() { return SHOW.come ? <Come /> : <Redirect href="/live" />; }
function Come() {
  const p = useLocalSearchParams<{ id?: string; side?: string }>();
  const live = useLive(), c = useCome(), locked = useDriverLocked();
  const s = live.sessions.find((x) => (p.id ? x.id === p.id : x.host && isCome(x)));
  const host = s?.members.find((m) => m.host), sharing = !!host?.me && host.sharing;
  const [seen, setSeen] = useState(false), [met, setMet] = useState(false);
  useEffect(() => { checkLive().then(() => refreshLiveSessions()).catch(() => {}); }, []);
  useEffect(() => { if (s) setSeen(true); }, [!!s]);
  useEffect(() => { if (s?.host && c.phase === 'idle' && !met) carryOn(s); }, [s?.id, sharing, c.phase]);
  if (locked) return <EyesOnRoad />;
  if (met) return <Over title="Found you" text="It’s over for both of you. The spot, the photo and the words are deleted." />;
  if (live.mode === 'server') return <Over title="Not ready for real people yet" text="For now, Come and get me only works with made-up people, so it can be tried safely first." />;
  if (!live.adult) return <View style={{ flex: 1, paddingTop: 48 }}><AdultGate /></View>;
  if (s && s.endsAt > Date.now() && (p.side === 'driver' || !s.host)) return <Driver s={s} onMet={() => setMet(true)} />;
  if (c.phase === 'idle' && !s) return seen ? <Over title="This has ended" text="Nobody can see where you are any more, and nothing was kept." /> : <Start />;
  return <Waiting s={s} onMet={() => setMet(true)} />;
}

const Over = ({ title, text }: { title: string; text: string }) => { const t = useTheme(); return <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center' }}><Empty icon="checkmark-circle-outline" title={title} text={text} action={<Button title="Back to the map" onPress={() => router.dismissTo('/')} />} /></View>; };
const back = () => (router.canGoBack() ? router.back() : router.replace('/live'));

// ───────────────────────── choose who, press once
let lastWho: string | null = null;
function Start() {
  const t = useTheme(), insets = useSafeAreaInsets(), walk = walkerOf(useLook()), { problem } = useCome(), win = useWindowDimensions(), tight = win.width / win.fontScale < 300;
  const [who, setWho] = useState(lastWho ?? PREVIEW_PEOPLE[0].id), [h, setH] = useState(330), [top, setTop] = useState(210), look = useSky(), color = useApp((x) => x.me.color);
  const [here] = useState<LonLat | null>(() => mapState.userPos); // only what the app already knows: it doesn't ask until you press
  const name = first(PREVIEW_PEOPLE.find((x) => x.id === who)!.name), me = walk === 'dot' ? 'walkhat' : walk;
  return (
    <View style={{ flex: 1, backgroundColor: look.land }}>
      {here ? <ComeMap top={top - 40} bottom={h} spot={{ p: here, acc: 60, color, marker: me, label: 'You', old: false }} car={null} />
        : win.height - top - h > 110 ? <View style={{ position: 'absolute', left: 0, right: 0, top: top - 40, bottom: h, alignItems: 'center', justifyContent: 'center' }}><MarkerBadge marker={me} color={color} size={150} who={false} /></View> : null}
      <Sky look={look} onLayout={(e) => setTop(e.nativeEvent.layout.height)}>
        <Row style={{ paddingTop: insets.top + 8, paddingHorizontal: 14 }}><BackButton over onPress={back} /></Row>
        <View pointerEvents="none" style={{ paddingHorizontal: 20, paddingTop: 10 }}>
          <BigTitle color={look.skyText} max={60} lines={2}>{'Come and get\u00a0me'}</BigTitle>
          <T color={look.skyText} style={{ fontWeight: '700' }}>They see you standing there, and come right to you.</T>
        </View>
      </Sky>
      <Panel onHeight={setH} foot={<>
        {problem ? <Fact icon="alert-circle" tone="warn" live>{problem}</Fact> : null}
        <Button title={`Send my spot to ${name}`} icon="navigate" kind="cta" size="xl" onPress={() => { lastWho = who; Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); startCome(who); }} />
      </>}>
        <T header style={{ fontFamily: BIG_FONT, fontSize: 21, lineHeight: 27 }}>Who’s coming?</T>
        <Row gap={10}>
          {PREVIEW_PEOPLE.map((x) => {
            const on = x.id === who;
            return (
              <Pressable key={x.id} onPress={() => setWho(x.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={x.name} style={{ flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 6, borderRadius: 16, backgroundColor: on ? t.text : t.cardAlt }}>
                {tight ? null : <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: x.color, alignItems: 'center', justifyContent: 'center' }}><T color="#14201A" cap={1.1} style={{ fontFamily: BIG_FONT, fontSize: 16, lineHeight: 22 }}>{x.name[0]}</T></View>}
                <T cap={1.3} numberOfLines={1} color={on ? t.bg : t.text} style={{ fontWeight: '800', flexShrink: 1 }}>{first(x.name)}</T>
              </Pressable>
            );
          })}
        </Row>
        <T variant="small">Made-up people, so nothing leaves this phone. It sends where you are, even near home, only to {name}, and ends by itself after {COME_MIN === 60 ? 'an hour' : `${COME_MIN} minutes`}. {SAFETY}</T>
      </Panel>
    </View>
  );
}

/** Both moving together, or a yes from either: it ends for both. */
function useMet(s: LiveSession | undefined, mine: { p: LonLat; moving: boolean; at: number } | null, onMet: () => void) {
  const other = s?.members.find((m) => !m.me)?.pos, tog = useRef<Together>(APART), over = useRef(false), now = Date.now();
  const end = () => { if (!s || over.current) return; over.current = true; comeOver(); onMet(); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); doneMeeting(s.id).catch(said); };
  useEffect(() => {
    if (!s) return;
    tog.current = stepTogether(tog.current, mine, other ? { p: [other.lon, other.lat], moving: other.moving, at: other.at } : null, now);
    if (mine && metInCar(tog.current, mine.p, now)) end();
  }, [mine?.at, other?.at]);
  return end;
}

// ───────────────────────── the person waiting
function Waiting({ s, onMet }: { s: LiveSession | undefined; onMet: () => void }) {
  const t = useTheme(), insets = useSafeAreaInsets(), now = useNow(1000), c = useCome(), look = useLook(), color = useApp((x) => x.me.color);
  const sky = useSky(), [top, setTop] = useState(210), [h, setH] = useState(250), [flash, setFlash] = useState(false), [tell, setTell] = useState(false), [words, setWords] = useState('');
  const other = s?.members.find((m) => !m.me), name = first(other?.name ?? PREVIEW_PEOPLE.find((x) => x.id === c.who)?.name ?? 'They');
  const pos = other?.sharing ? other.pos : null, f = c.best ?? c.sent?.fix ?? null;
  const end = useMet(s, c.best ? { p: [c.best.lon, c.best.lat], moving: (c.best.speed ?? 0) > 3, at: c.best.t } : null, onMet);
  useWords(tell && words !== c.note);
  // the screen stays on while it looks for you, so the best spot goes first; after that it may sleep
  useEffect(() => screenOn(3 * 60_000), []);
  const was = useRef(c.phase);
  useEffect(() => { if (c.phase === 'sent' && was.current !== 'sent') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); was.current = c.phase; }, [c.phase]);
  const exact = f ? howExact(f.acc) : null, sent = c.phase === 'sent';
  const m = pos && f ? haversine([pos.lon, pos.lat], [f.lon, f.lat]) : null, quiet = pos ? now - pos.at > 90_000 : false;
  const near = m != null && stage(m, pos!.acc, f!.acc) === 'here';
  const [title, sub] = c.phase === 'unsent' ? ['Not sent yet', 'No signal. It keeps trying.'] : !sent ? ['Finding you', f ? 'Getting a better spot…' : 'This can take a few seconds.']
    : !other ? [`Sent to ${name}`, 'Stay where you are if it’s safe.'] : !pos ? [`${name} can see you`, 'Stay where you are if it’s safe.'] : near ? [`${name} is right here`, 'Look around.'] : m! < 200 ? [`${name} is close`, `${howFarTo(m!)} away`] : [`${name} is coming`, `About ${aboutMinutes(m!)} min away`];
  const text = () => { if (!f) return; Linking.openURL(smsUrl(textFor(f, c.note, now), Platform.OS)).catch(() => Alert.alert('No messages app', textFor(f, c.note, now))); };
  const stop = () => Alert.alert(sent ? 'Stop this?' : 'Cancel?', sent ? `${name} won’t see where you are any more.` : 'Nothing has been sent.', [{ text: 'Keep it going', style: 'cancel' }, { text: sent ? 'Stop' : 'Cancel it', style: 'destructive', onPress: () => { stopCome().catch(() => {}); router.dismissTo('/'); } }]);
  const camera = () => takePhoto().catch((e) => Alert.alert('No photo', e?.message === 'camera' ? 'Allow the camera in your phone’s settings first.' : 'That photo couldn’t be used. Try another.'));
  return (
    <View style={{ flex: 1, backgroundColor: t.cardAlt }}>
      {f ? <ComeMap top={top - 40} bottom={h} spot={{ p: [f.lon, f.lat], acc: f.acc, color, marker: walkerOf(look) === 'dot' ? 'walkhat' : walkerOf(look), label: 'You', old: false }}
        car={pos ? { p: [pos.lon, pos.lat], color: other!.color, marker: other!.marker, label: name, old: quiet } : null} />
        : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: h, paddingTop: top, backgroundColor: sky.land }}><MarkerBadge marker={walkerOf(look) === 'dot' ? 'walkhat' : walkerOf(look)} color={color} size={150} who={false} /></View>}
      <Sky look={sky} onLayout={(e) => setTop(e.nativeEvent.layout.height)}>
        <Row style={{ paddingTop: insets.top + 8, paddingHorizontal: 14, justifyContent: 'space-between' }}>
          <BackButton over label="Back. This keeps going" onPress={back} />
          <Pressable onPress={stop} accessibilityRole="button" style={{ height: 48, paddingHorizontal: 22, borderRadius: 24, backgroundColor: t.card, justifyContent: 'center' }}><T style={{ fontWeight: '800' }}>{sent ? 'Stop' : 'Cancel'}</T></Pressable>
        </Row>
        <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ paddingHorizontal: 20, paddingTop: 8 }}>
          <BigTitle color={sky.skyText} max={54} lines={2}>{title}</BigTitle>
          <T color={sky.skyText} style={{ fontSize: 18, lineHeight: 23, fontWeight: '700' }}>{sub}</T>
        </View>
      </Sky>
      <Panel onHeight={setH} foot={<>
        {near && sent ? <Button title="We’ve met" icon="checkmark" kind="cta" size="xl" onPress={end} /> : c.phase === 'unsent' ? <Button title="Text it instead" icon="chatbubble" kind="cta" size="xl" disabled={!f} onPress={text} /> : null}
        <Row gap={10}>
          <Button title="Flash my screen" icon="flashlight" kind={near || c.phase === 'unsent' ? 'secondary' : 'cta'} size={near || c.phase === 'unsent' ? 'md' : 'xl'} style={{ flex: 1 }} onPress={() => setFlash(true)} />
          <IconButton icon="camera" size={60} label={c.photo || c.note ? 'Change the photo or words about where you are' : 'Add a photo or a few words about where you are'} onPress={() => { setWords(c.note); setTell(true); }} />
        </Row>
      </>}>
        {c.problem ? <Fact icon="alert-circle" tone="warn" live>{c.problem}</Fact> : null}
        {c.phase === 'unsent' ? <Fact icon="cloud-offline" tone="warn" live>{name} doesn’t have your spot. It goes by itself as soon as there’s signal, while this is open. A text sometimes gets through when this can’t.</Fact> : null}
        {c.behind ? <Fact icon="cloud-offline" tone="warn" live>No signal just now. {name} has your spot from {clock(c.sent!.at)}.</Fact> : null}
        {exact ? <Fact icon="locate" tone={exact.level === 'rough' ? 'warn' : 'good'}>{exact.words}{sent && c.sent && !c.behind ? `. Sent ${ago(c.sent.at, now)}${exact.level !== 'good' ? ', still improving' : ''}` : ''}.{exact.tip && !c.photo && !c.note ? ` ${exact.tip}` : ''}</Fact>
          : <Fact icon="locate">Step out from under cover if it’s safe to.</Fact>}
        {c.low ? <Fact icon="battery-dead" tone="warn">Your battery is low, so your spot went straight away. {name} is told, and keeps your last spot if your phone goes off.</Fact> : null}
        {pos && quiet ? <Fact icon="time-outline" tone="warn">{name}’s phone was last heard from {ago(pos.at, now)}.</Fact> : null}
        <Around uri={c.photo?.uri ?? null} note={c.note || null} />
        <T variant="small">{s ? `${leftLabel(s.endsAt, now)}. ` : ''}Keep this open: with your phone locked, your spot stays as it was. {SAFETY}</T>
        {sent && s && other ? <Pressable onPress={() => router.push({ pathname: '/live/come', params: { id: s.id, side: 'driver' } })} accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center' }}><T color={t.primary} style={{ fontWeight: '800' }}>See {name}’s phone (preview)</T></Pressable> : null}
      </Panel>
      <Flash on={flash} onClose={() => setFlash(false)} />
      <Sheet visible={tell} onClose={() => setTell(false)} title="What’s around you?" subtitle="Helps most where GPS is poor: under cover, or beside tall buildings.">
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 14, paddingBottom: 6 }} keyboardShouldPersistTaps="handled">
          <Around uri={c.photo?.uri ?? null} note={null} />
          <Row gap={10}>
            <Button title={c.photo ? 'Take another' : 'Take a photo'} icon="camera" kind="secondary" style={{ flex: 1 }} onPress={camera} />
            {c.photo ? <Button title="Remove" kind="ghost" onPress={() => setPhoto(null)} /> : null}
          </Row>
          <Input value={words} onChangeText={setWords} maxLength={140} placeholder="Under the shelter, on the river side" accessibilityLabel="A few words about where you are" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{WORDS.map((n) => <Chip key={n} label={n} selected={words === n} onPress={() => setWords(n)} />)}</View>
          <Button title={`Send to ${name}`} icon="checkmark" kind="cta" onPress={() => { setNote(words.trim()); setTell(false); }} />
          <T variant="small" center>Only {name} sees it, and it’s deleted when this ends.</T>
        </ScrollView>
      </Sheet>
    </View>
  );
}

// ───────────────────────── the person coming
interface Here { p: LonLat; acc: number | null; heading: number | null; moving: boolean; at: number }
/** Where this phone is, while the screen is open. The compass joins in for the last stretch, when you may be on foot. */
function useHere(on: boolean, close: boolean): Here | null {
  const [h, setH] = useState<Here | null>(null), [compass, setCompass] = useState<number | null>(null);
  useEffect(() => {
    if (!on) return;
    const L = require('expo-location') as typeof import('expo-location');
    let sub: { remove(): void } | null = null, over = false;
    L.watchPositionAsync({ accuracy: L.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0, mayShowUserSettingsDialog: false }, ({ coords: c, timestamp }) => {
      const moving = (c.speed ?? 0) > 1.5;
      setH({ p: [c.longitude, c.latitude], acc: c.accuracy ?? null, heading: moving && c.heading != null && c.heading >= 0 ? c.heading : null, moving, at: timestamp });
    }).then((x) => { if (over) x.remove(); else sub = x; }).catch(() => {});
    return () => { over = true; sub?.remove(); };
  }, [on]);
  useEffect(() => {
    if (!on || !close) { setCompass(null); return; }
    const L = require('expo-location') as typeof import('expo-location');
    let sub: { remove(): void } | null = null, over = false, last = -999;
    L.watchHeadingAsync((x) => {
      const d = x.trueHeading >= 0 ? x.trueHeading : x.magHeading;
      if (x.accuracy < 1) return setCompass(null); // it needs calibrating: better no arrow than a wrong one
      if (Math.abs(((d - last + 540) % 360) - 180) > 6) { last = d; setCompass(d); }
    }).then((x) => { if (over) x.remove(); else sub = x; }).catch(() => {});
    return () => { over = true; sub?.remove(); };
  }, [on, close]);
  return h && { ...h, heading: h.heading ?? compass };
}

function Driver({ s, onMet }: { s: LiveSession; onMet: () => void }) {
  const t = useTheme(), insets = useSafeAreaInsets(), now = useNow(1000), live = useLive();
  const sky = useSky(), [top, setTop] = useState(210), [h, setH] = useState(250), [close, setClose] = useState(false), [photo, setPhotoIn] = useState<string | null>(null), [big, setBig] = useState<string | null>(null), [busy, setBusy] = useState(false);
  // in the preview this one phone shows both sides: "you" are then the made-up person
  const demo = s.host, them = s.members.find((m) => m.host), me = s.members.find((m) => (demo ? !m.host : m.me));
  const real = useHere(!demo, close), bot = demo && me?.pos ? me.pos : null;
  const mine: Here | null = demo ? bot && { p: [bot.lon, bot.lat], acc: bot.acc, heading: bot.heading, moving: bot.moving, at: bot.at } : real;
  const spot: Spot | null = them ? spotOf(them, now) : null, name = first(them?.name ?? 'They');
  const m = spot && mine ? haversine(mine.p, spot.p) : null, st = m == null ? 'far' : stage(m, mine!.acc, spot!.acc);
  const end = useMet(demo ? undefined : s, mine, onMet);
  const met = () => { if (demo) { comeOver(); onMet(); doneMeeting(s.id).catch(said); } else end(); };
  useEffect(() => { setClose(st !== 'far'); if (st !== 'far' && !mine?.moving /* never while they drive */) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); }, [st]);
  useEffect(() => screenOn(COME_MIN * 60_000), []);
  useEffect(() => {
    let on = true;
    const get = () => readSpotPhoto(s.id).then((x) => { if (on) setPhotoIn(x ? `data:image/jpeg;base64,${x}` : null); }, () => {});
    get();
    const id = setInterval(get, photo ? 120_000 : 15_000);
    return () => { on = false; clearInterval(id); };
  }, [s.id, !!photo]);
  if (!them || !spot) return <Wait name={name} />;
  const exact = howExact(spot.acc), h1 = heard(spot, name, now), way = mine ? whichWay(mine.p, spot.p, mine.heading) : null;
  const old = now - spot.at > 5 * 60_000;
  return (
    <View style={{ flex: 1, backgroundColor: t.cardAlt }}>
      <ComeMap top={top - 40} bottom={h} spot={{ p: spot.p, acc: spot.acc, color: them.color, marker: !onFoot(readMarker(them.marker)) ? 'walkhat' : them.marker, label: name, old: h1.quiet }}
        car={mine ? { p: mine.p, color: me?.color ?? t.primary, marker: me?.marker ?? 'dot', label: demo ? first(me!.name) : 'You', old: false } : null} />
      <Sky look={sky} onLayout={(e) => setTop(e.nativeEvent.layout.height)}>
        <Row style={{ paddingTop: insets.top + 8, paddingHorizontal: 14, justifyContent: 'space-between' }}>
          <BackButton over onPress={back} />
          {demo ? <T color={sky.skyText} style={{ fontWeight: '700', paddingRight: 6 }}>{first(me?.name ?? '')}’s phone (made up)</T> : null}
        </Row>
        {st === 'close' ? (
          <Row gap={16} style={{ alignItems: 'center', paddingHorizontal: 20, paddingTop: 8 }}>
            <WayArrow turn={way!.turn} size={92} />
            <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
              <T header cap={1.2} numberOfLines={1} adjustsFontSizeToFit color={sky.skyText} style={{ fontFamily: BIG_FONT, fontSize: 60, lineHeight: 68, letterSpacing: -1.5 }}>{howFarTo(m!)}</T>
              <T color={sky.skyText} style={{ fontSize: 19, lineHeight: 24, fontWeight: '700' }}>{way!.words[0].toUpperCase()}{way!.words.slice(1)}</T>
            </View>
          </Row>
        ) : (
          <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ paddingHorizontal: 20, paddingTop: 8 }}>
            <BigTitle color={sky.skyText} max={54} lines={2}>{st === 'here' ? `Look for ${name}` : `${name} is waiting`}</BigTitle>
            <T color={sky.skyText} style={{ fontSize: 18, lineHeight: 23, fontWeight: '700' }}>{st === 'here' ? 'You’re about there. The phones can’t get any closer.' : m != null ? `${howFarTo(m)} away, about ${aboutMinutes(m)} min` : 'Finding you…'}</T>
          </View>
        )}
      </Sky>
      <Panel onHeight={setH} foot={<>
        {!demo && !me?.sharing ? <Button title={`Let ${name} see you coming`} icon="eye" kind="secondary" loading={busy} onPress={() => { setBusy(true); startSharing(s.id).catch(said).finally(() => setBusy(false)); }} /> : null}
        {st === 'far' ? <Button title={`Take me to ${name}`} icon="navigate" kind="cta" size="xl" onPress={() => openDirections(spot.p, { walk: false, told: true, person: true, names: [name] }).catch(() => {})} />
          : <Button title={`I’ve got ${name}`} icon="checkmark" kind="cta" size="xl" onPress={met} />}
      </>}>
        <Around uri={photo} note={spot.note} onPress={photo ? () => setBig(photo) : undefined} />
        <Fact icon="locate" tone={exact.level === 'rough' ? 'warn' : 'good'}>{exact.words}{st === 'far' ? '' : ': somewhere inside the circle'}.{old ? ` That was at ${clock(spot.at)}.` : ''}</Fact>
        <Fact icon={h1.quiet ? 'cloud-offline' : 'radio'} tone={h1.quiet ? 'warn' : 'good'}>{h1.words.replace(/\.$/, '')}.{!h1.quiet && spot.low ? ' Their battery is low.' : ''}</Fact>
        {live.offline ? <Fact icon="cloud-offline" tone="warn" live>You have no signal just now. This is the last we heard.</Fact> : null}
        {st === 'close' ? <Pressable onPress={() => openDirections(spot.p, { walk: false, told: true, person: true, names: [name] }).catch(() => {})} accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center' }}><T color={t.primary} style={{ fontWeight: '800' }}>Open directions</T></Pressable> : null}
        <T variant="small">{st === 'far' ? 'If you’re driving, press the button before you set off. ' : 'Stop somewhere safe before you look. '}{SAFETY}</T>
      </Panel>
      <BigPhoto uri={big} onClose={() => setBig(null)} />
    </View>
  );
}
const Wait = ({ name }: { name: string }) => { const t = useTheme(); return <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center' }}><Empty icon="locate-outline" title="No spot yet" text={`${name}’s phone hasn’t sent where they are, or they’ve stopped.`} action={<Button title="Back" onPress={back} />} /></View>; };
