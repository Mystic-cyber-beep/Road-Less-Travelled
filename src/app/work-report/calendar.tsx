import { useFocusEffect, router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Linking, View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { Foot, NameNudge, useSaid } from '../../components/WorkForms';
import { TripOffer } from '../../components/WorkTrips';
import { BigRow, BigTitle, Button, Card, Chip, IconButton, Input, Row, Section, T, ToggleRow } from '../../components/ui';
import { dayAt, isZone, phoneZone, toUtc } from '../../core/tripTime';
import { CalEvent, initialsFor, notWritten, plannedBeside } from '../../core/workCalendar';
import { CLIENT_RULES } from '../../core/workClients';
import { Report, ReportPrefs, mondayOf, shortDay, spanWords } from '../../core/workReport';
import { CalendarPrefs, OneCalendar, addToCheck, askCalendar, calendarAllowed, calendarPrefs, calendars, checked, dropCheck, eventsIn, hasCalendar, readFrom, stopCalendar, writeTimes, writeTo } from '../../services/workCalendar';
import { Offer, changePrefs, offers, reportPrefs, review, saveClient } from '../../services/workReport';
import { useTheme } from '../../theme';

const plus = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * The phone's calendar beside the week. Events are shown here and kept nowhere: ticking one keeps initials and a time,
 * which then waits to be checked. Nothing here counts by itself.
 */
export default function WorkCalendar() {
  const { near } = useLocalSearchParams<{ near?: string }>(), t = useTheme();
  const [ok, setOk] = useState<boolean | null>(null), [settings, setSettings] = useState(false), [p, setP] = useState<CalendarPrefs | null>(null), [mine, setMine] = useState<ReportPrefs>({}), [all, setAll] = useState<OneCalendar[]>([]), [picking, setPicking] = useState(false);
  const [week, setWeek] = useState<string | null>(null), [events, setEvents] = useState<CalEvent[]>([]), [ticks, setTicks] = useState<Record<string, string>>({}), [trips, setTrips] = useState<Report['trips']>([]), [offer, setOffer] = useState<Offer[]>([]), [later, setLater] = useState<string[]>([]), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false), [said, say] = useSaid();
  const load = useCallback(async (to?: string) => {
    try {
      const prefs = await reportPrefs(), tz = isZone(prefs.tz) ? prefs.tz : phoneZone(), w = to ?? week ?? mondayOf(dayAt(Number(near) || Date.now(), tz)), from = toUtc(w, '00:00', tz)!, end = toUtc(plus(w, 7), '00:00', tz)!;
      const cal = await calendarPrefs();
      setMine(prefs); setWeek(w); setP(cal);
      setOffer(await offers((prefs.clients ?? []).filter((c) => c.start >= from && c.start < end).map((c) => c.id), cal.check));
      const r = await review('week', `week:${w}`); setTrips(r?.period.key === `week:${w}` ? r.all.trips : []);
      const yes = await calendarAllowed(); setOk(yes);
      if (yes) { setAll(await calendars()); setEvents(await eventsIn(from, end)); }
      setFailed(false);
    } catch { setFailed(true); }
  }, [near, week]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (failed) return <View style={{ flex: 1, padding: 24, gap: 14, backgroundColor: t.bg }}><T>Your calendar couldn’t be read just now. Nothing in it was changed.</T><Button title="Try again" icon="refresh" onPress={() => load()} /></View>;
  if (ok === null || !p || !week) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const tz = isZone(mine.tz) ? mine.tz : phoneZone(), from = toUtc(week, '00:00', tz)!, to = toUtc(plus(week, 7), '00:00', tz)!;

  if (!ok) return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14 }}>
        <BigTitle max={40}>Is your work in your calendar?</BigTitle>
        <T>Choose a calendar, tick the events that were work, and check each time. Nothing counts until you’ve checked it.</T>
        <T>The app reads the events in the calendars you choose. They stay on this phone: we never see them, and event names never go on a report or in a backup.</T>
        <T>You can also put your checked times back in your calendar, with initials only. The app never changes or deletes anything in it.</T>
        {settings ? <T color={t.accentText}>Your phone has calendar access turned off for this app. You can turn it on in Settings.</T> : null}
      </KeyboardScroll>
      <Foot said={said}><Button title={settings ? 'Open Settings' : 'Use my calendar'} icon="calendar-outline" kind="cta" size="lg" disabled={!hasCalendar()} onPress={async () => { if (settings) return Linking.openSettings(); const a = await askCalendar(); if (a === 'settings') setSettings(true); if (a === 'no') say('That’s fine. You can type your times instead.'); load(); }} /></Foot>
    </View>
  );

  const choose = !p.read.length || picking;
  const pick = async (id: string) => { await readFrom(p.read.includes(id) ? p.read.filter((x) => x !== id) : [...p.read, id]); setPicking(true); load(); };
  const label = (c: OneCalendar) => (c.from ? `${c.name} (${c.from})` : c.name);
  if (choose) return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 14 }}>
        <BigTitle max={40}>Which calendar has your work in it?</BigTitle>
        <T>Only the ones you choose are read.</T>
        {all.length ? <Card style={{ paddingVertical: 4 }}>{all.map((c) => <ToggleRow key={c.id} icon="calendar-outline" title={c.name} subtitle={c.from || undefined} value={p.read.includes(c.id)} onChange={() => pick(c.id)} />)}</Card> : <T>There are no calendars on this phone.</T>}
      </KeyboardScroll>
      <Foot said={said}><Button title="Show my week" icon="checkmark" kind="cta" size="lg" disabled={!p.read.length} onPress={() => setPicking(false)} /></Foot>
    </View>
  );

  const fresh = events.filter((e) => !p.taken[e.key]), waiting = p.check.filter((c) => c.start >= from && c.start < to), elsewhere = p.check.length - waiting.length, ticked = fresh.filter((e) => ticks[e.key] != null), good = ticked.length > 0 && ticked.every((e) => ticks[e.key].trim());
  const names = [...new Set((mine.clients ?? []).map((x) => x.who))], beside = (x: { start: number; end: number }) => { const b = plannedBeside(x, trips, tz); return <T variant="small" color={b.look ? t.accentText : undefined}>{b.words}</T>; };
  const out = notWritten(mine.clients ?? [], p.wrote, from, to), canAdd = all.filter((c) => c.canAdd), into = canAdd.find((c) => c.id === p.write);
  const act = async (fn: () => Promise<unknown>, done?: string) => { setBusy(true); try { await fn(); if (done) say(done); await load(); } catch { say('That didn’t work. Your calendar and your times are as they were.'); } finally { setBusy(false); } };
  const move = (n: number) => { setTicks({}); load(plus(week, n * 7)); };
  const theirs = offer.filter((o) => !later.includes(o.key));
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <Row gap={8}><IconButton icon="chevron-back" label="The week before" bg={t.cardAlt} onPress={() => move(-1)} /><T variant="h2" center header style={{ flex: 1 }}>{`${shortDay(week)} to ${shortDay(plus(week, 6))}`}</T><IconButton icon="chevron-forward" label="The week after" bg={t.cardAlt} onPress={() => move(1)} /></Row>
        {waiting.length || elsewhere ? (
          <Section title="Check these times">
            <View style={{ gap: 10 }}>
              {waiting.map((c) => (
                <View key={c.id} style={{ padding: 16, gap: 8, borderRadius: 18, borderWidth: 2, borderColor: t.primary }}>
                  <T style={{ fontWeight: '700' }}>{`${c.who}, ${shortDay(dayAt(c.start, tz))}, ${spanWords(c, tz)}?`}</T>
                  {beside(c)}
                  <Row gap={8} style={{ flexWrap: 'wrap' }}>
                    <Button title="That’s right" icon="checkmark" kind="secondary" style={{ flexGrow: 1, flexBasis: '100%' }} disabled={busy} onPress={() => act(async () => { try { await saveClient({ who: c.who, start: c.start, end: c.end, planned: [c.start, c.end] }); } catch (e) { if ((e as Error).message === 'which') { router.push({ pathname: '/work-report/client', params: { check: c.id, from: String(c.start), to: String(c.end) } }); return; } if ((e as Error).message === 'client') { say(`You already have time with ${c.who} then. Change this one.`); return; } throw e; } await checked(c.id); }, undefined)} />
                    <Button title="Change it" kind="ghost" style={{ flexGrow: 1 }} onPress={() => router.push({ pathname: '/work-report/client', params: { check: c.id, from: String(c.start), to: String(c.end) } })} />
                    <Button title="Not work" kind="ghost" style={{ flexGrow: 1 }} disabled={busy} onPress={() => act(() => dropCheck(c.id))} />
                  </Row>
                </View>
              ))}
              <T variant="small">{`Not on your report until you check them.${elsewhere ? ` ${elsewhere === 1 ? 'One more is' : `${elsewhere} more are`} in other weeks.` : ''}`}</T>
            </View>
          </Section>
        ) : null}
        {theirs.length ? (
          <Section title="Whose trips were they?">
            <View style={{ gap: 10 }}>{theirs.map((o) => <TripOffer key={`${o.key}|${o.times.map((c) => c.id).join()}|${o.rest.length}`} offer={o} tz={tz} homePaid={mine.homePaid} onHomePaid={(v) => { setMine((x) => ({ ...x, homePaid: v })); changePrefs((x) => ({ ...x, homePaid: v })).catch(() => {}); }} onDone={(words) => { say(words); load(); }} onLater={() => setLater((x) => [...x, o.key])} />)}</View>
          </Section>
        ) : null}
        <Section title="Which were work?">
          <View style={{ gap: 10 }}>
            {fresh.map((e) => {
              const on = ticks[e.key] != null;
              return (
                <Card key={e.key} style={{ gap: 8, paddingVertical: 6 }}>
                  <ToggleRow title={e.title.trim() || 'No name'} subtitle={`${shortDay(dayAt(e.start, tz))}, ${spanWords(e, tz)}`} value={on} onChange={(v) => setTicks((x) => { const n = { ...x }; if (v) n[e.key] = initialsFor(e.title); else delete n[e.key]; return n; })} />
                  {on ? (
                    <View style={{ gap: 8, paddingBottom: 8 }}>
                      {names.length ? <Row gap={8} style={{ flexWrap: 'wrap' }}>{names.slice(-8).map((n) => <Chip big key={n} label={n} selected={ticks[e.key].trim() === n} onPress={() => setTicks((x) => ({ ...x, [e.key]: n }))} />)}</Row> : null}
                      <Input label="Initials to keep" value={ticks[e.key]} maxLength={CLIENT_RULES.nameMax} placeholder="e.g. AB" autoCorrect={false} autoCapitalize="characters" style={{ minHeight: 48 }} onChangeText={(v) => setTicks((x) => ({ ...x, [e.key]: v }))} />
                      <NameNudge text={ticks[e.key]} />
                      {beside(e)}
                    </View>
                  ) : null}
                </Card>
              );
            })}
            {fresh.length ? <T variant="small">Event names are only shown here. We keep the initials and the time.</T> : <T>{events.length ? 'That’s all of this week’s events.' : 'Nothing with a time in it this week.'}</T>}
            <BigRow icon="calendar-outline" title="Choose calendars" sub={all.filter((c) => p.read.includes(c.id)).map(label).join(', ')} onPress={() => setPicking(true)} />
          </View>
        </Section>
        {canAdd.length && (mine.clients ?? []).some((c) => c.start >= from && c.start < to) ? (
          <Section title="Put my checked times in">
            <View style={{ gap: 10 }}>
              {out.length ? (
                <>
                  <T>It adds an event for each time you’ve checked this week, with initials only. Anyone who shares that calendar will see it.</T>
                  <Row gap={8} style={{ flexWrap: 'wrap' }}>{canAdd.map((c) => <Chip big key={c.id} label={label(c)} selected={p.write === c.id} onPress={() => act(() => writeTo(c.id))} />)}</Row>
                  <Button title={`Add ${out.length === 1 ? 'one time' : `${out.length} times`}`} icon="add" kind="secondary" disabled={!into || busy} onPress={() => act(async () => { const n = await writeTimes(out, tz); say(n ? `${n === 1 ? 'One time is' : `${n} times are`} in ${into!.name} now.` : 'Nothing was added.'); })} />
                </>
              ) : <T>This week’s checked times are in your calendar. If you change one here, change it there too: the app never touches an event once it’s in.</T>}
            </View>
          </Section>
        ) : null}
        <View style={{ height: 14 }} />
        <BigRow icon="close-circle-outline" title="Stop using my calendar" sub="Your calendar and your checked times stay as they are" right={null} onPress={() => act(async () => { await stopCalendar(); setTicks({}); }, 'Stopped. To take away the permission too, use your phone’s settings.')} />
      </KeyboardScroll>
      <Foot said={said}><Button title={ticked.length ? `Add ${ticked.length === 1 ? 'one' : ticked.length} to check` : 'Tick what was work'} icon="checkmark" kind="cta" size="lg" disabled={!good} loading={busy} onPress={() => act(async () => { await addToCheck(ticked.map((e) => ({ key: e.key, who: ticks[e.key], start: e.start, end: e.end }))); setTicks({}); })} /></Foot>
    </View>
  );
}
