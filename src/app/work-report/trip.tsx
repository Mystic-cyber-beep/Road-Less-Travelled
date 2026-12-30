import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { ZonePick } from '../../components/TripForms';
import { Button, Card, Input, Section, T } from '../../components/ui';
import { ReportTrip, TRAVEL, tripFacts, tripNotes, when } from '../../core/workReport';
import { Purpose } from '../../core/purpose';
import { setPurpose } from '../../services/journal';
import { changeTrip, review } from '../../services/workReport';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';

/** One work trip: leave it out, say it wasn't work, add a note, or set the time zone it finished in. */
export default function WorkTrip() {
  const { id } = useLocalSearchParams<{ id: string }>(), t = useTheme();
  const [x, setX] = useState<ReportTrip | null | undefined>(undefined), [out, setOut] = useState(false), [note, setNote] = useState(''), [zones, setZones] = useState(false), [tz, setTz] = useState('UTC');
  const load = async (first?: boolean) => {
    const r = await review('shift', null, { trip: id }).catch(() => null);
    const trip = r?.all.trips.find((y) => y.id === id) ?? null;
    if (r) setTz(r.tz);
    setX(trip); setOut(!!r?.prefs.trips?.[id]?.out);
    if (first && trip) { setNote(trip.note ?? ''); setZones(trip.startTz !== trip.endTz); }
  };
  useEffect(() => { load(true); }, [id]);
  if (x === undefined) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!x) return <View style={{ padding: 24 }}><T>This trip isn’t one of your work trips now.</T></View>;

  const notWork = async (p: Purpose) => { await setPurpose(id, p); toast('Taken out of your work reports. It’s still in Journeys.', 'checkmark-circle'); router.back(); };
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: 6 }}>
        <T variant="displaySm">{when(x, tz)}</T>
        <T>{TRAVEL[x.travel]}</T>
        {tripFacts(x).map(([a, b]) => <T key={a}><T color={t.muted}>{a}: </T><T style={{ fontWeight: '700' }}>{b}</T></T>)}
        {tripNotes(x, tz).map((n) => <T key={n} color={t.accentText}>{n}</T>)}
      </Card>
      <T variant="small" style={{ marginTop: 8 }}>The recording itself never changes here, only what goes in your reports.</T>

      <View style={{ gap: 10, marginTop: 16 }}>
        <Button title={out ? 'Put it back in my reports' : 'Leave it out of my reports'} icon={out ? 'add-circle-outline' : 'remove-circle-outline'} kind={out ? 'primary' : 'secondary'}
          onPress={async () => { await changeTrip(id, { out: !out }); router.back(); }} />
        <Button title="Open the journey" icon="map-outline" kind="ghost" onPress={() => router.push(`/journey/${id}`)} />
      </View>

      <Section title="Wasn’t it for work?">
        <View style={{ gap: 10 }}>
          <T>Change what it was for. It then leaves your work reports and stays in Journeys.</T>
          <Button title="It was everyday" icon="cafe-outline" kind="secondary" onPress={() => notWork('everyday')} />
          <Button title="It was an adventure" icon="compass-outline" kind="secondary" onPress={() => notWork('adventure')} />
        </View>
      </Section>

      <Section title="A note on this trip">
        <View style={{ gap: 6 }}>
          <Input value={note} maxLength={300} multiline placeholder="e.g. Road closed, went the long way" accessibilityLabel="A note on this trip" style={{ minHeight: 76, textAlignVertical: 'top' }}
            onChangeText={(v) => { setNote(v); changeTrip(id, { note: v }).catch(() => {}); }} />
          <T variant="small">Printed on the report. Please leave out other people’s names, health and addresses.</T>
        </View>
      </Section>

      <Section title="Crossed into another time zone?">
        {zones ? (
          <View style={{ gap: 14 }}>
            <ZonePick big label="It started on" tz={x.startTz} onChange={async (z) => { await changeTrip(id, { startTz: z, endTz: x.endTz }); load(); }} />
            <ZonePick big label="It finished on" tz={x.endTz} onChange={async (z) => { await changeTrip(id, { endTz: z }); load(); }} />
          </View>
        ) : <Button title="Set the clocks for this trip" icon="time-outline" kind="secondary" onPress={() => setZones(true)} />}
      </Section>
    </KeyboardScroll>
  );
}
