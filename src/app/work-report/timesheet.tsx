import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { FormOnScreen } from '../../components/WorkFormPage';
import { Foot, NameNudge, NoteInput, useSaid } from '../../components/WorkForms';
import { BigRow, Button, Card, IconButton, Input, Row, T, ToggleRow } from '../../components/ui';
import { dayAt, isZone, phoneZone } from '../../core/tripTime';
import { FORM_RULES, WorkForm, payDays } from '../../core/workForm';
import { Answers, FormPage, boxKey, formFits, formPage, initialsFor, payTitle } from '../../core/workFormPage';
import { sampleReport } from '../../core/workFormSample';
import { Report, noteKey } from '../../core/workReport';
import { PageFormat, keptForms, payReview, removeForm, saveAnswers, sharePage } from '../../services/workForms';
import { Review, changePrefs, isReady, reportPrefs } from '../../services/workReport';
import { useTheme } from '../../theme';

type Got = { form: WorkForm; mine: boolean; r: Review | null; report: Report | null; names: string[]; at: number; today: string };

/** The worker's figures on a business's form: pick the pay period, fill the boxes, read all of it, then send it. */
export default function Timesheet() {
  const { id, sample } = useLocalSearchParams<{ id: string; sample?: string }>(), t = useTheme();
  const [got, setGot] = useState<Got | null | undefined>(undefined), [a, setA] = useState<Answers>({}), [read, setRead] = useState(false), [busy, setBusy] = useState<PageFormat | null>(null), [note, setNote] = useState(''), [said, say] = useSaid();
  const key = useRef<string | null>(null), turn = useRef(0), typed = useRef<string | null>(null), first = useRef(true);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const k = await keptForms(), f = k.forms.find((x) => x.form.id === id);
      if (!f) return setGot(null);
      const p = await reportPrefs(), tz = isZone(p.tz) ? p.tz : phoneZone(), today = dayAt(Date.now(), tz), made = sample ? sampleReport(f.form, today, tz) : null, r = made ? null : await payReview(f.form, key.current);
      if (mine !== turn.current) return;
      if (r) { key.current = r.period.key; const n = noteKey(r.period.key, r.job); if (typed.current !== n) { typed.current = n; setNote(r.prefs.notes?.[n] ?? ''); } }
      if (first.current) { first.current = false; setA(made ? {} : k.answers[id] ?? {}); }
      const next: Got = { form: f.form, mine: !!f.mine, r, report: made?.report ?? (r && isReady(r.report) ? r.report : null), names: made?.names ?? [...(p.clients ?? [])].sort((x, y) => x.entered - y.entered).map((c) => c.who), at: Date.now(), today };
      setGot((had) => { if (had && JSON.stringify([had.form, had.report]) !== JSON.stringify([next.form, next.report])) setRead(false); return next; });
    } catch { if (mine === turn.current) setGot(null); }
  }, [id, sample]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const page = useMemo<FormPage | null>(() => (got?.report ? formPage(got.report, got.form, a, got.at, got.names) : null), [got, a]);

  if (got === undefined) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!got) return <View style={{ padding: 24, gap: 14 }}><T>That form isn’t on this phone any more, or it couldn’t be read just now.</T><Button title="Try again" icon="refresh" onPress={load} /></View>;
  const { form: f, r } = got, days = r ? payDays(r.period.key) : null, fortnight = f.period.weeks === 2, word = fortnight ? 'fortnight' : 'week';
  const answer = (k: string, v: string | boolean) => { const next = { ...a, [k]: v }; setA(next); setRead(false); if (!sample) saveAnswers(f.id, next).catch(() => say('That couldn’t be saved.')); };
  const go = (to: number) => { if (r?.periods[to]) { key.current = r.periods[to].key; setRead(false); load(); } };
  const share = async (format: PageFormat) => {
    if (!r || !page) return;
    setBusy(format);
    try {
      const done = await sharePage({ r, form: f, page }, format);
      if (done === 'changed') { setRead(false); await load(); say('Something changed. Read it again, then send it.'); }
      if (done === 'unavailable') say('This phone didn’t offer a way to share files.');
    } catch { say('That didn’t work. Your hours are safe. Please try again.'); } finally { setBusy(null); }
  };
  const remove = () => Alert.alert('Remove this form?', 'The form and what you typed in its boxes go from this phone. Your hours and trips stay.', [{ text: 'Keep it', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: async () => { await removeForm(f.id); router.back(); } }]);
  const initials = initialsFor(got.names), renamed = page?.blocks.some((b) => b.key === 'clients') ? [...new Set(got.report!.clients.map((c) => c.who))].filter((w) => initials.get(w) && initials.get(w) !== w) : [];
  const hidden = !sample && r?.prefs.noClients && f.lines.some((l) => l.key === 'clients'), notes = f.lines.some((l) => l.key === 'notes');
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 14 }} keyboardShouldPersistTaps="handled">
        {sample ? <View style={{ padding: 14, borderRadius: 14, backgroundColor: t.cardAlt }}><T style={{ fontWeight: '700' }}>Made-up work, to show how it looks.</T><T variant="small">Nobody here is real, and it can’t be sent.</T></View> : (
          <View><T variant="h2">{f.business}</T><T variant="small">{got.mine ? 'A form set up on this phone.' : 'A form from a file. We don’t check who made it, so only send it to people you know.'}</T></View>
        )}
        {days && r ? (
          <Row gap={8}>
            <View style={{ opacity: r.at > 0 ? 1 : 0.35 }}><IconButton icon="chevron-back" label={`Earlier ${word}`} bg={t.cardAlt} onPress={r.at > 0 ? () => go(r.at - 1) : undefined} /></View>
            <T variant="h2" center header style={{ flex: 1 }}>{payTitle(days)}</T>
            <View style={{ opacity: r.at < r.periods.length - 1 ? 1 : 0.35 }}><IconButton icon="chevron-forward" label={`Later ${word}`} bg={t.cardAlt} onPress={r.at < r.periods.length - 1 ? () => go(r.at + 1) : undefined} /></View>
          </Row>
        ) : null}
        {days && got.today <= days[1] && got.today >= days[0] ? <T color={t.accentText}>{`This ${word} isn’t over yet.`}</T> : null}
        {page ? null : <><T>{`There are no hours or work trips ${r ? `in this ${word}` : 'yet'}, so there’s nothing to fill in.`}</T><Button title="Add my hours" icon="time-outline" onPress={() => router.push('/work-report/hours')} /></>}
        {page && f.boxes.length ? (
          <Card style={{ gap: 14 }}>
            <T variant="h2">For you to fill in</T>
            {f.boxes.map((b) => { const k = boxKey(b), v = a[k]; return b.kind === 'tick' ? <ToggleRow key={k} icon="checkbox-outline" title={b.label} value={v === true} onChange={(x) => answer(k, x)} />
              : <View key={k} style={{ gap: 6 }}><Input label={b.label} accessibilityLabel={b.label} value={typeof v === 'string' ? v : ''} maxLength={FORM_RULES.answer} autoCorrect={false} style={{ minHeight: 48 }} onChangeText={(x) => answer(k, x)} />{typeof v === 'string' ? <NameNudge text={v} /> : null}</View>; })}
            <T variant="small">Only put in what you’re happy to send. A box can stay empty.</T>
          </Card>
        ) : null}
        {page && r && notes ? <NoteInput label={`A note about this ${word}`} value={note} maxLength={600} placeholder="e.g. Swapped a shift" onChangeText={(v) => { setNote(v); setRead(false); changePrefs((p) => ({ ...p, notes: { ...p.notes, [noteKey(r.period.key, r.job)]: v } })).then(load, () => say('That couldn’t be saved.')); }} /> : null}
        {page ? (
          <>
            {r && (r.noJob || r.noJobHours) ? <T color={t.accentText}>Some work here has no job chosen, so it isn’t on this timesheet. See it under All work.</T> : null}
            {renamed.map((w) => <T key={w} variant="small">{`${w} is printed as ${initials.get(w)}. Only you see this.`}</T>)}
            {hidden ? <T variant="small">This form has a part for each client. You keep clients off your reports, so it’s left out.</T> : null}
            {!sample && got.report?.askShared ? <BigRow icon="help-circle-outline" title="Two clients overlap" sub="It counts once for now. Say if your work pays you for both" onPress={() => router.push('/work-report/setup')} /> : null}
            {sample ? null : <T style={{ fontWeight: '700' }}>This is all of it. Nothing else goes in the copy.</T>}
            <FormOnScreen page={page} />
            {sample ? null : <Card style={{ paddingVertical: 4 }}><ToggleRow icon="eye-outline" title="I’ve read it" subtitle="It’s right as far as I know, and it names nobody it shouldn’t." value={read} onChange={setRead} /></Card>}
            {sample ? null : <T variant="small">{formFits(page) ? '' : 'It has letters our PDF can’t print, so it goes as a page that opens in a web browser. '}You choose where it goes. Once somebody has a copy, it can’t be taken back.</T>}
          </>
        ) : null}
        {sample || got.mine ? null : <Button title="Remove this form" icon="trash-outline" kind="ghost" onPress={remove} />}
      </KeyboardScroll>
      {page && !sample ? (
        <Foot said={said}>
          {read ? null : <T variant="small" center cap={1.3}>Read it through, then switch on “I’ve read it” at the end.</T>}
          <Button title={formFits(page) ? 'Send the PDF' : 'Send it'} icon="share-outline" kind="cta" size="lg" disabled={!read} loading={busy === 'page'} onPress={() => share('page')} />
          <Button title="Spreadsheet" icon="grid-outline" kind="ghost" disabled={!read} loading={busy === 'csv'} onPress={() => share('csv')} />
        </Foot>
      ) : null}
    </View>
  );
}
