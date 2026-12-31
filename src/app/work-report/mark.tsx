import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Foot, useSaid } from '../../components/WorkForms';
import { BigRow, Button, Card, Chip, Divider, Row, T, ToggleRow } from '../../components/ui';
import { PURPOSES, Purpose, isPurpose } from '../../core/purpose';
import { dayAt, phoneZone } from '../../core/tripTime';
import { fmtKm } from '../../core/units';
import { shortDay, timeAt } from '../../core/workReport';
import { Marked, markWork, recentTrips, reportPrefs } from '../../services/workReport';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';

/** Every recent trip by day, with one switch each: work or not. Only this screen shows trips that weren't work. */
export default function MarkWork() {
  const t = useTheme(), version = useApp((s) => s.dataVersion), auto = useApp((s) => s.purposePrefs.defaultPurpose === 'work');
  const [rows, setRows] = useState<Marked[] | null>(null), [jobs, setJobs] = useState<Record<string, string>>({}), [job, setJob] = useState<string | null>(null), [tz, setTz] = useState(phoneZone());
  const was = useRef<Record<string, Purpose | null>>({});
  const [said, say] = useSaid();
  const turn = useRef(0), saving = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current, [list, p] = await Promise.all([recentTrips(), reportPrefs()]);
    if (mine !== turn.current || saving.current) return; // it is read again when the last press is saved
    for (const x of list) if (!(x.id in was.current)) was.current[x.id] = isPurpose(x.purpose) && x.purpose !== 'work' ? x.purpose : null;
    setRows(list); setTz(p.tz ?? phoneZone());
    setJobs(Object.fromEntries(Object.entries(p.trips ?? {}).flatMap(([id, c]) => (c.job ? [[id, c.job]] : []))));
  }, []);
  useFocusEffect(useCallback(() => { load().catch(() => setRows([])); }, [load, version]));
  if (!rows) return <View style={{ flex: 1, backgroundColor: t.bg }} />;

  const set = async (list: Marked[], on: boolean) => {
    const to = new Map(list.map((x) => [x.id, on ? 'work' as const : was.current[x.id]]));
    saving.current++; setRows((now) => now && now.map((x) => (to.has(x.id) ? { ...x, purpose: to.get(x.id)! } : x))); // shown at once
    try { await markWork([...to].map(([id, p]) => ({ id, to: p })), on ? job : null); } catch { say('That didn’t save. Please try again.'); }
    if (!--saving.current) load().catch(() => {});
  };
  const days: { day: string; trips: Marked[] }[] = [];
  for (const x of rows) { const day = dayAt(x.started_at, tz), d = days[days.length - 1]; if (d?.day === day) d.trips.push(x); else days.push({ day, trips: [x] }); }
  const known = [...new Set(Object.values(jobs))].sort();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <FlatList data={days} keyExtractor={(d) => d.day} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 22 }}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <T>Switch on the trips that were for work. The rest stay yours, and never show up in a report.</T>
            {known.length ? (
              <View style={{ gap: 8 }}>
                <T variant="label">Mark them for</T>
                <Row gap={8} style={{ flexWrap: 'wrap' }}>{[null, ...known].map((j) => <Chip big key={j ?? ''} label={j ?? 'Any work'} selected={job === j} onPress={() => setJob(j)} />)}</Row>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={<T>No finished trips yet. Record one, then come back here.</T>}
        ListFooterComponent={rows.length ? <BigRow icon="repeat-outline" title={auto ? 'New trips are marked Work' : 'Mark every new trip as Work'} sub="Change what new trips are marked as" onPress={() => router.push('/purposes')} /> : undefined}
        renderItem={({ item: d }) => {
          const left = d.trips.filter((x) => !isPurpose(x.purpose));
          return (
            <View style={{ gap: 10 }}>
              <T variant="h2" header>{shortDay(d.day)}</T>
              <Card style={{ paddingVertical: 4 }}>
                {d.trips.map((x, i) => (
                  <View key={x.id}>
                    {i ? <Divider /> : null}
                    <ToggleRow icon={x.activity === 'walk' ? 'walk' : x.role === 'passenger' ? 'people' : 'car-sport'} title={`${timeAt(x.started_at, tz)} to ${timeAt(x.ended_at!, tz)}`}
                      subtitle={[fmtKm(x.distance_m, 1), x.purpose === 'work' ? jobs[x.id] ?? 'Work' : isPurpose(x.purpose) ? PURPOSES[x.purpose].label : 'Not marked yet', x.title?.trim() || null].filter(Boolean).join(' · ')}
                      value={x.purpose === 'work'} onChange={(on) => set([x], on)} />
                  </View>
                ))}
              </Card>
              {left.length > 1 ? <Button title={`Mark the other ${left.length} as work`} icon="checkmark-done" kind="secondary" onPress={() => set(left, true)} /> : null}
            </View>
          );
        }} />
      <Foot said={said}><Button title="Done" icon="checkmark" kind="cta" size="lg" onPress={() => router.back()} /></Foot>
    </View>
  );
}
