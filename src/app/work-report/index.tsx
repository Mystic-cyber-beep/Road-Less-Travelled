import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { ZonePick } from '../../components/TripForms';
import { Button, Card, IconButton, IconName, Input, Row, Section, T } from '../../components/ui';
import { Places, ReportKind, ReportTrip, TRAVEL, periodTitle, shortDay, totalRows, tripFacts, tripNotes, warnings, when, whereOf } from '../../core/workReport';
import { dayAt } from '../../core/tripTime';
import { Review, changePrefs, clearCopies, review } from '../../services/workReport';
import { useApp } from '../../state/store';
import { radius, useTheme } from '../../theme';

const KINDS: { key: ReportKind; label: string; earlier: string; later: string }[] = [
  { key: 'shift', label: 'Shift', earlier: 'Earlier shift', later: 'Later shift' },
  { key: 'day', label: 'Day', earlier: 'Earlier day with work trips', later: 'Later day with work trips' },
  { key: 'week', label: 'Week', earlier: 'Earlier week with work trips', later: 'Later week with work trips' },
];
const PLACES: { key: Places; title: string; text: string }[] = [
  { key: 'stops', title: 'Stop numbers only', text: '“Stop 1 to Stop 2”. No place names at all.' },
  { key: 'towns', title: 'Towns and suburbs', text: '“Unley to Norwood”. Never a street or an address.' },
  { key: 'names', title: 'Towns, and the names I gave my trips', text: 'Check first that no trip’s name says who you visited or where they live.' },
];
const TRAVEL_ICON: Record<ReportTrip['travel'], IconName> = { driver: 'car-sport', passenger: 'people', walk: 'walk' };

/** A shift, a day or a week of the trips marked Work: look it over, leave trips out, add notes. */
export default function WorkReport() {
  const t = useTheme();
  const version = useApp((s) => s.dataVersion);
  const [kind, setKind] = useState<ReportKind>('day');
  const [r, setR] = useState<Review | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState(''), [note, setNote] = useState('');
  const want = useRef<{ kind: ReportKind; key?: string | null; near?: number }>({ kind: 'day' });
  const turn = useRef(0), typed = useRef<string | null>(null);

  const load = useCallback(async () => {
    const mine = ++turn.current, w = want.current;
    try {
      const next = await review(w.kind, w.key, { near: w.near });
      if (mine !== turn.current) return;
      setFailed(false); setR(next);
      if (!next) return;
      want.current = { kind: w.kind, key: next.period.key, near: next.period.from };
      if (typed.current !== next.period.key) { typed.current = next.period.key; setName(next.prefs.name ?? ''); setNote(next.prefs.notes?.[next.period.key] ?? ''); }
    } catch { if (mine === turn.current) setFailed(true); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load, version]));
  useEffect(() => { clearCopies(); }, []);

  const go = (w: { kind: ReportKind; key?: string; near?: number }) => { want.current = w; setKind(w.kind); load(); };
  const pickPlaces = async (places: Places) => { await changePrefs((p) => ({ ...p, places })); load(); };

  if (failed) return <View style={{ padding: 24, gap: 14 }}><T>Your work trips couldn’t be read just now. They’re safe on this phone.</T><Button title="Try again" icon="refresh" onPress={load} /></View>;
  if (r === undefined) return <View style={{ padding: 40 }}><ActivityIndicator color={t.primary} accessibilityLabel="Adding up your work trips" /></View>;
  if (!r) return (
    <View style={{ padding: 24, gap: 14 }}>
      <T variant="displaySm">No work trips yet</T>
      <T>Only trips you mark as Work can be in a report. In Journeys, tap a trip’s tag and choose Work.</T>
      <Button title="Back to Journeys" icon="arrow-back" kind="secondary" onPress={() => router.back()} />
    </View>
  );

  const k = KINDS.find((x) => x.key === kind)!, { report, all, period, periods, at, tz } = r;
  const kept = new Map(report.trips.map((x) => [x.id, x]));
  const warn = warnings(report);
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <T>The trips you marked as Work, as this phone recorded them. Look them over first. Nothing leaves your phone unless you share it.</T>

      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
        {KINDS.map((x) => {
          const on = x.key === kind;
          return (
            <Pressable key={x.key} onPress={() => go({ kind: x.key, near: period.from })} accessibilityRole="radio" accessibilityLabel={x.label} accessibilityState={{ checked: on, selected: on }}
              style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: on ? t.primary : t.border, backgroundColor: on ? t.primary : t.card }}>
              <T cap={1.4} style={{ fontWeight: '700' }} color={on ? t.primaryText : t.text}>{x.label}</T>
            </Pressable>
          );
        })}
      </View>
      <Row gap={8} style={{ marginTop: 12 }}>
        <View style={{ opacity: at > 0 ? 1 : 0.35 }}><IconButton icon="chevron-back" label={k.earlier} bg={t.cardAlt} onPress={at > 0 ? () => go({ kind, key: periods[at - 1].key }) : undefined} /></View>
        <View style={{ flex: 1 }}><T center style={{ fontWeight: '700' }}>{periodTitle(kind, period, all.trips[0]?.startTz ?? tz)}</T></View>
        <View style={{ opacity: at < periods.length - 1 ? 1 : 0.35 }}><IconButton icon="chevron-forward" label={k.later} bg={t.cardAlt} onPress={at < periods.length - 1 ? () => go({ kind, key: periods[at + 1].key }) : undefined} /></View>
      </Row>
      {kind === 'shift' ? <T variant="small" center style={{ marginTop: 6 }}>Work trips less than 5 hours apart are put together. Leave out any that don’t belong.</T> : null}

      {report.trips.length ? (
        <Card style={{ marginTop: 14, gap: 10 }}>
          {totalRows(report).map(([a, b]) => (
            <View key={a} accessible accessibilityLabel={`${a}: ${b}`} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <T style={{ flex: 1 }} color={t.muted}>{a}</T><T style={{ flex: 1, fontWeight: '700', textAlign: 'right' }}>{b}</T>
            </View>
          ))}
        </Card>
      ) : null}
      {warn.length ? (
        <View style={{ marginTop: 12, padding: 14, gap: 6, borderRadius: radius.md, borderWidth: 1.5, borderColor: t.accentText, backgroundColor: t.card }}>
          <Row gap={8}><Ionicons name="alert-circle-outline" size={20} color={t.accentText} /><T style={{ fontWeight: '700' }}>Before you share it</T></Row>
          {warn.map((w) => <T key={w}>{w}</T>)}
        </View>
      ) : null}

      <Section title={all.trips.length === 1 ? '1 trip' : `${all.trips.length} trips`}>
        <View style={{ gap: 10 }}>
          {all.trips.length ? <T variant="small">Tap a trip to leave it out, change what it was for, or add a note.</T> : <T>It’s still being recorded. Finish the trip first.</T>}
          {all.trips.map((x) => <TripCard key={x.id} trip={kept.get(x.id)} was={x} places={report.places} tz={tz} day={kind === 'day' ? null : shortDay(dayAt(x.start, x.startTz))} />)}
        </View>
      </Section>
      {all.trips.length && !report.trips.length ? <T style={{ marginTop: 14 }}>You’ve left every trip out, so there’s nothing to share.</T> : null}

      <Section title="Where you went">
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {PLACES.map((p) => {
            const on = (r.prefs.places ?? 'stops') === p.key;
            return (
              <Pressable key={p.key} onPress={() => pickPlaces(p.key)} accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }} accessibilityLabel={`${p.title}. ${p.text}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, padding: 12, borderRadius: radius.md, borderWidth: on ? 2 : 1, borderColor: on ? t.primary : t.border, backgroundColor: t.card }}>
                <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? t.primary : t.muted} />
                <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{p.title}</T><T variant="small">{p.text}</T></View>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Section title="If you like">
        <View style={{ gap: 14 }}>
          <Input label="Your name on the report" value={name} maxLength={60} placeholder="Leave empty for no name" autoCorrect={false}
            onChangeText={(v) => { setName(v); changePrefs((p) => ({ ...p, name: v })).catch(() => {}); }} style={{ minHeight: 48 }} />
          <View style={{ gap: 6 }}>
            <Input label={`A note about this ${kind}`} value={note} maxLength={600} multiline placeholder="e.g. Forgot to start the first trip"
              onChangeText={(v) => { setNote(v); changePrefs((p) => ({ ...p, notes: { ...p.notes, [period.key]: v } })).catch(() => {}); }} style={{ minHeight: 76, textAlignVertical: 'top' }} />
            <T variant="small">Your note is printed on the report. Please leave out other people’s names, health and addresses.</T>
          </View>
          <ZonePick big label="Days and times are in" tz={tz} onChange={async (z) => { await changePrefs((p) => ({ ...p, tz: z })); want.current = { kind, near: period.from }; load(); }} />
        </View>
      </Section>

      <Button title="See the finished report" icon="document-text-outline" size="lg" style={{ marginTop: 24 }} disabled={!report.trips.length}
        onPress={() => router.push({ pathname: '/work-report/check', params: { kind, period: period.key } })} />
      <T variant="small" center style={{ marginTop: 12 }}>A record of travel recorded by this phone. Not payroll, tax or award advice, and not proof of hours worked.</T>
    </KeyboardScroll>
  );
}

function TripCard({ trip, was, day, places, tz }: { places: Places; tz: string; trip?: ReportTrip; was: ReportTrip; day: string | null }) {
  const t = useTheme(), x = trip ?? was, out = !trip;
  const notes = tripNotes(x, tz), head = `${out ? '' : `Trip ${x.n}: `}${day ? `${day}, ` : ''}${when(x, tz)}`;
  const where = out ? '' : whereOf(x, places);
  const facts = tripFacts(x).filter(([a]) => a !== 'Start to finish').map(([a, b]) => (a === 'Distance recorded' ? b : `${a} ${b}`)).join(' · ');
  return (
    <Card onPress={() => router.push({ pathname: '/work-report/trip', params: { id: x.id } })} style={out ? { backgroundColor: t.cardAlt } : undefined}
      label={[out ? 'Left out' : null, head, TRAVEL[x.travel], where, facts, ...notes, x.note ? `Your note: ${x.note}` : null].filter(Boolean).join('. ')}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <Ionicons name={TRAVEL_ICON[x.travel]} size={22} color={out ? t.muted : t.primary} />
        <View style={{ flex: 1, gap: 3 }}>
          {out ? <T variant="label">Left out</T> : null}
          <T style={{ fontWeight: '700' }} color={out ? t.muted : t.text}>{head}</T>
          {where ? <T>{where}</T> : null}
          <T variant="small">{facts}</T>
          {out ? null : notes.map((n) => <T key={n} variant="small" color={t.accentText}>{n}</T>)}
          {x.note ? <T variant="small" color={t.text}>Your note: {x.note}</T> : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={t.muted} />
      </Row>
    </Card>
  );
}
