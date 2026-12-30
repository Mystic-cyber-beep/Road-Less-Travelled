import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, AppState, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BIG, WalkMap } from '../../components/SmallSteps';
import { useReduceMotion } from '../../components/TripMap';
import { Button, IconButton, T } from '../../components/ui';
import { CloseUp, closeUp } from '../../services/smallSteps';
import { enableSteps, stepsReady } from '../../services/steps';
import { useApp } from '../../state/store';
import { deviceLocale, fmtDuration, fmtKm, useTheme } from '../../theme';

/** A walk of any size, close up, and played again: the shortest gets as good a picture as the longest. */
export default function WalkCloseUp() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme(), insets = useSafeAreaInsets(), still = useReduceMotion();
  const { width, height } = useWindowDimensions(), wide = width > height;
  const version = useApp((s) => s.dataVersion), recording = useApp((s) => !!s.recording);
  const [w, setW] = useState<CloseUp | null | undefined>(undefined), [ask, setAsk] = useState(false);
  const [k, setK] = useState(1), [playing, setPlaying] = useState(false), [panel, setPanel] = useState(300);
  useEffect(() => { closeUp(id).then(setW).catch(() => setW(null)); }, [id, version]);
  useEffect(() => { stepsReady().then((s) => setAsk(s === 'off')).catch(() => {}); }, []);
  const ms = w ? Math.max(8000, Math.min(20_000, (w.end - w.start) / 25)) : 8000;
  useEffect(() => {
    if (!playing) return;
    let last = Date.now();
    const timer = setInterval(() => { const now = Date.now(), d = Math.min(1000, now - last); last = now; setK((x) => Math.min(1, x + d / ms)); }, still ? 1000 : 50);
    return () => clearInterval(timer);
  }, [playing, ms, still]);
  useEffect(() => { if (k >= 1) setPlaying(false); }, [k]);
  useEffect(() => { const s = AppState.addEventListener('change', (x) => { if (x !== 'active') setPlaying(false); }); return () => s.remove(); }, []);
  if (w === undefined) return <View style={{ flex: 1, backgroundColor: t.bg }} />;

  const back = <IconButton icon="arrow-back" label="Back" size={52} bg={t.overlay} onPress={() => router.back()} style={{ position: 'absolute', left: insets.left + 12, top: insets.top + 10 }} />;
  if (!w || !w.pts.length || recording) return (
    <View style={{ flex: 1, backgroundColor: t.header, justifyContent: 'center', padding: 28, gap: 10 }}>
      <T color={t.headerText} style={BIG}>{recording ? 'It’ll keep.' : w ? 'It still counts.' : 'Not here.'}</T>
      <T color={t.headerText} style={{ fontSize: 18, lineHeight: 26 }}>{recording ? 'Something is being recorded now. Watch this after you finish it.' : w ? `${w.steps ? `${w.steps.toLocaleString(deviceLocale())} steps, ` : ''}${fmtDuration(w.end - w.start)}. The phone had no clear place for this walk, so there’s no map of it.` : 'This walk is no longer on this phone.'}</T>
      {back}
    </View>
  );
  const time = w.end - w.start < 90_000 ? 'A minute' : fmtDuration(w.end - w.start), steps = w.steps ? `${w.steps.toLocaleString(deviceLocale())} steps` : null;
  const play = () => { if (playing) setPlaying(false); else { if (k >= 1) setK(0); setPlaying(true); } };
  const count = async () => { const r = await enableSteps(); if (r.ok) setAsk(false); else Alert.alert('Step counting', r.reason ?? 'Not available on this phone.'); };
  return (
    <View style={{ flex: 1, backgroundColor: t.header }}>
      <WalkMap pts={w.pts} area={w.area} k={k} walking={playing} width={wide ? width * 0.5 : width} height={height} bottom={wide ? 0 : panel} top={insets.top + 40} still={still} />
      {back}
      <View onLayout={(e) => setPanel(Math.round(e.nativeEvent.layout.height))}
        style={{ position: 'absolute', bottom: 0, right: 0, left: wide ? width * 0.5 : 0, maxHeight: wide ? height : height * 0.62, backgroundColor: t.header, borderTopLeftRadius: 28, borderTopRightRadius: wide ? 0 : 28, overflow: 'hidden' }}>
        <View style={{ height: 6, backgroundColor: t.headerText + '33' }} importantForAccessibility="no" accessibilityElementsHidden><View style={{ height: 6, width: `${k * 100}%`, backgroundColor: t.cta }} /></View>
        <ScrollView contentContainerStyle={{ padding: 22, paddingBottom: insets.bottom + 18, gap: 8 }}>
          <T color={t.headerText} style={BIG}>{steps ?? `${time} on foot`}</T>
          <T color={t.headerText} style={{ fontSize: 18, lineHeight: 25 }}>
            {[steps ? time : '', w.area ? 'close in' : w.meters >= 50 ? fmtKm(w.meters) : ''].filter(Boolean).join(', ') || ' '}
          </T>
          {w.area ? <T variant="small" color={t.headerMuted}>You were somewhere in this circle. A phone can’t place steps this close together, so no exact path is drawn.</T> : null}
          <Button title={playing ? 'Pause' : 'Walk it again'} icon={playing ? 'pause' : 'play'} kind="cta" size="xl" style={{ marginTop: 8 }} onPress={play} />
          {!steps && ask ? <Button title="Count my steps next time" kind="ghost" onPress={count} style={{ borderColor: t.headerText + '55' }} /> : null}
        </ScrollView>
      </View>
    </View>
  );
}
