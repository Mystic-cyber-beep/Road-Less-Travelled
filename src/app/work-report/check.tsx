import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Foot, NameNudge } from '../../components/WorkForms';
import { ClashAsk } from '../../components/WorkTrips';
import { Figures } from '../../components/WorkWeek';
import { Button, Card, Divider, Row, T, ToggleRow } from '../../components/ui';
import { ReportKind, noteKey, numbersOnly, sheetOf, whole } from '../../core/workReport';
import { Format, Review, approve, canPdf, isReady, review, shareReport } from '../../services/workReport';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';

/** Exactly the words that go in the copy. Sharing waits for the person to say they've read it. */
export default function CheckReport() {
  const { kind, period } = useLocalSearchParams<{ kind: ReportKind; period: string }>(), t = useTheme();
  const version = useApp((s) => s.dataVersion);
  const [r, setR] = useState<Review | null | undefined>(undefined), [read, setRead] = useState(false), [busy, setBusy] = useState<Format | null>(null), [at, setAt] = useState(Date.now());
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current, next = await review(kind, period).catch(() => null);
    if (mine !== turn.current) return;
    setAt(Date.now());
    setR((had) => { if (had && JSON.stringify(had.report) !== JSON.stringify(next?.report)) setRead(false); return next && next.period.key === period && isReady(next.report) ? next : null; });
  }, [kind, period]);
  useFocusEffect(useCallback(() => { load(); }, [load, version]));

  if (r === undefined) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!r) return <View style={{ padding: 24 }}><T>There’s nothing to share here now. Go back to choose another day.</T></View>;
  const s = sheetOf(r.report, at), pdf = canPdf(s);
  // everything typed by hand: said here, on this screen only
  const bare = numbersOnly(r.report.places), p = r.prefs, mine = r.period.ids, names = !p.initials && !p.noClients && r.period.clients.length > 0, kept = bare && (r.report.shifts.some((x) => x.job) || !!p.notes?.[noteKey(r.period.key, r.job)]?.trim() || mine.some((id) => p.trips?.[id]?.note?.trim() || p.trips?.[id]?.job));
  const typed: [string, string | null][] = [['Your note', r.report.note], ['The job’s name', bare ? null : r.report.job], ...(bare || r.report.job ? [] : [...new Set(r.report.shifts.map((x) => x.job))].map((j): [string, string | null] => ['The job’s name', j])), ...(p.initials ? r.report.clients : []).map((x): [string, string | null] => ['A client’s name', x.who]), ...r.report.trips.flatMap((x): [string, string | null][] => [[`Your note on trip ${x.n}`, x.note], [`The name of trip ${x.n}`, x.title]])];
  const share = async (f: Format) => {
    setBusy(f);
    try {
      const done = await shareReport(r.report, kind, period, f);
      if (done === 'changed') { await load(); setRead(false); Alert.alert('Your trips changed', 'Please read the report again before you share it.'); }
      if (done === 'unavailable') Alert.alert('Sharing isn’t available', 'This phone didn’t offer a way to share files.');
    } catch { Alert.alert('That didn’t work', 'The copy couldn’t be made. Your trips are safe. Please try again.'); } finally { setBusy(null); }
  };
  const pairs = (f: [string, string][]) => f.map(([a, b], i) => (
    <View key={i} accessible accessibilityLabel={`${a}: ${b}`} style={{ flexDirection: 'row', gap: 12 }}><T style={{ flex: 1 }} color={t.muted}>{a}</T><T style={{ flex: 1, fontWeight: '700', textAlign: 'right' }}>{whole(b)}</T></View>
  ));
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 14 }}>
      <ClashAsk clash={r.report.clash} />
      <T>This is all of it. Nothing else goes in the copy.</T>
      {kept || names ? <T>{`${kept && names ? 'Your notes, your clients’ names and your jobs’ names stay' : kept ? 'Your notes and your jobs’ names stay' : 'Your clients’ names stay'} on this phone. They aren’t in this copy.`}</T> : null}
      {typed.map(([where, text], i) => <NameNudge key={i} where={where} text={text} />)}
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <T variant="displaySm">{s.title}</T>
          {s.lines.map((l, i) => <T key={l} variant={i ? 'small' : 'body'} style={i ? undefined : { fontWeight: '700' }}>{l}</T>)}
        </View>
        {s.warnings.length ? <View style={{ gap: 4 }}><T style={{ fontWeight: '700' }} color={t.accentText}>Please note</T>{s.warnings.map((w) => <T key={w}>{w}</T>)}</View> : null}
        <View style={{ padding: 14, borderRadius: 14, backgroundColor: t.cardAlt }}><Figures items={s.big} max={26} /></View>
        {s.parts.map((p) => <View key={p.title} style={{ gap: 8 }}><T variant="h2">{p.title}</T>{pairs(p.rows)}{p.notes.map((n) => <T key={n} variant="small">{whole(n)}</T>)}</View>)}
        {s.table ? (
          <View style={{ gap: 10 }}>
            <Divider />
            <T variant="h2">Day by day</T>
            {s.table.rows.map(([day, ...x]) => { const head = s.table!.head.slice(1); return <View key={day} accessible><T style={{ fontWeight: '700' }}>{day}</T><T variant="small">{x.map((v, i) => `${head[i]}: ${whole(v)}`).join(' · ')}</T></View>; })}
          </View>
        ) : null}
        {s.note ? <View style={{ gap: 4 }}><T style={{ fontWeight: '700' }}>Note from the person who recorded it</T><T>{s.note}</T></View> : null}
        {s.days.map((d) => (
          <View key={d.heading} style={{ gap: 12 }}>
            <Divider />
            <View><T variant="h2">{d.heading}</T>{d.sum ? <T variant="small">{d.sum}</T> : null}</View>
            {d.shifts.map((x) => (
              <View key={x.head} style={{ gap: 6, padding: 12, borderRadius: 14, backgroundColor: t.cardAlt }}>
                <T variant="displaySm">{x.head}</T>
                <T variant="label" color={t.text}>Entered by the worker</T><View style={{ gap: 2 }}>{pairs(x.entered)}</View>
                {x.phone.length ? <><T variant="label" color={t.text} style={{ marginTop: 6 }}>Recorded by the phone in that time</T><View style={{ gap: 2 }}>{pairs(x.phone)}</View></> : null}
                <T variant="small">{x.when}</T>
              </View>
            ))}
            {d.clients.length ? <View style={{ gap: 6 }}><T style={{ fontWeight: '700' }}>Clients, entered by the worker</T>{pairs(d.clients)}{d.shared.map((n) => <T key={n} color={t.accentText}>{n}</T>)}</View> : null}
            {d.trips.map((x) => (
              <View key={x.head} style={{ gap: 4 }}>
                <T style={{ fontWeight: '700' }}>{x.head}</T><T>{x.where}</T>{x.sorted.map((n) => <T key={n}>{n}</T>)}
                <View style={{ gap: 2 }}>{pairs(x.facts)}</View>
                {x.notes.map((n) => <T key={n} color={t.accentText}>{n}</T>)}
                {x.note ? <T>Note: {x.note}</T> : null}
              </View>
            ))}
          </View>
        ))}
        <Divider />
        <View style={{ gap: 6 }}><T style={{ fontWeight: '700' }}>What this is</T>{s.about.map((a) => <T key={a} variant="small">{a}</T>)}</View>
      </Card>
      <Card style={{ paddingVertical: 4 }}>
        <ToggleRow icon="eye-outline" title="I’ve read it" subtitle="It’s right as far as I know, and it names nobody it shouldn’t." value={read} onChange={setRead} />
      </Card>
      <T variant="small">{pdf ? '' : 'Your report has letters our PDF can’t print, so it goes as a page that opens in a web browser. '}You choose where it goes. Once somebody has a copy, it can’t be taken back.</T>
    </ScrollView>
    <Foot>
      {read ? null : <T variant="small" center cap={1.3}>Read it through, then switch on “I’ve read it” at the end.</T>}
      <Button title={pdf ? 'Email the PDF' : 'Email it'} icon="mail-outline" kind="cta" size="lg" disabled={!read} onPress={() => { approve(r.report, kind, period); router.push('/work-report/email'); }} />
      <Row gap={8}>
        <Button title="Share it" icon="share-outline" kind="ghost" style={{ flex: 1, paddingHorizontal: 4 }} disabled={!read} loading={busy === 'pdf' || busy === 'page'} onPress={() => share(pdf ? 'pdf' : 'page')} />
        <Button title="Spreadsheet" icon="grid-outline" kind="ghost" style={{ flex: 1, paddingHorizontal: 4 }} disabled={!read} loading={busy === 'csv'} onPress={() => share('csv')} />
      </Row>
    </Foot>
    </View>
  );
}
