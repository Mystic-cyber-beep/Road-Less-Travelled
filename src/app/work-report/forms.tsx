import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSaid } from '../../components/WorkForms';
import { BigRow, Button, Card, Section, T } from '../../components/ui';
import { STARTS, StartKey } from '../../core/workForm';
import { isZone, phoneZone } from '../../core/tripTime';
import { KeptForm, isFull, keptForms, openFormFile, startForm } from '../../services/workForms';
import { reportPrefs } from '../../services/workReport';
import { useTheme } from '../../theme';

/** Timesheets laid out a business's own way: open one that was sent, or set one up to send. */
export default function TimesheetForms() {
  const t = useTheme(), [forms, setForms] = useState<KeptForm[] | null>(null), [full, setFull] = useState(false), [busy, setBusy] = useState(false), [said, say] = useSaid();
  const load = useCallback(() => keptForms().then((k) => { setForms(k.forms); setFull(isFull(k)); }, () => setForms([])), []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  if (!forms) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const open = async () => {
    setBusy(true);
    try {
      const r = await openFormFile();
      if (!r) return;
      if (!r.ok) return say(r.why);
      router.push({ pathname: '/work-report/timesheet', params: { id: r.form.id } });
    } catch { say('That file couldn’t be opened. Save it on this phone first, then try again.'); } finally { setBusy(false); }
  };
  const start = async (k: StartKey) => {
    if (full) return say('You have ten forms already. Remove one you don’t use first.');
    const p = await reportPrefs(), f = await startForm(k, isZone(p.tz) ? p.tz : phoneZone());
    router.push({ pathname: '/work-report/form-setup', params: { id: f.id } });
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 12 }}>
      <T>Does your work have its own way of doing timesheets? Its form lays out the hours and figures you already have.</T>
      {said ? <View accessibilityLiveRegion="polite"><T color={t.accentText} style={{ fontWeight: '700' }}>{said}</T></View> : null}
      {forms.map(({ form: f, mine }) => {
        const draft = mine && !f.business;
        return (
          <Card key={f.id} style={{ gap: 4 }}>
            <T variant="h2">{f.business || 'No name yet'}</T>
            <T variant="small">{`${mine ? 'Set up on this phone' : 'Opened from a file'}. ${f.period.weeks === 2 ? 'Fortnightly' : 'Weekly'}.`}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {draft ? null : <Button title="Fill it in" label={`Fill in the timesheet for ${f.business}`} icon="document-text-outline" style={{ flexGrow: 1 }} onPress={() => router.push({ pathname: '/work-report/timesheet', params: { id: f.id } })} />}
              {mine ? <Button title={draft ? 'Finish setting it up' : 'Change it'} label={draft ? undefined : `Change the form for ${f.business}`} icon="create-outline" kind="secondary" style={{ flexGrow: 1 }} onPress={() => router.push({ pathname: '/work-report/form-setup', params: { id: f.id } })} /> : null}
            </View>
          </Card>
        );
      })}
      <Button title="Open a form I was sent" icon="folder-open-outline" kind={forms.length ? 'secondary' : 'cta'} size="lg" loading={busy} onPress={open} />
      <Section title="Set one up for a business">
        <T variant="small">Pick the closest. You can change all of it, then send it to the people who work there.</T>
        {STARTS.map((s) => <BigRow key={s.key} icon={s.key === 'support' ? 'people-outline' : s.key === 'trade' ? 'hammer-outline' : 'cube-outline'} title={s.label} onPress={() => start(s.key)} />)}
      </Section>
      <T variant="small">A form is a small file that holds a layout and nothing about anybody. It sends nothing back to whoever made it.</T>
    </ScrollView>
  );
}
