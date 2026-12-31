import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { Foot, NameNudge, sayNext, useSaid } from '../../components/WorkForms';
import { Ticks, TravelTime } from '../../components/WorkTravel';
import { Time } from '../../components/WorkTime';
import { BigRow, BigTitle, Button, Card, Chip, Input, Row, T } from '../../components/ui';
import { dayAt, isZone, phoneZone } from '../../core/tripTime';
import { CLIENT_RULES, ClientTime, LimitPer, clientProblem } from '../../core/workClients';
import { ReportPrefs, dur, limitsOn, timeAt } from '../../core/workReport';
import { overlap } from '../../core/workShift';
import { around, limitWords, removeClient, reportPrefs, saveClient, setTravel } from '../../services/workReport';
import { calendarPrefs, checked } from '../../services/workCalendar';
import { useTheme } from '../../theme';

const PROBLEM = {
  who: '', order: 'The finish needs to be after the start. If it ended after midnight, change the finish date.', long: 'That’s more than a day. Is one of the dates wrong?',
  overlap: 'You already have time with this client then. Change that one instead.',
};
const PER: [LimitPer, string][] = [['day', 'A day'], ['week', 'A week'], ['month', 'A month']];

/** Time with one client. Several can be on at once: each has its own time, and the total counts a minute once. */
export default function Client() {
  const { id, from, to, check } = useLocalSearchParams<{ check?: string; id?: string; from?: string; to?: string }>(), t = useTheme();
  const [p, setP] = useState<ReportPrefs | null>(null), [who, setWho] = useState(''), [start, setStart] = useState<number | null | undefined>(null), [end, setEnd] = useState<number | null | undefined>(null);
  const [picks, setPicks] = useState<{ start: number[]; end: number[] }>({ start: [], end: [] }), [limit, setLimit] = useState(''), [per, setPer] = useState<LimitPer>(CLIENT_RULES.limitPer), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [said, say] = useSaid();
  const [travel, setTravelMin] = useState<number | null | undefined>(null), [ticks, setTicks] = useState<Ticks>({}), [planned, setPlanned] = useState<[number, number] | undefined>();
  const known = (x: ReportPrefs, w: string) => { const l = x.limits?.[w]; setLimit(l ? String(l.hours) : ''); setPer(l?.per ?? CLIENT_RULES.limitPer); setOpen(!!l); setTravelMin(x.travel?.[w] ?? null); };
  useEffect(() => {
    reportPrefs().catch((): ReportPrefs => ({})).then((x) => {
      setP(x);
      const mine = x.clients?.find((c) => c.id === id);
      if (mine) { setWho(mine.who); setStart(mine.start); setEnd(mine.end); known(x, mine.who); setTicks({ there: mine.there, home: mine.home }); if (!x.travel?.[mine.who] && (mine.there || mine.home)) setTravelMin(mine.there || mine.home); }
      const a = Number(from ?? mine?.start), b = Number(to ?? mine?.end);
      // a time from their calendar, to look over: it becomes theirs when they save it
      if (check) calendarPrefs().then((q) => { const y = q.check.find((z) => z.id === check); if (y) { setWho(y.who); setStart(y.start); setEnd(y.end); setPlanned([y.start, y.end]); known(x, y.who); } }, () => {});
      if (a && b) around(a, b, null).then(({ trips }) => { const s = trips.slice(0, 8); setPicks({ start: s.map((y) => y.start), end: s.map((y) => y.end) }); }, () => {});
    });
  }, [id, from, to, check]);
  if (!p) return <View style={{ flex: 1, backgroundColor: t.bg }} />;

  const tz = isZone(p.tz) ? p.tz : phoneZone(), all = p.clients ?? [], others = all.filter((x) => x.id !== id), names = [...new Set([...all].reverse().map((x) => x.who))].slice(0, 12), name = who.trim();
  const limits = limitsOn(p), now = start && end ? { id, who: name, start, end, ...(travel ? ticks : {}), ...(planned ? { planned } : {}) } : null, wrong = now ? clientProblem(now, others) : null, hours = Number(limit.replace(',', '.')), badLimit = !!limit.trim() && !(hours > 0 && hours <= 744), good = now && !wrong && (!limits || !badLimit) && travel !== undefined;
  const typed = limit.trim() && !badLimit ? { hours, per } : null, also = now && !wrong ? others.filter((x) => x.who !== name && overlap(x, now) >= 60_000) : [];
  const used = now && !wrong && typed ? limitWords({ ...p, limits: { ...p.limits, [name]: typed }, clients: [...others, { ...now, id: '', entered: 0 } as ClientTime] }, name, now.start, tz) : null;
  const save = async () => {
    if (!now) return;
    setBusy(true);
    try { await saveClient(now, limits ? typed : undefined); if (check) await checked(check); if ((p.travel?.[name] ?? null) !== travel) await setTravel(name, travel ?? null); sayNext('Saved.'); router.back(); } catch { say('That didn’t save. Please try again.'); setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }} keyboardShouldPersistTaps="handled">
        <BigTitle max={40}>{good ? `${dur(now.end - now.start)} with ${name}` : 'Who was it?'}</BigTitle>
        <Card style={{ gap: 12 }}>
          {names.length ? <Row gap={8} style={{ flexWrap: 'wrap' }}>{names.map((n) => <Chip big key={n} label={n} selected={name === n} onPress={() => { setWho(n); known(p, n); setTicks({}); }} />)}</Row> : null}
          <Input label="Initials or a nickname" value={who} maxLength={CLIENT_RULES.nameMax} placeholder="e.g. AB" autoCorrect={false} autoCapitalize="characters" style={{ minHeight: 48 }} onChangeText={(v) => { setWho(v); if (p.limits?.[v.trim()] || p.travel?.[v.trim()]) known(p, v.trim()); }} />
          <NameNudge text={who} />
          <T variant="small">It’s printed on your report, so not a full name. You can keep clients off it in “What it shows”.</T>
        </Card>
        <Time label="Picked up or started" value={start} tz={tz} onChange={setStart} hint={null} day={null} picks={picks.start} from={from ? Number(from) : undefined} />
        <Time label="Dropped off or finished" value={end} tz={tz} onChange={setEnd} hint={null} day={start ? dayAt(start, tz) : null} picks={picks.end} from={to ? Number(to) : undefined} />
        {wrong && wrong !== 'who' ? <T color={t.danger} style={{ fontWeight: '700' }}>{PROBLEM[wrong]}</T> : null}
        {also.map((x) => <T key={x.id}>{`You were with ${x.who} too, ${timeAt(Math.max(x.start, start!), tz)} to ${timeAt(Math.min(x.end, end!), tz)}. That’s fine: each keeps their time${p.shared === 'each' ? ', and it’s paid for each' : p.shared === 'once' ? ', and your total counts it once' : '. Your report asks if you’re paid for both'}.`}</T>)}
        <TravelTime key={`${name}|${names.includes(name)}`} who={name} minutes={travel} onMinutes={setTravelMin} value={ticks} onChange={setTicks} />
        {!limits ? null : open ? (
          <Card style={{ gap: 12 }}>
            <T variant="h2">A limit on hours</T>
            <Input label={name ? `Hours for ${name}` : 'Hours'} value={limit} onChangeText={setLimit} keyboardType="decimal-pad" maxLength={5} placeholder="No limit" style={{ minHeight: 48 }} />
            <Row gap={8} style={{ flexWrap: 'wrap' }}>{PER.map(([k, l]) => <Chip big key={k} label={l} selected={per === k} onPress={() => setPer(k)} />)}</Row>
            {badLimit ? <T color={t.danger}>Type the hours as a number, like 6 or 7.5.</T> : used ? <T style={{ fontWeight: '700' }}>{used}</T> : null}
            <T variant="small">Only you see this. It isn’t on the report.</T>
          </Card>
        ) : <BigRow icon="hourglass-outline" title="Add a limit on hours" sub="If there’s only so many each week" onPress={() => setOpen(true)} />}
        {id ? <BigRow icon="trash-outline" title="Take this out" sub="Your hours and trips stay" right={null} onPress={async () => { await removeClient(id); router.back(); }} /> : null}
      </KeyboardScroll>
      <Foot said={said}><Button title={good ? `Save ${dur(now.end - now.start)} with ${name}` : 'Save'} icon="checkmark" kind="cta" size="lg" disabled={!good} loading={busy} onPress={save} /></Foot>
    </View>
  );
}
