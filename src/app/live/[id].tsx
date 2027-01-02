import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, View } from 'react-native';
import { EyesOnRoad, HomeGate, MeetingCard, SpotDetails, PersonRow, PersonSheet, PreviewNote, meetingAsks, said, sendInvite, sendWebInvite, sessionTitle, useNeedsHome } from '../../components/LiveParts';
import { Sheet } from '../../components/PinButton';
import { EndSheet } from '../../components/PlanEndsPicker';
import { Button, Card, Chip, Divider, Empty, Input, ListItem, Row, Section, T, ToggleRow } from '../../components/ui';
import { LIVE_WEB_READY } from '../../config/links';
import { LIVE_PILOT, SHOW } from '../../config/release';
import { isCome } from '../../core/comeGetMe';
import { clock, iWalk, leftLabel, seenNow, stoppedSaid } from '../../core/live';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { AREAS, endSession, extend, leaveSession, mayStart, setAccess, setMeeting, setTellBattery, liveState, startSharing, stopSharing, useLive, whereIAm } from '../../services/live';
import { useNow } from '../../services/liveUi';
import { openDirections } from '../../services/navigation';
import { startJourney } from '../../services/tracking';
import { mapState } from '../../state/mapState';
import { showOnMap } from '../../services/placeActions';
import { store, toast, useApp } from '../../state/store';
import { usePanelTheme } from '../../components/nightPanels';
import { useWords } from '../../components/CloseWithPage';

const NOTES = ['On the service road, not the highway', 'In the main car park', 'Pulled over, wide shoulder'];

export default function LiveSessionScreen() {
  const t = usePanelTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow(5000);
  const locked = useDriverLocked();
  const live = useLive();
  const recording = useApp((x) => !!x.recording);
  const s = live.sessions.find((x) => x.id === id);
  const nav = useNavigation(), called = s ? sessionTitle(s) : 'Share live';
  useEffect(() => { nav.setOptions({ title: called }); }, [nav, called]);
  const [who, setWho] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [spot, setSpot] = useState(false);
  const [next, setNext] = useState<{ lat: number; lon: number; name: string } | null>(null); // a chosen place, before its few words
  const [as, setAs] = useState<'driver' | 'passenger' | 'walk' | null>(null);
  const [note, setNote] = useState('');
  useWords(!!next || (spot && note !== (s?.members.find((m) => m.me)?.access?.note ?? '')));
  const [busy, setBusy] = useState(false);
  const noHome = useNeedsHome(), [askHome, setAskHome] = useState(false);
  if (locked) return <EyesOnRoad />;
  if (!s && live.readAt == null) return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: t.bg }}><ActivityIndicator color={t.primary} /></View>;
  if (!s || s.endsAt <= now) return <Empty icon="checkmark-circle-outline" title="This has ended" text={live.stopping ? 'It’s over on this phone. The others may have your last spot until there’s reception, for 5 minutes at most.' : `${live.endedNear ? 'You came near a private place, so sharing ended by itself. ' : ''}Nobody can see anyone’s location any more, and nothing was kept.`} action={<Button title="Back to the map" onPress={() => router.dismissTo('/')} />} />;
  if (SHOW.come && isCome(s)) return <Redirect href={{ pathname: '/live/come', params: { id: s.id } }} />;
  if (askHome && noHome) return <HomeGate onNot={() => setAskHome(false)} />;
  const me = s.members.find((m) => m.me), others = s.members.filter((m) => !m.me);
  const asked = me?.status === 'asked', watcher = s.kind === 'share' && !s.host;
  const member = others.find((m) => m.id === who) ?? null;
  const how = as ?? (iWalk(s) ? 'walk' : 'driver');
  const act = (p: Promise<unknown>, done?: string | (() => string)) => { setBusy(true); p.then(() => { if (done) toast(typeof done === 'string' ? done : done(), 'checkmark-circle'); }, said).finally(() => setBusy(false)); };
  const seen = !!me && seenNow(me, live.shown[s.id], now); // never said before a position has really gone
  const begin = async () => {
    await mayStart(); // before a recording is begun for it
    if (!store.get().recording) {
      const r = await startJourney(how === 'walk' ? 'passenger' : how, how === 'walk' ? 'walk' : 'drive');
      if (!r.ok) { Alert.alert('Can’t start recording', r.reason ?? 'Unknown problem', [{ text: 'Help', onPress: () => router.push('/tracking-help') }, { text: 'OK' }]); return; }
    }
    await startSharing(s.id);
  };
  const leaving = () => {
    const end = s.host && s.kind !== 'convoy';
    Alert.alert(end ? 'End this now?' : 'Leave now?', end ? 'It ends for everyone, and all locations are deleted.' : 'Your location is deleted straight away. The others carry on.', [
      { text: 'Cancel', style: 'cancel' }, { text: end ? 'End it' : 'Leave', style: 'destructive', onPress: () => { (end ? endSession(s.id) : leaveSession(s.id)).catch(() => {}); router.dismissTo('/'); } },
    ]);
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 36, gap: 14 }}>
      <View style={{ gap: 2 }}>
        <T style={{ fontWeight: '700' }}>{s.untilFinish && s.host ? `Until you press Finish${LIVE_PILOT ? `, ${clock(s.endsAt)} at the latest` : ''}` : `Ends at ${clock(s.endsAt)} · ${leftLabel(s.endsAt, now)}`}{live.offline ? ' · no reception just now' : ''}</T>
      </View>
      <PreviewNote />

      {asked ? (
        <Card><Row gap={12}><ActivityIndicator color={t.primary} /><T style={{ flex: 1 }}>Waiting for {s.members.find((m) => m.host)?.name ?? 'the host'} to let you in. You aren’t sharing anything.</T></Row></Card>
      ) : null}

      {!watcher && !asked && me ? (
        <Card style={{ gap: 12, backgroundColor: me.sharing ? t.header : t.card }}>
          <Row gap={12}>
            <Ionicons name={me.sharing ? 'eye' : 'eye-off'} size={24} color={me.sharing ? t.headerText : t.muted} />
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '800', fontSize: 17 }} color={me.sharing ? t.headerText : t.text}>{me.sharing ? (s.mutual && !others.some((m) => m.sharing) ? 'Your sharing is on' : seen ? 'They can see where you are' : 'Finding where you are') : live.stopping ? 'Stopping' : me.status === 'arrived' ? 'You’ve arrived. Sharing is off.' : 'Nobody can see where you are'}</T>
              <T variant="small" color={me.sharing ? t.headerMuted : t.muted}>
                {me.sharing ? (s.mutual && !others.some((m) => m.sharing) ? 'Shown only once they share too' : live.hidden ? (AREAS ? 'Not shown just now: your phone is checking' : 'Hidden for now: you’re near a private place') : !seen ? `They’ll see you once ${live.offline ? 'there’s reception' : 'it’s found'}` : others.filter((m) => m.status !== 'asked').length ? `Until ${s.untilFinish ? 'you finish' : clock(me.until ?? s.endsAt)}` : 'Once someone accepts your invitation') : live.stopping ? 'They may have your last spot until there’s reception, for 5 minutes at most' : live.endedNear ? 'Sharing ended by itself: you’re near a private place' : s.mutual ? `You only see the meeting place, and so does ${others[0]?.name ?? 'the other person'}, unless you both switch this on` : 'Only you can switch it on'}
              </T>
            </View>
          </Row>
          {!me.sharing && !recording ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="Driving" icon="car" selected={how === 'driver'} onPress={() => setAs('driver')} />
              <Chip label="A passenger" icon="people" selected={how === 'passenger'} onPress={() => setAs('passenger')} />
              <Chip label="On foot" icon="walk" selected={how === 'walk'} onPress={() => setAs('walk')} />
            </View>
          ) : null}
          {me.sharing ? <Button title="Stop sharing" icon="eye-off" kind={meetingAsks(s) ? 'paper' : 'cta'} disabled={busy} onPress={() => act(s.kind === 'share' ? endSession(s.id) : stopSharing(s.id), () => stoppedSaid(liveState().stopping))} />
            : <Button title="Share my location" icon="navigate" disabled={busy} loading={busy} onPress={() => (noHome ? setAskHome(true) : act(begin(), 'Sharing. Stop any time.'))} />}
          {me.sharing && me.pos && !me.pos.moving && !(s.kind === 'meet' && s.meeting) ? (
            <Button title={me.access ? 'Change how to reach me' : 'I’m parked: how to reach me'} icon="location" kind="secondary" size="sm" onPress={() => { setNote(me.access?.note ?? ''); setSpot(true); }} />
          ) : null}
        </Card>
      ) : null}

      {s.kind === 'meet' && me ? <MeetingCard s={s} busy={busy} act={act} onSuggest={() => setPicking(true)} /> : null}

      <Row gap={10}>
        <Button title="See the map" icon="map" style={{ flex: 1 }} kind={watcher ? 'cta' : 'primary'} onPress={() => { store.set({ mapRequest: Date.now(), mapEveryone: Date.now() }); router.dismissTo('/'); }} />
        {s.host && !(s.kind === 'meet' && others.length) ? <Button title="Invite" icon="person-add" kind="secondary" style={{ flex: 1 }} onPress={() => sendInvite(s, live.codes[s.id])} /> : null}
      </Row>

      {LIVE_WEB_READY && s.host && s.kind === 'share' && live.mode === 'server' ? <Button title="They don’t have the app" icon="globe-outline" kind="ghost" onPress={() => sendWebInvite(s)} /> : null}

      <Section title={watcher ? 'Following' : 'People'} style={{ marginTop: 6 }}>
        <Card style={{ paddingVertical: 4 }}>
          {others.length ? others.map((m, i) => <View key={m.id}>{i ? <Divider /> : null}<PersonRow s={s} m={m} now={now} onPress={m.status === 'asked' ? undefined : () => setWho(m.id)} /></View>)
            : <T variant="small" style={{ paddingVertical: 12 }}>Nobody has joined yet. Invitations are private and run out after 4 hours.</T>}
        </Card>
      </Section>

      {me?.sharing ? (
        <Card style={{ paddingVertical: 4 }}><ToggleRow icon="battery-half" title="Say if my battery gets low" subtitle="They’d see “battery low”, not how much is left" value={live.tellBattery} onChange={(v) => { setTellBattery(v).catch(() => {}); }} /></Card>
      ) : null}

      {s.kind !== 'meet' && (s.meeting || (s.host && !asked)) ? (
        <Card style={{ paddingVertical: 4 }}>
          <ListItem icon="flag" title={s.meeting?.name ?? (s.kind === 'convoy' ? 'Add a place to regroup' : 'Add where you’re heading')} subtitle={s.meeting ? (s.meeting.note ?? 'Tap for directions') : 'Everyone sees it on the map'}
            onPress={() => (s.meeting ? openDirections([s.meeting.lon, s.meeting.lat], { walk: iWalk(s), told: true, names: [s.meeting.name ?? 'The meeting spot'] }) : setPicking(true))} />
          {s.meeting && s.host ? <><Divider /><ListItem icon="create-outline" title="Change the place" onPress={() => setPicking(true)} /></> : null}
        </Card>
      ) : null}

      <Row gap={10}>
        {s.host && !s.untilFinish && s.endsAt < s.maxEndsAt - 60_000 ? <Button title="30 min longer" icon="time-outline" kind="secondary" style={{ flex: 1 }} disabled={busy} onPress={() => act(extend(s.id, 30))} /> : null}
        <Button title={s.host && s.kind !== 'convoy' ? 'End for everyone' : 'Leave'} icon="exit-outline" kind="secondary" style={{ flex: 1 }} onPress={leaving} />
      </Row>
      {s.host && s.kind === 'convoy' ? <T variant="small" center>If you stay longer, each person still decides for themselves.</T> : null}

      <PersonSheet s={member ? s : null} m={member} onClose={() => setWho(null)} onMap={(p) => showOnMap({ at: p }) /* they are on the map already, with their name */} />
      <EndSheet which={picking ? 'spot' : null} findMe={whereIAm} near={mapState.userPos ?? mapState.center} title="Where to meet" subtitle="Somewhere public with room to stop" onClose={() => setPicking(false)}
        onPick={(e) => { setPicking(false); if (e) { setNote(''); setNext({ lat: e.lonlat[1], lon: e.lonlat[0], name: e.name === 'Map point' ? 'Spot on the map' : e.name }); } }} />
      <Sheet visible={!!next} onClose={() => setNext(null)} title={next?.name ?? ''} subtitle="Somewhere public that’s easy to find and safe to stop">
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 14, paddingBottom: 6 }} keyboardShouldPersistTaps="handled">
          {next ? <SpotDetails pin={next} note={note} onNote={setNote} /> : null}
          <Button title={s.kind === 'meet' && others.length ? 'Suggest this place' : 'Use this place'} icon="flag" kind="cta" onPress={() => { if (!next) return; const p = { ...next, note: note.trim() || null }; setNext(null); act(setMeeting(s.id, p), s.kind === 'meet' && others.length ? 'Suggested. It changes when they say yes.' : 'Everyone can see it'); }} />
        </ScrollView>
      </Sheet>
      <Sheet visible={spot} onClose={() => setSpot(false)} title="How to reach you" subtitle="Two roads can sit very close together. A few words help.">
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 12, paddingBottom: 6 }} keyboardShouldPersistTaps="handled">
          <Input value={note} onChangeText={setNote} maxLength={140} placeholder="On the service road, not the highway" accessibilityLabel="How to reach you" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{NOTES.map((n) => <Chip key={n} label={n} selected={note === n} onPress={() => setNote(n)} />)}</View>
          <Button title="Yes, I’m parked safely here" icon="checkmark" kind="cta" onPress={() => { const p = me?.pos; if (!p) return; setSpot(false); act(setAccess(s.id, { lat: p.lat, lon: p.lon, name: 'Confirmed spot', note: note.trim() || null }), 'They can find you now'); }} />
          {me?.access ? <Button title="Remove it" kind="ghost" onPress={() => { setSpot(false); act(setAccess(s.id, null)); }} /> : null}
        </ScrollView>
      </Sheet>
    </ScrollView>
  );
}
