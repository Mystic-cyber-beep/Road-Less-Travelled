import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { When, WhenInput, readWhen, whenOf } from '../../components/TripForms';
import { Button, Chip, IconButton, Row, T } from '../../components/ui';
import { LegPart, MODE_INFO, Mode, RIDES, howWords, stretchAt } from '../../core/tripStory';
import { clockAt } from '../../core/tripTime';
import { TripLeg, TripStory, removeEvent, savePart, useStory } from '../../services/tripStories';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';

/** Part of a recorded journey was a bus, a train or a ferry: which, and from when to when. The app only offers the times. */
export default function PartScreen() {
  const { trip, journey, at } = useLocalSearchParams<{ trip: string; journey: string; at?: string }>();
  const { story, ready } = useStory(trip), t = useTheme();
  const leg = story?.legs.find((l) => l.journeyId === journey) ?? null;
  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!story || !leg || leg.start == null || leg.end == null || leg.points.length < 2) return <View style={{ flex: 1, backgroundColor: t.bg, padding: 16 }}><T>There is no recorded route here to mark.</T></View>;
  return <Form trip={trip} story={story} leg={leg} at={at ? Number(at) : null} />;
}

function Form({ trip, story, leg, at }: { trip: string; story: TripStory; leg: TripLeg; at: number | null }) {
  const t = useTheme(), tz = leg.startTz, all: [number, number] = [leg.start!, leg.end!], here = at != null ? stretchAt(leg, story.stops.filter((s) => s.journeyId === leg.journeyId), at) : null;
  const [mode, setMode] = useState<Mode | null>(null), [span, setSpan] = useState(here ?? all);
  const [w1, setW1] = useState<When>(whenOf(span[0], tz)), [w2, setW2] = useState<When>(whenOf(span[1], tz));
  useEffect(() => { setW1(whenOf(span[0], tz)); setW2(whenOf(span[1], tz)); }, [span]);
  // the exact recorded moment, unless the time was really changed
  const time = (w: When, was: number) => { const x = whenOf(was, tz); return x.day === w.day && x.clock === w.clock ? was : readWhen(w, tz); };
  const a = time(w1, span[0]), b = time(w2, span[1]), order = a != null && b != null && b - a < 60_000, outside = !order && a != null && b != null && (b <= all[0] || a >= all[1]);
  const is = (x: [number, number]) => span[0] === x[0] && span[1] === x[1], range = (x: { start: number; end: number }) => `${clockAt(x.start, tz)} to ${clockAt(x.end, tz)}`;
  const save = async () => { if (!mode || a == null || b == null) return; await savePart(trip, leg.journeyId!, { start: Math.max(a, all[0]), end: Math.min(b, all[1]), mode, role: 'passenger' }); toast(`Marked: ${howWords(mode, 'passenger').toLowerCase()}.`, 'checkmark-circle'); router.back(); };
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 56 }} keyboardShouldPersistTaps="handled">
      <T variant="small">Only you know this, so the app doesn’t guess. It changes the story only: the journey itself stays as it was recorded.</T>
      <View style={{ gap: 8 }}>
        <T variant="label">What were you on?</T>
        <Row style={{ flexWrap: 'wrap' }} gap={8}>{[...RIDES, 'walk' as const].map((m) => <Chip key={m} label={MODE_INFO[m].label} icon={MODE_INFO[m].icon as any} selected={mode === m} onPress={() => setMode(m)} />)}</Row>
      </View>
      <View style={{ gap: 8 }}>
        <T variant="label">Which part?</T>
        <Row style={{ flexWrap: 'wrap' }} gap={8}>
          {here && !(here[0] === all[0] && here[1] === all[1]) ? <Chip label={`This stretch, ${range({ start: here[0], end: here[1] })}`} selected={is(here)} onPress={() => setSpan(here)} /> : null}
          <Chip label={`All of it, ${range({ start: all[0], end: all[1] })}`} selected={is(all)} onPress={() => setSpan(all)} />
        </Row>
      </View>
      <WhenInput label="Got on" value={w1} onChange={setW1} bad={a === undefined} />
      <WhenInput label="Got off" value={w2} onChange={setW2} bad={b === undefined} />
      {order ? <T variant="small" color={t.danger}>It needs to last at least a minute.</T> : outside ? <T variant="small" color={t.danger}>{`This journey was recorded from ${range({ start: all[0], end: all[1] })}.`}</T> : null}
      <Button title={mode ? 'Save' : 'Choose what you were on'} size="lg" disabled={!mode || a == null || b == null || order || outside} onPress={save} />
      {leg.parts?.length ? (
        <View style={{ gap: 8 }}>
          <T variant="label">Marked so far</T>
          {leg.parts.map((p: LegPart) => (
            <Row key={p.id} style={{ backgroundColor: t.card, borderRadius: 14, borderWidth: 1, borderColor: t.border, paddingLeft: 14, paddingVertical: 6, paddingRight: 6 }}>
              <T style={{ flex: 1, fontWeight: '700' }}>{`${howWords(p.mode, p.role)}, ${range(p)}`}</T>
              <IconButton icon="trash-outline" label={`Take away: ${howWords(p.mode, p.role)}, ${range(p)}`} bg={t.cardAlt} onPress={() => removeEvent(p.id)} />
            </Row>
          ))}
        </View>
      ) : null}
    </KeyboardScroll>
  );
}
