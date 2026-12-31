import React, { useState } from 'react';
import { View } from 'react-native';
import { CLIENT_RULES } from '../core/workClients';
import { dur } from '../core/workReport';
import { Card, Chip, Input, Row, T, ToggleRow } from './ui';

export interface Ticks { there?: number; home?: number }
/** Travel there and travel home, ticked. A tick keeps the minutes it was ticked with. */
export function TravelTicks({ who, minutes, value, onChange }: { who?: string; minutes: number; value: Ticks; onChange: (v: Ticks) => void }) {
  const row = (k: keyof Ticks, title: string) => <ToggleRow icon={k === 'there' ? 'arrow-forward-outline' : 'home-outline'} title={who ? `${who}: ${title.toLowerCase()}` : title} subtitle={dur((value[k] || minutes) * 60_000)} value={!!value[k]} onChange={(on) => onChange({ ...value, [k]: on ? minutes : undefined })} />;
  return <View>{row('there', 'Travel there')}{row('home', 'Travel home')}</View>;
}

/** One client's travel time each way, and whether it was used this time. */
export function TravelTime({ who, minutes, onMinutes, value, onChange }: { who: string; minutes: number | null | undefined; /** null: none; undefined: what is typed isn't a number yet */ onMinutes: (m: number | null | undefined) => void; value: Ticks; onChange: (v: Ticks) => void }) {
  const B = CLIENT_RULES.travel, [other, setOther] = useState(minutes != null && !B.includes(minutes)), [text, setText] = useState(minutes ? String(minutes) : '');
  const pick = (m: number | null) => { setOther(false); onMinutes(m); onChange(m ? { there: value.there && m, home: value.home && m } : {}); };
  const type = (v: string) => { setText(v); const m = /^\d{1,3}$/.test(v.trim()) ? Number(v) : NaN, ok = m > 0 && m <= CLIENT_RULES.travelMax; onMinutes(ok ? m : undefined); if (ok) onChange({ there: value.there && m, home: value.home && m }); };
  return (
    <Card style={{ gap: 10 }}>
      <T variant="h2">Travel time, each way</T>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Chip big label="None" spoken="No travel time" selected={!other && !minutes} onPress={() => pick(null)} />
        {B.map((m) => <Chip big key={m} label={`${m} min`} selected={!other && minutes === m} onPress={() => pick(m)} />)}
        <Chip big label="Other" selected={other} onPress={() => { setOther(true); type(text); }} />
      </Row>
      {other ? <Input label="Minutes each way" value={text} onChangeText={type} keyboardType="number-pad" maxLength={3} style={{ minHeight: 48 }} /> : null}
      {minutes ? <TravelTicks minutes={minutes} value={value} onChange={onChange} /> : null}
      <T variant="small">{minutes ? `Kept for ${who || 'this client'} next time. It has its own line on your report, next to the drive your phone recorded.` : 'If you’re given a set time for getting there and back.'}</T>
    </Card>
  );
}
