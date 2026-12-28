import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Image, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Segmented, StatusTag } from '../components/brand';
import { Button, Card, Chip, Row, T } from '../components/ui';
import { Gem, GemStatus, moderateGem, useGems, withdrawGem } from '../services/gems';
import { Contribution, moderateContribution, useContributions, withdrawContribution } from '../services/contributions';
import { PHOTO_CHECKS, PHOTO_REJECT_REASONS, contributorLevel } from '../core/contributions';
import { Patch } from '../components/art';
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
  const photos = useContributions();
  const [tab, setTab] = useState<'mine' | 'review'>('mine');
  const queue = (gems ?? []).filter((g) => g.status === 'pending' || g.status === 'hidden');
  const photoQueue = photos.filter((c) => c.status === 'pending' || c.status === 'hidden');
  const level = contributorLevel(photos.filter((c) => c.status === 'approved').length);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
      <Card style={{ gap: 6, backgroundColor: t.paper }}>
        <Row gap={8}><Ionicons name="diamond" size={20} color="#8E4FA0" /><T style={{ fontWeight: '800', flex: 1 }}>Community Hidden Gems</T><StatusTag kind="test" /></Row>
        <T variant="small">Places explorers recommend, each checked by a person before anyone sees it. In this test build, everything stays on this phone, including the review queue, so you can try every step safely.</T>
      </Card>
      <Segmented<'mine' | 'review'> value={tab} onChange={setTab} options={[{ key: 'mine', label: 'Yours', count: (gems?.length ?? 0) + photos.length || undefined }, { key: 'review', label: 'Review queue', count: queue.length + photoQueue.length || undefined }]} />
      {tab === 'mine' ? (
        <>
        <T variant="eyebrow">Hidden Gems you suggested</T>
        {(gems ?? []).length ? (gems ?? []).map((g) => <MineCard key={g.id} g={g} />) : (
          <Card style={{ gap: 8 }}>
            <T style={{ fontWeight: '700' }}>No suggestions yet</T>
            <T variant="small">Open a place you’ve saved in Discoveries › Been there, and tap “Suggest as a Hidden Gem”.</T>
            <Button title="Go to Discoveries" kind="secondary" icon="compass" onPress={() => router.dismissTo('/discoveries')} />
          </Card>
        )}
        <T variant="eyebrow" style={{ marginTop: 8 }}>Photos you added to places</T>
        <Card style={{ gap: 8 }}>
          <Row gap={12}>
            <Patch motif="sunrise" palette={level.next === 1 ? 'forest' : 'gold'} shape="hex" size={64} locked={level.next === 1} />
            <View style={{ flex: 1, gap: 2 }}>
              <T style={{ fontWeight: '800' }}>{level.next === 1 ? 'Contributor stamp' : level.title}</T>
              <T variant="small">{level.next ? `Earned when ${level.next} of your photos ${level.next === 1 ? 'is' : 'are'} approved. Only approved photos count, never how many you send.` : 'Thank you for helping people find great places.'}</T>
            </View>
          </Row>
          {!photos.length ? <T variant="small">Open any place’s photos (tap its picture in Discoveries › Nearby or on the map) and choose “Add your photo”.</T> : null}
        </Card>
        {photos.map((c) => <PhotoMine key={c.id} c={c} />)}
        </>
      ) : (
        <>
          <T variant="small">You’re seeing the moderator’s view (test only). In the real service only trained moderators review, and submitters can’t approve their own suggestions.</T>
          {queue.length || photoQueue.length ? null : <T variant="small">Nothing waiting for review.</T>}
          {queue.map((g) => <ReviewCard key={g.id} g={g} />)}
          {photoQueue.map((c) => <PhotoReview key={c.id} c={c} />)}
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

const PHOTO_STATUS: Record<Contribution['status'], { label: string; color: string; icon: any }> = {
  pending: { label: 'Waiting for review', color: '#B8862F', icon: 'time' },
  approved: { label: 'Showing on the place (test)', color: '#2E8B57', icon: 'checkmark-circle' },
  rejected: { label: 'Not shown', color: '#9A9384', icon: 'close-circle' },
  hidden: { label: 'Hidden after a report', color: '#B5563A', icon: 'flag' },
};

function PhotoMine({ c }: { c: Contribution }) {
  const s = PHOTO_STATUS[c.status];
  return (
    <Card style={{ gap: 8 }}>
      <Row gap={8}><Ionicons name={s.icon} size={18} color={s.color} /><T style={{ color: s.color, fontWeight: '800', flex: 1 }}>{s.label}</T><T variant="small">{fmtDate(c.submittedAt)}</T></Row>
      <Row gap={10}>
        <Image source={{ uri: c.local }} style={{ width: 80, height: 80, borderRadius: radius.sm }} />
        <View style={{ flex: 1, gap: 2 }}>
          <T style={{ fontWeight: '700' }}>{c.placeName}</T>
          {c.caption ? <T variant="small">{c.caption}</T> : null}
          <T variant="small">Credited to {c.creditName}</T>
          {c.note ? <T variant="small" style={{ fontStyle: 'italic' }}>Reviewer: {c.note}</T> : null}
        </View>
      </Row>
      <Button title="Withdraw" icon="trash-outline" kind="ghost" size="sm" onPress={() =>
        Alert.alert('Withdraw this photo?', 'It will be removed from the place and deleted from the app.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Withdraw', style: 'destructive', onPress: () => withdrawContribution(c.id) }])} />
    </Card>
  );
}

function PhotoReview({ c }: { c: Contribution }) {
  const t = useTheme();
  const [ticks, setTicks] = useState<boolean[]>(PHOTO_CHECKS.map(() => false));
  const [reason, setReason] = useState<string | null>(null);
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={8}><Ionicons name={PHOTO_STATUS[c.status].icon} size={18} color={PHOTO_STATUS[c.status].color} /><T style={{ fontWeight: '800', color: PHOTO_STATUS[c.status].color }}>Photo for a place · {PHOTO_STATUS[c.status].label}</T></Row>
      <T variant="displaySm">{c.placeName}</T>
      <Image source={{ uri: c.local }} style={{ width: '100%', height: 200, borderRadius: radius.sm }} resizeMode="cover" />
      {c.caption ? <T variant="small">“{c.caption}”</T> : null}
      <T variant="small">Credit: {c.creditName}</T>
      {c.reports.length ? <T variant="small" color={t.danger}>Reported: {c.reports.map((r) => r.reason).join(', ')}</T> : null}
      {PHOTO_CHECKS.map((x, i) => (
        <Chip key={x} label={x} icon={ticks[i] ? 'checkbox' : 'square-outline'} selected={ticks[i]} onPress={() => setTicks(ticks.map((y, k) => (k === i ? !y : y)))} />
      ))}
      <Button title="Approve and show (test)" icon="checkmark" disabled={!ticks.every(Boolean)} onPress={() => moderateContribution(c.id, true)} />
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {PHOTO_REJECT_REASONS.map((r) => <Chip key={r} label={r} selected={reason === r} onPress={() => setReason(reason === r ? null : r)} />)}
      </Row>
      <Button title="Don’t show" kind="secondary" disabled={!reason} onPress={() => moderateContribution(c.id, false, reason!)} />
    </Card>
  );
}
