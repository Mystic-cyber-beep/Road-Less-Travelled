import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { whole } from '../core/workReport';
import { UNSORTED, Week, WeekLine } from '../core/workWeek';
import { fmtKm, useTheme } from '../theme';
import { BigStats } from './brand';
import { NameNudge } from './WorkForms';
import { Card, Row, T } from './ui';

/** The week as it will be sent: the same words and figures as the PDF (core/workWeek.ts). Tap a day to change it. */
export function WeekPage({ week: w, onDay, onSort }: { week: Week; onDay: (day: string) => void; /** a day, or all of the week */ onSort: (day?: string) => void }) {
  const t = useTheme(), [open, setOpen] = useState(false);
  const said = (c: WeekLine) => `${c.who}: ${[c.hours ? `hours ${c.hours}` : '', c.travel ? `travel time ${c.travel}` : '', c.km === UNSORTED ? 'driving not sorted yet' : `driven ${c.km}`].filter(Boolean).join(', ')}`;
  const sort = (meters: number, day?: string, name?: string) => (meters < 50 ? null : (
    <Pressable onPress={() => onSort(day)} accessibilityRole="button" accessibilityLabel={`Sort ${fmtKm(meters, 1)} of driving${name ? `, ${name}` : ', all week'}`} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Ionicons name="car-sport-outline" size={20} color={t.primary} /><T style={{ flex: 1, fontWeight: '700' }} color={t.primary}>{`Say who ${fmtKm(meters, 1)} was for`}</T><Ionicons name="chevron-forward" size={18} color={t.primary} />
    </Pressable>
  ));
  return (
    <View style={{ gap: 12, marginTop: 18 }}>
      <Figures items={w.big} />
      {w.pay ? <T style={{ fontWeight: '700' }}>{whole(w.pay)}</T> : null}
      {w.missing.map((m) => <T key={m} color={t.accentText} style={{ fontWeight: '700' }}>{m}</T>)}
      {w.days.map((d, i) => (
        <Card key={d.key} style={{ gap: 6 }}>
          <Pressable onPress={() => onDay(d.key)} accessibilityRole="button" accessibilityLabel={[d.day, d.hours, ...d.spans.map((s) => `${s.start} to ${s.finish}`), `Travel time ${d.travel}`, `Driven ${d.km}`, ...d.clients.map(said), ...d.notes, 'Open this day'].join('. ')} style={({ pressed }) => ({ gap: 6, opacity: pressed ? 0.85 : 1 })}>
            <Row gap={10}><T variant="h2" style={{ flex: 1 }}>{d.day}</T><T variant="h2">{d.hours}</T><Ionicons name="chevron-forward" size={18} color={t.muted} /></Row>
            {d.spans.map((s) => <T key={s.start}>{`${s.start} to ${s.finish}${d.spans.length > 1 ? ` (${s.hours})` : ''}`}</T>)}
            <T variant="small">{[d.travel !== 'None' ? `${d.travel} travel time` : '', d.km !== 'None' ? `${d.km} driven` : ''].filter(Boolean).join(' · ') || 'No driving recorded'}</T>
            {d.clients.length ? <View style={{ paddingTop: 8, borderTopWidth: 1, borderColor: t.border }}><Lines lines={d.clients} said={said} /></View> : null}
            {d.notes.map((n) => <T key={n} variant="small" color={d.spans.length ? undefined : t.accentText}>{whole(n)}</T>)}
          </Pressable>
          {d.clients.length ? sort(w.sums.unsaid[i], d.key, d.day) : null}
        </Card>
      ))}
      {w.clients.length ? <Card style={{ gap: 6, backgroundColor: t.cardAlt }}><T variant="h2">By client</T><Lines lines={w.clients.filter((c) => c.who !== UNSORTED)} said={said} />{sort(w.sums.unsaid.reduce((a, b) => a + b, 0))}</Card> : null}
      {w.clients.map((c) => <NameNudge key={c.who} text={c.who} />)}
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T style={{ flex: 1, fontWeight: '700' }} color={t.primary}>How this was worked out</T><Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={t.primary} />
      </Pressable>
      {open ? <View style={{ gap: 8 }}>{w.notes.map((n) => <T key={n} variant="small">{whole(n)}</T>)}<T variant="small">All of this is printed on your report.</T></View> : null}
    </View>
  );
}

/** The big figures of a report, laid out like everywhere else in the app; a screen reader hears them as one sentence. */
export const Figures = ({ items, max }: { items: { value: string; label: string }[]; max?: number }) => (items.length ? <View accessible accessibilityLabel={items.map((b) => `${b.value} ${b.label}`).join(', ')}><BigStats items={items} max={max} /></View> : null);

/** Hours, travel and kilometres each in their own column, like the PDF. On a narrow phone the name goes above them, and with large text each gets its own line. */
function Lines({ lines, said }: { lines: WeekLine[]; said: (c: WeekLine) => string }) {
  const { fontScale, width } = useWindowDimensions(), of = (c: WeekLine): [string, string][] => [['Hours', c.hours], ['Travel', c.travel], ['Driven', c.km]], above = width / fontScale < 380;
  if (fontScale > 1.15 || width < 340) return (
    <View style={{ gap: 12 }}>
      {lines.map((c) => (
        <View key={c.who} accessible accessibilityLabel={said(c)}>
          <T style={{ fontWeight: '700' }}>{c.who}</T>
          {of(c).filter(([, v]) => v).map(([a, v]) => <View key={a} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 }}><T style={{ flexGrow: 1 }}>{a}</T><T style={{ textAlign: 'right' }}>{v}</T></View>)}
        </View>
      ))}
    </View>
  );
  const row = (key: string, name: ReactNode, cells: ReactNode[], label?: string) => <View key={key} accessible={!!label} accessibilityLabel={label} importantForAccessibility={label ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!label} style={{ flexDirection: 'row', flexWrap: above ? 'wrap' : 'nowrap', columnGap: 6 }}>{above && !name ? null : <View style={above ? { width: '100%' } : { flex: 0.8 }}>{name}</View>}{cells.map((c, i) => <View key={i} style={{ flex: 1 }}>{c}</View>)}</View>;
  return (
    <View style={{ gap: 4 }}>
      {row('head', null, of(lines[0]).map(([a]) => <T key={a} variant="small" style={{ textAlign: 'right' }}>{a}</T>))}
      {lines.map((c) => row(c.who, <T style={{ fontWeight: '700' }}>{c.who}</T>, of(c).map(([a, v]) => <T key={a} style={{ textAlign: 'right' }}>{v}</T>), said(c)))}
    </View>
  );
}
