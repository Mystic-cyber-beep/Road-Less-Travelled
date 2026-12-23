import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Motif, PaletteName, Patch } from '../components/art';
import { WandererGate } from '../components/WandererGate';
import { Button, Card, Chip, Row, T } from '../components/ui';
import { ChallengeSpec, STEP_LIMITS, Step, StepKind, stepLabel, validCustom } from '../core/challenges';
import { PLACE_KINDS, PlaceKind } from '../core/places';
import { startChallenge } from '../services/challenges';
import { fmtKm, radius, useTheme } from '../theme';

const km = (k: number) => fmtKm(k * 1000, 0);
const KINDS: { kind: StepKind; label: string; def: number }[] = [
  { kind: 'visit', label: 'Stop at places', def: 3 },
  { kind: 'new_road_km', label: 'New road', def: 20 },
  { kind: 'new_streets', label: 'New streets', def: 10 },
  { kind: 'walks', label: 'Walks', def: 4 },
  { kind: 'walk_km', label: 'Distance walked', def: 10 },
  { kind: 'save_place', label: 'Save places', def: 3 },
  { kind: 'photo_place', label: 'Places with photos', def: 2 },
  { kind: 'new_towns', label: 'New towns', def: 3 },
];
const LOOKS: { motif: Motif; palette: PaletteName }[] = [
  { motif: 'waterfall', palette: 'ocean' }, { motif: 'peaks', palette: 'dusk' }, { motif: 'coast', palette: 'ocean' }, { motif: 'forest', palette: 'forest' },
  { motif: 'picnic', palette: 'meadow' }, { motif: 'camp', palette: 'night' }, { motif: 'town', palette: 'desert' }, { motif: 'compass', palette: 'gold' },
];
const DAYS: (number | null)[] = [7, 14, 30, 90, null];

export default function NewChallenge() {
  return (
    <WandererGate title="Make your own adventures" text="Name it, pick the steps (stop at three waterfalls, walk 20 km, explore 30 new streets) and set a time limit. Progress fills in from what you actually do.">
      <Builder />
    </WandererGate>
  );
}

function Builder() {
  const t = useTheme();
  const [title, setTitle] = useState('');
  const [steps, setSteps] = useState<Step[]>([{ kind: 'visit', goal: 3, kinds: ['waterfall'] }]);
  const [days, setDays] = useState<number | null>(30);
  const [look, setLook] = useState(0);
  const spec: ChallengeSpec = { title: title.trim(), blurb: '', steps, days, ...LOOKS[look] };
  const problem = validCustom(spec);
  const set = (i: number, s: Partial<Step>) => setSteps((l) => l.map((x, k) => (k === i ? { ...x, ...s } : x)));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Card style={{ alignItems: 'center', gap: 8 }}>
        <Patch motif={LOOKS[look].motif} palette={LOOKS[look].palette} shape="arch" size={96} />
        <TextInput value={title} onChangeText={setTitle} placeholder="Name your adventure" placeholderTextColor={t.muted} maxLength={40}
          accessibilityLabel="Adventure name"
          style={{ fontFamily: 'Fraunces_600SemiBold', fontSize: 22, color: t.text, textAlign: 'center', alignSelf: 'stretch', paddingVertical: 6, borderBottomWidth: 1, borderColor: t.border }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 6 }}>
          {LOOKS.map((l, i) => (
            <Pressable key={i} onPress={() => setLook(i)} accessibilityLabel={`Badge ${l.motif}`} accessibilityState={{ selected: i === look }}
              style={{ borderRadius: 30, borderWidth: 2, borderColor: i === look ? t.primary : 'transparent', padding: 2 }}>
              <Patch motif={l.motif} palette={l.palette} size={44} />
            </Pressable>
          ))}
        </ScrollView>
      </Card>

      <T variant="eyebrow">Steps</T>
      {steps.map((s, i) => {
        const [lo, hi] = STEP_LIMITS[s.kind];
        const unitKm = s.kind === 'new_road_km' || s.kind === 'walk_km';
        return (
          <Card key={i} style={{ gap: 10 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {KINDS.map((k) => <Chip key={k.kind} label={k.label} selected={s.kind === k.kind}
                onPress={() => set(i, { kind: k.kind, goal: k.def, kinds: k.kind === 'visit' ? ['waterfall'] : undefined })} />)}
            </ScrollView>
            {s.kind === 'visit' ? (
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {(Object.keys(PLACE_KINDS) as PlaceKind[]).filter((k) => k !== 'scenic').map((pk) => {
                  const on = s.kinds?.includes(pk);
                  return <Chip key={pk} label={PLACE_KINDS[pk].label} dot={PLACE_KINDS[pk].color} selected={on}
                    onPress={() => set(i, { kinds: on ? s.kinds!.filter((x) => x !== pk) : [...(s.kinds ?? []), pk] })} />;
                })}
              </Row>
            ) : null}
            <Row gap={12} style={{ justifyContent: 'center' }}>
              <Stepper icon="remove" onPress={() => set(i, { goal: Math.max(lo, s.goal - (unitKm && s.goal > 10 ? 5 : 1)) })} label="Less" />
              <T variant="displaySm" style={{ minWidth: 90, textAlign: 'center' }}>{unitKm ? km(s.goal) : s.goal}</T>
              <Stepper icon="add" onPress={() => set(i, { goal: Math.min(hi, s.goal + (unitKm && s.goal >= 10 ? 5 : 1)) })} label="More" />
            </Row>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="small" style={{ flex: 1 }}>{stepLabel(s, km)}</T>
              {steps.length > 1 ? <Button title="Remove" kind="ghost" size="sm" onPress={() => setSteps((l) => l.filter((_, k) => k !== i))} /> : null}
            </Row>
          </Card>
        );
      })}
      {steps.length < 6 ? <Button title="Add a step" icon="add" kind="secondary" onPress={() => setSteps((l) => [...l, { kind: 'save_place', goal: 1 }])} /> : null}

      <T variant="eyebrow">Time</T>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {DAYS.map((d) => <Chip key={String(d)} label={d ? `${d} days` : 'No limit'} selected={days === d} onPress={() => setDays(d)} />)}
      </Row>

      {problem && title.trim() ? <T variant="small" color={t.danger}>{problem}</T> : null}
      <Button title="Start this adventure" icon="flag" disabled={!!problem} onPress={async () => {
        await startChallenge('custom', spec);
        Alert.alert('Adventure started', 'Progress fills in as you drive, walk and save places.');
        router.back();
      }} />
      <T variant="small" center color={t.muted}>Steps reward exploring, never speed. Visits count at publicly accessible places only.</T>
    </ScrollView>
  );
}

function Stepper({ icon, onPress, label }: { icon: 'add' | 'remove'; onPress: () => void; label: string }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={{ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={22} color={t.text} />
    </Pressable>
  );
}
