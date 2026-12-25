import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Outing, fmtDuration } from '../core/outings';
import { fmtKm, useTheme } from '../theme';
import { Row, T } from './ui';

export function OutingSummary({ o }: { o: Outing }) {
  const t = useTheme();
  return (
    <Row gap={14} style={{ flexWrap: 'wrap' }}>
      <Row gap={5}><Ionicons name="time-outline" size={15} color={t.muted} /><T variant="small">about {fmtDuration(o.totalMin)} in all</T></Row>
      <Row gap={5}><Ionicons name="car-outline" size={15} color={t.muted} /><T variant="small">{fmtDuration(o.driveMin)} driving · {fmtKm(o.totalKm * 1000, 0)} {o.finish ? 'one way' : 'round trip'}</T></Row>
      {o.newRoads !== 'familiar' ? <Row gap={5}><Ionicons name="sparkles-outline" size={15} color={t.accent} /><T variant="small" color={t.accent}>{o.newRoads === 'mostly new' ? 'Mostly new roads' : 'Some new roads'}</T></Row> : null}
      {o.finish && o.directMin != null ? <Row gap={5}><Ionicons name="flag-outline" size={15} color={t.muted} /><T variant="small">to {o.finish.name} · direct drive about {fmtDuration(o.directMin)}</T></Row> : null}
    </Row>
  );
}

