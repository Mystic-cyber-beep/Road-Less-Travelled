import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { Foot, sayNext, useSaid } from '../../components/WorkForms';
import { Ticks, TravelTicks } from '../../components/WorkTravel';
import { Time } from '../../components/WorkTime';
import { BigRow, BigTitle, Button, Card, Chip, Input, Row, T, ToggleRow } from '../../components/ui';
import { dayAt, isZone, phoneZone } from '../../core/tripTime';
import { NOT_A, ReportPrefs, dur, shortDay, timeAt } from '../../core/workReport';
import { ClientTime, wayFor } from '../../core/workClients';
import { SHIFT_RULES, Shift, hoursOf, overlap, shiftProblem, spanOf } from '../../core/workShift';
import { around, removeShift, reportPrefs, saveShift, tickTravel } from '../../services/workReport';
import { useTheme } from '../../theme';

/** When a shift started and finished, and its unpaid breaks. Offered from the first and last trip, settled by the person. */
export default function Hours() {
  const { id, from, to, ask, job: asked } = useLocalSearchParams<{ /** a long time with nothing in it: the times are only offered */ ask?: string; id?: string; from?: string; to?: string; job?: string }>(), t = useTheme();
  const [tz, setTz] = useState<string | null>(null), [others, setOthers] = useState<Shift[]>([]), [jobs, setJobs] = useState<string[]>([]), [job, setJob] = useState<string | null>(asked || null);
  const [start, setStart] = useState<number | null | undefined>(from && !ask ? Number(from) : null), [end, setEnd] = useState<number | null | undefined>(to && !ask ? Number(to) : null);
  const [breakMin, setBreak] = useState(''), [other, setOther] = useState(false), [near, setNear] = useState<Awaited<ReturnType<typeof around>> | null>(null), [busy, setBusy] = useState(false), [said, say] = useSaid(), [holiday, setHoliday] = useState(false);
  const [clients, setClients] = useState<ClientTime[]>([]), [prefs, setPrefs] = useState<ReportPrefs>({}), [ticks, setTicks] = useState<Record<string, Ticks>>({});

  useEffect(() => {
    reportPrefs().then((p) => {
      const mine = p.shifts?.find((x) => x.id === id);
      if (mine) { const m = Math.round(mine.breakMs / 60_000); setStart(mine.start); setEnd(mine.end); setBreak(String(m)); setOther(!SHIFT_RULES.breaks.includes(m)); setJob(mine.job ?? null); setHoliday(!!mine.holiday); }
      setClients(p.clients ?? []); setPrefs(p);
      setOthers((p.shifts ?? []).filter((x) => x.id !== id));
      setJobs([...new Set([...Object.values(p.trips ?? {}).map((x) => x.job), ...(p.shifts ?? []).map((x) => x.job)].filter((x): x is string => !!x))].sort());
      setTz(isZone(p.tz) ? p.tz : phoneZone());
    }, () => setTz(phoneZone()));
  }, [id]);
  useEffect(() => {
    let on = true;
    if (start && end && end > start) around(start, end, job).then((x) => { if (on) setNear(x); }, () => {}); else setNear(null);
    return () => { on = false; };
  }, [start, end, job]);

  if (!tz) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const mins = breakMin.trim() === '' ? 0 : /^\d{1,4}$/.test(breakMin.trim()) ? Number(breakMin) : NaN;
  const now = start && end ? { id, start, end, breakMs: mins * 60_000 } : null, wrong = now ? (Number.isNaN(mins) ? 'break' : shiftProblem(now, others)) : null, good = now && !wrong;
  const PROBLEM = {
    order: 'The finish needs to be after the start. If it ended the next day, change the finish date.', long: 'That’s more than three days. Is one of the dates wrong?',
    break: 'The break needs to be in minutes, and shorter than the shift.', overlap: 'You already have hours in that time. Change those instead, so nothing is counted twice.',
  };
  // a set time: as it was for a visit already ticked, else how they're paid now, else what was typed before they were asked
  const setFor = (c: ClientTime) => { const had = c.there || c.home || 0, w = c.travel ?? (had ? undefined : wayFor(prefs, c.who)); return { way: w, min: w ? (w.by === 'set' ? w.min : 0) : had || prefs.travel?.[c.who] || 0, visit: w?.by === 'set' && w.per === 'visit' }; };
  const save = async () => {
    if (!now) return;
    setBusy(true);
    try { await saveShift({ ...now, job: job ?? undefined, holiday }); if (Object.keys(ticks).length) await tickTravel(Object.fromEntries(Object.entries(ticks).map(([k, v]) => { const c = clients.find((x) => x.id === k); return [k, { ...v, way: c && setFor(c).way }]; }))); sayNext('Hours saved.'); router.back(); } catch { say('That didn’t save. Please try again.'); setBusy(false); }
  };
  // each client in these hours who has a travel time: ticked before the shift, or after it
  const trips = good ? clients.filter((c) => overlap(c, now) > 0 && setFor(c).min) : [];
  const first = near?.trips.length ? Math.min(...near.trips.map((x) => x.start)) : null, last = near?.trips.length ? Math.max(...near.trips.map((x) => x.end)) : null;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View>
          <BigTitle max={40}>{good ? dur(hoursOf(now)) : 'Your hours'}</BigTitle>
          <T>{good ? `${dur(spanOf(now))} from start to finish${now.breakMs ? `, less ${dur(now.breakMs)} unpaid` : ''}` : ask ? 'Your trips have a long time between them. Say when you really started and finished.' : 'Say when you started and finished work.'}</T>
        </View>
        <Time label="Started" value={start} tz={tz} onChange={setStart} hint={first != null ? `First trip: ${timeAt(first, tz)}` : null} day={null} use={ask && from ? Number(from) : undefined} />
        <Time label="Finished" value={end} tz={tz} onChange={setEnd} hint={last != null ? `Last trip ended: ${timeAt(last, tz)}` : null} day={start ? dayAt(start, tz) : null} use={ask && to ? Number(to) : undefined} />
        <Card style={{ gap: 10 }}>
          <T variant="h2">Unpaid breaks</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {SHIFT_RULES.breaks.map((m) => <Chip big key={m} label={m ? dur(m * 60_000) : 'None'} spoken={m ? `${m} minutes unpaid` : 'No unpaid break'} selected={!other && mins === m} onPress={() => { setOther(false); setBreak(String(m)); }} />)}
            <Chip big label="Other" selected={other} onPress={() => setOther(true)} />
          </Row>
          <T variant="small">Time between clients is part of your hours. Only what you put here comes off.</T>
          {other ? <Input label="Minutes, all breaks together" value={breakMin} onChangeText={setBreak} keyboardType="number-pad" maxLength={4} style={{ minHeight: 48 }} /> : null}
        </Card>
        {trips.length ? <Card style={{ gap: 4 }}><T variant="h2">Travel time</T>{trips.map((c) => <TravelTicks key={c.id} who={c.who} minutes={setFor(c).min} visit={setFor(c).visit} value={ticks[c.id] ?? { there: c.there, home: c.home, whole: c.whole }} onChange={(v) => setTicks((x) => ({ ...x, [c.id]: v }))} />)}</Card> : null}
        <Card style={{ paddingVertical: 4 }}><ToggleRow icon="calendar-outline" title="It was a public holiday" subtitle="The report says so. It works out no pay." value={holiday} onChange={setHoliday} /></Card>
        {good && dayAt(now.end - 1, tz) !== dayAt(now.start, tz) ? <T>This counts on {shortDay(dayAt(now.start, tz))}, the day it started. The report says so.</T> : null}
        {jobs.length ? (
          <Card style={{ gap: 10 }}>
            <T variant="h2">Which job?</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>{[null, ...jobs].map((j) => <Chip big key={j ?? ''} label={j ?? 'Not chosen'} selected={job === j} onPress={() => setJob(j)} />)}</Row>
          </Card>
        ) : null}
        {wrong ? <T color={t.danger} style={{ fontWeight: '700' }}>{PROBLEM[wrong]}</T> : null}
        {good && spanOf(now) > SHIFT_RULES.looksLongMs ? <T color={t.accentText}>That’s a long shift. Check both dates.</T> : null}
        {good && near && near.privateMs >= 60_000 ? <T color={t.accentText}>You marked {dur(near.privateMs)} in this time as private. If you weren’t paid for it, add it to your unpaid breaks. Only you see this.</T> : null}
        <T variant="small">The report says you entered these, next to what your phone recorded. {NOT_A}</T>
        {id ? <BigRow icon="trash-outline" title="Take these hours out" sub="Your trips stay" right={null} onPress={async () => { await removeShift(id); router.back(); }} /> : null}
      </KeyboardScroll>
      <Foot said={said}><Button title={good ? `Save ${dur(hoursOf(now))}` : 'Save my hours'} icon="checkmark" kind="cta" size="lg" disabled={!good} loading={busy} onPress={save} /></Foot>
    </View>
  );
}
