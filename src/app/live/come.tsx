import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ComeMap } from '../../components/ComeMap';
import { Around, BigPhoto, Fact, Flash, Panel, Round, WayArrow } from '../../components/ComeParts';
import { AdultGate, EyesOnRoad, MarkerBadge, said, sendInvite } from '../../components/LiveParts';
import { Sheet } from '../../components/PinButton';
import { Button, Chip, Empty, Input, Row, T } from '../../components/ui';
import { SHOW } from '../../config/release';
import { APART, COME_MIN, Spot, Together, heard, howExact, howFarTo, isCome, metInCar, smsUrl, spotOf, stage, stepTogether, textFor, whichWay } from '../../core/comeGetMe';
import { LonLat, haversine } from '../../core/geo';
import { LiveSession, aboutMinutes, ago, clock, leftLabel } from '../../core/live';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { carryOn, comeOver, setNote, setPhoto, startCome, stopCome, takePhoto, useCome } from '../../services/comeGetMe';
import { checkLive, doneMeeting, readSpotPhoto, refreshLiveSessions, startSharing, useLive } from '../../services/live';
import { PREVIEW_PEOPLE } from '../../services/livePreview';
import { useNow } from '../../services/liveUi';
import { useLook } from '../../services/mapLook';
import { openDirections } from '../../services/navigation';
import { screenOn } from '../../services/screenOn';
import { toast, useApp } from '../../state/store';
import { useTheme } from '../../theme';

const WORDS = ['Under the bridge', 'By the main doors', 'In the car park', 'Across the road', 'Next to the bus stop'];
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
/** Large text or a narrow phone: buttons under each other, never cut off. */
const useStack = () => { const { width, fontScale } = useWindowDimensions(); return width / fontScale < 300; };
const back = () => (router.canGoBack() ? router.back() : router.replace('/live'));

// ───────────────────────── choose who, press once
let lastWho: string | null = null;
function Start() {
  const t = useTheme(), insets = useSafeAreaInsets(), walk = useLook().walk, { problem } = useCome(), win = useWindowDimensions(), tall = win.height / win.fontScale > 640;
  const [who, setWho] = useState(lastWho ?? PREVIEW_PEOPLE[0].id);
  const name = first(PREVIEW_PEOPLE.find((x) => x.id === who)!.name);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 12, gap: 18 }}>
        <Row><Round icon="chevron-back" label="Back" onPress={back} /></Row>
        <View style={{ gap: 4 }}>
          {tall ? <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 40, lineHeight: 46 }}>Come and get me</T> : null}
          <T>They see you standing at your spot, and you see them coming.</T>
        </View>
        <View style={{ gap: 10 }}>
          <T variant="label">Who’s coming?</T>
          <Row gap={12}>
            {PREVIEW_PEOPLE.map((x) => {
              const on = x.id === who;
              return (
                <Pressable key={x.id} onPress={() => setWho(x.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={x.name} style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, borderRadius: 20, backgroundColor: on ? t.header : t.card, borderWidth: 2, borderColor: on ? t.header : t.border }}>
                  <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: x.color, alignItems: 'center', justifyContent: 'center' }}><T color="#14201A" cap={1.2} style={{ fontFamily: 'Barlow_700Bold', fontSize: 25, lineHeight: 30 }}>{x.name[0]}</T></View>
                  <T color={on ? t.headerText : t.text} style={{ fontWeight: '800' }}>{first(x.name)}</T>
                </Pressable>
              );
            })}
          </Row>
          <T variant="small">Made-up people, for trying it out. Nothing leaves this phone.</T>
        </View>
        <T variant="small">Sends where you are right now, even near home, and only to {name}. It ends when you’ve met, or after {COME_MIN === 60 ? 'an hour' : `${COME_MIN} minutes`}. {SAFETY}</T>
      </ScrollView>
      {/* always in reach, whatever the text size */}
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: insets.bottom + 16, gap: 10 }}>
        {problem ? <Fact icon="alert-circle" tone="warn" live>{problem}</Fact> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={`Come and get me. Sends your spot to ${name}`}
          onPress={() => { lastWho = who; Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); startCome(who); }}
          style={({ pressed }) => [{ borderRadius: 34, backgroundColor: t.cta, paddingVertical: tall ? 24 : 16, paddingHorizontal: 12, alignItems: 'center', gap: 8 }, pressed && { transform: [{ scale: 0.98 }], opacity: 0.92 }]}>
          {tall ? <View style={{ width: 124, height: 124, borderRadius: 62, backgroundColor: '#FBF9F3', alignItems: 'center', justifyContent: 'center' }}><MarkerBadge marker={walk === 'dot' ? 'walkhat' : walk} color={t.cta} size={88} who={false} /></View> : null}
          <T center cap={1.3} color={t.ctaText} style={{ fontFamily: 'Barlow_700Bold', fontSize: 32, lineHeight: 38 }}>Come and get me</T>
          <T center color={t.ctaText} style={{ fontWeight: '700' }}>Sends your spot to {name}</T>
        </Pressable>
      </View>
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
  const stack = useStack();
  const t = useTheme(), insets = useSafeAreaInsets(), now = useNow(1000), c = useCome(), look = useLook(), color = useApp((x) => x.me.color);
  const [h, setH] = useState(330), [flash, setFlash] = useState(false), [tell, setTell] = useState(false), [words, setWords] = useState('');
  const other = s?.members.find((m) => !m.me), name = first(other?.name ?? PREVIEW_PEOPLE.find((x) => x.id === c.who)?.name ?? 'They');
  const pos = other?.sharing ? other.pos : null, f = c.best ?? c.sent?.fix ?? null;
  const end = useMet(s, c.best ? { p: [c.best.lon, c.best.lat], moving: (c.best.speed ?? 0) > 3, at: c.best.t } : null, onMet);
  // the screen stays on while it looks for you, so the best spot goes first; after that it may sleep
  useEffect(() => screenOn(3 * 60_000), []);
  const was = useRef(c.phase);
  useEffect(() => { if (c.phase === 'sent' && was.current !== 'sent') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); was.current = c.phase; }, [c.phase]);
  const exact = f ? howExact(f.acc) : null, sent = c.phase === 'sent';
  const m = pos && f ? haversine([pos.lon, pos.lat], [f.lon, f.lat]) : null, quiet = pos ? now - pos.at > 90_000 : false;
  const near = m != null && stage(m, pos!.acc, f!.acc) === 'here';
  const title = c.phase === 'unsent' ? 'Not sent yet' : !sent ? (f ? 'Getting a better spot…' : 'Finding you…')
    : !other ? `Sent to ${name}` : !pos ? `${name} can see you` : near ? `${name} is right by you` : m! < 200 ? `${name} is close: ${howFarTo(m!)}` : `${name} is coming · about ${aboutMinutes(m!)} min`;
  const text = () => { if (!f) return; Linking.openURL(smsUrl(textFor(f, c.note, now), Platform.OS)).catch(() => Alert.alert('No messages app', textFor(f, c.note, now))); };
  const stop = () => Alert.alert(sent ? 'Stop this?' : 'Cancel?', sent ? `${name} won’t see where you are any more.` : 'Nothing has been sent.', [{ text: 'Keep it going', style: 'cancel' }, { text: sent ? 'Stop' : 'Cancel it', style: 'destructive', onPress: () => { stopCome().catch(() => {}); router.dismissTo('/'); } }]);
  const camera = () => takePhoto().catch((e) => Alert.alert('No photo', e?.message === 'camera' ? 'Allow the camera in your phone’s settings first.' : 'That photo couldn’t be used. Try another.'));
  return (
    <View style={{ flex: 1, backgroundColor: t.cardAlt }}>
      {f ? <ComeMap top={insets.top + 56} bottom={h} spot={{ p: [f.lon, f.lat], acc: f.acc, color, marker: look.walk === 'dot' ? 'walkhat' : look.walk, label: 'You', old: false }}
        car={pos ? { p: [pos.lon, pos.lat], color: other!.color, marker: other!.marker, label: name, old: quiet } : null} />
        : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: h }}><MarkerBadge marker={look.walk === 'dot' ? 'walkhat' : look.walk} color={color} size={120} who={false} /></View>}
      <Row style={{ position: 'absolute', top: insets.top + 8, left: 14, right: 14, justifyContent: 'space-between' }}>
        <Round icon="chevron-back" label="Back. This keeps going" onPress={back} />
        <Pressable onPress={stop} accessibilityRole="button" style={{ height: 48, paddingHorizontal: 20, borderRadius: 24, backgroundColor: t.card, justifyContent: 'center' }}><T style={{ fontWeight: '800' }}>{sent ? 'Stop' : 'Cancel'}</T></Pressable>
      </Row>
      <Panel onHeight={setH} foot={<>
        {near && sent ? <Button title="We’ve met" icon="checkmark" kind="cta" size="lg" onPress={end} /> : null}
        <View style={{ flexDirection: stack ? 'column' : 'row', gap: 10 }}>
          <Button title="Flash my screen" icon="flashlight" kind={near ? 'secondary' : 'cta'} style={stack ? undefined : { flex: 1.25 }} onPress={() => setFlash(true)} />
          {c.phase === 'unsent' ? <Button title="Text it" icon="chatbubble" style={stack ? undefined : { flex: 1 }} disabled={!f} onPress={text} />
            : <Button title={c.photo || c.note ? 'Change' : 'What’s here'} icon="camera" kind="secondary" style={stack ? undefined : { flex: 1 }} onPress={() => { setWords(c.note); setTell(true); }} />}
        </View>
      </>}>
        <View accessibilityLiveRegion="polite"><T style={{ fontFamily: 'Barlow_700Bold', fontSize: 28, lineHeight: 33 }}>{title}</T></View>
        {c.problem ? <Fact icon="alert-circle" tone="warn" live>{c.problem}</Fact> : null}
        {c.phase === 'unsent' ? <Fact icon="cloud-offline" tone="warn" live>{name} doesn’t have your spot. No signal just now. It goes by itself as soon as there is some, while this is open. A text message sometimes gets through when this can’t.</Fact> : null}
        {c.behind ? <Fact icon="cloud-offline" tone="warn" live>No signal just now. {name} has your spot from {clock(c.sent!.at)}.</Fact> : null}
        {exact ? <Fact icon="locate" tone={exact.level === 'rough' ? 'warn' : 'good'}>{exact.words}{sent && c.sent && !c.behind ? `. Sent ${ago(c.sent.at, now)}${exact.level !== 'good' ? ', still improving' : ''}` : ''}.{exact.tip && !c.photo && !c.note ? ` ${exact.tip}` : ''}</Fact>
          : <Fact icon="locate">Step out from under cover if it’s safe to. The best spot goes to {name} by itself.</Fact>}
        {c.low ? <Fact icon="battery-dead" tone="warn">Your battery is low, so your spot went straight away. {name} is told, and keeps your last spot if your phone goes off.</Fact> : null}
        {pos && quiet ? <Fact icon="time-outline" tone="warn">{name}’s phone was last heard from {ago(pos.at, now)}.</Fact> : null}
        <Around uri={c.photo?.uri ?? null} note={c.note || null} />
        {sent && s && other ? <Button title={`See ${name}’s phone (preview)`} icon="phone-portrait-outline" kind="ghost" size="sm" onPress={() => router.push({ pathname: '/live/come', params: { id: s.id, side: 'driver' } })} /> : null}
        <T variant="small" center>{s ? `${leftLabel(s.endsAt, now)}. ` : ''}Keep this open: with your phone locked, your spot stays as it was. {SAFETY}</T>
      </Panel>
      <Flash on={flash} onClose={() => setFlash(false)} />
      <Sheet visible={tell} onClose={() => setTell(false)} title="What’s around you?" subtitle="Helps most where GPS is poor: under a bridge, or beside tall buildings.">
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 14, paddingBottom: 6 }} keyboardShouldPersistTaps="handled">
          <Around uri={c.photo?.uri ?? null} note={null} />
          <Row gap={10}>
            <Button title={c.photo ? 'Take another' : 'Take a photo'} icon="camera" kind="secondary" style={{ flex: 1 }} onPress={camera} />
            {c.photo ? <Button title="Remove" kind="ghost" onPress={() => setPhoto(null)} /> : null}
          </Row>
          <Input value={words} onChangeText={setWords} maxLength={140} placeholder="Under the bridge, on the river side" accessibilityLabel="A few words about where you are" />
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
    L.watchPositionAsync({ accuracy: L.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 }, ({ coords: c, timestamp }) => {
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
  const stack = useStack();
  const t = useTheme(), insets = useSafeAreaInsets(), now = useNow(1000), live = useLive();
  const [h, setH] = useState(320), [close, setClose] = useState(false), [photo, setPhotoIn] = useState<string | null>(null), [big, setBig] = useState<string | null>(null), [busy, setBusy] = useState(false);
  // in the preview this one phone shows both sides: "you" are then the made-up person
  const demo = s.host, them = s.members.find((m) => m.host), me = s.members.find((m) => (demo ? !m.host : m.me));
  const real = useHere(!demo, close), bot = demo && me?.pos ? me.pos : null;
  const mine: Here | null = demo ? bot && { p: [bot.lon, bot.lat], acc: bot.acc, heading: bot.heading, moving: bot.moving, at: bot.at } : real;
  const spot: Spot | null = them ? spotOf(them, now) : null, name = first(them?.name ?? 'They');
  const m = spot && mine ? haversine(mine.p, spot.p) : null, st = m == null ? 'far' : stage(m, mine!.acc, spot!.acc);
  const end = useMet(demo ? undefined : s, mine, onMet);
  const met = () => { if (demo) { comeOver(); onMet(); doneMeeting(s.id).catch(said); } else end(); };
  useEffect(() => { setClose(st !== 'far'); if (st !== 'far') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); }, [st]);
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
      <ComeMap top={insets.top + 56} bottom={h} spot={{ p: spot.p, acc: spot.acc, color: them.color, marker: them.marker === 'dot' || !/walk/.test(them.marker) ? 'walkhat' : them.marker, label: name, old: h1.quiet }}
        car={mine ? { p: mine.p, color: me?.color ?? t.primary, marker: me?.marker ?? 'dot', label: demo ? first(me!.name) : 'You', old: false } : null} />
      <Row style={{ position: 'absolute', top: insets.top + 8, left: 14, right: 14, justifyContent: 'space-between' }}>
        <Round icon="chevron-back" label="Back" onPress={back} />
        {demo ? <View style={{ paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: t.header, justifyContent: 'center' }}><T variant="small" color={t.headerText} style={{ fontWeight: '700' }}>{first(me?.name ?? '')}’s phone · made up</T></View> : null}
      </Row>
      <Panel onHeight={setH} foot={<>
        {!demo && !me?.sharing ? <Button title={`Let ${name} see you coming`} icon="navigate" kind="secondary" loading={busy} onPress={() => { setBusy(true); startSharing(s.id).catch(said).finally(() => setBusy(false)); }} /> : null}
        {st === 'here' ? <Button title={`I’ve got ${name === 'You' ? 'them' : name}`} icon="checkmark" kind="cta" size="lg" onPress={met} />
          : <View style={{ flexDirection: stack ? 'column' : 'row', gap: 10 }}><Button title="Directions" icon="navigate" kind={st === 'far' ? 'cta' : 'secondary'} style={stack ? undefined : { flex: 1 }} onPress={() => openDirections(spot.p, { walk: false }).catch(() => {})} />
            {st === 'close' ? <Button title={`I’ve got ${name}`} icon="checkmark" kind="secondary" style={stack ? undefined : { flex: 1 }} onPress={met} /> : null}</View>}
      </>}>
        {st === 'far' ? (
          <View><T style={{ fontFamily: 'Barlow_700Bold', fontSize: 28, lineHeight: 33 }}>{name} is waiting here</T>
            {m != null ? <T style={{ fontSize: 17, fontWeight: '700' }} color={t.muted}>{howFarTo(m)} away · about {aboutMinutes(m)} min</T> : null}</View>
        ) : (
          <Row gap={16} style={{ alignItems: 'center' }}>
            {st === 'close' ? <WayArrow turn={way!.turn} /> : <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="eye" size={42} color={t.ctaText} /></View>}
            <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
              <T style={{ fontFamily: 'Barlow_700Bold', fontSize: st === 'close' ? 46 : 30, lineHeight: st === 'close' ? 50 : 35 }}>{st === 'close' ? howFarTo(m!) : 'You’re about there'}</T>
              <T style={{ fontSize: 18, fontWeight: '700' }}>{st === 'close' ? `${way!.words[0].toUpperCase()}${way!.words.slice(1)}` : `Look around for ${name}. The phones can’t get any closer than this.`}</T>
            </View>
          </Row>
        )}
        <Around uri={photo} note={spot.note} onPress={photo ? () => setBig(photo) : undefined} />
        <Fact icon="locate" tone={exact.level === 'rough' ? 'warn' : 'good'}>{exact.words}{st === 'far' ? '' : ': somewhere inside the circle'}.{old ? ` That was at ${clock(spot.at)}.` : ''}</Fact>
        <Fact icon={h1.quiet ? 'cloud-offline' : 'radio'} tone={h1.quiet ? 'warn' : 'good'}>{h1.words.replace(/\.$/, '')}.{!h1.quiet && spot.low ? ' Their battery is low.' : ''}</Fact>
        {live.offline ? <Fact icon="cloud-offline" tone="warn" live>You have no signal just now. This is the last we heard.</Fact> : null}
        <T variant="small" center>{st === 'far' ? 'If you’re driving, press Directions before you set off. ' : 'Stop somewhere safe before you look. '}{SAFETY}</T>
      </Panel>
      <BigPhoto uri={big} onClose={() => setBig(null)} />
    </View>
  );
}
const Wait = ({ name }: { name: string }) => { const t = useTheme(); return <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center' }}><Empty icon="locate-outline" title="No spot yet" text={`${name}’s phone hasn’t sent where they are, or they’ve stopped.`} action={<Button title="Back" onPress={back} />} /></View>; };
