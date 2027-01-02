import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ReactNode, useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LIVE_URL } from '../config/links';
import { LIVE_TEST } from '../config/liveTest';
import { LIVE_PILOT } from '../config/release';
import { LonLat, haversine } from '../core/geo';
import { LiveKind, LiveMember, LivePin, LiveSession, SPOT_WARNING, SpotWarning, aboutMinutes, aboutWalkMinutes, clock, goTo, iWalk, inviteText, leftLabel, memberLine, seenNow, sharingWith, spacedCode, stoppedSaid } from '../core/live';
import { onFoot, readMarker } from '../core/vehicleMarkers';
import { AREAS, admit, agreeSpot, arrive, block, checkSpot, confirmAdult, declineSpot, doneMeeting, liveProblem, liveState, newInvite, newWebInvite, parkAndWalk, readEndedNear, setLiveHome, signInTester, signOutTester, stopAll, useLive, whereIAm } from '../services/live';
import { useFigures } from '../services/figures';
import { useNow } from '../services/liveUi';
import { openDirections } from '../services/navigation';
import { mapState } from '../state/mapState';
import { toast, useApp } from '../state/store';
import { cardShadow, fmtKm, fmtShort, radius, useTheme } from '../theme';
import { markerPicture } from './MapPeople';
import { Sheet } from './PinButton';
import { HomeMap } from './HomeMap';
import { EndSheet } from './PlanEndsPicker';
import { tabBarTop, TAB_BAR } from './tabBar';
import { Button, Card, Chip, Input, Row, T, holdsButtons, rowWords } from './ui';

export const KIND_ICON: Record<LiveKind, keyof typeof Ionicons.glyphMap> = { share: 'navigate', meet: 'people', convoy: 'car-sport' };
export const sessionTitle = (s: LiveSession) => {
  const host = s.members.find((m) => m.host), other = s.members.find((m) => !m.me);
  if (s.title) return s.title;
  if (s.kind === 'share') return s.host ? 'Your shared journey' : `${host?.name ?? 'Someone'}’s journey`;
  if (s.pickup && !other) return 'Pick-up';
  if (s.pickup) return iWalk(s) ? `${other?.name ?? 'Someone'} is picking you up` : `Picking up ${other?.name ?? 'someone'}`;
  return s.kind === 'meet' ? (other ? `Meeting ${other.name}` : 'Meet up') : 'Convoy';
};
export const said = (e: any) => Alert.alert('That didn’t work', liveProblem(e));

/** The marker as on the map. `who`: with a small spot of the person's own colour, to tell people apart. */
export function MarkerBadge({ marker, color, size = 44, who = true }: { marker: string; color: string; size?: number; who?: boolean }) {
  const id = readMarker(marker);
  useFigures(id);
  if (id === 'dot') {
    return <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: size * 0.62, height: size * 0.62, borderRadius: size, backgroundColor: color, borderWidth: 2.5, borderColor: '#fff' }} /></View>;
  }
  const big = size * (onFoot(id) ? 1.45 : 1.25), out = (size - big) / 2; // the pictures have room around them for turning
  return (
    <View style={{ width: size, height: size }}>
      <Image source={markerPicture(id)} style={{ position: 'absolute', left: out, top: out, width: big, height: big }} contentFit="contain" />
      {who ? <View style={{ position: 'absolute', right: 0, bottom: 0, width: 14, height: 14, borderRadius: 7, backgroundColor: color, borderWidth: 2, borderColor: '#fff' }} /> : null}
    </View>
  );
}

/**
 * Always in view while anything is shared: who can see you, until when, and Stop. One tap stops at
 * once, on the move or not. (It sits on top of the tab bar on every main screen.)
 */
export function LiveStrip() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const s = useLive();
  if (!s.sessions.length && !s.stopping && !s.endedNear) return null;
  const mine = s.sessions.filter((x) => x.members.some((m) => m.me && m.sharing));
  const on = mine.length > 0;
  const until = on ? Math.max(...mine.map((x) => Math.min(x.endsAt, x.members.find((m) => m.me)!.until ?? x.endsAt))) : 0;
  const first = s.sessions[0], finding = mine.some((x) => !seenNow(x.members.find((m) => m.me)!, s.shown[x.id], now));
  const near = !on && s.endedNear; // it ended by itself: said until it is read
  const title = on ? `Sharing with ${sharingWith(mine)}` : near ? 'Sharing has ended' : first ? sessionTitle(first) : 'Stopped sharing';
  const sub = near ? `You’re near a private place${s.stopping ? ' · no reception yet' : ''}`
    : !on && !first ? 'Telling the server as soon as there’s reception'
    : on && s.hidden ? (AREAS ? 'Not shown just now' : 'Hidden near a private place')
    : !on && s.stopping ? 'Telling the server as soon as there’s reception'
    : s.offline ? LIVE_PILOT ? 'No reception · last spot goes after 5 min' : 'No reception · they see your last spot'
    : finding ? 'Finding where you are'
    : on ? `${mine.some((x) => x.untilFinish) ? 'Until you finish' : leftLabel(until, now)}${s.mode === 'preview' ? ' · preview' : ''}`
    : `You’re not sharing · ${leftLabel(first!.endsAt, now)}`;
  return (
    <View style={[{ position: 'absolute', left: TAB_BAR.side, right: TAB_BAR.side, bottom: tabBarTop(insets.bottom) + 8, height: 54, borderRadius: 18, backgroundColor: on ? t.header : t.card, borderWidth: on ? 0 : 1, borderColor: t.border, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 6, gap: 10 }, cardShadow(t)]}>
      <Pressable onPress={() => router.push(s.sessions.length === 1 && first ? { pathname: '/live/[id]', params: { id: first!.id } } : '/live')} accessibilityRole="button" accessibilityLabel={`${title}. ${sub}. Open`} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? (s.hidden || s.offline || finding ? t.muted : '#4ADE80') : t.border }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T cap={1.3} numberOfLines={1} style={{ fontWeight: '800', fontSize: 15, lineHeight: 19 }} color={on ? t.headerText : t.text}>{title}</T>
          <T cap={1.3} numberOfLines={1} style={{ fontSize: 12.5, lineHeight: 16 }} color={on ? t.headerMuted : t.muted}>{sub}</T>
        </View>
      </Pressable>
      {on ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Stop sharing" hitSlop={6} onPress={() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); stopAll().then(() => toast(stoppedSaid(liveState().stopping), 'eye-off'), () => {}); }}
          style={({ pressed }) => [{ height: 42, paddingHorizontal: 18, borderRadius: 12, backgroundColor: t.headerText, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.8 }]}>
          <T cap={1.3} color={t.header} style={{ fontWeight: '800', fontSize: 15 }}>Stop</T>
        </Pressable>
      ) : near ? (
        <Pressable accessibilityRole="button" accessibilityLabel="OK, I’ve read it" hitSlop={6} onPress={readEndedNear} style={{ height: 42, paddingHorizontal: 18, justifyContent: 'center' }}>
          <T cap={1.3} style={{ fontWeight: '800', fontSize: 15 }}>OK</T>
        </Pressable>
      ) : null}
    </View>
  );
}

export function PreviewNote() {
  const t = useTheme();
  const { tester } = useLive();
  if (LIVE_TEST) return (
    <Row gap={10} style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 12, alignItems: 'center' }}>
      <Ionicons name="flask-outline" size={18} color={t.primary} />
      <T variant="small" style={{ flex: 1 }} color={t.text}>{`Private live test. You’re “${tester ?? 'signed out'}”. Your journeys and backup stay where they always were.`}</T>
      {tester ? <Pressable accessibilityRole="button" hitSlop={10} onPress={() => { signOutTester().catch(said); }}><T variant="small" style={{ fontWeight: '800' }}>Sign out</T></Pressable> : null}
    </Row>
  );
  if (useLive().mode !== 'preview') return null;
  if (LIVE_PILOT) return (
    <Row gap={10} style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 12, alignItems: 'center' }}>
      <Ionicons name="moon-outline" size={18} color={t.primary} />
      <T variant="small" style={{ flex: 1 }} color={t.text}>Live sharing is switched off just now. It’s only on while we’re testing it together.</T>
    </Row>
  );
  return (
    <Row gap={10} style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 12, alignItems: 'flex-start' }}>
      <Ionicons name="flask-outline" size={18} color={t.primary} style={{ marginTop: 1 }} />
      <T variant="small" style={{ flex: 1 }} color={t.text}>Preview: the other people are made up and nothing leaves this phone. Sharing with real people isn’t switched on yet.</T>
    </Row>
  );
}

export const inviteUrl = (code: string) => `${LIVE_URL}#code=${code}`;
export async function sendInvite(s: LiveSession, code: string | undefined) {
  if (liveState().mode === 'preview') {
    Alert.alert('Preview', 'This is where you’d choose who to send the private link to, in Messages or any other app. In the preview, made-up people join instead.');
    return;
  }
  try {
    const c = code ?? (await newInvite(s.id));
    // a live test: the code itself, because the link's web page isn't published and an iPhone would only show an error
    await Share.share({ message: LIVE_TEST || LIVE_PILOT ? `Live test: in Road Less Travelled open Profile → My people → I have an invitation code, and type ${spacedCode(c)}` : inviteText(s.kind, inviteUrl(c), Math.min(s.endsAt, Date.now() + 4 * 3600_000), s.meeting?.name, s.pickup) });
  } catch (e) { said(e); }
}

/** For someone without the app: a link that opens once, and a number to tell them another way. */
export async function sendWebInvite(s: LiveSession) {
  try {
    const { code, pin } = await newWebInvite(s.id);
    Alert.alert(`Their number is ${pin}`, 'Tell them this number yourself, not in the same message as the link. The link opens once, on one phone, and shows only this journey.', [
      { text: 'Send the link', onPress: () => { Share.share({ message: `Follow my drive on a private map. It opens once, until ${clock(s.endsAt)}. Ask me for the 6-digit number:\n${LIVE_URL}#view=${code}` }).catch(() => {}); } },
    ]);
  } catch (e) { said(e); }
}

export function PersonRow({ s, m, now, onPress }: { s: LiveSession; m: LiveMember; now: number; onPress?: () => void }) {
  const t = useTheme();
  const l = memberLine(m, now);
  const left = s.meeting && m.pos && l.fresh !== 'old' ? haversine([m.pos.lon, m.pos.lat], [s.meeting.lon, s.meeting.lat]) : null;
  const line = [l.state, l.when, l.rough ? 'rough' : null, m.pos?.low && l.fresh ? 'battery low' : null].filter(Boolean).join(' · ');
  const asking = m.status === 'asked' && s.host, words = `${m.me ? 'You' : m.name}. ${line}`;
  return (
    <Pressable onPress={onPress} disabled={!onPress && !asking /* or the buttons in it read as switched off */} accessibilityRole="button" accessibilityLabel={words} {...(asking ? holdsButtons : {})} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, flexWrap: asking ? 'wrap' : 'nowrap' }, pressed && { opacity: 0.6 }]}>
      <View style={{ opacity: l.fresh === 'old' || (!m.pos && m.status === 'in') ? 0.5 : 1 }}><MarkerBadge marker={m.marker} color={m.color} /></View>
      <View style={{ flex: 1, minWidth: asking ? 110 : 0 }} {...(asking ? rowWords(words) : {})}>
        <T style={{ fontWeight: '800' }} numberOfLines={1}>{m.me ? `${m.name} (you)` : m.name}{m.host && s.kind === 'convoy' ? ' · host' : ''}</T>
        <T variant="small" numberOfLines={2}>{line}{left != null && left > 150 ? `\n${fmtKm(left)} to go, very roughly ${onFoot(m.marker) ? aboutWalkMinutes(left) : aboutMinutes(left)} min${onFoot(m.marker) ? ' on foot' : ''}` : ''}</T>
      </View>
      {asking ? (
        <Row gap={6} style={{ marginLeft: 'auto' }}>
          <Button title="No" kind="secondary" size="sm" onPress={() => admit(s.id, m.id, false).catch(said)} />
          <Button title="Let in" size="sm" onPress={() => admit(s.id, m.id, true).catch(said)} />
        </Row>
      ) : onPress ? <Ionicons name="chevron-forward" size={18} color={t.muted} /> : null}
    </Pressable>
  );
}

/** Someone on the map: how sure and how old, and "Take me to them" (only when it is safe to say). */
export function PersonSheet({ s, m, here, onClose, onMap }: { s: LiveSession | null; m: LiveMember | null; here?: LonLat | null; onClose: () => void; onMap?: (p: LonLat) => void }) {
  const t = useTheme();
  const now = useNow(5000);
  const [more, setMore] = useState(false);
  const walking = useWalking();
  if (!s || !m) return null;
  const walk = iWalk(s, walking);
  const l = memberLine(m, now), g = goTo(m, s, now), first = m.name.split(' ')[0];
  const at: LonLat | null = m.pos ? [m.pos.lon, m.pos.lat] : null, me = here ?? mapState.userPos;
  // goTo() never gives a moving person's position: a confirmed way in, the meeting place, or where they have stopped
  const go = (p: LivePin, ask = false) => { onClose(); openDirections([p.lon, p.lat], { walk, ask, told: true, names: [p.name ?? 'The chosen spot'] }); };
  const leave = (reason?: string) => Alert.alert(`Block ${first}?`, 'You both disappear from each other’s sharing now, and invitations between you stop working. They aren’t told why.', [
    { text: 'Cancel', style: 'cancel' }, { text: reason ? 'Report and block' : 'Block', style: 'destructive', onPress: () => { onClose(); block(m.id, reason).then(() => toast(`${first} is blocked`, 'shield-checkmark'), said); } },
  ]);
  return (
    <Sheet visible onClose={onClose} title={m.name} subtitle={[l.state, l.when].filter(Boolean).join(' · ')}>
      <View style={{ paddingHorizontal: 20, gap: 14, paddingBottom: 6 }}>
        <Row gap={14}>
          <MarkerBadge marker={m.marker} color={m.color} size={56} />
          <T variant="small" style={{ flex: 1 }}>
            {m.pos ? `${m.pos.acc != null ? `Accurate to about ${fmtShort(Math.max(5, m.pos.acc))}. ` : ''}${at && me ? `${fmtKm(haversine(me, at))} from you in a straight line.` : ''}${l.fresh === 'old' ? ' No news since then: no reception, a flat battery, or they may have moved. This doesn’t mean they’re still here.' : ''}`
              : m.status === 'arrived' && s.meeting ? `At ${s.meeting.name ?? 'the meeting place'}.` : 'No location to show.'}
          </T>
        </Row>
        {g.ok ? (
          <View style={{ gap: 10 }}>
            <Row gap={12} style={{ backgroundColor: t.card, borderRadius: radius.md, padding: 14, borderWidth: 1, borderColor: t.border, alignItems: 'flex-start' }}>
              <Ionicons name={g.warn ? 'warning-outline' : 'checkmark-circle'} size={22} color={g.warn ? t.accentText : t.primary} />
              <View style={{ flex: 1, gap: 3 }}>
                <T style={{ fontWeight: '800' }}>{g.from === 'access' ? `${first} confirmed this spot` : g.from === 'meeting' ? g.pin.name ?? 'The meeting place' : 'Unconfirmed spot'}</T>
                {g.pin.note ? <T>“{g.pin.note}”</T> : null}
                {g.warn ? <T variant="small">{g.warn}</T> : null}
              </View>
            </Row>
            <Button title={`Take me to ${first}`} icon="navigate" kind="cta" size="lg" onPress={() => go(g.pin)} />
            {walk && Platform.OS !== 'ios' ? null : <Button title="Use another maps app" icon="map-outline" kind="ghost" size="sm" onPress={() => go(g.pin, true)} />}
          </View>
        ) : (
          <Row gap={10} style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 14, alignItems: 'flex-start' }}>
            <Ionicons name="information-circle-outline" size={20} color={t.primary} />
            <T style={{ flex: 1 }}>{g.why}</T>
          </Row>
        )}
        {onMap && at ? <Button title="Show on the map" icon="locate" kind="secondary" onPress={() => { onClose(); onMap(at); }} /> : null}
        {more ? (
          <Row gap={8}>
            {s.host && s.kind !== 'meet' ? <Button title="Remove" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => { onClose(); admit(s.id, m.id, false).catch(said); }} /> : null}
            <Button title="Block" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => leave()} />
            <Button title="Report" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => leave('unwanted')} />
          </Row>
        ) : <Pressable onPress={() => setMore(true)} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'center', padding: 6 }}><T variant="small" style={{ fontWeight: '700' }}>Remove, block or report</T></Pressable>}
      </View>
    </Sheet>
  );
}

const WHERE = ['Main entrance', 'Pick-up bay', 'Parking bay', 'Bus stop side', 'On the service road'];
/** Which entrance, which side, which level: the few words a map pin can't say. With anything the phone knows against the place. */
export function SpotDetails({ pin, note, onNote }: { pin: { lat: number; lon: number }; note: string; onNote: (s: string) => void }) {
  const t = useTheme();
  const [bad, setBad] = useState<SpotWarning[]>([]);
  useEffect(() => { let on = true; setBad([]); checkSpot([pin.lon, pin.lat]).then((w) => { if (on) setBad(w); }, () => {}); return () => { on = false; }; }, [pin.lat, pin.lon]);
  return (
    <View style={{ gap: 10 }}>
      {bad.map((w) => (
        <Row key={w} gap={10} style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 14, alignItems: 'flex-start' }}>
          <Ionicons name={w === 'home' ? 'home-outline' : 'warning-outline'} size={20} color={t.accentText} />
          <T style={{ flex: 1 }}>{SPOT_WARNING[w]}</T>
        </Row>
      ))}
      <Input label="Where exactly? (optional)" value={note} onChangeText={onNote} maxLength={140} placeholder="By the main entrance" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>{WHERE.map((n) => <Chip key={n} label={n} selected={note === n} onPress={() => onNote(note === n ? '' : n)} />)}</ScrollView>
    </View>
  );
}

/** Is this phone recording a walk (one you started, not a guess)? */
const useWalking = () => useApp((x) => x.recording?.state === 'recording' && !x.recording.auto && x.recording.activity === 'walk');

/** Is the meet-up waiting for this person's yes, or for "We've met"? Then that is the page's one yellow button. */
export const meetingAsks = (s: LiveSession) => s.kind === 'meet' && ((s.suggestion ? !s.suggestion.mine : !!s.meeting && !s.agreed && !s.host) || s.members.some((m) => m.status === 'arrived'));

/** Meet Up: the place both people agree on, the way there for how you travel, and "I'm here". */
export function MeetingCard({ s, busy, act, onSuggest }: { s: LiveSession; busy: boolean; act: (p: Promise<unknown>, done?: string) => void; onSuggest: () => void }) {
  const t = useTheme();
  const me = s.members.find((m) => m.me), other = s.members.find((m) => !m.me), walk = iWalk(s, useWalking());
  const driving = useApp((x) => x.recording?.state === 'recording' && !x.recording.auto && x.recording.activity !== 'walk');
  const name = other?.name ?? 'the other person', first = name.split(' ')[0];
  const sug = s.suggestion, m = s.meeting;
  const place = (p: LivePin) => <View style={{ flex: 1, gap: 2 }}><T style={{ fontWeight: '800', fontSize: 17 }}>{p.name ?? 'The chosen spot'}</T>{p.note ? <T>“{p.note}”</T> : null}</View>;
  const go = (p: LivePin, ask = false) => { openDirections([p.lon, p.lat], { walk, ask, told: true, names: [p.name ?? 'The chosen spot'] }); };
  const here = me?.status === 'arrived', there = other?.status === 'arrived';
  return (
    <Card style={{ gap: 12 }}>
      {m ? (
        <>
          <Row gap={12} style={{ alignItems: 'flex-start' }}><Ionicons name="flag" size={22} color={t.primary} style={{ marginTop: 2 }} />{place(m)}</Row>
          <T variant="small">{here && there ? 'You’re both here.' : there ? `${first} is there.` : here ? `You’re here. ${first} is still on the way.` : s.agreed ? 'You’ve both agreed to this place.' : s.host ? (other ? `Waiting for ${first} to say yes to this place` : 'They’ll be asked to say yes to this place') : `${first} suggested this place`}</T>
          {!s.agreed && !s.host && !sug ? <Row gap={10}><Button title="Works for me" icon="checkmark" kind="cta" style={{ flex: 1 }} disabled={busy} onPress={() => act(agreeSpot(s.id, m), 'Agreed')} /><Button title="Somewhere else" kind="secondary" style={{ flex: 1 }} onPress={onSuggest} /></Row> : null}
        </>
      ) : <Button title="Choose where to meet" icon="flag" onPress={onSuggest} />}
      {sug ? (
        <View style={{ gap: 10, borderTopWidth: 1, borderColor: t.border, paddingTop: 12 }}>
          <T variant="label">{sug.mine ? `Waiting for ${first}’s yes` : `${first} suggests instead`}</T>
          {place(sug)}
          {sug.mine ? <Button title="Take it back" kind="ghost" size="sm" onPress={() => act(declineSpot(s.id))} />
            : <Row gap={10}><Button title="Works for me" icon="checkmark" kind="cta" style={{ flex: 1 }} disabled={busy} onPress={() => act(agreeSpot(s.id, sug), 'Agreed')} /><Button title="No, keep ours" kind="secondary" style={{ flex: 1 }} onPress={() => act(declineSpot(s.id))} /></Row>}
        </View>
      ) : null}
      {m && !here && (s.agreed || s.host) && (!sug || sug.mine) ? (
        <Row gap={10}>
          <Button title={walk ? 'Walk there' : 'Drive there'} icon={walk ? 'walk' : 'navigate'} style={{ flex: 1 }} onPress={() => go(m)} />
          {other ? <Button title="I’m here" icon="location" kind="secondary" style={{ flex: 1 }} disabled={busy} onPress={() => act(arrive(s.id), `${first} can see you’ve arrived`)} /> : null}
        </Row>
      ) : null}
      {m && !here && s.agreed && me?.sharing && driving && !(s.pickup && (s.pickup === 'host_rides') === s.host) ? <Button title="I’ve parked, walk the rest" icon="walk" kind="secondary" disabled={busy} onPress={() => act(parkAndWalk().then((r) => { if (!r.ok) throw new Error(r.reason ?? 'walk'); }), 'Drive saved. Now recording your walk.')} /> : null}
      {m && !here && (s.agreed || s.host) && !(walk && Platform.OS !== 'ios') ? <Button title="Use another maps app" icon="map-outline" kind="ghost" size="sm" onPress={() => go(m, true)} /> : null}
      {here || there ? <Button title={s.pickup ? (walk ? 'I’m in the car' : `Picked up ${first}`) : 'We’ve met'} icon="checkmark-circle" kind={sug && !sug.mine ? 'secondary' : 'cta'} size="lg" disabled={busy} onPress={() => { doneMeeting(s.id).then(() => { toast('All done. Sharing has ended for both of you.', 'checkmark-circle'); router.dismissTo('/'); }, said); }} /> : null}
      {m && !sug && (s.agreed || s.host) && !here ? <Pressable onPress={onSuggest} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'center', padding: 4 }}><T variant="small" style={{ fontWeight: '700' }}>{other ? 'Suggest another place' : 'Change the place'}</T></Pressable> : null}
    </Card>
  );
}

/** While driving, these screens step aside: Stop stays within reach. */
export function EyesOnRoad({ children }: { children?: ReactNode }) {
  const t = useTheme();
  const s = useLive();
  const on = s.sessions.some((x) => x.members.some((m) => m.me && m.sharing));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16 }}>
      <Ionicons name="car-sport" size={52} color={t.primary} />
      <T variant="h2" center>Eyes on the road</T>
      <T center>This is for passengers, or once you’re parked.{on ? ' Your sharing carries on by itself.' : ''}</T>
      {on ? <Button title="Stop sharing" kind="cta" size="xl" icon="eye-off" onPress={() => { stopAll().catch(() => {}); }} /> : null}
      <Button title="Back to the map" kind="secondary" size="lg" onPress={() => router.dismissTo('/')} />
      {children}
    </ScrollView>
  );
}

/** Private live-test builds only: the test server's own sign-in, made up for the test. Not the family account. */
export function TesterGate() {
  const t = useTheme();
  const [name, setName] = useState(''), [word, setWord] = useState(''), [busy, setBusy] = useState(false);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
      <T variant="display" center>Private live test</T>
      <T center>Use the made-up test name and password you were given, not your own account. Only sharing uses it. Your journeys, account and backup don’t change.</T>
      <Input label="Test name" value={name} onChangeText={setName} autoCapitalize="none" autoCorrect={false} placeholder="tester-one" />
      <Input label="Test password" value={word} onChangeText={setWord} secureTextEntry autoCapitalize="none" autoCorrect={false} />
      <Button title="Sign in to the test" kind="cta" size="lg" loading={busy} disabled={busy || !name.trim() || !word.trim()} onPress={() => { setBusy(true); signInTester(name, word).catch(said).finally(() => setBusy(false)); }} />
      <Button title="Not now" kind="ghost" onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} />
    </ScrollView>
  );
}
/** A live-test build, and nobody signed in to the test yet. */
export const useNeedsTester = () => { const s = useLive(); return !!LIVE_TEST && !s.tester; };

/** Asked once, before the first use. Younger accounts keep the no-live-sharing rule. */
export function AdultGate() {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ flexGrow: 1, padding: 24, gap: 16, justifyContent: 'center' }}>
      <Ionicons name="shield-checkmark" size={52} color={t.primary} style={{ alignSelf: 'center' }} />
      <T variant="display" center>You’re in control</T>
      <T center>Only people you invite can see you, only while it’s on. It ends by itself, Stop works at once, and old locations aren’t kept.</T>
      <T variant="small" center>For now, live sharing is for people 18 or over. It isn’t an emergency service.</T>
      <Button title="I’m 18 or over" kind="cta" size="lg" loading={busy} disabled={busy} onPress={() => { setBusy(true); confirmAdult().catch(said).finally(() => setBusy(false)); }} />
      <Button title="Not for me" kind="ghost" onPress={() => (router.canGoBack() ? router.back() : router.dismissTo('/'))} />
    </ScrollView>
  );
}

/** The trial, and this phone hasn't been told where home is. */
export const useNeedsHome = () => { const s = useLive(); return LIVE_PILOT && !s.home; };
/**
 * Asked in the trial: a phone with few trips on it can't know where home is, and nobody is to be seen there. Whatever it finds
 * is shown on a map first: "I'm home now" pressed somewhere else would hide the wrong place, and show the right one.
 */
export function HomeGate({ onNot, onDone }: { onNot?: () => void; /** home was there already, and is being changed */ onDone?: () => void }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false), [finding, setFinding] = useState(false), [at, setAt] = useState<{ p: LonLat; name: string } | null>(null);
  if (at) return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <HomeMap at={at.p} onMove={(p) => setAt({ ...at, p })} />
      <View style={{ padding: 20, gap: 12 }}>
        <T variant="h2" center>Is home here?</T>
        <T center>Tap the map to move it.</T>
        <Button title="Yes, that’s home" kind="cta" size="lg" loading={busy} disabled={busy} onPress={() => { setBusy(true); setLiveHome(at.p, at.name).then(() => onDone?.(), said).finally(() => setBusy(false)); }} />
        <Button title="No, go back" kind="ghost" disabled={busy} onPress={() => setAt(null)} />
      </View>
    </View>
  );
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ flexGrow: 1, padding: 24, gap: 16, justifyContent: 'center' }}>
      <Ionicons name="home" size={52} color={t.primary} style={{ alignSelf: 'center' }} />
      <T variant="display" center>Where’s home?</T>
      <T center>Sharing ends by itself before you’re near it. It’s kept on this phone only.</T>
      <Button title="I’m home now" kind="cta" size="lg" loading={busy} disabled={busy} onPress={() => { setBusy(true); whereIAm().then((p) => { if (p) setAt({ p, name: '' }); else Alert.alert('Not sure where you are', 'Try near a window, or find it on the map.'); }, said).finally(() => setBusy(false)); }} />
      <Button title="Find it" icon="search" kind="secondary" size="lg" disabled={busy} onPress={() => setFinding(true)} />
      <Button title="Not now" kind="ghost" onPress={onNot ?? (() => (router.canGoBack() ? router.back() : router.dismissTo('/')))} />
      <EndSheet which={finding ? 'spot' : null} near={mapState.userPos ?? mapState.center} title="Where’s home?" subtitle="" onClose={() => setFinding(false)} onPick={(e) => { setFinding(false); if (e) setAt({ p: e.lonlat, name: e.name }); }} />
    </ScrollView>
  );
}
