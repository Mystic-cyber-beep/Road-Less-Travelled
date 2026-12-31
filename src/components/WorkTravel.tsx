import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CLIENT_RULES, TravelHours, TravelWay } from '../core/workClients';
import { dur } from '../core/workReport';
import { radius, useTheme } from '../theme';
import { CloseWithPage, useWords } from './CloseWithPage';
import { BigTitle, Button, Chip, Input, Row, T, ToggleRow } from './ui';

export interface Ticks { there?: number; home?: number; whole?: number }
/** Travel ticked for a visit, each way or as one. A tick keeps the minutes it was ticked with. */
export function TravelTicks({ who, minutes, visit, value, onChange }: { who?: string; minutes: number; /** one figure for the whole visit */ visit?: boolean; value: Ticks; onChange: (v: Ticks) => void }) {
  const row = (k: keyof Ticks, title: string) => <ToggleRow icon={k === 'there' ? 'arrow-forward-outline' : k === 'home' ? 'home-outline' : 'car-outline'} title={who ? `${who}: ${title.toLowerCase()}` : title} subtitle={dur((value[k] || minutes) * 60_000)} value={!!value[k]} onChange={(on) => onChange({ ...value, [k]: on ? minutes : undefined })} />;
  return visit ? row('whole', 'Travel for the visit') : <View>{row('there', 'Travel there')}{row('home', 'Travel home')}</View>;
}

/** One answer out of a few, each with a line to say what it means. */
export function Choice({ title, text, on, onPress }: { title: string; text?: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }} accessibilityLabel={[title, text].filter(Boolean).join('. ')}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, padding: 14, borderRadius: radius.lg, borderWidth: 2, borderColor: on ? t.primary : t.card, backgroundColor: t.card }}>
      <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? t.primary : t.muted} />
      <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{title}</T>{text ? <T variant="small">{text}</T> : null}</View>
    </Pressable>
  );
}

export type Scope = 'all' | 'who' | 'once';
const WAYS: { by: TravelWay['by']; title: string; text: string }[] = [
  { by: 'set', title: 'A set time for each client', text: 'The same minutes each time. You type how many.' },
  { by: 'drove', title: 'The time I really drove', text: 'From the drives your phone recorded, once you’ve sorted them.' },
  { by: 'km', title: 'By the kilometre', text: 'Your report shows the kilometres. It works out no money.' },
  { by: 'none', title: 'It isn’t paid', text: 'Your report says so.' },
];
type Step = 'scope' | 'by' | 'min' | 'per' | 'hours';
/**
 * How somebody's travel is paid, one question on each screen. Every job differs, so nothing is assumed and nothing is
 * chosen for them. `scopes`: what an answer can be for; asked first when there is more than one.
 */
export function TravelAsk({ who, scopes, value, old, onDone, onSame, onClose }: { who?: string; scopes: Scope[]; value?: TravelWay; /** minutes each way from before they were asked */ old?: number; onDone: (way: TravelWay, scope: Scope) => void; /** for one client: back to the same as everybody */ onSame?: () => void; onClose: () => void }) {
  const t = useTheme(), insets = useSafeAreaInsets(), had = value?.by === 'set' ? value : null;
  const [past, setPast] = useState<Step[]>([]), [step, setStep] = useState<Step>(scopes.length > 1 ? 'scope' : 'by'), [scope, setScope] = useState<Scope>(scopes[0]);
  const [by, setBy] = useState<TravelWay['by'] | undefined>(value?.by), [text, setText] = useState(String(had?.min ?? (old || ''))), [per, setPer] = useState(had?.per);
  const min = /^\d{1,3}$/.test(text.trim()) ? Number(text) : NaN, ok = min > 0 && min <= CLIENT_RULES.travelMax;
  useWords(!!text.trim() && text !== String(had?.min ?? (old || '')));
  const go = (s: Step) => { setPast([...past, step]); setStep(s); }, back = () => { if (!past.length) return onClose(); setStep(past[past.length - 1]); setPast(past.slice(0, -1)); };
  const pick = (k: TravelWay['by']) => { setBy(k); if (k === 'km' || k === 'none') onDone({ by: k }, scope); else go(k === 'set' ? 'min' : 'hours'); };
  const finish = (hours: TravelHours) => onDone(by === 'drove' ? { by, hours } : { by: 'set', min, per: per!, hours }, scope);
  const was = value && 'hours' in value && value.by === by ? value.hours : undefined, NAME = { all: 'Everybody, from now on', who: `${who}, from now on`, once: 'Just this visit' };
  const title = { scope: 'What are you changing?', by: scope === 'all' ? 'How is your travel paid?' : scope === 'who' ? `How is travel for ${who} paid?` : 'How is travel for this visit paid?', min: 'How many minutes?', per: `Are the ${min} minutes each way, or for the whole visit?`, hours: 'Is that on top of your hours, or already in them?' }[step];
  return (
    <Modal visible animationType="slide" onRequestClose={back} statusBarTranslucent>
      <CloseWithPage onClose={onClose} />
      <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top }}>
        <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={past.length ? 'Back a question' : 'Close'} style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={past.length ? 'chevron-back' : 'close'} size={26} color={t.text} /></Pressable>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 32, gap: 16 }}>
          <BigTitle key={step} max={36} lines={4}>{title}</BigTitle>
          {step === 'min' ? (
            <>
              <Row gap={8} style={{ flexWrap: 'wrap' }}>{CLIENT_RULES.travel.map((m) => <Chip big key={m} label={`${m} min`} selected={min === m} onPress={() => setText(String(m))} />)}</Row>
              <Input label="Or type your own, in minutes" accessibilityLabel="Minutes, type your own" value={text} onChangeText={setText} keyboardType="number-pad" maxLength={3} style={{ minHeight: 48 }} />
              {text.trim() && !ok ? <T color={t.danger}>{`Type the minutes as a number, from 1 to ${CLIENT_RULES.travelMax}.`}</T> : null}
              <Button title="Next" kind="cta" size="lg" disabled={!ok} onPress={() => go('per')} />
            </>
          ) : (
            <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
              {step === 'scope' ? scopes.map((s) => <Choice key={s} title={NAME[s]} on={false} onPress={() => { setScope(s); go('by'); }} />) : null}
              {step === 'by' ? WAYS.map((w) => <Choice key={w.by} title={w.title} text={w.text} on={by === w.by} onPress={() => pick(w.by)} />) : null}
              {step === 'by' && onSame && scope === 'who' ? <Choice title="The same as my other clients" on={false} onPress={onSame} /> : null}
              {step === 'per' ? ([['way', 'Each way', `${dur(min * 60_000)} there and ${dur(min * 60_000)} home.`], ['visit', 'For the whole visit', `${dur(min * 60_000)} covers there and home.`]] as const).map(([k, a, b]) => <Choice key={k} title={a} text={b} on={per === k} onPress={() => { setPer(k); go('hours'); }} />) : null}
              {step === 'hours' ? <>
                <Choice title="On top of my hours" text={by === 'drove' ? 'It’s added to your hours. Driving between your start and finish is in them already, so only the rest is added.' : 'It’s added to your hours in the total.'} on={was === 'top'} onPress={() => finish('top')} />
                <Choice title="Already in my hours" text="It’s shown, and nothing is added." on={was === 'in'} onPress={() => finish('in')} />
              </> : null}
            </View>
          )}
          <T variant="small">{step === 'scope' ? 'Visits you’ve already saved stay as they are.' : scope === 'once' ? 'Only this visit changes.' : 'If you’re not sure, ask your work. You can change it later, for a client or for one visit. Visits you’ve already saved stay as they are.'}</T>
        </ScrollView>
      </View>
    </Modal>
  );
}
