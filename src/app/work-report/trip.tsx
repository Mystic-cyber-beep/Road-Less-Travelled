import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { ZonePick } from '../../components/TripForms';
import { NoteInput, sayNext } from '../../components/WorkForms';
import { BigRow, BigTitle, Button, Chip, Input, Row, Section, T } from '../../components/ui';
import { ReportTrip, numbersOnly, tripFacts, tripNotes, travelWord, when } from '../../core/workReport';
import { Purpose } from '../../core/purpose';
import { setPurpose } from '../../services/journal';
import { changeTrip, review, tripClock } from '../../services/workReport';
import { useTheme } from '../../theme';

/** Fixing one work trip: a private part, leave it out, say it wasn't work, add a note, which job, or the clocks it ran on. */
export default function WorkTrip() {
  const { id } = useLocalSearchParams<{ id: string }>(), t = useTheme();
  const [x, setX] = useState<ReportTrip | null | undefined>(undefined), [out, setOut] = useState(false), [note, setNote] = useState(''), [kept, setKept] = useState(false), [zones, setZones] = useState(false), [tz, setTz] = useState('UTC');
  const [how, setHow] = useState(''), [jobs, setJobs] = useState<string[]>([]), [job, setJob] = useState<string | null>(null), [newJob, setNewJob] = useState(''), [more, setMore] = useState<'job' | 'not' | null>(null), [cut, setCut] = useState(false);
  const first = useRef(true);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current, r = await review('shift', null, { trip: id, whole: true }).catch(() => null), trip = r?.all.trips.find((y) => y.id === id) ?? null, c = r?.prefs.trips?.[id];
    if (mine !== turn.current) return;
    if (r) { setTz(r.tz); setJobs(r.jobs); }
    if (r && trip) setHow(travelWord(r.report, trip.travel));
    if (r) setKept(numbersOnly(r.report.places));
    setX(trip); setOut(!!c?.out); setJob(c?.job ?? null); setCut(!!c?.hidden?.length);
    if (first.current && trip) { first.current = false; setNote(trip.note ?? ''); setZones(trip.startTz !== trip.endTz); }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (x === undefined) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!x) return <View style={{ padding: 24 }}><T>This trip isn’t one of your work trips now.</T></View>;

  const notWork = async (p: Purpose) => { await setPurpose(id, p); sayNext('Taken out of your work reports. It’s still in Journeys.'); router.back(); };
  const pickJob = async (j: string | null) => { setJob(j); await changeTrip(id, { job: j ?? undefined }); setNewJob(''); load(); };
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <BigTitle max={30}>{when(x, tz)}</BigTitle>
      <T style={{ marginTop: 6 }}>{[how, ...tripFacts(x).filter(([a]) => a !== 'Start to finish').map(([a, b]) => (a === 'Distance recorded' ? b : `${a.toLowerCase()} ${b}`))].join(' · ')}</T>
      {tripNotes(x, tz).map((n) => <T key={n} color={t.accentText} style={{ marginTop: 6 }}>{n}</T>)}
      {out ? <T style={{ marginTop: 10, fontWeight: '700' }}>Left out of your reports.</T> : null}

      <View style={{ marginTop: 22 }}>
        <NoteInput kept={kept} label="A note on this trip" value={note} maxLength={300} placeholder="e.g. Road closed, went the long way" onChangeText={(v) => { setNote(v); changeTrip(id, { note: v }).catch(() => {}); }} />
      </View>

      <Section title="Is something wrong?">
        <T variant="small">The recording never changes, only what goes in your reports. A wrong distance can’t be typed over{kept ? '.' : ': say so in the note.'}</T>
        <BigRow icon="eye-off-outline" title={cut ? 'Change the private part' : 'Part of it was private'} sub="Take out just that part" onPress={() => router.push({ pathname: '/work-report/private', params: { id } })} />
        <BigRow icon={out ? 'add-circle-outline' : 'remove-circle-outline'} title={out ? 'Put it back' : 'Leave it out'} sub={out ? 'It goes in your reports again' : 'It stays a work trip, but isn’t in your reports'}
          onPress={async () => { await changeTrip(id, { out: !out }); router.back(); }} />
        <BigRow icon="briefcase-outline" title={job ? `Job: ${job}` : 'It was for another job'} sub="Keep two jobs in separate reports" right={null} onPress={() => setMore(more === 'job' ? null : 'job')} />
        {more === 'job' ? (
          <View style={{ gap: 12, paddingBottom: 14 }}>
            {jobs.length ? <Row gap={8} style={{ flexWrap: 'wrap' }}>{jobs.map((j) => <Chip big key={j} label={j} selected={job === j} onPress={() => pickJob(j)} />)}{job ? <Chip big label="No job" onPress={() => pickJob(null)} /> : null}</Row> : null}
            <Input label={jobs.length ? 'Another job' : 'What do you call it?'} value={newJob} onChangeText={setNewJob} maxLength={40} placeholder="e.g. Morning job" style={{ minHeight: 48 }} />
            <T variant="small">{kept ? 'The report you’ve chosen says “Job 1”, not its name.' : 'It’s printed on that job’s report, so don’t use the name of somebody you visit.'}</T>
            {newJob.trim() ? <Button title={`Use “${newJob.trim()}”`} onPress={() => pickJob(newJob.trim())} /> : null}
          </View>
        ) : null}
        <BigRow icon="swap-horizontal-outline" title="It wasn’t work" sub="It leaves your reports and stays in Journeys" right={null} onPress={() => setMore(more === 'not' ? null : 'not')} />
        {more === 'not' ? <Row gap={10} style={{ paddingBottom: 14 }}><Button title="Everyday" icon="cafe-outline" kind="secondary" style={{ flex: 1 }} onPress={() => notWork('everyday')} /><Button title="Adventure" icon="compass-outline" kind="secondary" style={{ flex: 1 }} onPress={() => notWork('adventure')} /></Row> : null}
        <BigRow icon="time-outline" title="It crossed a time zone" sub="Set the clock at each end" right={null} onPress={() => setZones(!zones)} />
        {zones ? (
          <View style={{ gap: 14, paddingBottom: 14 }}>
            <ZonePick big label="It started on" tz={x.startTz} onChange={async (z) => { await tripClock(id, { startTz: z }, x.endTz); load(); }} />
            <ZonePick big label="It finished on" tz={x.endTz} onChange={async (z) => { await tripClock(id, { endTz: z }, x.endTz); load(); }} />
          </View>
        ) : null}
        <BigRow icon="map-outline" title="See it on the map" sub="Only you see this" onPress={() => router.push(`/journey/${id}`)} />
      </Section>
    </KeyboardScroll>
  );
}
