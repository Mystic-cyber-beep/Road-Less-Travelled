import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Pressable, View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { WordInput } from '../../components/WorkFormPage';
import { Foot, useSaid } from '../../components/WorkForms';
import { BigRow, Button, Card, Chip, IconButton, Input, Row, Section, T } from '../../components/ui';
import { FORM_RULES, FormBox, LINES, LineKey, USUAL, WorkForm, addDays, formProblem, payDays, payKey, same, startOf, wordOf, wrongWords } from '../../core/workForm';
import { payTitle } from '../../core/workFormPage';
import { dayAt, isZone, phoneZone } from '../../core/tripTime';
import { mondayOf } from '../../core/workReport';
import { keptForm, pickLogo, removeForm, saveForm, shareForm } from '../../services/workForms';
import { reportPrefs } from '../../services/workReport';
import { useTheme } from '../../theme';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** A business sets its form up once: name, logo, lines, words, boxes and pay period. Saved as they go. */
export default function FormSetup() {
  const { id } = useLocalSearchParams<{ id: string }>(), t = useTheme(), [f, setF] = useState<WorkForm | null | undefined>(undefined), [today, setToday] = useState('');
  const [open, setOpen] = useState<LineKey | null>(null), [box, setBox] = useState(''), [busy, setBusy] = useState<'logo' | 'share' | null>(null), [said, say] = useSaid();
  const words = useRef<Partial<Record<LineKey, string>>>({});
  useEffect(() => { Promise.all([keptForm(id), reportPrefs()]).then(([k, p]) => { setToday(dayAt(Date.now(), isZone(p.tz) ? p.tz : phoneZone())); setF(k?.mine ? k.form : null); }, () => setF(null)); }, [id]);
  if (f === undefined) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!f) return <View style={{ padding: 24 }}><T>This form was opened from a file, so it can only be changed by whoever set it up.</T></View>;
  const put = (c: Partial<WorkForm>) => { const next = { ...f, ...c }; setF(next); saveForm(next).catch(() => say('That couldn’t be saved. Please try again.')); };
  const at = (k: LineKey) => f.lines.findIndex((l) => l.key === k);
  const move = (k: LineKey, by: number) => { const l = [...f.lines], i = at(k), [x] = l.splice(i, 1); l.splice(i + by, 0, x); put({ lines: l }); };
  const setWord = (k: LineKey, word: string) => put({ lines: f.lines.map((l) => (l.key === k ? (word ? { key: k, word } : { key: k }) : l)) });
  const off = LINES.filter((l) => at(l.key) < 0), usual = (k: LineKey) => wordOf({ ...f, lines: f.lines.map((l) => (l.key === k ? { key: k } : l)) }, k);
  const start = startOf(f.period, today), weekday = (new Date(`${f.period.first}T00:00:00Z`).getUTCDay() + 6) % 7, recent = (d: number) => { const m = addDays(mondayOf(today), d); return m > today ? addDays(m, -7) : m; };
  const wrong = (part: 'box' | 'tick') => (box.trim() ? wrongWords(box, FORM_RULES.box, part) ?? (f.boxes.some((b) => same(b.label, box)) ? 'It’s there already.' : null) : null);
  const why = wrong('box'), whyTick = wrong('tick'); // a box to tick holds no words, so it can be called more
  const add = (kind: FormBox['kind']) => { put({ boxes: [...f.boxes, { label: box.trim(), kind }] }); setBox(''); };
  const problem = formProblem(f);
  const logo = async () => { setBusy('logo'); try { const l = await pickLogo(); if (l) put({ logo: l }); } catch { say('That picture didn’t work. Try another one.'); } finally { setBusy(null); } };
  const share = async () => { setBusy('share'); try { if ((await shareForm(f)) === 'unavailable') say('This phone didn’t offer a way to share files.'); } catch { say('That didn’t work. The form is safe. Please try again.'); } finally { setBusy(null); } };
  const remove = () => Alert.alert('Remove this form?', 'It goes from this phone. Anybody you sent it to keeps their copy.', [{ text: 'Keep it', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: async () => { await removeForm(f.id); router.back(); } }]);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <WordInput label="Business name" value={f.business} usual="As it should be printed" max={FORM_RULES.name} part="name" onSave={(business) => put({ business })} />
        {f.logo ? (
          <Row gap={12} style={{ marginTop: 14, flexWrap: 'wrap' }}>
            <View style={{ padding: 8, borderRadius: 12, backgroundColor: '#FFFFFF' }}><Image source={{ uri: `data:image/jpeg;base64,${f.logo}` }} accessibilityLabel="Your logo" resizeMode="contain" style={{ width: 130, height: 54 }} /></View>
            <Button title="Change" label="Change the logo" kind="ghost" onPress={logo} loading={busy === 'logo'} /><IconButton icon="trash-outline" label="Take the logo off" bg={t.cardAlt} onPress={() => put({ logo: undefined })} />
          </Row>
        ) : <Button title="Add a logo" icon="image-outline" kind="secondary" style={{ marginTop: 14 }} onPress={logo} loading={busy === 'logo'} />}

        <Section title="What’s on it, in order">
          <View style={{ gap: 8 }}>
            {f.lines.map((l, i) => {
              const line = LINES.find((x) => x.key === l.key)!, on = open === l.key, word = wordOf(f, l.key);
              return (
                <Card key={l.key} style={{ gap: 12, paddingVertical: 6 }}>
                  <Pressable onPress={() => setOpen(on ? null : l.key)} accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`${i + 1}. ${word}. ${line.what}. Change it`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}>
                    <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{word}</T><T variant="small">{line.what}</T></View>
                    <Ionicons name={on ? 'chevron-up' : 'chevron-down'} size={20} color={t.primary} />
                  </Pressable>
                  {on ? (
                    <View style={{ gap: 10, paddingBottom: 8 }}>
                      <WordInput label="Your own word for it" value={l.word ?? ''} usual={usual(l.key)} max={FORM_RULES.word} onSave={(w) => setWord(l.key, w)} />
                      <Row gap={8} style={{ flexWrap: 'wrap' }}>
                        <Button title="Up" label={`Move ${word} up`} icon="arrow-up" kind="secondary" style={{ flexGrow: 1 }} disabled={!i} onPress={() => move(l.key, -1)} />
                        <Button title="Down" label={`Move ${word} down`} icon="arrow-down" kind="secondary" style={{ flexGrow: 1 }} disabled={i === f.lines.length - 1} onPress={() => move(l.key, 1)} />
                      </Row>
                      {l.key === 'hours' ? <T variant="small">Every form has this one.</T> : <Button title="Leave it out" label={`Leave ${word} out`} kind="ghost" onPress={() => { words.current[l.key] = l.word; setOpen(null); put({ lines: f.lines.filter((x) => x.key !== l.key) }); }} />}
                    </View>
                  ) : null}
                </Card>
              );
            })}
          </View>
          {off.length ? (
            <View style={{ marginTop: 10 }}>
              <T variant="label">Not on it</T>
              {off.map((l) => <BigRow key={l.key} icon="add-circle-outline" title={l.usual} sub={l.what} label={`Add ${l.usual}. ${l.what}`} right={null} onPress={() => put({ lines: [...f.lines, { key: l.key, ...(words.current[l.key] ? { word: words.current[l.key] } : {}) }] })} />)}
            </View>
          ) : null}
        </Section>

        <Section title="Your words">
          <View style={{ gap: 14 }}>
            <WordInput label="What you call a client" value={f.words.client ?? ''} usual={USUAL.client} max={FORM_RULES.word} onSave={(client) => put({ words: { ...f.words, client: client || undefined } })} />
            <WordInput label="What you call a shift or a visit" value={f.words.visit ?? ''} usual={USUAL.visit} max={FORM_RULES.word} onSave={(visit) => put({ words: { ...f.words, visit: visit || undefined } })} />
          </View>
        </Section>

        <Section title="Extra boxes">
          <View style={{ gap: 10 }}>
            <T variant="small">Like an employee number or a cost code. The worker fills them in.</T>
            {f.boxes.map((b) => (
              <Row key={b.label} gap={12} style={{ minHeight: 52 }}>
                <Ionicons name={b.kind === 'tick' ? 'checkbox-outline' : 'create-outline'} size={22} color={t.primary} />
                <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{b.label}</T><T variant="small">{b.kind === 'tick' ? 'A box to tick' : 'Something to type'}</T></View>
                <IconButton icon="trash-outline" label={`Remove ${b.label}`} bg={t.cardAlt} onPress={() => put({ boxes: f.boxes.filter((x) => x !== b) })} />
              </Row>
            ))}
            {f.boxes.length < FORM_RULES.boxes ? (
              <View style={{ gap: 8 }}>
                <Input label="Add a box called" accessibilityLabel="Add a box called" value={box} onChangeText={setBox} maxLength={FORM_RULES.box} placeholder="e.g. Cost code" style={{ minHeight: 48 }} />
                {why ? <View accessibilityLiveRegion="polite"><T color={t.accentText}>{why && !whyTick ? `${why} It can be a box to tick.` : why}</T></View> : null}
                <Row gap={8} style={{ flexWrap: 'wrap' }}>
                  <Button title="To type in" icon="create-outline" kind="secondary" style={{ flexGrow: 1 }} disabled={!box.trim() || !!why} onPress={() => add('text')} />
                  <Button title="To tick" icon="checkbox-outline" kind="secondary" style={{ flexGrow: 1 }} disabled={!box.trim() || !!whyTick} onPress={() => add('tick')} />
                </Row>
              </View>
            ) : <T variant="small">{`That’s all ${FORM_RULES.boxes} boxes.`}</T>}
          </View>
        </Section>

        <Section title="Pay period">
          <View style={{ gap: 12 }}>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>{([1, 2] as const).map((w) => <Chip big key={w} label={w === 1 ? 'Every week' : 'Every fortnight'} selected={f.period.weeks === w} onPress={() => put({ period: { ...f.period, weeks: w } })} />)}</Row>
            <View style={{ gap: 6 }}><T variant="small">It starts on a</T><Row gap={8} style={{ flexWrap: 'wrap' }}>{WEEK.map((d, i) => <Chip big key={d} label={d} spoken={FULL[i]} selected={weekday === i} onPress={() => put({ period: { ...f.period, first: recent(i) } })} />)}</Row></View>
            {f.period.weeks === 2 ? <View style={{ gap: 6 }}><T variant="small">This fortnight is</T><Row gap={8} style={{ flexWrap: 'wrap' }}>{[addDays(recent(weekday), -7), recent(weekday)].map((d) => <Chip big key={d} label={payTitle([d, addDays(d, 13)])} selected={start === d} onPress={() => put({ period: { ...f.period, first: d } })} />)}</Row></View>
              : <T variant="small">{`This week is ${payTitle(payDays(payKey(f.period)(today)))}.`}</T>}
          </View>
        </Section>
        <T variant="small" style={{ marginTop: 24 }}>Workers read it all before they send it. It never shows places, trips or anybody’s full name, and it isn’t pay, tax or award advice.</T>
        <Button title="Remove this form" icon="trash-outline" kind="ghost" style={{ marginTop: 8 }} onPress={remove} />
      </KeyboardScroll>
      <Foot said={said}>
        {problem ? <T variant="small" center cap={1.3}>{problem}</T> : null}
        <Button title="See it filled in" icon="eye-outline" kind="secondary" onPress={() => router.push({ pathname: '/work-report/form', params: { id: f.id, sample: '1' } })} />
        <Button title="Send the form" icon="share-outline" kind="cta" size="lg" disabled={!!problem} loading={busy === 'share'} onPress={share} />
      </Foot>
    </View>
  );
}
