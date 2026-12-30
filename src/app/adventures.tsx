import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Patch } from '../components/art';
import { ScreenHeader, FooterShield, StatusShield } from '../components/brand';
import { Button, Card, Row, T } from '../components/ui';
import { Activity, STARTERS, STEP_HINT, challengeProgress, stepDone, stepLabel, stepValue } from '../core/challenges';
import { Challenge, endChallenge, familyProgress, familyStandings, startChallenge, startStarter, useChallenges } from '../services/challenges';
import { useWanderer } from '../services/wanderer';
import { useApp } from '../state/store';
import { deviceLocale, fmtKm, useTheme } from '../theme';

const km = (k: number) => fmtKm(k * 1000, k < 10 ? 1 : 0);
const FAMILY_GOAL_KM = 50;

/** Adventures: checklists that fill in from what you actually do. */
export default function Adventures() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const list = useChallenges();
  const wanderer = useWanderer();
  const members = useApp((s) => s.members);
  const active = (list ?? []).filter((c) => !c.completed_at && !c.ended && !(c.ends_at && c.ends_at < Date.now()));
  const done = (list ?? []).filter((c) => c.completed_at);
  const expired = (list ?? []).filter((c) => !c.completed_at && !c.ended && c.ends_at && c.ends_at < Date.now());
  const running = new Set(active.map((c) => c.starter).filter(Boolean));
  const family = active.find((c) => c.kind === 'family');

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
      <ScreenHeader eyebrow="Things to do" title="Adventures" subtitle="Small missions that fill in from your real drives, walks and places. No racing, no rush." seed={53}
        right={<Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10}
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="close" size={22} color={t.text} />
        </Pressable>} />

      <View style={{ padding: 16, gap: 14 }}>
        {active.length ? <T variant="eyebrow">In progress</T> : null}
        {active.filter((c) => c.kind !== 'family').map((c) => <ActiveCard key={c.id} c={c} />)}
        {family ? <FamilyCard c={family} /> : null}

        <T variant="eyebrow" style={{ marginTop: 6 }}>Starter adventures</T>
        {Object.entries(STARTERS).filter(([k]) => !running.has(k)).map(([key, s]) => (
          <Card key={key} style={{ gap: 10 }}>
            <Row gap={12}>
              <Patch motif={s.motif} palette={s.palette} size={64} />
              <View style={{ flex: 1 }}>
                <T variant="displaySm">{s.title}</T>
                <T variant="small">{s.blurb}</T>
              </View>
            </Row>
            {s.steps.map((st, i) => (
              <Row key={i} gap={8}><Ionicons name="ellipse-outline" size={16} color={t.muted} /><T variant="small" style={{ flex: 1 }}>{stepLabel(st, km)}</T></Row>
            ))}
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="small">{s.days ? `${s.days} days` : 'No time limit'}</T>
              <Button title="Start" icon="flag" size="sm" onPress={() => startStarter(key)} />
            </Row>
          </Card>
        ))}

        {!family ? (
          <Card style={{ gap: 8 }}>
            <Row gap={10}><Ionicons name="people" size={20} color={t.primary} /><T style={{ fontWeight: '800', flex: 1 }}>Family challenge</T></Row>
            <T variant="small">Explore {km(FAMILY_GOAL_KM)} of new road together in 30 days. Everyone sees just each person’s total, worked out from the roads you already share as a family. Never routes, places or where anyone is.</T>
            <Button title={members.length ? 'Start a family challenge' : 'Start (add family to compare)'} icon="people" kind="secondary"
              onPress={() => startChallenge('family', { title: `Together: ${km(FAMILY_GOAL_KM)} of new road`, blurb: '', steps: [{ kind: 'new_road_km', goal: FAMILY_GOAL_KM }], days: 30, motif: 'heart', palette: 'berry' })} />
          </Card>
        ) : null}

        <Card style={{ gap: 8 }}>
          <Row gap={10}><Ionicons name="create" size={20} color="#B8862F" /><T style={{ fontWeight: '800', flex: 1 }}>Make your own</T></Row>
          <T variant="small">Build a challenge from the same steps (stop at three waterfalls, walk 20 km, explore 30 new streets) and give it a name and a time limit. Part of Wanderer.</T>
          <Button title={wanderer ? 'Create a challenge' : 'See how it works'} icon="add-circle" kind="secondary" onPress={() => router.push('/challenge-new')} />
          <T variant="small" color={t.muted}>Inviting friends outside your family needs a server change that hasn’t been approved yet.</T>
        </Card>

        {done.length ? (
          <>
            <T variant="eyebrow" style={{ marginTop: 6 }}>Stamps earned · {done.length}</T>
            <Card style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
              {done.map((c) => (
                <View key={c.id} style={{ width: 92, alignItems: 'center', gap: 4 }} accessible accessibilityLabel={`${c.spec.title}, completed`}>
                  <Patch motif={c.spec.motif} palette={c.spec.palette} shape="arch" size={72} />
                  <T style={{ fontSize: 12, fontWeight: '700', textAlign: 'center' }} numberOfLines={2}>{c.spec.title}</T>
                  <T variant="small" style={{ fontSize: 11 }}>{new Date(c.completed_at!).toLocaleDateString(deviceLocale(), { day: 'numeric', month: 'short' })}</T>
                </View>
              ))}
            </Card>
          </>
        ) : null}
        {expired.length ? <T variant="small">{expired.length} adventure{expired.length === 1 ? '' : 's'} ran out of time. Start again whenever you like.</T> : null}
      </View>
    </ScrollView>
    <StatusShield />
    <FooterShield />
    </View>
  );
}

function ActiveCard({ c }: { c: Challenge & { activity: Activity } }) {
  const t = useTheme();
  const p = challengeProgress(c.spec, c.activity);
  const left = c.ends_at ? Math.max(0, Math.ceil((c.ends_at - Date.now()) / 86_400_000)) : null;
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={12}>
        <Patch motif={c.spec.motif} palette={c.spec.palette} size={56} />
        <View style={{ flex: 1 }}>
          <Row gap={6}><T variant="displaySm" style={{ flexShrink: 1 }}>{c.spec.title}</T></Row>
          <T variant="small">{Math.round(p * 100)}% · {left != null ? `${left} day${left === 1 ? '' : 's'} left` : 'no time limit'}</T>
        </View>
      </Row>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: t.cardAlt, overflow: 'hidden' }}>
        <View style={{ width: `${Math.round(p * 100)}%`, height: 8, backgroundColor: t.primary }} />
      </View>
      {c.spec.steps.map((s, i) => {
        const ok = stepDone(s, c.activity);
        const v = stepValue(s, c.activity);
        const shown = s.kind === 'new_road_km' || s.kind === 'walk_km' ? `${km(Math.min(v, s.goal))} of ${km(s.goal)}` : `${Math.min(v, s.goal)} of ${s.goal}`;
        return (
          <View key={i} style={{ flexDirection: 'row', gap: 10 }}>
            <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={ok ? '#2E8B57' : t.muted} />
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '600', textDecorationLine: ok ? 'line-through' : 'none', color: ok ? t.muted : t.text }}>{stepLabel(s, km)}</T>
              <T variant="small">{ok ? 'Done' : `${shown} · ${STEP_HINT[s.kind]}`}</T>
            </View>
          </View>
        );
      })}
      <Button title="Stop this adventure" kind="ghost" size="sm" onPress={() =>
        Alert.alert('Stop this adventure?', 'Your drives and places stay as they are.', [{ text: 'Keep going', style: 'cancel' }, { text: 'Stop', onPress: () => endChallenge(c.id) }])} />
    </Card>
  );
}

function FamilyCard({ c }: { c: Challenge }) {
  const t = useTheme();
  const version = useApp((s) => s.dataVersion);
  const [rows, setRows] = useState<{ userId: string; name: string; color: string; km: number }[]>([]);
  useEffect(() => { familyStandings(c.started_at, c.ends_at ?? undefined).then(setRows).catch(() => {}); }, [c.started_at, c.ends_at, version]);
  const goal = c.spec.steps[0]?.goal ?? FAMILY_GOAL_KM;
  const f = familyProgress(rows.map((r) => ({ userId: r.userId, km: r.km })), goal);
  const left = c.ends_at ? Math.max(0, Math.ceil((c.ends_at - Date.now()) / 86_400_000)) : null;
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={12}>
        <Patch motif="heart" palette="berry" size={56} />
        <View style={{ flex: 1 }}>
          <T variant="displaySm">{c.spec.title}</T>
          <T variant="small">{km(f.total)} together{left != null ? ` · ${left} days left` : ''}{f.done ? ' · reached!' : ''}</T>
        </View>
      </Row>
      <View style={{ height: 12, borderRadius: 6, backgroundColor: t.cardAlt, overflow: 'hidden', flexDirection: 'row' }}>
        {rows.map((r) => <View key={r.userId} style={{ width: `${Math.min(100, (r.km / goal) * 100)}%`, backgroundColor: r.color }} />)}
      </View>
      {rows.map((r) => (
        <Row key={r.userId} gap={8}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: r.color }} />
          <T style={{ flex: 1 }}>{r.name}</T>
          <T style={{ fontWeight: '700' }}>{km(r.km)}</T>
        </Row>
      ))}
      <T variant="small">Totals only, from roads family already share. Anyone who stops sharing drops out.</T>
      <Button title="End challenge" kind="ghost" size="sm" onPress={() => endChallenge(c.id)} />
    </Card>
  );
}
