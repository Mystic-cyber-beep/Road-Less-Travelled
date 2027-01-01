import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, GestureResponderEvent, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { willAsk } from '../core/firstRun';
import { StartChoice, closeStart, startSaved, startShown, useStart } from '../services/startTrip';
import { LOCATION_OFF, askToShowRecording, openLocationSettings, permissionStatus, willAskToShow } from '../services/tracking';
import { touchWait } from '../services/trace';
import { useApp } from '../state/store';
import { BIG_FONT, radius, useTheme } from '../theme';
import { Button, Row, T } from './ui';

const CHOICES: { key: StartChoice; icon: any; title: string; text: string }[] = [
  { key: 'driver', icon: 'car-sport', title: 'I’m driving', text: 'Big, simple buttons' },
  { key: 'passenger', icon: 'happy', title: 'I’m a passenger', text: 'Explore the map while you ride' },
  { key: 'walk', icon: 'walk', title: 'I’m walking', text: 'Kept apart from your drives' },
];

/**
 * "Who's exploring?" Part of the map screen itself, not a separate window laid over it: there is no
 * second window to wait for, and it answers a press straight away whatever the phone is still doing.
 */
export function StartPanel({ bottom, onStart }: { bottom: number; onStart: (c: StartChoice, wait: number | null) => void }) {
  const t = useTheme(), { height } = useWindowDimensions(), short = height < 640;
  const s = useStart();
  const saved = useApp((x) => !!x.recording && !x.recording.auto);
  useEffect(() => { if (saved) startSaved(); }, [saved]);
  useEffect(() => {
    if (!s.open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeStart(); return true; });
    return () => sub.remove();
  }, [s.open]);
  // only when the phone is about to ask: what for, in one line, before it does
  const [asks, setAsks] = useState<string | null>(null);
  const [bell, setBell] = useState(false);
  useEffect(() => {
    if (!s.open) return;
    let on = true;
    Promise.all([permissionStatus(), willAskToShow()]).then(([p, b]) => { if (on) { setBell(b); setAsks(willAsk(p, Platform.OS, b)); } }, () => {});
    return () => { on = false; };
  }, [s.open]);
  if (!s.open) return null;
  const busy = CHOICES.find((c) => c.key === s.choice);
  const pick = (c: StartChoice, e: GestureResponderEvent) => { const wait = touchWait(e); if (bell) { setBell(false); askToShowRecording().finally(() => onStart(c, wait)); } else onStart(c, wait); };
  return (
    <View onLayout={startShown} accessibilityViewIsModal style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, elevation: 24 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" style={{ flex: 1, backgroundColor: '#0006' }} onPress={closeStart} />
      {/* always some of the page left to press to go back, and with large words it scrolls */}
      <ScrollView alwaysBounceVertical={false} keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 1, maxHeight: height - 72, backgroundColor: t.card, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}
        contentContainerStyle={{ padding: 20, paddingTop: short ? 16 : 20, paddingBottom: bottom + 14, gap: short ? 10 : 16 }}>
        <T variant="title" center>{busy ? 'Starting…' : 'Who’s exploring?'}</T>
        <Row gap={12} style={{ alignItems: 'stretch' }}>
          {CHOICES.filter((c) => c.key !== 'passenger').map((c) => (
            <Pressable key={c.key} testID={`start-${c.key}`} disabled={!!busy} onPress={(e) => pick(c.key, e)} accessibilityRole="button" accessibilityLabel={c.title} accessibilityHint={c.text} accessibilityState={{ busy: busy === c, disabled: !!busy }}
              style={({ pressed }) => [{ flex: 1, minHeight: short ? 96 : 148, backgroundColor: t.cta, borderRadius: 22, paddingVertical: short ? 12 : 18, paddingHorizontal: 10, gap: 6, alignItems: 'center', justifyContent: 'center', opacity: busy && busy !== c ? 0.45 : 1 }, pressed && { opacity: 0.85 }]}>
              {busy === c ? <ActivityIndicator color={t.ctaText} style={{ height: 44 }} /> : <Ionicons name={c.icon} size={short ? 34 : 44} color={t.ctaText} />}
              <T center color={t.ctaText} style={{ fontFamily: BIG_FONT, fontSize: 22, lineHeight: 27 }}>{c.title}</T>
              {short ? null : <T variant="small" center color={t.ctaText}>{c.text}</T>}
            </Pressable>
          ))}
        </Row>
        <View>
          {CHOICES.filter((c) => c.key === 'passenger').map((c) => <Quiet key={c.key} testID={`start-${c.key}`} icon={c.icon} title={c.title} sub={c.text} label={c.title} busy={busy === c} off={!!busy} onPress={(e) => pick(c.key, e)} />)}
          {!busy ? <Quiet icon="shuffle" title="Left, right or straight?" sub="No plan. See where you end up." label="Left, right or straight. No plan: someone calls the way, and you see where you end up." onPress={() => { closeStart(); router.push('/left-right'); }} /> : null}
        </View>
        {s.problem ? (
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.danger + '18', padding: 14, borderRadius: radius.sm, gap: 10 }}>
            <T variant="small">{s.problem}</T>
            {s.problem === LOCATION_OFF ? <Button title="Open Location settings" icon="location" size="sm" onPress={() => { openLocationSettings().catch(() => {}); }} /> : null}
            <Button title="Help with recording" kind="secondary" size="sm" onPress={() => { closeStart(); router.push('/tracking-help'); }} />
          </View>
        ) : busy && s.slow ? (
          <View accessibilityLiveRegion="polite" style={{ gap: 10 }}>
            <T variant="small" center>Your phone is taking a while to answer. It isn’t recording yet.</T>
            <Button title="Cancel" kind="secondary" onPress={closeStart} />
          </View>
        ) : (
          <Row style={{ backgroundColor: t.primary + '14', padding: 12, borderRadius: radius.sm }}>
            <Ionicons name={asks ? 'location' : 'lock-closed'} size={18} color={t.primary} />
            <T variant="small" style={{ flex: 1 }}>{asks ?? 'Recording keeps going with your screen locked and while Google Maps is navigating.'}</T>
          </Row>
        )}
      </ScrollView>
    </View>
  );
}

/** A smaller choice under the two big ones: a plain row. */
function Quiet({ icon, title, sub, label, onPress, testID, busy, off }: { icon: any; title: string; sub: string; label: string; onPress: (e: GestureResponderEvent) => void; testID?: string; busy?: boolean; off?: boolean }) {
  const t = useTheme();
  return (
    <Pressable testID={testID} disabled={off} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy: !!busy, disabled: !!off }}
      style={({ pressed }) => [{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, paddingHorizontal: 6, opacity: off && !busy ? 0.45 : 1 }, pressed && { opacity: 0.6 }]}>
      {busy ? <ActivityIndicator color={t.primary} style={{ width: 26 }} /> : <Ionicons name={icon} size={26} color={t.primary} />}
      <View style={{ flex: 1 }}><T style={{ fontSize: 17, lineHeight: 22, fontWeight: '700' }}>{title}</T><T variant="small">{sub}</T></View>
      <Ionicons name="chevron-forward" size={20} color={t.muted} />
    </Pressable>
  );
}
