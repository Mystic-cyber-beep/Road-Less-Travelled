import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { clockAt, dayAt } from '../core/tripTime';
import { shortDay, timeAt } from '../core/workReport';
import { SHIFT_RULES, stepTime } from '../core/workShift';
import { useTheme } from '../theme';
import { When, WhenInput, readWhen, whenOf } from './TripForms';
import { Button, Card, Chip, IconButton, Row, T } from './ui';

/** A time with a minus and a plus, and the date and clock to type for anything else. */
export function Time({ label, value, tz, onChange, hint, day, picks, from: near, use }: { /** one time to offer. It isn't filled in until they press it */ use?: number; /** a time on the day it's likely to be, when there is none yet */ from?: number; label: string; value: number | null | undefined; tz: string; onChange: (v: number | null | undefined) => void; /** times from their own trips, to press instead of typing */ picks?: number[]; hint: string | null; /** the day it's expected on: any other is said */ day: string | null }) {
  const t = useTheme(), [open, setOpen] = useState(!value), from = near ?? use, [w, setW] = useState<When>(value ? whenOf(value, tz) : { day: dayAt(from ?? Date.now(), tz), clock: '' });
  // steps change what is typed too, but typing never fights what somebody is halfway through
  const set = useCallback((v: number) => { onChange(v); setW(whenOf(v, tz)); }, [onChange, tz]);
  useEffect(() => { if (value) setW((had) => (readWhen(had, tz) === value ? had : whenOf(value, tz))); }, [value, tz]);
  const type = (next: When) => { setW(next); onChange(!next.clock.trim() || !next.day.trim() ? null : readWhen(next, tz)); };
  const minute = value ? Number(clockAt(value, tz).slice(3)) : 0;
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={10}>
        <View style={{ flex: 1 }} accessible accessibilityLabel={`${label} ${value ? `${timeAt(value, tz)}, ${shortDay(dayAt(value, tz))}` : 'not set'}`}>
          <T variant="small">{label}</T>
          <T variant="displaySm">{value ? timeAt(value, tz) : 'Not set'}</T>
          {value ? <T variant="small" color={day && dayAt(value, tz) !== day ? t.accentText : undefined}>{shortDay(dayAt(value, tz))}</T> : null}
        </View>
        {value ? <><IconButton icon="remove" label={`${label}: ${SHIFT_RULES.stepMin} minutes earlier`} bg={t.cardAlt} onPress={() => set(stepTime(value, -1, minute))} /><IconButton icon="add" label={`${label}: ${SHIFT_RULES.stepMin} minutes later`} bg={t.cardAlt} onPress={() => set(stepTime(value, 1, minute))} /></> : null}
      </Row>
      {hint ? <T variant="small">{hint}</T> : null}
      {use && value !== use ? <Button title={`Use ${timeAt(use, tz)}`} kind="secondary" icon="time-outline" onPress={() => set(use)} style={{ alignSelf: 'flex-start' }} /> : null}
      {picks?.length ? <View style={{ gap: 6 }}><T variant="small">From your trips</T><Row gap={8} style={{ flexWrap: 'wrap' }}>{picks.map((p) => <Chip big key={p} label={timeAt(p, tz)} spoken={`${label} ${timeAt(p, tz)}`} selected={value === p} onPress={() => set(p)} />)}</Row></View> : null}
      {open ? <WhenInput label={`${label}: date and time`} value={w} onChange={type} bad={value === undefined} /> : <Button title="Type it" kind="ghost" icon="create-outline" onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />}
    </Card>
  );
}
