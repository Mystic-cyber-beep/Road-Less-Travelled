import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { willAsk } from '../core/firstRun';
import { StartChoice, closeStart, startSaved, startShown, useStart } from '../services/startTrip';
import { askToShowRecording, permissionStatus, willAskToShow } from '../services/tracking';
import { touchWait } from '../services/trace';
import { useApp } from '../state/store';
import { WALK_COLOR } from '../core/walk';
import { BIG_FONT, radius, useTheme } from '../theme';
import { Button, Row, T } from './ui';

const CHOICES: { key: StartChoice; icon: any; title: string; text: string }[] = [
  { key: 'driver', icon: 'car-sport', title: 'I’m driving', text: 'Big simple buttons while you drive' },
  { key: 'passenger', icon: 'happy', title: 'Passenger', text: 'Explore the map while you ride' },
  { key: 'walk', icon: 'walk', title: 'Walking', text: 'A walk, kept apart from your drives' },
];

/**
 * "Who's exploring?" Part of the map screen itself, not a separate window laid over it: there is no
 * second window to wait for, and it answers a press straight away whatever the phone is still doing.
 */
export function StartPanel({ bottom, onStart }: { bottom: number; onStart: (c: StartChoice, wait: number | null) => void }) {
  const t = useTheme();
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
  return (
    <View onLayout={startShown} accessibilityViewIsModal style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, elevation: 24 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" style={{ flex: 1, backgroundColor: '#0006' }} onPress={closeStart} />
      <View style={{ backgroundColor: t.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: bottom + 14, gap: 16 }}>
        <T variant="title" center>{busy ? 'Starting…' : 'Who’s exploring?'}</T>
        <Row gap={12} style={{ alignItems: 'stretch' }}>
          {CHOICES.map((c) => (
            <Pressable key={c.key} testID={`start-${c.key}`} disabled={!!busy} onPress={(e) => { const wait = touchWait(e); if (bell) { setBell(false); askToShowRecording().finally(() => onStart(c.key, wait)); } else onStart(c.key, wait); }} accessibilityRole="button" accessibilityLabel={c.title} accessibilityState={{ busy: busy === c, disabled: !!busy }}
              style={({ pressed }) => [{ flex: 1, backgroundColor: t.cardAlt, borderRadius: radius.md, paddingVertical: 16, paddingHorizontal: 8, gap: 8, alignItems: 'center', borderWidth: 2, borderColor: busy === c ? t.primary : 'transparent', opacity: busy && busy !== c ? 0.4 : 1 }, pressed && { opacity: 0.7 }]}>
              <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.key === 'walk' ? WALK_COLOR : t.primary, alignItems: 'center', justifyContent: 'center' }}>
                {busy === c ? <ActivityIndicator color={t.primaryText} /> : <Ionicons name={c.icon} size={28} color={t.primaryText} />}
              </View>
              <T variant="h2" center numberOfLines={1} adjustsFontSizeToFit>{c.title}</T>
              <T variant="small" center>{c.text}</T>
            </Pressable>
          ))}
        </Row>
        {!busy ? (
          <Pressable onPress={() => { closeStart(); router.push('/left-right'); }} accessibilityRole="button" accessibilityLabel="Left, right or straight. No plan: someone calls the way, and you see where you end up."
            style={({ pressed }) => [{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: t.cta, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 18 }, pressed && { opacity: 0.85 }]}>
            <Ionicons name="shuffle" size={28} color={t.ctaText} />
            <View style={{ flex: 1 }}>
              <T color={t.ctaText} style={{ fontFamily: BIG_FONT, fontSize: 21, lineHeight: 26 }}>Left, right or straight?</T>
              <T variant="small" color={t.ctaText}>No plan. See where you end up.</T>
            </View>
          </Pressable>
        ) : null}
        {s.problem ? (
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: t.danger + '18', padding: 14, borderRadius: radius.sm, gap: 10 }}>
            <T variant="small">{s.problem}</T>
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
      </View>
    </View>
  );
}
