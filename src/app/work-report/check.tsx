import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Button, Card, Divider, T, ToggleRow } from '../../components/ui';
import { ReportKind, sheetOf } from '../../core/workReport';
import { Format, Review, review, shareReport } from '../../services/workReport';
import { useApp } from '../../state/store';
import { useTheme } from '../../theme';

/** Exactly the words that go in the copy. Sharing waits for the person to say they've read it. */
export default function CheckReport() {
  const { kind, period } = useLocalSearchParams<{ kind: ReportKind; period: string }>(), t = useTheme();
  const version = useApp((s) => s.dataVersion);
  const [r, setR] = useState<Review | null | undefined>(undefined), [read, setRead] = useState(false), [busy, setBusy] = useState<Format | null>(null), [at, setAt] = useState(Date.now());
  const load = useCallback(async () => {
    const next = await review(kind, period).catch(() => null);
    setAt(Date.now());
    setR((had) => { if (had && JSON.stringify(had.report) !== JSON.stringify(next?.report)) setRead(false); return next && next.period.key === period && next.report.trips.length ? next : null; });
  }, [kind, period]);
  useFocusEffect(useCallback(() => { load(); }, [load, version]));

  if (r === undefined) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!r) return <View style={{ padding: 24 }}><T>There’s nothing to share here now. Go back to choose another shift, day or week.</T></View>;
  const s = sheetOf(r.report, at);
  const share = async (f: Format) => {
    setBusy(f);
    try {
      const done = await shareReport(r.report, kind, period, f);
      if (done === 'changed') { await load(); setRead(false); Alert.alert('Your trips changed', 'Please read the report again before you share it.'); }
      if (done === 'unavailable') Alert.alert('Sharing isn’t available', 'This phone didn’t offer a way to share files.');
    } catch { Alert.alert('That didn’t work', 'The copy couldn’t be made. Your trips are safe. Please try again.'); } finally { setBusy(null); }
  };
  const pairs = (f: [string, string][]) => f.map(([a, b]) => (
    <View key={a} accessible accessibilityLabel={`${a}: ${b}`} style={{ flexDirection: 'row', gap: 12 }}><T style={{ flex: 1 }} color={t.muted}>{a}</T><T style={{ flex: 1, fontWeight: '700', textAlign: 'right' }}>{b}</T></View>
  ));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14 }}>
      <T>This is all of it. Nothing else goes in the copy.</T>
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <T variant="displaySm">{s.title}</T>
          {s.lines.map((l, i) => <T key={l} variant={i ? 'small' : 'body'} style={i ? undefined : { fontWeight: '700' }}>{l}</T>)}
        </View>
        {s.warnings.length ? <View style={{ gap: 4 }}><T style={{ fontWeight: '700' }} color={t.accentText}>Please note</T>{s.warnings.map((w) => <T key={w}>{w}</T>)}</View> : null}
        <Divider />
        <View style={{ gap: 8 }}>{pairs(s.totals)}</View>
        {s.note ? <View style={{ gap: 4 }}><T style={{ fontWeight: '700' }}>Note from the person who recorded it</T><T>{s.note}</T></View> : null}
        {s.days.map((d) => (
          <View key={d.heading} style={{ gap: 12 }}>
            <Divider />
            <View><T variant="h2">{d.heading}</T><T variant="small">{d.sum}</T></View>
            {d.trips.map((x) => (
              <View key={x.head} style={{ gap: 4 }}>
                <T style={{ fontWeight: '700' }}>{x.head}</T><T>{x.where}</T>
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
      <Button title="Share a page to print" icon="print-outline" size="lg" disabled={!read} loading={busy === 'page'} onPress={() => share('page')} />
      <Button title="Share a spreadsheet file" icon="grid-outline" kind="secondary" size="lg" disabled={!read} loading={busy === 'csv'} onPress={() => share('csv')} />
      <T variant="small">You choose where it goes. The page opens in a web browser, where Print can also save it as a PDF. Once you’ve sent a copy to someone, it can’t be taken back.</T>
    </ScrollView>
  );
}
