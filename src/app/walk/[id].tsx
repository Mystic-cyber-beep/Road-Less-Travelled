import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, AppState, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LittleScene } from '../../components/LittleScene';
import { BIG, Go, Quiet, Sky, usePage } from '../../components/PosterPage';
import { WalkMap } from '../../components/SmallSteps';
import { useReduceMotion } from '../../components/TripMap';
import { IconButton, T } from '../../components/ui';
import { CloseUp, closeUp } from '../../services/smallSteps';
import { enableSteps, stepsReady } from '../../services/steps';
import { useApp } from '../../state/store';
import { deviceLocale, fmtDuration, fmtKm } from '../../theme';

/** A walk of any size, close up, and played again: the shortest gets as good a picture as the longest. */
export default function WalkCloseUp() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePage(), insets = useSafeAreaInsets(), still = useReduceMotion();
  const { width, height } = useWindowDimensions(), wide = width > height;
  const version = useApp((s) => s.dataVersion), recording = useApp((s) => !!s.recording);
  const [w, setW] = useState<CloseUp | null | undefined>(undefined), [ask, setAsk] = useState(false);
  const [k, setK] = useState(1), [playing, setPlaying] = useState(false), [head, setHead] = useState(190), [foot, setFoot] = useState(110);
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
  if (w === undefined) return <View style={{ flex: 1, backgroundColor: c.look.land }} />;

  const back = <IconButton icon="arrow-back" label="Back" size={52} bg={c.panel} color={c.ink} onPress={() => router.back()} style={{ position: 'absolute', left: insets.left + 14, top: insets.top + 10 }} />;
  const pad = { paddingHorizontal: 20, paddingTop: insets.top + 76 };
  if (!w || !w.pts.length || recording) return (
    <View style={{ flex: 1, backgroundColor: c.look.land }}>
      <LittleScene width={width} height={height} marker="walk" color={c.line} colors={c.scene} horizon={0.5} feet={0.9} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, gap: 8, ...pad }}>
        <T color={c.look.skyText} style={BIG}>{recording ? 'It’ll keep.' : w ? 'It still counts.' : 'Not here.'}</T>
        <T color={c.look.skyText} style={{ fontSize: 18, lineHeight: 26, fontWeight: '600' }}>{recording ? 'Something is being recorded now. Watch this after you finish it.' : w ? `${w.steps ? `${w.steps.toLocaleString(deviceLocale())} steps, ` : ''}${fmtDuration(w.end - w.start)}. The phone had no clear place for this walk, so there’s no map of it.` : 'This walk is no longer on this phone.'}</T>
      </View>
      {back}
    </View>
  );
  const time = w.end - w.start < 90_000 ? 'A minute' : fmtDuration(w.end - w.start), steps = w.steps ? `${w.steps.toLocaleString(deviceLocale())} steps` : null;
  const play = () => { if (playing) setPlaying(false); else { if (k >= 1) setK(0); setPlaying(true); } };
  const count = async () => { const r = await enableSteps(); if (r.ok) setAsk(false); else Alert.alert('Step counting', r.reason ?? 'Not available on this phone.'); };
  return (
    <View style={{ flex: 1, backgroundColor: c.look.land }}>
      <WalkMap pts={w.pts} area={w.area} k={k} walking={playing} width={width} height={height} bottom={wide ? 40 : foot} top={wide ? 90 : head * 0.72} still={still} pitch={48} />
      <Sky width={width} height={head + (wide ? 40 : 110)} />
      <View onLayout={(e) => setHead(Math.round(e.nativeEvent.layout.height))} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, gap: 6, ...pad, ...(wide ? { paddingTop: insets.top + 14, paddingLeft: insets.left + 84 } : {}) }}>
        <T cap={1.2} color={c.look.skyText} style={{ ...BIG, fontSize: width < 350 ? 42 : 54, lineHeight: width < 350 ? 43 : 54, letterSpacing: -1.6 }}>{steps ?? `${time} on foot`}</T>
        <T color={c.look.skyText} style={{ fontSize: 18, lineHeight: 25, fontWeight: '700' }}>{[steps ? time : '', w.area ? 'close in' : w.meters >= 50 ? fmtKm(w.meters) : ''].filter(Boolean).join(', ') || ' '}</T>
      </View>
      {back}
      <View onLayout={(e) => setFoot(Math.round(e.nativeEvent.layout.height))} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingBottom: insets.bottom + 16, gap: 10, ...(wide ? { left: undefined, width: 340 } : {}) }}>
        {w.area ? <View style={{ alignSelf: 'flex-start', backgroundColor: c.panel, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}><T variant="small" cap={1.3} color={c.ink}>Somewhere in this circle. A phone can’t draw steps this close together.</T></View> : null}
        <View style={{ height: 6, borderRadius: 3, backgroundColor: c.look.text + '30', overflow: 'hidden' }} importantForAccessibility="no" accessibilityElementsHidden><View style={{ height: 6, width: `${k * 100}%`, backgroundColor: c.go }} /></View>
        <Go title={playing ? 'Pause' : 'Walk it again'} icon={playing ? 'pause' : 'play'} onPress={play} />
        {!steps && ask ? <View style={{ alignSelf: 'center', backgroundColor: c.panel, borderRadius: 14 }}><Quiet title="Count my steps next time" onPress={count} /></View> : null}
      </View>
    </View>
  );
}
