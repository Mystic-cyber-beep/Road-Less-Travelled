import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { When, WhenInput, readWhen, whenOf } from '../../components/TripForms';
import { Foot } from '../../components/WorkForms';
import { BigRow, BigTitle, Button, Card, Chip, IconButton, Input, Row, T } from '../../components/ui';
import { clockAt, dayAt, isZone, phoneZone } from '../../core/tripTime';
import { dur, shortDay, timeAt } from '../../core/workReport';
import { SHIFT_RULES, Shift, hoursOf, shiftProblem, spanOf, stepTime } from '../../core/workShift';
import { around, removeShift, reportPrefs, saveShift } from '../../services/workReport';
import { toast } from '../../state/store';
import { useTheme } from '../../theme';

/** When a shift started and finished, and its unpaid breaks. Offered from the first and last trip, settled by the person. */
export default function Hours() {
  const { id, from, to, job: asked } = useLocalSearchParams<{ id?: string; from?: string; to?: string; job?: string }>(), t = useTheme();
  const [tz, setTz] = useState<string | null>(null), [others, setOthers] = useState<Shift[]>([]), [jobs, setJobs] = useState<string[]>([]), [job, setJob] = useState<string | null>(asked || null);
  const [start, setStart] = useState<number | null | undefined>(from ? Number(from) : null), [end, setEnd] = useState<number | null | undefined>(to ? Number(to) : null);
  const [breakMin, setBreak] = useState(''), [other, setOther] = useState(false), [near, setNear] = useState<Awaited<ReturnType<typeof around>> | null>(null), [busy, setBusy] = useState(false);

  useEffect(() => {
    reportPrefs().then((p) => {
      const mine = p.shifts?.find((x) => x.id === id);
      if (mine) { const m = Math.round(mine.breakMs / 60_000); setStart(mine.start); setEnd(mine.end); setBreak(String(m)); setOther(!SHIFT_RULES.breaks.includes(m)); setJob(mine.job ?? null); }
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
  const save = async () => {
    if (!now) return;
    setBusy(true);
    try { await saveShift({ ...now, job: job ?? undefined }); toast('Hours saved.', 'checkmark-circle'); router.back(); } catch { toast('That didn’t save. Please try again.', 'alert-circle'); setBusy(false); }
  };
  const first = near?.trips.length ? Math.min(...near.trips.map((x) => x.start)) : null, last = near?.trips.length ? Math.max(...near.trips.map((x) => x.end)) : null;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View>
          <BigTitle max={40}>{good ? dur(hoursOf(now)) : 'Your hours'}</BigTitle>
          <T>{good ? `${dur(spanOf(now))} from start to finish${now.breakMs ? `, less ${dur(now.breakMs)} unpaid` : ''}` : 'Say when you started and finished work.'}</T>
        </View>
        <Time label="Started" value={start} tz={tz} onChange={setStart} hint={first != null ? `First trip: ${timeAt(first, tz)}` : null} day={null} />
        <Time label="Finished" value={end} tz={tz} onChange={setEnd} hint={last != null ? `Last trip ended: ${timeAt(last, tz)}` : null} day={start ? dayAt(start, tz) : null} />
        <Card style={{ gap: 10 }}>
          <T variant="h2">Unpaid breaks</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {SHIFT_RULES.breaks.map((m) => <Chip big key={m} label={m ? dur(m * 60_000) : 'None'} spoken={m ? `${m} minutes unpaid` : 'No unpaid break'} selected={!other && mins === m} onPress={() => { setOther(false); setBreak(String(m)); }} />)}
            <Chip big label="Other" selected={other} onPress={() => setOther(true)} />
          </Row>
          {other ? <Input label="Minutes, all breaks together" value={breakMin} onChangeText={setBreak} keyboardType="number-pad" maxLength={4} style={{ minHeight: 48 }} /> : null}
        </Card>
        {jobs.length ? (
          <Card style={{ gap: 10 }}>
            <T variant="h2">Which job?</T>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>{[null, ...jobs].map((j) => <Chip big key={j ?? ''} label={j ?? 'Not chosen'} selected={job === j} onPress={() => setJob(j)} />)}</Row>
          </Card>
        ) : null}
        {wrong ? <T color={t.danger} style={{ fontWeight: '700' }}>{PROBLEM[wrong]}</T> : null}
        {good && spanOf(now) > SHIFT_RULES.looksLongMs ? <T color={t.accentText}>That’s a long shift. Check both dates.</T> : null}
        {good && near && near.privateMs >= 60_000 ? <T color={t.accentText}>You marked {dur(near.privateMs)} in this time as private. If you weren’t paid for it, add it to your unpaid breaks. Only you see this.</T> : null}
        <T variant="small">The report says you entered these, next to what your phone recorded. It’s not proof of hours worked.</T>
        {id ? <BigRow icon="trash-outline" title="Take these hours out" sub="Your trips stay" right={null} onPress={async () => { await removeShift(id); router.back(); }} /> : null}
      </KeyboardScroll>
      <Foot><Button title={good ? `Save ${dur(hoursOf(now))}` : 'Save my hours'} icon="checkmark" kind="cta" size="lg" disabled={!good} loading={busy} onPress={save} /></Foot>
    </View>
  );
}

/** A time with a minus and a plus, and the date and clock to type for anything else. */
function Time({ label, value, tz, onChange, hint, day }: { label: string; value: number | null | undefined; tz: string; onChange: (v: number | null | undefined) => void; hint: string | null; /** the day it's expected on: any other is said */ day: string | null }) {
  const t = useTheme(), [open, setOpen] = useState(!value), [w, setW] = useState<When>(value ? whenOf(value, tz) : { day: dayAt(Date.now(), tz), clock: '' });
  // steps change what is typed too, but typing never fights what somebody is halfway through
  const set = useCallback((v: number) => { onChange(v); setW(whenOf(v, tz)); }, [onChange, tz]);
  useEffect(() => { if (value) setW((had) => (readWhen(had, tz) === value ? had : whenOf(value, tz))); }, [value, tz]);
  const type = (next: When) => { setW(next); onChange(!next.clock.trim() || !next.day.trim() ? null : readWhen(next, tz)); };
  const minute = value ? Number(clockAt(value, tz).slice(3)) : 0;
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={10}>
        <View style={{ flex: 1 }} accessible accessibilityLabel={`${label} ${value ? `${timeAt(value, tz)}, ${shortDay(dayAt(value, tz))}` : 'not set'}`}>
          <T variant="small">{label}</T>
          <T variant="displaySm">{value ? timeAt(value, tz) : 'Not set'}</T>
          {value ? <T variant="small" color={day && dayAt(value, tz) !== day ? t.accentText : undefined}>{shortDay(dayAt(value, tz))}</T> : null}
        </View>
        {value ? <><IconButton icon="remove" label={`${label}: ${SHIFT_RULES.stepMin} minutes earlier`} bg={t.cardAlt} onPress={() => set(stepTime(value, -1, minute))} /><IconButton icon="add" label={`${label}: ${SHIFT_RULES.stepMin} minutes later`} bg={t.cardAlt} onPress={() => set(stepTime(value, 1, minute))} /></> : null}
      </Row>
      {hint ? <T variant="small">{hint}</T> : null}
      {open ? <WhenInput label={`${label}: date and time`} value={w} onChange={type} bad={value === undefined} /> : <Button title="Type it" kind="ghost" icon="create-outline" onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />}
    </Card>
  );
}
