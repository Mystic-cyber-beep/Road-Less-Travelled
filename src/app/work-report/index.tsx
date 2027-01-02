import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Shapes } from '../../components/Shapes';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { Foot, NoteInput, useSaid } from '../../components/WorkForms';
import { BigRow, BigTitle, Button, Card, Chip, IconButton, IconName, Row, Section, T } from '../../components/ui';
import { dayAt } from '../../core/tripTime';
import { NOT_A, Places, ReportKind, gapNotes, numbersOnly, totalRows, ReportTrip, bigOf, clashDays, clashWords, clientLine, clientRows, shiftLine, driveRows, sharedWords, travelWord, dur, noteKey, payOf, payWords, periodTitle, shortDay, timeAt, tripFacts, tripNotes, warnings, when, whereOf, whole } from '../../core/workReport';
import { weekOf } from '../../core/workWeek';
import { FormsRow } from '../../components/WorkFormPage';
import { Figures, WeekPage } from '../../components/WorkWeek';
import { ClashAsk, OverlapAsk, TwinAsk } from '../../components/WorkTrips';
import { SharedRule, wayWords } from '../../core/workClients';
import { Review, addresses, approve, changePrefs, clearCopies, emailReport, isReady, limitWords, review, samePerson, twoPeople } from '../../services/workReport';
import { SHOW } from '../../config/release';
import { ToCheck, plannedBeside } from '../../core/workCalendar';
import { calendarPrefs, hasCalendar } from '../../services/workCalendar';
import { drivesForWork } from '../../core/workWays';
import { useApp } from '../../state/store';
import { radius, useTheme } from '../../theme';

const KINDS: { key: ReportKind; label: string }[] = [{ key: 'shift', label: 'Shift' }, { key: 'day', label: 'Day' }, { key: 'week', label: 'Week' }, { key: 'month', label: 'Month' }];
const TRAVEL_ICON: Record<ReportTrip['travel'], IconName> = { driver: 'car-sport', passenger: 'people', walk: 'walk' };
const SHOWS = { none: 'No places', stops: 'Stop numbers, no place names', towns: 'Towns and suburbs', names: 'Towns, and your trips’ names' };

/** A shift, day, week or month of the trips marked Work: look them over, fix what's wrong, then see the finished report. */
export default function WorkReport() {
  const t = useTheme();
  const version = useApp((s) => s.dataVersion);
  const [kind, setKind] = useState<ReportKind>('week'), [known, setKnown] = useState<string[]>([]), [busy, setBusy] = useState(false), [cal, setCal] = useState<ToCheck[]>([]);
  const [r, setR] = useState<Review | null | undefined>(undefined);
  const [failed, setFailed] = useState(false), [note, setNote] = useState('');
  const want = useRef<{ kind: ReportKind; key?: string | null; near?: number }>({ kind: 'week' });
  const hoursFirst = useApp((s) => !drivesForWork(s.purposePrefs.ways));
  const [said, say] = useSaid();
  const turn = useRef(0), typed = useRef<string | null>(null);

  const load = useCallback(async () => {
    const mine = ++turn.current, w = want.current;
    try {
      const next = await review(w.kind, w.key, { near: w.near });
      if (mine !== turn.current) return;
      setFailed(false); setR(next);
      if (!next) return;
      want.current = { kind: w.kind, key: next.period.key, near: next.period.from };
      const k = noteKey(next.period.key, next.job);
      if (typed.current !== k) { typed.current = k; setNote(next.prefs.notes?.[k] ?? ''); }
    } catch { if (mine === turn.current) setFailed(true); }
  }, []);
  useFocusEffect(useCallback(() => { load(); addresses().then(setKnown, () => {}); calendarPrefs().then((x) => setCal(x.check), () => {}); }, [load, version]));
  useEffect(() => { clearCopies(); }, []);

  const go = (w: { kind: ReportKind; key?: string; near?: number }) => { want.current = w; setKind(w.kind); load(); };
  const mark = () => router.push('/work-report/mark');

  if (failed) return <View style={{ padding: 24, gap: 14 }}><T>Your work trips couldn’t be read just now. They’re safe on this phone.</T><Button title="Try again" icon="refresh" onPress={load} /></View>;
  if (r === undefined) return <Shapes kind="lines" n={6} label="Adding up your work trips" style={{ paddingVertical: 24 }} />;
  const calRow = SHOW.workCalendar && hasCalendar() ? <BigRow icon="calendar-outline" title="Use my calendar" sub={cal.length ? `${cal.length === 1 ? 'One time' : `${cal.length} times`} to check` : 'Tick the events that were work'} onPress={() => router.push({ pathname: '/work-report/calendar', params: { near: String(r?.period.from ?? Date.now()) } })} /> : null;
  if (!r) return hoursFirst ? (
    <View style={{ padding: 24, gap: 16 }}>
      <BigTitle max={40}>When did you work?</BigTitle>
      <T>Put in when you started, when you finished and any unpaid break. It becomes a report you can hand in. You check it all before anyone sees it.</T>
      <Button title="Add my hours" icon="time-outline" kind="cta" size="lg" onPress={() => router.push('/work-report/hours')} />
      <BigRow icon="footsteps-outline" title="Add a trip I recorded" sub="Only if some of it was travel" onPress={mark} />
      {calRow}
      <FormsRow />
      <BigRow icon="options-outline" title="What it shows" sub="Your name, places and how you work" onPress={() => router.push('/work-report/setup')} />
    </View>
  ) : (
    <View style={{ padding: 24, gap: 16 }}>
      <BigTitle max={40}>Which trips were work?</BigTitle>
      <T>Say which of your trips were for work, and they become a report you can hand in: your hours, kilometres, driving time and stops. You check it all before anyone sees it.</T>
      <Button title="Choose my work trips" icon="briefcase-outline" kind="cta" size="lg" onPress={mark} />
      <BigRow icon="time-outline" title="Add hours without a trip" sub="For work with no driving" onPress={() => router.push('/work-report/hours')} />
      {calRow}
      <FormsRow />
    </View>
  );

  const { report, all, period, periods, at, tz, jobs, job, noJob, noJobHours, suggest } = r;
  const times = (r.prefs.clients ?? []).filter((x) => period.clients.includes(x.id)); // here even when they're kept off the report
  const warn = warnings(report).filter((w) => !clashWords(report).includes(w)), word = KINDS.find((x) => x.key === kind)!.label.toLowerCase();
  const week = kind === 'week' ? weekOf(report, Date.now()) : null, ready = isReady(report);
  const answer = async (f: () => Promise<void>) => { try { await f(); await load(); say('Saved.'); } catch { say('That didn’t save. Please try again.'); } };
  const overlapPaid = async (shared: SharedRule) => {
    try { await changePrefs((p) => ({ ...p, shared })); await load(); say(shared === 'each' ? 'Saved. The overlap is added for each client.' : 'Saved. That time counts once.'); } catch { say('That didn’t save. Please try again.'); }
  };
  // one address kept: their email opens at once, with the page attached. The page they are looking at is all that goes.
  const send = async (to?: string, sure = false): Promise<void> => {
    if (clashDays(report).length && !sure) return Alert.alert('Check your hours first', `${clashWords(report).join('\n')}\n\nOnly you know which is right.`, [{ text: 'Look again', style: 'cancel' }, { text: 'Send it as it is', onPress: () => send(to, true) }]);
    setBusy(true);
    try {
      // a note they have just typed is theirs to send; anything else that changed has to be looked at first
      const now = await review('week', period.key), same = (x: typeof report) => JSON.stringify({ ...x, note: '' });
      if (!now || now.period.key !== period.key || same(now.report) !== same(report)) { await load(); return say('Something changed. Look again, then send it.'); }
      approve(now.report, 'week', period.key, true);
      if (!to) return router.push('/work-report/email');
      const done = await emailReport(to, 'week');
      if (done === 'changed') { await load(); say('Something changed. Look again, then send it.'); }
      if (done === 'unavailable') say('This phone didn’t offer a way to send it.');
    } catch { say('That didn’t work. Your week is safe. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', borderRadius: 18, padding: 4, backgroundColor: t.cardAlt }}>
          {KINDS.map((x) => {
            const on = x.key === kind;
            return (
              <Pressable key={x.key} onPress={() => go({ kind: x.key, near: period.from })} accessibilityRole="radio" accessibilityLabel={x.label} accessibilityState={{ checked: on, selected: on }}
                style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 15, backgroundColor: on ? t.primary : 'transparent' }}>
                <T cap={1.2} style={{ fontWeight: '700' }} color={on ? t.primaryText : t.text}>{x.label}</T>
              </Pressable>
            );
          })}
        </View>
        {jobs.length ? (
          <Row gap={8} style={{ flexWrap: 'wrap', marginTop: 12 }}>
            {[null, ...jobs].map((j) => <Chip big key={j ?? ''} label={j ?? 'All work'} spoken={j ? `Only trips for ${j}` : 'All work trips'} selected={job === j}
              onPress={async () => { await changePrefs((p) => ({ ...p, job: j ?? undefined })); want.current = { kind, near: period.from }; load(); }} />)}
          </Row>
        ) : null}

        <Row gap={8} style={{ marginTop: 18 }}>
          <View style={{ opacity: at > 0 ? 1 : 0.35 }}><IconButton icon="chevron-back" label={`Earlier ${word} with work trips`} bg={t.cardAlt} onPress={at > 0 ? () => go({ kind, key: periods[at - 1].key }) : undefined} /></View>
          <T variant="h2" center header style={{ flex: 1 }}>{periodTitle(kind, period, all.trips[0]?.startTz ?? tz)}</T>
          <View style={{ opacity: at < periods.length - 1 ? 1 : 0.35 }}><IconButton icon="chevron-forward" label={`Later ${word} with work trips`} bg={t.cardAlt} onPress={at < periods.length - 1 ? () => go({ kind, key: periods[at + 1].key }) : undefined} /></View>
        </Row>

        {r.twins.map((names) => (
          <View key={names.join('|')} style={{ marginTop: 16, padding: 16, borderRadius: radius.lg, borderWidth: 2, borderColor: t.primary }}>
            <TwinAsk names={names} onSame={() => answer(() => samePerson(names))} onApart={() => answer(() => twoPeople(names))} />
          </View>
        ))}
        {clashDays(report).length ? <View style={{ marginTop: 16 }}><ClashAsk clash={report.clash} here onDay={kind === 'day' || kind === 'shift' ? undefined : (d) => go({ kind: 'day', key: `day:${d}` })} /></View> : null}
        {report.askShared ? (
          <View style={{ marginTop: 16, padding: 16, gap: 10, borderRadius: radius.lg, borderWidth: 2, borderColor: t.primary }}>
            <OverlapAsk onChange={overlapPaid} />
            <T variant="small">Until you say, that time counts once. You can change it later in “What it shows”.</T>
          </View>
        ) : null}
        {week && ready ? <WeekPage week={week} onDay={(d) => go({ kind: 'day', key: `day:${d}` })} onSort={(d) => router.push({ pathname: '/work-report/drives', params: d ? { kind: 'day', period: `day:${d}` } : { kind, period: period.key } })} /> : null}
        {ready && !week ? (
          <View style={{ marginTop: 18, gap: 12 }}><Figures items={bigOf(report)} />{gapNotes(report).length && kind !== 'month' ? <T variant="small">{whole(`${totalRows(report).slice(-1)[0].join(', ')}. ${gapNotes(report)[0]}`)}</T> : null}{payOf(report) ? <T style={{ fontWeight: '700' }}>{whole(payWords(payOf(report)!))}</T> : null}</View>
        ) : null}
        {warn.length || noJob || noJobHours ? (
          <View style={{ marginTop: 16, padding: 14, gap: 6, borderRadius: radius.md, backgroundColor: t.cardAlt }}>
            <Row gap={8}><Ionicons name="alert-circle-outline" size={20} color={t.accentText} /><T style={{ fontWeight: '700' }}>Worth a look</T></Row>
            {warn.map((w) => <T key={w}>{w}</T>)}
            {noJob ? <T>{noJob === 1 ? 'One work trip here has no job chosen, so it isn’t in this report. See it under All work.' : `${noJob} work trips here have no job chosen, so they aren’t in this report. See them under All work.`}</T> : null}
            {noJobHours ? <T>Some hours here have no job chosen, so they aren’t in this report. See them under All work.</T> : null}
          </View>
        ) : null}

        <Section title="Your hours">
          <View style={{ gap: 10 }}>
            {week ? null : report.shifts.map((x) => (
              <Card key={x.id} onPress={() => router.push({ pathname: '/work-report/hours', params: { id: x.id } })} label={`${dur(x.hoursMs)}, ${timeAt(x.start, tz)} to ${timeAt(x.end, tz)}. Change these hours`}>
                <Row gap={12}>
                  <Ionicons name="time" size={22} color={t.primary} />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '700' }}>{`${kind === 'day' ? '' : `${shortDay(dayAt(x.start, tz))}, `}${shiftLine(x, tz).head}`}</T>
                    <T variant="small">{whole(shiftLine(x, tz).sub)}</T>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={t.muted} />
                </Row>
              </Card>
            ))}
            {suggest.map((x) => (
              <View key={x.start} style={{ padding: 16, gap: 10, borderRadius: radius.lg, borderWidth: 2, borderColor: t.primary }}>
                <View>
                  <T style={{ fontWeight: '700' }}>{x.gap ? `${kind === 'day' ? 'When did you work?' : `${shortDay(dayAt(x.start, tz))}: when did you work?`}${x.job ? ` ${x.job}` : ''}` : `${kind === 'day' ? '' : `${shortDay(dayAt(x.start, tz))}, `}${timeAt(x.start, tz)} to ${timeAt(x.end, tz)}?${x.job ? ` ${x.job}` : ''}`}</T>
                  <T variant="small">{x.gap ? whole(`There’s ${dur(x.gap[1] - x.gap[0])} with no work trip in it. Your phone doesn’t know if you worked then.`) : times.length ? 'From your trips and clients.' : 'Your first trip to your last.'} Not in the report until you check it.</T>
                </View>
                <Button title={x.gap ? 'Put in my hours' : 'Check these hours'} icon="time-outline" kind="secondary" onPress={() => router.push({ pathname: '/work-report/hours', params: { from: String(x.start), to: String(x.end), job: x.job ?? '', ...(x.gap ? { ask: '1' } : {}) } })} />
                {x.gap ? <Button title="It was two shifts" kind="ghost" onPress={() => router.push({ pathname: '/work-report/hours', params: { from: String(x.start), to: String(x.gap![0]), job: x.job ?? '', ...(x.early ? { ask: '1' } : {}) } })} /> : null}
              </View>
            ))}
            <BigRow icon="add-circle-outline" title="Add other hours" sub="Work with no trip, or another shift" onPress={() => router.push({ pathname: '/work-report/hours', params: { job: job ?? '' } })} />
          </View>
        </Section>

        <Section title="Your clients">
          <View style={{ gap: 10 }}>
            {kind === 'day' || kind === 'shift' ? times.map((x) => (
              <Card key={x.id} onPress={() => router.push({ pathname: '/work-report/client', params: { id: x.id } })} label={`${x.who}, ${dur(x.end - x.start)}, ${timeAt(x.start, tz)} to ${timeAt(x.end, tz)}. Change this`}>
                <Row gap={12}>
                  <Ionicons name="person" size={22} color={t.primary} />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '700' }}>{clientLine(x, tz).head}</T>
                    <T variant="small">{[clientLine(x, tz).sub, r.numbers && !r.prefs.noClients ? `“${r.numbers.get(x.who)}” on the report` : null, limitWords(r.prefs, x.who, x.start, tz), x.there ? `${dur(x.there * 60_000)} travel there` : null, x.home ? `${dur(x.home * 60_000)} travel home` : null, x.whole ? `${dur(x.whole * 60_000)} travel` : null, x.travel && x.travel.by !== 'set' ? `travel: ${wayWords(x.travel)[0].toLowerCase()}${wayWords(x.travel).slice(1)}` : null].filter(Boolean).join(' · ')}</T>
                    {x.planned ? (() => { const b = plannedBeside({ start: x.planned[0], end: x.planned[1] }, report.trips, tz, x.who); return <T variant="small" color={b.look ? t.accentText : undefined}>{b.words}</T>; })() : null}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={t.muted} />
                </Row>
              </Card>
            )) : week ? null : clientRows(report).map(([a, b]) => <View key={a} accessible style={{ flexDirection: 'row', gap: 12 }}><T style={{ flex: 1 }}>{a}</T><T style={{ flex: 1, fontWeight: '700', textAlign: 'right' }}>{b}</T></View>)}
            {kind === 'day' || kind === 'shift' ? report.shared.map((x) => <T key={x.start}>{sharedWords(x, tz, report.sharedRule)}</T>) : null}
            {kind === 'day' || kind === 'shift' ? <BigRow icon="person-add-outline" title={times.length ? 'Add another client' : 'Add client time'} sub={times.length ? 'Times can overlap' : 'If you need hours for each one. Initials will do'} onPress={() => router.push({ pathname: '/work-report/client', params: { from: String(period.from), to: String(period.to) } })} />
              : <T variant="small">Open a day to add or change a client’s time.</T>}
            {calRow}
            {report.trips.some((x) => x.travel === 'driver') ? <BigRow icon="car-sport-outline" title="Sort my driving" sub={report.drives ? driveRows(report).slice(0, -1).map(([a, b]) => `${a}: ${b}`).join('\n') : 'With a client, between clients, to and from home'} onPress={() => router.push({ pathname: '/work-report/drives', params: { kind, period: period.key } })} /> : null}
          </View>
        </Section>

        {week ? null : <Section title="Your trips">
          <View style={{ gap: 10 }}>
            {all.trips.length ? <T variant="small">{kind === 'shift' ? report.shifts.length ? '' : 'These are only trips near each other. It’s a shift once you put in your start and finish. ' : ''}Something wrong? Tap the trip to fix it.</T> : report.unfinished || !hoursFirst ? <T>{report.unfinished ? 'It’s still being recorded. Finish the trip first.' : 'No work trips in this time.'}</T> : null}
            {all.trips.flatMap((x) => {
              const parts = report.trips.filter((y) => y.id === x.id), day = kind === 'day' ? null : shortDay(dayAt(x.start, x.startTz)), cut = !!r.prefs.trips?.[x.id]?.hidden?.length;
              return parts.length ? parts.map((y, i) => <TripCard key={`${y.id}${y.start}`} trip={{ ...y, note: i ? null : x.note }} how={travelWord(report, y.travel)} places={report.places} tz={tz} day={day} cut={cut} />) : [<TripCard key={x.id} trip={x} how={travelWord(report, x.travel)} out={cut && !r.prefs.trips?.[x.id]?.out ? 'All private' : 'Left out'} places={report.places} tz={tz} day={day} />];
            })}
            <BigRow icon="add-circle-outline" title={hoursFirst && !all.trips.length ? 'Add a trip I recorded' : 'A trip is missing'} sub={hoursFirst && !all.trips.length ? 'Only if some of it was travel' : 'Choose which of your trips were work'} onPress={mark} />
          </View>
        </Section>}
        {all.trips.length && !isReady(report) ? <T style={{ marginTop: 14 }}>Every trip is left out, so there’s nothing to share.</T> : null}

        <Section title="Anything to add?">
          <View style={{ gap: 14 }}>
            <NoteInput kept={numbersOnly(report.places)} label={`A note about this ${kind === 'shift' && !report.shifts.length ? 'time' : word}`} value={note} maxLength={600} placeholder="e.g. Forgot to start the first trip"
              onChangeText={(v) => { setNote(v); changePrefs((p) => ({ ...p, notes: { ...p.notes, [noteKey(period.key, job)]: v } })).catch(() => {}); }} />
            <FormsRow />
            <BigRow icon="options-outline" title="What it shows" sub={[SHOWS[report.places], report.name || 'No name on it'].join('. ')} onPress={() => router.push('/work-report/setup')} />
          </View>
        </Section>
        <T variant="small" style={{ marginTop: 12 }}>{all.trips.length ? 'A record of travel recorded by this phone. ' : 'Your own record. '}{NOT_A}</T>
      </KeyboardScroll>
      <Foot said={said}>
        {week ? (
          <>
            {known.length === 1 && ready ? <T variant="small" center cap={1.3}>{`To ${known[0]}. You press Send in your own email.`}</T> : null}
            <Button title="Email my week" icon="mail-outline" kind="cta" size="lg" disabled={!ready} loading={busy} onPress={() => send(known.length === 1 ? known[0] : undefined)} />
            <Row gap={8}>
              {known.length === 1 ? <Button title="Someone else" kind="ghost" style={{ flex: 1, paddingHorizontal: 4 }} disabled={!ready} onPress={() => send()} /> : null}
              <Button title="Every trip" kind="ghost" style={{ flex: 1, paddingHorizontal: 4 }} disabled={!ready} onPress={() => router.push({ pathname: '/work-report/check', params: { kind, period: period.key } })} />
            </Row>
          </>
        ) : <Button title="See the finished report" icon="document-text-outline" kind="cta" size="lg" disabled={!ready} onPress={() => router.push({ pathname: '/work-report/check', params: { kind, period: period.key } })} />}
      </Foot>
    </View>
  );
}

function TripCard({ trip: x, out, day, places, tz, cut, how }: { how: string; places: Places; tz: string; trip: ReportTrip; out?: string; day: string | null; cut?: boolean }) {
  const t = useTheme(), notes = tripNotes(x, tz), head = `${day ? `${day}, ` : ''}${when(x, tz)}`, where = out ? '' : whereOf(x, places);
  const facts = tripFacts(x).filter(([a]) => a !== 'Start to finish').map(([a, b]) => (a === 'Distance recorded' ? b : `${a} ${b}`)).join(' · ');
  return (
    <Card onPress={() => router.push({ pathname: '/work-report/trip', params: { id: x.id } })} style={out ? { backgroundColor: t.cardAlt } : undefined}
      label={[out, head, how, where, facts, cut ? 'A private part is taken out' : null, ...(out ? [] : notes), x.note ? `Your note: ${x.note}` : null].filter(Boolean).join('. ')}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Ionicons name={out ? 'remove-circle-outline' : TRAVEL_ICON[x.travel]} size={22} color={out ? t.muted : t.primary} />
        <View style={{ flex: 1, gap: 3 }}>
          {out ? <T variant="label">{out}</T> : null}
          <T style={{ fontWeight: '700' }} color={out ? t.muted : t.text}>{head}</T>
          {where ? <T>{where}</T> : null}
          <T variant="small">{facts}</T>
          {out ? null : notes.map((n) => <T key={n} variant="small" color={t.accentText}>{n}</T>)}
          {cut ? <T variant="small">A private part is taken out. The report doesn’t say so.</T> : null}
          {x.note ? <T variant="small" color={t.text}>Your note: {x.note}</T> : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={t.muted} />
      </Row>
    </Card>
  );
}
