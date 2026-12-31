import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { FormPage, FormRow } from '../core/workFormPage';
import { wrongWords } from '../core/workForm';
import { whole } from '../core/workReport';
import { WORK_FORMS } from '../config/release';
import { useTheme } from '../theme';
import { BigRow, Card, Divider, Input, T } from './ui';

/** The one way in, from the work report. Nothing at all unless this build has it. */
export const FormsRow = () => (WORK_FORMS ? <BigRow icon="reader-outline" title="Work hours forms" sub="Your work’s own layout, or set one up for a business" onPress={() => router.push('/work-report/forms')} /> : null);

const span = (r: FormRow) => (r.cells[1] ? `${r.cells[1]} to ${r.cells[2]}` : '');

/** Every word that goes on the paper, in the same order, laid out for a phone. */
export function FormOnScreen({ page: p }: { page: FormPage }) {
  const t = useTheme();
  const pairs = (head: string[], r: FormRow, from: number, small = false) => head.map((h, i) => [h, r.cells[i]]).slice(from).filter(([, v]) => v).map(([h, v], i) => (
    <View key={i} accessible accessibilityLabel={`${h}: ${v}`} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 }}><T variant={small ? 'small' : undefined} color={t.muted} style={{ flexGrow: 1 }}>{h}</T><T variant={small ? 'small' : undefined} color={t.text} style={{ fontWeight: small ? '500' : '700', textAlign: 'right' }}>{whole(v)}</T></View>
  ));
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        {p.logo ? <Image source={{ uri: `data:image/jpeg;base64,${p.logo}` }} accessibilityLabel="Their logo" resizeMode="contain" style={{ width: 150, height: 62, marginBottom: 6, alignSelf: 'flex-start' }} /> : null}
        <T variant="displaySm">{p.business || 'The business’s name'}</T><T style={{ fontWeight: '700' }} color={t.primary}>{p.title}</T>
        {p.lines.map((l, i) => <T key={i} style={i ? undefined : { fontWeight: '700' }}>{l}</T>)}
        <T variant="small" color={t.text}>{p.not}</T>
      </View>
      {p.boxes.length ? <View style={{ gap: 8, padding: 12, borderRadius: 14, backgroundColor: t.cardAlt }}>{p.boxes.map(([a, b]) => <View key={a} accessible accessibilityLabel={`${a}: ${b}`}><T variant="small">{a}</T><T style={{ fontWeight: '700' }}>{b}</T></View>)}</View> : null}
      {p.missing.map((m) => <T key={m} color={t.accentText} style={{ fontWeight: '700' }}>{m}</T>)}
      {p.pay ? <T style={{ fontWeight: '700' }}>{whole(p.pay)}</T> : null}
      {p.blocks.map((b) => (
        <View key={b.key} style={{ gap: 10 }}>
          <Divider />
          {b.key === 'days' || b.key === 'clients' ? (
            <>
              <T variant="h2">{b.heading}</T>
              {b.rows.map((r, i) => {
                if (r.kind === 'note') return <T key={i} variant="small">{r.cells[0]}</T>;
                if (r.kind === 'more') return <T key={i}>{span(r)}</T>;
                // one figure on its own row is called by the row, not by its column
                if (r.kind === 'total' && r.cells.slice(1).filter(Boolean).length === 1) return <View key={i} style={{ paddingHorizontal: 12 }}>{pairs(['', r.cells[0]], { kind: 'total', cells: ['', r.cells.slice(1).find(Boolean)!] }, 1)}</View>;
                if (r.kind === 'client') return <View key={i} style={{ paddingLeft: 12, borderLeftWidth: 2, borderColor: t.border }}><T variant="small" color={t.text} style={{ fontWeight: '700' }}>{r.cells[0]}</T>{pairs(b.head, r, 3, true)}</View>;
                const box = r.kind === 'total' ? { padding: 12, borderRadius: 14, backgroundColor: t.cardAlt } : i ? { borderTopWidth: 1, borderColor: t.border, paddingTop: 10 } : undefined;
                return <View key={i} style={[{ gap: 2 }, box]}><T style={{ fontWeight: '700' }}>{r.cells[0]}</T>{b.key === 'days' && span(r) ? <T>{span(r)}</T> : null}{pairs(b.head, r, b.key === 'days' ? 3 : 1)}</View>;
              })}
            </>
          ) : b.key === 'notes' ? <><T variant="h2">{b.heading}</T><T>{b.text}</T></> : (
            <View style={{ gap: 4, paddingTop: 26 }}><View style={{ height: 1, backgroundColor: t.text }} /><T variant="small">{`${b.heading}${b.name ? `, ${b.name}` : ''}, and the date. A line to sign on paper.`}</T></View>
          )}
        </View>
      ))}
      <Divider />
      <View style={{ gap: 6 }}>{p.about.map((a) => <T key={a} variant="small">{a}</T>)}</View>
    </Card>
  );
}

/** Words for a form: kept only when they are allowed on one, and it says why when they aren't. */
export function WordInput({ label, value, usual, max, part, onSave }: { label: string; value: string; /** what it is when left empty */ usual: string; max: number; part?: 'name'; onSave: (v: string) => void }) {
  const t = useTheme(), [v, setV] = useState(value), why = v.trim() ? wrongWords(v, max, part) : null;
  useEffect(() => { setV((had) => (had.trim() === value ? had : value)); }, [value]);
  return (
    <View style={{ gap: 6 }}>
      <Input label={label} accessibilityLabel={label} value={v} placeholder={usual} maxLength={max} autoCorrect={false} style={{ minHeight: 48 }} onChangeText={(x) => { setV(x); if (!x.trim() || !wrongWords(x, max, part)) onSave(x.trim()); }} />
      {why ? <View accessibilityLiveRegion="polite"><T color={t.accentText}>{`${why} This isn’t saved.`}</T></View> : null}
    </View>
  );
}
