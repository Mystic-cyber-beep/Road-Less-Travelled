import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { Foot, NameNudge, sayNext, useSaid } from '../../components/WorkForms';
import { Scope, Ticks, TravelAsk, TravelTicks } from '../../components/WorkTravel';
import { Time } from '../../components/WorkTime';
import { BigRow, BigTitle, Button, Card, Chip, Input, Row, T } from '../../components/ui';
import { dayAt, isZone, phoneZone } from '../../core/tripTime';
import { CLIENT_RULES, ClientTime, LimitPer, TravelWay, clientProblem, wayFor, wayWords } from '../../core/workClients';
import { askWho, nameFor, nameKey, whichOf } from '../../core/workNames';
import { ReportPrefs, dur, clientNumbers, limitsOn, timeAt } from '../../core/workReport';
import { overlap } from '../../core/workShift';
import { around, limitWords, removeClient, reportPrefs, saveClient, setTravelWay } from '../../services/workReport';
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
  const [way, setWay] = useState<TravelWay | undefined>(), [old, setOld] = useState(0), [asking, setAsking] = useState(false), [ticks, setTicks] = useState<Ticks>({}), [planned, setPlanned] = useState<[number, number] | undefined>(), [same, setSame] = useState<boolean | null>(null);
  const known = (x: ReportPrefs, w: string) => { const l = x.limits?.[w]; setLimit(l ? String(l.hours) : ''); setPer(l?.per ?? CLIENT_RULES.limitPer); setOpen(!!l); };
  // a new visit starts out the way they set up. One already saved keeps its own, and says nothing it didn't say then
  const fresh = (x: ReportPrefs, w: string) => { const y = wayFor(x, w); setWay(y); setOld(y ? 0 : x.travel?.[w] ?? 0); setTicks({}); };
  useEffect(() => {
    reportPrefs().catch((): ReportPrefs => ({})).then((x) => {
      setP(x);
      const mine = x.clients?.find((c) => c.id === id);
      if (mine) { setWho(mine.who); setStart(mine.start); setEnd(mine.end); known(x, mine.who); setTicks({ there: mine.there, home: mine.home, whole: mine.whole }); setWay(mine.travel); setOld(mine.travel ? 0 : mine.there || mine.home || 0); } else fresh(x, '');
      const a = Number(from ?? mine?.start), b = Number(to ?? mine?.end);
      // a time from their calendar, to look over: it becomes theirs when they save it
      if (check) calendarPrefs().then((q) => { const y = q.check.find((z) => z.id === check); if (y) { setWho(y.who); setStart(y.start); setEnd(y.end); setPlanned([y.start, y.end]); known(x, y.who); fresh(x, y.who); } }, () => {});
      if (a && b) around(a, b, null).then(({ trips }) => { const s = trips.slice(0, 8); setPicks({ start: s.map((y) => y.start), end: s.map((y) => y.end) }); }, () => {});
    });
  }, [id, from, to, check]);
  if (!p) return <View style={{ flex: 1, backgroundColor: t.bg }} />;

  const tz = isZone(p.tz) ? p.tz : phoneZone(), all = p.clients ?? [], others = all.filter((x) => x.id !== id), names = [...new Set([...all].reverse().map((x) => x.who))].slice(0, 12), name = nameFor(p, who), which = whichOf(p, who), was = all.find((x) => x.id === id)?.who, ask = askWho(p, was, who), self = was && ((ask && same) || nameKey(was) === nameKey(who)) ? was : name; // who this is, as saved now
  const limits = limitsOn(p), now = start && end ? { id, who: name, start, end, ...(way?.by === 'set' || (!way && old) ? ticks : {}), travel: way, ...(planned ? { planned } : {}) } : null, wrong = now ? clientProblem({ ...now, who: self }, others) : null, hours = Number(limit.replace(',', '.')), badLimit = !!limit.trim() && !(hours > 0 && hours <= 744), good = now && !wrong && (!limits || !badLimit) && (!ask || same != null) && !which.length;
  const typed = limit.trim() && !badLimit ? { hours, per } : null, also = now && !wrong ? others.filter((x) => x.who !== self && overlap(x, now) >= 60_000) : [];
  const used = now && !wrong && typed ? limitWords({ ...p, limits: { ...p.limits, [name]: typed }, clients: [...others, { ...now, id: '', entered: 0 } as ClientTime] }, name, now.start, tz) : null;
  const travelPaid = async (w: TravelWay, scope: Scope) => {
    setAsking(false);
    try { if (scope !== 'once') { await setTravelWay(w, scope === 'who' ? name : undefined); setP(await reportPrefs()); } } catch { return say('That didn’t save. Please try again.'); }
    // what was ticked stays ticked, with the new minutes. Nothing is ticked for them
    const any = !!(ticks.there || ticks.home || ticks.whole);
    setWay(w); setOld(0); setTicks(w.by !== 'set' ? {} : w.per === 'visit' ? { whole: any ? w.min : undefined } : { there: ticks.there || ticks.whole ? w.min : undefined, home: ticks.home || ticks.whole ? w.min : undefined });
  };
  const save = async () => {
    if (!now) return;
    setBusy(true);
    try { await saveClient({ ...now, who }, !limits || (ask && !same && limit === String(p.limits?.[was!]?.hours ?? '')) ? undefined : typed, Date.now(), !!same); if (check) await checked(check); sayNext('Saved.'); router.back(); } catch { say('That didn’t save. Please try again.'); setBusy(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }} keyboardShouldPersistTaps="handled">
        <BigTitle max={40}>{good ? `${dur(now.end - now.start)} with ${name}` : 'Who was it?'}</BigTitle>
        <Card style={{ gap: 12 }}>
          {names.length ? <Row gap={8} style={{ flexWrap: 'wrap' }}>{names.map((n) => <Chip big key={n} label={n} selected={!which.length && name === n} onPress={() => { setWho(n); setSame(null); known(p, n); if (!id) fresh(p, n); }} />)}</Row> : null}
          <Input label="Initials or a nickname" value={who} maxLength={CLIENT_RULES.nameMax} placeholder="e.g. AB" autoCorrect={false} autoCapitalize="characters" style={{ minHeight: 48 }} onChangeText={(v) => { setWho(v); setSame(null); if (p.limits?.[v.trim()]) known(p, v.trim()); if (!id) fresh(p, v.trim()); }} />
          {which.length ? (
            <View accessibilityLiveRegion="polite" style={{ gap: 10, padding: 14, borderRadius: 16, borderWidth: 2, borderColor: t.primary }}>
              <T style={{ fontWeight: '700' }}>{which.length === 2 ? `Is that ${which[0]} or ${which[1]}?` : 'Which one is that?'}</T>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>{which.map((n) => <Chip big key={n} label={n} spoken={`${n}, spelt ${[...n].map((c) => (c !== c.toLowerCase() ? `capital ${c}` : c === c.toUpperCase() ? c : `small ${c}`)).join(' ')}`} selected={false} onPress={() => { setWho(n); setSame(null); known(p, n); if (!id) fresh(p, n); }} />)}</Row>
              <T variant="small">Somebody new needs a name that’s different in more than capitals.</T>
            </View>
          ) : null}
          {ask ? (
            <View accessibilityLiveRegion="polite" style={{ gap: 10, padding: 14, borderRadius: 16, borderWidth: 2, borderColor: t.primary }}>
              <T style={{ fontWeight: '700' }}>{`Is ${name} the same person as ${was}, or somebody else?`}</T>
              <View accessibilityRole="radiogroup"><Row gap={8} style={{ flexWrap: 'wrap' }}><Chip big label="Same person" selected={same === true} onPress={() => setSame(true)} /><Chip big label="Somebody else" selected={same === false} onPress={() => setSame(false)} /></Row></View>
              {same == null ? null : <T variant="small">{same ? `${was} becomes ${name} on every visit. They keep their number, drives, travel and limit.` : `Only this visit changes. ${was} keeps everything else.`}</T>}
            </View>
          ) : null}
          {which.length ? null : !p.initials ? <T variant="small">{`This stays on your phone. Your report says ${clientNumbers(p).has(self) ? `“${clientNumbers(p).get(self)}”` : 'a number, like “Client 1”'}. You can show initials in “What it shows”.`}</T> : <><NameNudge text={who} /><T variant="small">It’s printed on your report, so not a full name. You can keep clients off it in “What it shows”.</T></>}
        </Card>
        <Time label="Picked up or started" value={start} tz={tz} onChange={setStart} hint={null} day={null} picks={picks.start} from={from ? Number(from) : undefined} />
        <Time label="Dropped off or finished" value={end} tz={tz} onChange={setEnd} hint={null} day={start ? dayAt(start, tz) : null} picks={picks.end} from={to ? Number(to) : undefined} />
        {wrong && wrong !== 'who' ? <T color={t.danger} style={{ fontWeight: '700' }}>{PROBLEM[wrong]}</T> : null}
        {also.map((x) => <T key={x.id}>{`You were with ${x.who} too, ${timeAt(Math.max(x.start, start!), tz)} to ${timeAt(Math.min(x.end, end!), tz)}. That’s fine: each keeps their time${p.shared === 'each' ? ', and it’s paid for each' : p.shared === 'once' ? ', and your total counts it once' : '. Your report asks if you’re paid for both'}.`}</T>)}
        {way || old ? (
          <Card style={{ gap: 6 }}>
            <T variant="h2">Travel</T>
            <T>{way ? `${wayWords(way)}.` : `${dur(old * 60_000)} each way. It has its own line, and isn’t added to your hours.`}</T>
            {!way || way.by === 'set' ? <TravelTicks minutes={way?.by === 'set' ? way.min : old} visit={way?.by === 'set' && way.per === 'visit'} value={ticks} onChange={setTicks} /> : null}
            {!way || way.by === 'set' ? <T variant="small">Switch on what you did this time.</T> : way.by === 'drove' ? <T variant="small">{`It’s the drives you sort as ${name || 'this client'}’s, in “Sort my driving”.`}</T> : null}
            <BigRow icon="car-outline" title={way ? 'Change how it’s paid' : 'How is your travel paid?'} sub={way ? 'For this visit, or from now on' : 'You haven’t said yet'} onPress={() => setAsking(true)} />
          </Card>
        ) : <BigRow icon="car-outline" title="Add travel" sub="If you’re paid for getting there and back" onPress={() => { const y = wayFor(p, name); if (y) setWay(y); else setAsking(true); }} />}
        {asking ? <TravelAsk who={name} scopes={!p.travelPaid && !p.travelFor?.[name] ? ['all'] : name ? ['once', 'who', 'all'] : ['once', 'all']} value={way} old={old} onDone={travelPaid} onClose={() => setAsking(false)} /> : null}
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
