import { openLiveMap } from '../services/placeActions';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Card, Chip, Row, Section, T, ToggleRow } from '../components/ui';
import { PURPOSE_COLOR_CHOICES, PURPOSE_COLOR_NAMES, PURPOSES, purposesShown, Purpose, newTripPurpose, usesWork } from '../core/purpose';
import { savePurposePrefs } from '../services/journal';
import { store, useApp } from '../state/store';
import { useTheme } from '../theme';

/** Trip purposes: colours, a default for new journeys, and work privacy. */
export default function Purposes() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const prefs = useApp((s) => s.purposePrefs);
  useApp((s) => s.dataVersion); // colours live in PURPOSES: re-render after a change

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32, gap: 4 }}>
      <T>
        Say what journeys were for to see your exploring in a new light. Tags stay private to you:
        family members never see them.
      </T>

      <Section title="Colours">
        <Card style={{ gap: 16 }}>
          {purposesShown().map((k) => (
            <View key={k} style={{ gap: 8 }}>
              <Row gap={8}>
                <Ionicons name={PURPOSES[k].icon as any} size={18} color={PURPOSES[k].color} />
                <T style={{ fontWeight: '700' }}>{PURPOSES[k].label}</T>
              </Row>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {PURPOSE_COLOR_CHOICES.map((c) => (
                  <Pressable key={c} accessibilityRole="radio" accessibilityLabel={`${PURPOSES[k].label} colour: ${PURPOSE_COLOR_NAMES[c]}`}
                    accessibilityState={{ selected: PURPOSES[k].color === c }}
                    onPress={() => savePurposePrefs({ colors: { ...prefs.colors, [k]: c } })}
                    style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c, borderWidth: PURPOSES[k].color === c ? 4 : 0, borderColor: t.text }} />
                ))}
              </View>
            </View>
          ))}
        </Card>
      </Section>

      <Section title="New journeys">
        <Card style={{ gap: 10 }}>
          <T variant="small">Tag every new journey automatically. You can still change any trip afterwards in Journeys.</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Leave untagged" selected={!newTripPurpose(prefs)} onPress={() => savePurposePrefs({ defaultPurpose: null })} />
            {purposesShown().map((k: Purpose) => (
              <Chip key={k} label={PURPOSES[k].label} dot={PURPOSES[k].color} selected={prefs.defaultPurpose === k} onPress={() => savePurposePrefs({ defaultPurpose: k })} />
            ))}
          </View>
        </Card>
      </Section>

      <Section title="Privacy">
        {usesWork(prefs) ? <Card style={{ paddingVertical: 4 }}>
          <ToggleRow icon="briefcase" title="Keep work roads private" value={prefs.workPrivate !== false}
            subtitle="Roads you have only driven on Work trips are never shown on your family's maps. Roads you have also driven for other reasons still show, without saying why."
            onChange={(v) => savePurposePrefs({ workPrivate: v })} />
        </Card> : null}
        <T variant="small" style={{ marginTop: 8, marginHorizontal: 4 }}>
          Journeys, their stops and notes are always private to you. Family members only ever see coloured roads, never
          where you went, when, or why.
        </T>
      </Section>

      <Section title="On the map">
        <Card>
          <Pressable onPress={() => { store.set({ viewMode: { kind: 'purpose', show: ['adventure', 'everyday', 'work', 'unclassified'] } }); openLiveMap(); }}
            accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="color-palette" size={20} color={t.primary} />
            <T style={{ flex: 1, fontWeight: '700', color: t.primary }}>Show my roads by purpose</T>
            <Ionicons name="chevron-forward" size={18} color={t.muted} />
          </Pressable>
        </Card>
      </Section>
    </ScrollView>
  );
}
