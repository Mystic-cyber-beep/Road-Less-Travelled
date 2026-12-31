import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';
import { Week, WeekLine } from '../core/workWeek';
import { useTheme } from '../theme';
import { NameNudge } from './WorkForms';
import { Card, Row, T } from './ui';

/** The week as it will be sent: the same words and figures as the PDF (core/workWeek.ts). Tap a day to change it. */
export function WeekPage({ week: w, onDay }: { week: Week; onDay: (day: string) => void }) {
  const t = useTheme(), keep = (x: string) => x.replace(/ /g, '\u00a0'), line = (c: WeekLine) => [c.hours, c.travel !== 'None' && c.travel ? `${c.travel} travel` : '', c.km !== 'None' ? c.km : ''].filter((x) => x && x !== 'None').map(keep).join('\u00a0· ');
  const pair = (a: string, b: string) => <View key={a} accessible accessibilityLabel={`${a}: ${b}`} style={{ flexDirection: 'row', gap: 12 }}><T style={{ flex: 1 }}>{a}</T><T style={{ flex: 2, textAlign: 'right' }}>{b}</T></View>;
  return (
    <View style={{ gap: 12, marginTop: 18 }}>
      <Row gap={8} style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {w.big.map((b) => <View key={b.label} accessible accessibilityLabel={`${b.value} ${b.label}`} style={{ flexGrow: 1, flexBasis: '28%' }}><T variant="displaySm" cap={1.2} center>{b.value}</T><T variant="small" center cap={1.4}>{b.label}</T></View>)}
      </Row>
      {w.missing.map((m) => <T key={m} color={t.accentText} style={{ fontWeight: '700' }}>{m}</T>)}
      {w.days.map((d) => (
        <Card key={d.key} onPress={() => onDay(d.key)} style={{ gap: 6 }} label={[d.day, d.hours, ...d.spans.map((s) => `${s.start} to ${s.finish}`), `Travel time ${d.travel}`, `Driven ${d.km}`, ...d.clients.map((c) => `${c.who}: ${line(c)}`), ...d.notes, 'Open this day'].join('. ')}>
          <Row gap={10}><T variant="h2" style={{ flex: 1 }}>{d.day}</T><T variant="h2">{d.hours}</T><Ionicons name="chevron-forward" size={18} color={t.muted} /></Row>
          {d.spans.map((s) => <T key={s.start}>{`${s.start} to ${s.finish}${d.spans.length > 1 ? ` (${s.hours})` : ''}`}</T>)}
          <T variant="small">{[d.travel !== 'None' ? `${d.travel} travel time` : '', d.km !== 'None' ? `${d.km} driven` : ''].filter(Boolean).join(' · ') || 'No driving recorded'}</T>
          {d.clients.length ? <View style={{ gap: 2, paddingTop: 6, borderTopWidth: 1, borderColor: t.border }}>{d.clients.map((c) => pair(c.who, line(c)))}</View> : null}
          {d.notes.map((n) => <T key={n} variant="small" color={d.spans.length ? undefined : t.accentText}>{n}</T>)}
        </Card>
      ))}
      {w.clients.length ? <Card style={{ gap: 6, backgroundColor: t.cardAlt }}><T variant="h2">By client</T>{w.clients.map((c) => pair(c.who, line(c)))}</Card> : null}
      {w.clients.map((c) => <NameNudge key={c.who} text={c.who} />)}
      {w.notes.map((n) => <T key={n} variant="small">{n}</T>)}
    </View>
  );
}
