import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { dayTitle } from '../core/journeyDays';
import { TopFact, timeWords } from '../core/journeysTop';
import { StepDays, midnight, stepKey, stepList, stepWords, stepsLine } from '../core/stepDays';
import type { StepsNow } from '../services/stepDays';
import { useTheme } from '../theme';
import { Sheet } from './PinButton';
import { Button, T } from './ui';

const PLAY = 'com.google.android.gms', shop = () => Linking.openURL(`market://details?id=${PLAY}`).catch(() => Linking.openURL(`https://play.google.com/store/apps/details?id=${PLAY}`)).catch(() => {});

/**
 * One short line about steps at the top of Journeys, on a card of its own: how to have them counted, what is in the way, or that the
 * counting has begun. Gone once there is a number, which stands with the other figures; where there are none of those, it is here.
 */
export function StepsLine({ now, busy, fact, turnOn, hide, onDays }: { now: StepsNow | null; busy: boolean; /** today's */ fact: TopFact | null; turnOn: () => void; hide: () => void; /** there are no figures here, so the number is on this line; a press shows every day */ onDays?: () => void }) {
  const t = useTheme(), line = now && stepsLine(now.how, { counted: !!fact, since: now.since, ios: Platform.OS === 'ios', time: timeWords });
  const card = { minHeight: 52, borderRadius: 16, backgroundColor: t.card, flexDirection: 'row', alignItems: 'center', paddingLeft: 14 } as const, words = { flex: 1, paddingVertical: 8, fontSize: 16, lineHeight: 21, fontWeight: '700' } as const;
  const number = fact && onDays ? (
    <Pressable testID="steps-today" onPress={onDays} accessibilityRole="button" accessibilityHint="Shows every day" style={({ pressed }) => [card, { paddingRight: 14, opacity: pressed ? 0.7 : 1 }]}>
      <T cap={1.5} style={words}>{`${fact.value} ${fact.what}`}</T><Ionicons name="chevron-forward" size={20} color={t.muted} />
    </Pressable>
  ) : null;
  if (!line || now.quiet.includes(now.how)) return number;
  const press = () => { if (line.does === 'on') turnOn(); else if (line.does === 'settings') Linking.openSettings(); else shop(); };
  return (
    <View style={{ gap: 8 }}>
      {number}
      <View testID="steps-line" style={[card, line.does ? { flexWrap: 'wrap' } : { paddingRight: 14 }]}>
        <T cap={1.5} style={[words, { flexBasis: line.say.length > 40 ? 200 : 110 }]}>{line.say}</T>
        {line.does ? <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' }}>
          {busy ? <View style={{ width: 96, minHeight: 48, justifyContent: 'center' }}><ActivityIndicator color={t.primary} accessibilityLabel="Turning on" /></View> : (
            <Pressable testID="steps-do" onPress={press} accessibilityRole="button" accessibilityLabel={`${line.press}. ${line.say}`} style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 10, opacity: pressed ? 0.6 : 1 })}>
              <T cap={1.5} color={t.primary} style={{ fontSize: 16, lineHeight: 21, fontWeight: '800' }}>{line.press}</T>
            </Pressable>
          )}
          <Pressable testID="steps-hide" onPress={hide} accessibilityRole="button" accessibilityLabel="Don’t show this again" style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <Ionicons name="close" size={22} color={t.muted} />
          </Pressable>
        </View> : null}
      </View>
    </View>
  );
}

const SOME = 40;
/** Every day there are steps for, with a trip on it or not: so a day without one keeps its steps, and Journeys isn't filled with empty days. */
export function StepsSheet({ visible, onClose, days, today }: { visible: boolean; onClose: () => void; days: StepDays; today: TopFact | null }) {
  const [many, setMany] = useState(SOME), key = stepKey(Date.now()), list = stepList(days).filter((k) => k !== key);
  return (
    <Sheet visible={visible} onClose={onClose} title="Your steps">
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 8 }}>
        {today ? <Day title="Today" steps={`${today.value} ${today.what.replace(/ today$/, '')}`} /> : null}
        {list.slice(0, many).map((k) => <Day key={k} title={dayTitle(midnight(k))} steps={stepWords(days[k])} />)}
        {list.length > many ? <Button title="Show earlier days" kind="secondary" onPress={() => setMany(many + 120)} /> : null}
        {!today && !list.length ? <T>None counted yet.</T> : null}
      </ScrollView>
    </Sheet>
  );
}
const Day = ({ title, steps }: { title: string; steps: string }) => (
  <View accessible accessibilityLabel={`${title}, ${steps}`} style={{ minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, paddingVertical: 8 }}>
    <T style={{ fontWeight: '800' }}>{title}</T><T>{steps}</T>
  </View>
);
