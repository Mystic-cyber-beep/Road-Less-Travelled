import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Card, Chip, Input, Progress, Row, Section, Stat, T } from '../../components/ui';
import { ACHIEVEMENTS, StatsSnapshot } from '../../core/achievements';
import { usersForView } from '../../hooks/useExplored';
import { Area, areaAt, reverseGeocode, searchAreas } from '../../services/geocode';
import { getHere } from '../../services/exploreActions';
import { PersonStats, areaExploration, checkAchievements, familyStats, personStats, snapshot } from '../../services/stats';
import { useApp } from '../../state/store';
import { fmtDate, fmtKm, radius, useTheme } from '../../theme';

const km = (v: number) => fmtKm(v * 1000, v < 100 ? 1 : 0);

export default function Stats() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const me = useApp((s) => s.me);
  const members = useApp((s) => s.members);
  const version = useApp((s) => s.dataVersion);
  const [mine, setMine] = useState<PersonStats | null>(null);
  const [snap, setSnap] = useState<StatsSnapshot | null>(null);
  const [unlockedAt, setUnlockedAt] = useState<Record<string, number>>({});
  const [family, setFamily] = useState<{ people: (PersonStats & { name: string; color: string; emoji: string | null })[]; combined: { uniqueKm: number; uniqueRoads: number; sharedRoads: number } } | null>(null);

  useFocusEffect(useCallback(() => {
    (async () => {
      setMine(await personStats(me.id));
      setSnap(await snapshot());
      setUnlockedAt(await checkAchievements(false));
      if (members.length > 1) {
        const visible = members.filter((m) => m.sharing || m.userId === me.id);
        const people = await Promise.all(visible.map(async (m) => ({
          ...(await personStats(m.userId)),
          name: m.userId === me.id ? me.name : m.name, color: m.userId === me.id ? me.color : m.color, emoji: m.userId === me.id ? me.emoji : m.emoji,
        })));
        setFamily({ people, combined: await familyStats(visible.map((m) => m.userId)) });
      } else setFamily(null);
    })().catch(() => {});
  }, [me.id, me.name, me.color, members, version]));

  return (
    <ScrollView style={{ backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: 40 }}>
      <Row>
        <Avatar emoji={me.emoji} color={me.color} />
        <View>
          <T variant="title">{me.name || 'Your'} stats</T>
          <T variant="small">Unique roads only count once, however often you drive them.</T>
        </View>
      </Row>

      <Section title="Exploration">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Stat icon="sparkles" color={t.primary} value={km(mine?.uniqueKm ?? 0)} label="Unique roads explored" />
          <Stat icon="git-branch" value={String(mine?.uniqueRoads ?? 0)} label="Different roads" />
          <Stat icon="speedometer" value={km(mine?.drivenKm ?? 0)} label="Total driven" />
          <Stat icon="car" value={String(mine?.journeys ?? 0)} label="Journeys" />
          <Stat icon="trail-sign" value={km(mine?.unsealedKm ?? 0)} label="Unsealed explored" />
          <Stat icon="business" value={String(mine?.places ?? 0)} label="Suburbs & towns" />
        </View>
      </Section>

      <AreaCard />

      {family ? (
        <Section title="Family">
          <Card style={{ gap: 12 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View>
                <T variant="stat">{km(family.combined.uniqueKm)}</T>
                <T variant="small">explored together · {family.combined.uniqueRoads} roads</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T variant="stat">{family.combined.sharedRoads}</T>
                <T variant="small">roads you share</T>
              </View>
            </Row>
            {family.people.sort((a, b) => b.uniqueKm - a.uniqueKm).map((p) => (
              <View key={p.userId} style={{ gap: 6 }}>
                <Row>
                  <Avatar emoji={p.emoji} color={p.color} size={32} />
                  <T style={{ flex: 1, fontWeight: '600' }}>{p.name}</T>
                  <T variant="small">{km(p.uniqueKm)} · {p.uniqueRoads} roads</T>
                </Row>
                <Progress value={family.combined.uniqueKm ? p.uniqueKm / family.combined.uniqueKm : 0} color={p.color} />
              </View>
            ))}
          </Card>
        </Section>
      ) : null}

      <Section title={`Achievements · ${Object.keys(unlockedAt).length}/${ACHIEVEMENTS.length}`}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {ACHIEVEMENTS.map((a) => {
            const prog = snap ? a.progress(snap) : 0;
            const done = !!unlockedAt[a.id];
            return (
              <View key={a.id} style={{ width: '48%', flexGrow: 1, backgroundColor: t.card, borderRadius: radius.md, padding: 12, gap: 6, opacity: done ? 1 : 0.85, borderWidth: done ? 2 : t.dark ? 1 : 0, borderColor: done ? t.accent : t.border }}>
                <Row gap={8}>
                  <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: done ? t.accent : t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={a.icon as any} size={18} color={done ? '#fff' : t.muted} />
                  </View>
                  <T style={{ fontWeight: '700', flex: 1 }} numberOfLines={2}>{a.title}</T>
                </Row>
                <T variant="small" numberOfLines={2}>{a.description}</T>
                {done ? <T variant="small" color={t.accent}>Unlocked {fmtDate(unlockedAt[a.id])}</T> : <Progress value={prog} color={t.accent} height={6} />}
              </View>
            );
          })}
        </View>
      </Section>
    </ScrollView>
  );
}

/** Exploration percentage for a suburb, town, council, region or state. */
function AreaCard() {
  const t = useTheme();
  const me = useApp((s) => s.me);
  const members = useApp((s) => s.members);
  const viewMode = useApp((s) => s.viewMode);
  const [area, setArea] = useState<Area | null>(null);
  const [result, setResult] = useState<{ exploredKm: number; totalKm: number | null; percent: number | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [options, setOptions] = useState<Area[]>([]);
  const [who, setWho] = useState<'me' | 'family'>('me');

  const measure = async (a: Area, w = who) => {
    setArea(a);
    setOptions([]);
    setResult(null);
    setBusy('Measuring roads in ' + a.name + '… (large areas can take a minute)');
    try {
      const ids = w === 'me' ? [me.id] : usersForView({ kind: 'family' }, me.id, members);
      setResult(await areaExploration(a, ids));
    } catch {
      setResult(null);
    } finally {
      setBusy(null);
    }
  };

  const quick = async (label: string, fn: () => Promise<Area | null>) => {
    setBusy(`Finding ${label}…`);
    try {
      const a = await fn();
      if (a) await measure(a);
      else setBusy(null);
    } catch {
      setBusy(null);
    }
  };

  return (
    <Section title="Area exploration">
      <Card style={{ gap: 12 }}>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Chip label="Where I am" icon="locate" onPress={() => quick('your suburb', async () => { const h = await getHere(); return h ? areaAt(h, 14) : null; })} />
          <Chip label="My council area" icon="business" onPress={() => quick('your council area', async () => { const h = await getHere(); return h ? areaAt(h, 10) : null; })} />
          <Chip label="My state" icon="flag" onPress={() => quick('your state', async () => {
            const h = await getHere();
            const r = h ? await reverseGeocode(h) : null;
            if (!r?.state) return null;
            return (await searchAreas([r.state, r.country].filter(Boolean).join(', ')))[0] ?? null;
          })} />
        </Row>
        <Input value={q} onChangeText={setQ} placeholder="Search a suburb, town, region or state" returnKeyType="search"
          onSubmitEditing={async () => { if (q.trim().length < 2) return; setBusy('Searching…'); try { setOptions(await searchAreas(q)); } catch {} setBusy(null); }} />
        {options.map((o) => (
          <Pressable key={o.relationId} onPress={() => measure(o)} style={{ paddingVertical: 6 }}>
            <T style={{ fontWeight: '600' }}>{o.name}</T>
            <T variant="small">{o.detail}</T>
          </Pressable>
        ))}
        {members.length > 1 ? (
          <Row gap={8}>
            <Chip label="Just me" selected={who === 'me'} onPress={() => { setWho('me'); if (area) measure(area, 'me'); }} />
            <Chip label="Whole family" icon="people" selected={who === 'family'} onPress={() => { setWho('family'); if (area) measure(area, 'family'); }} />
          </Row>
        ) : null}
        {busy ? <Row><ActivityIndicator color={t.primary} /><T variant="small" style={{ flex: 1 }}>{busy}</T></Row> : null}
        {area && result ? (
          <View style={{ gap: 8 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <T variant="h2">{area.name}</T>
                <T variant="small">{km(result.exploredKm)}{result.totalKm ? ` of ${km(result.totalKm)} of public roads` : ' explored'}</T>
              </View>
              <T variant="hero" color={t.primary}>{result.percent != null ? `${result.percent < 10 ? result.percent.toFixed(1) : Math.round(result.percent)}%` : '–'}</T>
            </Row>
            <Progress value={(result.percent ?? 0) / 100} height={10} />
            {result.totalKm == null ? <T variant="small">Total road length unavailable right now (needs reception). Try again later.</T> : null}
          </View>
        ) : null}
      </Card>
    </Section>
  );
}
