import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { NotReady } from '../../components/NotReady';
import { EndSheet } from '../../components/PlanEndsPicker';
import { When, WhenInput, ZonePick, readWhen, whenOf } from '../../components/TripForms';
import { Button, Chip, Input, ListItem, Row, T } from '../../components/ui';
import { MODES, MODE_INFO, Mode, Spot, travelOf } from '../../core/tripStory';
import { TripLeg, TripStory, correctLeg, removeEvent, saveLeg, useStory } from '../../services/tripStories';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';

/** Correct a recorded leg, or enter one that wasn't recorded (a flight, a bus). */
export default function LegScreen() {
  const { trip, leg: legId } = useLocalSearchParams<{ trip: string; leg?: string }>();
  const { story, failed, again } = useStory(trip), t = useTheme(), nav = useNavigation();
  const leg = story?.legs.find((l) => l.id === legId) ?? null;
  const [first, setFirst] = useState<{ story: TripStory; leg: TripLeg | null } | null>(null);
  useEffect(() => { if (story && !first && (!legId || leg)) setFirst({ story, leg }); }, [story, leg]);
  useEffect(() => { nav.setOptions({ title: !legId ? 'Add a leg' : leg?.source === 'manual' ? 'Edit this leg' : 'Correct this leg' }); }, [nav, legId, leg?.source]);
  if (failed && !first) return <NotReady again={again} />;
  if (!first) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  return first.leg && first.leg.source !== 'manual' ? <Recorded trip={trip} leg={first.leg} /> : <ByHand trip={trip} tz={first.story.info.tz} leg={first.leg} />;
}

const page = { padding: 16, gap: 16, paddingBottom: 56 } as const;
function Modes({ value, onChange, of = MODES }: { value: Mode; onChange: (m: Mode) => void; of?: readonly Mode[] }) {
  return <Row style={{ flexWrap: 'wrap' }} gap={8}>{of.map((m) => <Chip key={m} label={MODE_INFO[m].label} icon={MODE_INFO[m].icon as any} selected={value === m} onPress={() => onChange(m)} />)}</Row>;
}
function Role({ mode, role, onChange }: { mode: Mode; role: 'driver' | 'passenger'; onChange: (r: 'driver' | 'passenger') => void }) {
  if (travelOf(mode, 'driver') !== 'driving') return null;
  return <View style={{ gap: 8 }}><T variant="label">Who drove?</T><Row gap={8}><Chip label="I drove" selected={role === 'driver'} onPress={() => onChange('driver')} /><Chip label="I was a passenger" selected={role === 'passenger'} onPress={() => onChange('passenger')} /></Row></View>;
}
const remove = (leg: TripLeg, text: string) => Alert.alert('Take this out of the story?', text, [{ text: 'Cancel', style: 'cancel' }, { text: 'Take out', style: 'destructive', onPress: async () => { try { await removeEvent(leg.id); router.back(); } catch { toast('It couldn’t be taken out. Try again.', 'alert-circle-outline'); } } }]);

function Recorded({ trip, leg }: { trip: string; leg: TripLeg }) {
  const t = useTheme();
  const [mode, setMode] = useState(leg.mode), [role, setRole] = useState(leg.role), [title, setTitle] = useState(leg.title), [tz, setTz] = useState(leg.startTz);
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={page} keyboardShouldPersistTaps="handled">
      {leg.missing ? <T>This journey was deleted from Journeys, so there is nothing left to play.</T> : (
        <>
          <T variant="small">This changes the story only. The journey itself stays as it was recorded.</T>
          <Input label="Name" value={title} onChangeText={setTitle} maxLength={60} />
          <View style={{ gap: 8 }}><T variant="label">How did you travel?</T><Modes value={mode} onChange={setMode} of={MODES.filter((m) => m !== 'flight')} /></View>
          <Role mode={mode} role={role} onChange={setRole} />
          <ZonePick tz={tz} onChange={setTz} />
          <Button title="Save" size="lg" onPress={async () => { try { await correctLeg(leg.id, { mode, role, title, tz }); router.back(); } catch { toast('That didn’t save. Try again.', 'alert-circle-outline'); } }} />
          {leg.points.length > 1 && leg.journeyId ? <Button title="Only part of it was a bus, train or ferry" icon="bus-outline" kind="secondary" onPress={() => router.push({ pathname: '/trip/part', params: { trip, journey: leg.journeyId! } })} /> : null}
          <Button title="Open the journey" icon="open-outline" kind="secondary" onPress={() => router.push(`/journey/${leg.journeyId}`)} />
        </>
      )}
      <Button title="Take it out of this story" icon="remove-circle-outline" kind="ghost" onPress={() => remove(leg, 'The journey stays in Journeys.')} />
    </KeyboardScroll>
  );
}

function ByHand({ trip, tz, leg }: { trip: string; tz: string; leg: TripLeg | null }) {
  const t = useTheme();
  const [mode, setMode] = useState<Mode>(leg?.mode ?? 'flight'), [role, setRole] = useState<'driver' | 'passenger'>(leg?.role ?? 'passenger'), [done, setDone] = useState(leg?.status === 'completed');
  const [title, setTitle] = useState(leg?.title ?? ''), [no, setNo] = useState(leg?.flightNo ?? ''), [from, setFrom] = useState<Spot | null>(leg?.from ?? null), [to, setTo] = useState<Spot | null>(leg?.to ?? null);
  const [z1, setZ1] = useState(leg?.startTz ?? tz), [z2, setZ2] = useState(leg?.endTz ?? tz), [w1, setW1] = useState<When>(whenOf(leg?.start, leg?.startTz ?? tz)), [w2, setW2] = useState<When>(whenOf(leg?.end, leg?.endTz ?? tz));
  const [ask, setAsk] = useState<'from' | 'to' | null>(null), [busy, setBusy] = useState(false), pressed = useRef(false);
  const a = readWhen(w1, z1), b = readWhen(w2, z2), backwards = a != null && b != null && b <= a, flight = mode === 'flight';
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={page} keyboardShouldPersistTaps="handled">
      <Modes value={mode} onChange={setMode} />
      <Row gap={8}><Chip label="Planned" selected={!done} onPress={() => setDone(false)} /><Chip label={flight ? 'Flown' : 'Done'} selected={done} onPress={() => setDone(true)} /></Row>
      <T variant="small">{done ? (flight ? 'It is played as a dashed curve between the two airports, marked as an illustration. Flights are never tracked.' : 'It is played as a card, with no line, because no route was recorded.') : 'Plans are listed here and not played. Mark it when it has happened.'}</T>
      <Role mode={mode} role={role} onChange={setRole} />
      <View>
        <ListItem icon="location-outline" title={from?.name ?? (flight ? 'From which airport?' : 'From where?')} subtitle={from ? 'From' : 'Optional'} onPress={() => setAsk('from')} />
        <ListItem icon="flag-outline" title={to?.name ?? (flight ? 'To which airport?' : 'To where?')} subtitle={to ? 'To' : 'Optional'} onPress={() => setAsk('to')} />
      </View>
      {flight ? <Input label="Flight number (optional)" value={no} onChangeText={setNo} maxLength={12} autoCapitalize="characters" autoCorrect={false} /> : null}
      <WhenInput label="Leaves (optional)" value={w1} onChange={setW1} bad={a === undefined} />
      <ZonePick tz={z1} onChange={setZ1} label="Leaving time is in" />
      <WhenInput label="Arrives (optional)" value={w2} onChange={setW2} bad={b === undefined} />
      <ZonePick tz={z2} onChange={setZ2} label="Arriving time is in" />
      {backwards ? <T variant="small" color={t.danger}>It arrives before it leaves. Check the times, and which place each one is for.</T> : null}
      <Input label="Name (optional)" value={title} onChangeText={setTitle} maxLength={60} placeholder={from && to ? `${from.name} to ${to.name}` : 'e.g. Flight to Bali'} />
      <Button title="Save" size="lg" disabled={a === undefined || b === undefined || backwards} loading={busy} onPress={async () => {
        if (pressed.current) return;
        pressed.current = true; setBusy(true);
        try { await saveLeg(trip, { mode, role: flight ? 'passenger' : role, status: done ? 'completed' : 'planned', title: title.trim() || (from && to ? `${from.name} to ${to.name}` : ''), note: leg?.note, flightNo: flight ? no : null, from, to, start: a ?? null, end: b ?? null, startTz: z1, endTz: z2 }, leg?.id); router.back(); }
        catch { toast('That didn’t save. Try again.', 'alert-circle-outline'); pressed.current = false; setBusy(false); }
      }} />
      {leg ? <Button title="Take it out of this story" icon="remove-circle-outline" kind="ghost" onPress={() => remove(leg, 'You can enter it again later.')} /> : null}
      <EndSheet which={ask ? 'spot' : null} title={ask === 'from' ? 'From where?' : 'To where?'} near={from?.lonlat ?? null} onClose={() => setAsk(null)}
        onPick={(e) => { if (e) (ask === 'from' ? setFrom : setTo)({ name: e.name, lonlat: e.lonlat }); setAsk(null); }} />
    </KeyboardScroll>
  );
}
