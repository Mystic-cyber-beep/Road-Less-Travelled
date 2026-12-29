import { SHOW } from '../config/release';
import React from 'react';
import { ScrollView, View } from 'react-native';
import { StatusTag } from '../components/brand';
import { Button, Card, Row, T } from '../components/ui';
import { PLACE_KINDS } from '../core/places';
import { REPORT_REASONS, reviewReport, useReports } from '../services/placeReports';
import { useTheme } from '../theme';

/** The review queue for "Report wrong place" (test mode: on this phone until a live backend is approved). */
export default function PlaceReports() {
  const t = useTheme();
  const reports = useReports();
  const pending = reports.filter((r) => r.status === 'pending');
  const done = reports.filter((r) => r.status !== 'pending');
  const card = (r: (typeof reports)[number]) => (
    <Card key={r.id} style={{ gap: 6 }}>
      <Row gap={8}><T style={{ fontWeight: '800', flex: 1 }}>{r.name || 'Unnamed place'}</T><T variant="small">{PLACE_KINDS[r.kind]?.label ?? r.kind}</T></Row>
      <T variant="small" style={{ fontWeight: '700', color: t.accentText }}>{REPORT_REASONS[r.reason]}</T>
      {r.note ? <T variant="small">“{r.note}”</T> : null}
      <T variant="small" color={t.muted}>{`${r.placeIds.join(', ')}${r.wikidata ? ` · ${r.wikidata}` : ''} · source: ${r.source} · ${new Date(r.at).toLocaleDateString()}`}</T>
      {r.status === 'pending' ? (
        <Row gap={8}>
          <Button title="Confirm: keep hidden" icon="checkmark" size="sm" style={{ flex: 1 }} onPress={() => reviewReport(r.id, 'confirmed')} />
          <Button title="Dismiss: show again" icon="eye-outline" size="sm" kind="secondary" style={{ flex: 1 }} onPress={() => reviewReport(r.id, 'dismissed')} />
        </Row>
      ) : <T variant="small" style={{ fontWeight: '700' }}>{r.status === 'confirmed' ? 'Confirmed: hidden from suggestions' : 'Dismissed: suggested again'}</T>}
    </Card>
  );
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }}>
      <Row gap={8}><T variant="eyebrow">Reported places</T>{SHOW.testTools ? <StatusTag kind="test" /> : null}</Row>
      <T variant="small">Places reported as wrong are hidden from suggestions at once. Review keeps them hidden or shows them again. Only the place and the note are stored, never anyone’s location or journeys.</T>
      {pending.length ? pending.map(card) : <T variant="small">Nothing waiting for review.</T>}
      {done.length ? <View style={{ gap: 12 }}><T variant="eyebrow" style={{ marginTop: 8 }}>Reviewed</T>{done.map(card)}</View> : null}
    </ScrollView>
  );
}
