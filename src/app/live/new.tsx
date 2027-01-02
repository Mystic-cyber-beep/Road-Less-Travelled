import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { AdultGate, EyesOnRoad, HomeGate, PreviewNote, SpotDetails, TesterGate, said, sendInvite, useNeedsHome, useNeedsTester } from '../../components/LiveParts';
import { EndSheet } from '../../components/PlanEndsPicker';
import { Button, Card, Chip, Divider, Input, T, ToggleRow, ListItem } from '../../components/ui';
import { LIVE_PILOT } from '../../config/release';
import { KIND_LABEL, LENGTHS as USUAL, LiveKind, PILOT_LENGTHS, Pickup } from '../../core/live';
import { useDriverLocked } from '../../hooks/useDriverLocked';
import { checkLive, createSession, liveState, mayStart, useLive, whereIAm } from '../../services/live';
import { startJourney } from '../../services/tracking';
import { store, useApp } from '../../state/store';
import { mapState } from '../../state/mapState';
import { useTheme } from '../../theme';

const LENGTHS = LIVE_PILOT ? PILOT_LENGTHS : USUAL;
const TEXT: Record<LiveKind, { head: string; pin: string; pinSub: string; go: string }> = {
  share: { head: 'Someone you choose can follow this drive on their phone.', pin: 'Where you’re heading', pinSub: 'Optional. Only shown if you add it.', go: 'Start sharing' },
  meet: { head: 'Pick a spot, invite one person. Each of you decides whether to share.', pin: 'Where to meet', pinSub: 'A car park or place anyone can reach', go: 'Create meet up' },
  convoy: { head: 'Invite the group. You let each car in, and everyone switches on their own sharing.', pin: 'Where you’re all heading', pinSub: 'Optional. You can add or change it later.', go: 'Create convoy' },
};

export default function NewLive() {
  const t = useTheme();
  const p = useLocalSearchParams<{ kind?: string }>();
  const kind: LiveKind = p.kind === 'meet' || p.kind === 'convoy' ? p.kind : 'share';
  const locked = useDriverLocked();
  const s = useLive();
  const recording = useApp((x) => x.recording);
  const nav = useNavigation();
  useEffect(() => { nav.setOptions({ title: KIND_LABEL[kind] }); }, [nav, kind]);
  const [len, setLen] = useState(LENGTHS[kind][kind === 'share' ? 0 : 1]);
  const [title, setTitle] = useState('');
  const [pin, setPin] = useState<{ lat: number; lon: number; name: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [trail, setTrail] = useState(false);
  const [mine, setMine] = useState(true);
  const [as, setAs] = useState<'driver' | 'passenger' | 'walk'>('driver');
  const [note, setNote] = useState('');
  const [pickup, setPickup] = useState<Pickup | null>(null);
  const [strangers, setStrangers] = useState(false); // only the meeting place shows, until both choose otherwise
  const [busy, setBusy] = useState(false);
  const ride = (v: Pickup | null) => { setPickup(v); setAs(v === 'host_rides' ? 'walk' : 'driver'); };
  useEffect(() => { checkLive().catch(() => {}); }, []);
  const outside = useNeedsTester(), noHome = useNeedsHome();
  if (locked) return <EyesOnRoad />;
  if (outside) return <TesterGate />;
  if (!s.adult) return <AdultGate />;
  if (noHome) return <HomeGate />;
  const x = { ...TEXT[kind], ...(pickup === 'host_rides' ? { head: 'Pick a spot a car can reach. You see them drive in, they see you waiting.', pin: 'Where to pick me up', go: 'Ask for a pick-up' }
    : pickup ? { head: 'Agree on a spot they can walk to. You see each other on the way.', pin: 'Where to pick them up', go: 'Offer a pick-up' } : {}) };
  const sharing = kind === 'share' || (mine && !strangers), lengths = strangers ? LENGTHS.meet.slice(0, 2) : LENGTHS[kind];

  const go = async () => {
    setBusy(true);
    try {
      if (sharing) await mayStart(); // before a recording is begun for it
      // recording first: it is what keeps location working with the screen locked. If that fails, nothing is shared
      if (sharing && !store.get().recording) {
        const r = await startJourney(as === 'walk' ? 'passenger' : as, as === 'walk' ? 'walk' : 'drive');
        if (!r.ok) { Alert.alert('Can’t start recording', r.reason ?? 'Unknown problem', [{ text: 'Help', onPress: () => router.push('/tracking-help') }, { text: 'OK' }]); return; }
      }
      const id = await createSession({ kind, minutes: len.min, until_finish: !!len.untilFinish, title: title.trim() || null, meeting: pin ? { ...pin, note: note.trim() || null } : null, pickup, mutual: strangers, sharing, showTrail: trail });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.replace({ pathname: '/live/[id]', params: { id } });
      const made = liveState();
      if (made.mode === 'server') { const y = made.sessions.find((q) => q.id === id); if (y) sendInvite(y, made.codes[id]); }
    } catch (e) { said(e); } finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        <T style={{ fontSize: 17, lineHeight: 24 }}>{x.head}</T>
        <PreviewNote />
        {kind === 'meet' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Meet there" icon="flag" selected={!pickup} onPress={() => ride(null)} />
            <Chip label="Pick me up" icon="walk" selected={pickup === 'host_rides'} onPress={() => ride('host_rides')} />
            <Chip label="I’ll pick them up" icon="car" selected={pickup === 'host_drives'} onPress={() => ride('host_drives')} />
          </View>
        ) : null}
        <View style={{ gap: 8 }}>
          <T variant="label">For how long</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {lengths.map((l) => <Chip key={l.key} label={l.label} selected={len.key === l.key} onPress={() => setLen(l)} />)}
          </View>
          {len.untilFinish ? <T variant="small">Stops by itself when you press Finish, or after {LIVE_PILOT ? 2 : 12} hours at most.</T> : null}
        </View>
        <Card style={{ paddingVertical: 4 }}>
          <ListItem icon="flag" title={pin?.name ?? x.pin} subtitle={pin ? x.pin : x.pinSub} onPress={() => setPicking(true)}
            right={pin ? <Pressable onPress={() => setPin(null)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Remove this place"><Ionicons name="close-circle" size={20} color={t.muted} /></Pressable> : undefined} />
          {pin && kind !== 'share' ? <View style={{ paddingBottom: 14 }}><SpotDetails pin={pin} note={note} onNote={setNote} /></View> : null}
          {kind === 'meet' ? <><Divider /><ToggleRow icon="storefront" title="We don’t know each other" subtitle="Marketplace or delivery: only the meeting place shows, unless you both choose to share" value={strangers} onChange={(v) => { setStrangers(v); if (v && len.min > 120) setLen(LENGTHS.meet[1]); }} /></> : null}
          {kind !== 'share' && !strangers ? <><Divider /><ToggleRow icon="navigate" title="Share my location too" subtitle="You can switch this on or off any time" value={mine} onChange={setMine} /></> : null}
          {sharing && !LIVE_PILOT /* in the trial no trail is ever sent or kept */ ? <><Divider /><ToggleRow icon="analytics" title="Show my last stretch of road" subtitle="About 1.5 km behind you, never from home" value={trail} onChange={setTrail} /></> : null}
        </Card>
        {kind === 'convoy' ? <Input label="Name (optional)" value={title} onChangeText={setTitle} maxLength={40} placeholder="Sunday hills run" /> : null}
        {sharing && !recording ? (
          <View style={{ gap: 8 }}>
            <T variant="label">I’m</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="Driving" icon="car" selected={as === 'driver'} onPress={() => setAs('driver')} />
              <Chip label="A passenger" icon="people" selected={as === 'passenger'} onPress={() => setAs('passenger')} />
              <Chip label="On foot" icon="walk" selected={as === 'walk'} onPress={() => setAs('walk')} />
            </View>
            <T variant="small">This starts recording too, so it keeps working with your phone locked.</T>
          </View>
        ) : null}
      </ScrollView>
      <View style={{ padding: 16, paddingTop: 10, borderTopWidth: 1, borderColor: t.border, gap: 8 }}>
        <Button title={x.go} icon={kind === 'share' ? 'navigate' : 'checkmark'} kind="cta" size="lg" loading={busy} disabled={busy || (kind === 'meet' && !pin)} onPress={go} />
        <T variant="small" cap={1.3} center>{kind === 'meet' && !pin ? 'Choose where to meet first' : 'Next you choose who to invite. Stop any time with one tap.'}</T>
      </View>
      <EndSheet which={picking ? 'spot' : null} findMe={whereIAm} near={mapState.userPos ?? mapState.center} title={x.pin} subtitle={x.pinSub} onClose={() => setPicking(false)}
        onPick={(e) => { if (e) setNote(''); if (e && e.name === 'Map point') e = { ...e, name: 'Spot on the map' }; if (e) setPin({ lat: e.lonlat[1], lon: e.lonlat[0], name: e.name }); setPicking(false); }} />
    </View>
  );
}
