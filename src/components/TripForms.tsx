import React, { useState } from 'react';
import { View } from 'react-native';
import { COMMON_ZONES, clockAt, dayAt, isZone, phoneZone, toUtc, zoneLabel } from '../core/tripTime';
import { Chip, Input, Row, T } from './ui';
import { useTheme } from '../theme';

/** Which place's clock these times are read by. */
export function ZonePick({ tz, onChange, label = 'Times are in', big }: { big?: boolean; tz: string; onChange: (z: string) => void; label?: string }) {
  const [open, setOpen] = useState(false), [typed, setTyped] = useState('');
  const pick = (z: string) => { onChange(z); setOpen(false); setTyped(''); };
  return (
    <View style={{ gap: 8 }}>
      <T variant="label">{label}</T>
      <Row style={{ flexWrap: 'wrap' }} gap={8}>
        <Chip label={zoneLabel(tz, Date.now())} icon="time-outline" selected big={big} onPress={() => setOpen((x) => !x)} />
        {open ? null : <Chip label="Change" big={big} onPress={() => setOpen(true)} />}
      </Row>
      {open ? (
        <View style={{ gap: 8 }}>
          <Row style={{ flexWrap: 'wrap' }} gap={6}>
            {[...new Set([phoneZone(), ...COMMON_ZONES])].filter((z) => z !== tz && isZone(z)).map((z) => <Chip key={z} big={big} label={z.split('/').pop()!.replace(/_/g, ' ')} onPress={() => pick(z)} />)}
          </Row>
          <Input label="Another (area and city)" value={typed} onChangeText={(v) => { setTyped(v); if (v.includes('/') && isZone(v.trim())) pick(v.trim()); }} placeholder="e.g. Europe/Zagreb" autoCapitalize="none" autoCorrect={false} />
        </View>
      ) : null}
    </View>
  );
}

export interface When { day: string; clock: string }
export const whenOf = (t: number | null | undefined, tz: string): When => (t == null ? { day: '', clock: '' } : { day: dayAt(t, tz), clock: clockAt(t, tz) });
/** null: left empty. undefined: something is typed that isn't a date and time. */
export const readWhen = (w: When, tz: string): number | null | undefined => (!w.day.trim() && !w.clock.trim() ? null : toUtc(w.day, w.clock, tz) ?? undefined);
export function WhenInput({ label, value, onChange, bad }: { label: string; value: When; onChange: (w: When) => void; bad?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">{label}</T>
      <Row gap={8}>
        <View style={{ flex: 3 }}><Input value={value.day} onChangeText={(day) => onChange({ ...value, day })} placeholder="2027-06-04" accessibilityLabel={`${label}: date, year month day`} autoCorrect={false} /></View>
        <View style={{ flex: 2 }}><Input value={value.clock} onChangeText={(clock) => onChange({ ...value, clock })} placeholder="17:05" accessibilityLabel={`${label}: time, 24 hour`} autoCorrect={false} /></View>
      </Row>
      {bad ? <T variant="small" color={t.danger}>Use a date like 2027-06-04 and a time like 17:05.</T> : null}
    </View>
  );
}
