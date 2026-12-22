import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Image, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Segmented, StatusTag } from '../components/brand';
import { Button, Card, Chip, Row, T } from '../components/ui';
import { Gem, GemStatus, moderateGem, useGems, withdrawGem } from '../services/gems';
import { categoryOf } from '../services/discoveries';
import { fmtDate, radius, useTheme } from '../theme';

const STATUS: Record<GemStatus, { label: string; color: string; icon: any }> = {
  pending: { label: 'Waiting for review', color: '#B8862F', icon: 'time' },
  approved: { label: 'Published (test)', color: '#2E8B57', icon: 'checkmark-circle' },
  rejected: { label: 'Not published', color: '#9A9384', icon: 'close-circle' },
  hidden: { label: 'Hidden after a report', color: '#B5563A', icon: 'flag' },
};
const CHECKS = [
  'Publicly accessible: not private land, a home, a school or a workplace',
  'Photos show no people, number plates or homes',
  'Nothing unsafe, illegal or risky is encouraged',
  'Words are kind, accurate and free of contact details',
];
const REJECT = ['Looks like private property', 'Not safe to recommend', 'Photos show people or homes', 'Already listed', 'Not enough detail'];

export default function Gems() {
  const t = useTheme();
  const gems = useGems();
  const [tab, setTab] = useState<'mine' | 'review'>('mine');
  const queue = (gems ?? []).filter((g) => g.status === 'pending' || g.status === 'hidden');
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
      <Card style={{ gap: 6, backgroundColor: t.paper }}>
        <Row gap={8}><Ionicons name="diamond" size={20} color="#8E4FA0" /><T style={{ fontWeight: '800', flex: 1 }}>Community Hidden Gems</T><StatusTag kind="test" /></Row>
        <T variant="small">Places explorers recommend, each checked by a person before anyone sees it. In this test build, everything stays on this phone, including the review queue, so you can try every step safely.</T>
      </Card>
      <Segmented<'mine' | 'review'> value={tab} onChange={setTab} options={[{ key: 'mine', label: 'Your suggestions', count: gems?.length || undefined }, { key: 'review', label: 'Review queue', count: queue.length || undefined }]} />
      {tab === 'mine' ? (
        (gems ?? []).length ? (gems ?? []).map((g) => <MineCard key={g.id} g={g} />) : (
          <Card style={{ gap: 8 }}>
            <T style={{ fontWeight: '700' }}>No suggestions yet</T>
            <T variant="small">Open a place you’ve saved in Discoveries › Been there, and tap “Suggest as a Hidden Gem”.</T>
            <Button title="Go to Discoveries" kind="secondary" icon="compass" onPress={() => router.navigate('/discoveries')} />
          </Card>
        )
      ) : (
        <>
          <T variant="small">You’re seeing the moderator’s view (test only). In the real service only trained moderators review, and submitters can’t approve their own suggestions.</T>
          {queue.length ? queue.map((g) => <ReviewCard key={g.id} g={g} />) : <T variant="small">Nothing waiting for review.</T>}
        </>
      )}
    </ScrollView>
  );
}

function MineCard({ g }: { g: Gem }) {
  const t = useTheme();
  const s = STATUS[g.status];
  return (
    <Card style={{ gap: 8 }}>
      <Row gap={8}><Ionicons name={s.icon} size={18} color={s.color} /><T style={{ color: s.color, fontWeight: '800', flex: 1 }}>{s.label}</T><T variant="small">{fmtDate(g.submittedAt)}</T></Row>
      <T variant="displaySm">{g.title}</T>
      <T variant="small">{categoryOf(g.category).label} · {g.description}</T>
      {g.note ? <T variant="small" style={{ fontStyle: 'italic' }}>Reviewer: {g.note}</T> : null}
      {g.photos.length ? <Row gap={6}>{g.photos.map((u) => <Image key={u} source={{ uri: u }} style={{ width: 64, height: 64, borderRadius: radius.sm }} />)}</Row> : null}
      <Button title="Withdraw" icon="trash-outline" kind="ghost" size="sm" onPress={() =>
        Alert.alert('Withdraw this suggestion?', 'It will be removed from Hidden Gems. Your saved place stays as it is.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Withdraw', style: 'destructive', onPress: () => withdrawGem(g.id) }])} />
    </Card>
  );
}

function ReviewCard({ g }: { g: Gem }) {
  const t = useTheme();
  const [ticks, setTicks] = useState<boolean[]>(CHECKS.map(() => false));
  const [reason, setReason] = useState<string | null>(null);
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={8}><Ionicons name={STATUS[g.status].icon} size={18} color={STATUS[g.status].color} /><T style={{ fontWeight: '800', color: STATUS[g.status].color }}>{STATUS[g.status].label}</T></Row>
      <T variant="displaySm">{g.title}</T>
      <T variant="small">{categoryOf(g.category).label} · {g.description}</T>
      {g.reports.length ? <T variant="small" color={t.danger}>Reported: {g.reports.map((r) => r.reason).join(', ')}</T> : null}
      {g.photos.length ? <Row gap={6}>{g.photos.map((u) => <Image key={u} source={{ uri: u }} style={{ width: 80, height: 80, borderRadius: radius.sm }} />)}</Row> : null}
      {CHECKS.map((c, i) => (
        <Chip key={c} label={c} icon={ticks[i] ? 'checkbox' : 'square-outline'} selected={ticks[i]} onPress={() => setTicks(ticks.map((x, k) => (k === i ? !x : x)))} />
      ))}
      <Button title="Approve and publish (test)" icon="checkmark" disabled={!ticks.every(Boolean)} onPress={() => moderateGem(g.id, true)} />
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {REJECT.map((r) => <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(reason === r ? null : r)} />)}
      </Row>
      <Button title="Don’t publish" kind="secondary" disabled={!reason} onPress={() => moderateGem(g.id, false, reason!)} />
    </Card>
  );
}
