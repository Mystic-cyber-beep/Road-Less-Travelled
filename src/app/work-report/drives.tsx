import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Foot, useSaid } from '../../components/WorkForms';
import { TripOffer } from '../../components/WorkTrips';
import { calendarPrefs } from '../../services/workCalendar';
import { BigTitle, Button, Card, Chip, Row, T } from '../../components/ui';
import { dayAt } from '../../core/tripTime';
import { DriveMark, SORTS } from '../../core/workClients';
import { ReportKind, SORTED, dur, shortDay, timeAt } from '../../core/workReport';
import { Drive, Offer, Review, drivesIn, offers, review, sortDrives } from '../../services/workReport';
import { fmtKm, useTheme } from '../../theme';

/** What each drive was for, so driving can be shown on its own. The person says; the app only offers a guess. */
export default function Drives() {
  const { kind, period } = useLocalSearchParams<{ kind: ReportKind; period: string }>(), t = useTheme();
  const [r, setR] = useState<Review | null>(null), [all, setAll] = useState<Drive[] | null>(null), [offer, setOffer] = useState<Offer[]>([]), [said, say] = useSaid();
  const load = useCallback(async () => { const x = await review(kind, period).catch(() => null); setR(x); setOffer(x ? await offers(x.period.clients, (await calendarPrefs()).check).catch(() => []) : []); setAll(x ? await drivesIn(x) : []); }, [kind, period]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!all) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!r || (!all.length && !offer.length)) return <View style={{ padding: 24 }}><T>No drives here. A walk, or a ride in somebody else’s car, isn’t sorted.</T></View>;

  const names = [...new Set([...r.report.clients.map((c) => c.who), ...(r.prefs.clients ?? []).filter((c) => r.period.clients.includes(c.id)).map((c) => c.who), ...all.flatMap((d) => d.mark?.who ?? [])])].sort(), left = all.filter((d) => !d.mark);
  const put = async (changes: { d: Drive; mark: Omit<DriveMark, 'span'> | null }[]) => {
    const next = all.map((x) => { const c = changes.find((y) => y.d === x); return c ? { ...x, mark: c.mark ? { span: x.span, ...c.mark } : null } : x; });
    setAll(next);
    // every drive has been spoken for here: there's nothing left to ask about these times
    await sortDrives(changes.map(({ d, mark }) => ({ id: d.id, span: d.span, mark })), next.every((x) => x.mark) ? r.period.clients : []);
  };
  const sum = (k: DriveMark['sort'] | null) => all.filter((d) => (d.mark?.sort ?? null) === k), words = (d: Drive[]) => `${fmtKm(d.reduce((s, x) => s + x.meters, 0), 1)}, ${dur(d.reduce((s, x) => s + x.ms, 0))}`;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 14 }}>
        <BigTitle max={36}>What was each drive for?</BigTitle>
        {offer.map((o) => <TripOffer key={o.key} offer={o} tz={r.tz} onDone={(words) => { say(words); load(); }} onLater={() => setOffer((x) => x.filter((y) => y !== o))} />)}
        {offer.length ? null : <>
        {left.length ? <Button title={left.length === all.length ? 'Fill it in for me' : `Fill in the other ${left.length}`} icon="color-wand-outline" kind="secondary" onPress={() => put(left.map((d) => ({ d, mark: d.guess })))} /> : null}
        {left.length ? <T variant="small">It guesses from your clients’ times, and home at each end of the day. Change any that are wrong.</T> : null}
        {all.map((d) => (
          <Card key={`${d.id}${d.span[0]}`} style={{ gap: 10 }}>
            <View><T style={{ fontWeight: '700' }}>{`${kind === 'day' ? '' : `${shortDay(dayAt(d.span[0], r.tz))}, `}From ${timeAt(d.span[0], r.tz)}`}</T><T variant="small">{words([d])}</T></View>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>{SORTS.map((s) => <Chip big key={s.key} label={s.label} selected={d.mark?.sort === s.key} onPress={() => put([{ d, mark: d.mark?.sort === s.key ? null : { sort: s.key, who: s.key === 'home' ? undefined : d.mark?.who ?? (s.key === 'with' && names.length === 1 ? names : undefined) } }])} />)}</Row>
            {d.mark && names.length ? (
              <View style={{ gap: 8 }}>
                <T variant="small">{d.mark.sort === 'with' ? 'Who was with you?' : 'Was it for anyone? One, both or nobody.'}</T>
                <Row gap={8} style={{ flexWrap: 'wrap' }}>{names.map((n) => { const w = d.mark!.who ?? [], on = w.includes(n); return <Chip big key={n} label={n} selected={on} onPress={() => put([{ d, mark: { sort: d.mark!.sort, who: on ? w.filter((x) => x !== n) : [...w, n].sort() } }])} />; })}</Row>
              </View>
            ) : null}
          </Card>
        ))}
        <Card style={{ gap: 6 }}>
          {([...SORTS.map((s) => s.key), null] as const).filter((k) => sum(k).length).map((k) => <View key={k ?? ''} accessible style={{ flexDirection: 'row', gap: 12 }}><T style={{ flex: 1 }} color={t.muted}>{SORTED[k ?? 'none']}</T><T style={{ fontWeight: '700' }}>{words(sum(k))}</T></View>)}
        </Card>
        <T variant="small">The report lists each kind apart. It never says what you should be paid.</T>
        </>}
      </ScrollView>
      <Foot said={said}><Button title="Done" icon="checkmark" kind="cta" size="lg" onPress={() => router.back()} /></Foot>
    </View>
  );
}
