import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { AccessibilityInfo, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GuideMap, useGuidePoster } from '../../components/GuideMap';
import { useLightStatusBar } from '../../components/brand';
import { Button, Row, T } from '../../components/ui';
import { Turn, awayWords, limitWords, noticeWords, turnWords } from '../../core/navigation';
import { sleepAgain, stayAwake } from '../../services/awake';
import { askAgain, canAsk, endGuidance, onPhone, thereWords, useGuidance } from '../../services/guidance';
import { openDirections } from '../../services/navigation';
import { hush, say, setMuted, useMuted } from '../../services/voice';
import { fmtDuration, fmtKm, useTheme } from '../../theme';

const ICON: Record<Turn, React.ComponentProps<typeof Ionicons>['name']> = {
  start: 'arrow-up', straight: 'arrow-up', 'slight-left': 'arrow-up', left: 'arrow-back', 'sharp-left': 'arrow-back', 'slight-right': 'arrow-up', right: 'arrow-forward', 'sharp-right': 'arrow-forward',
  'u-turn': 'return-down-back', merge: 'git-merge', 'exit-left': 'arrow-back', 'exit-right': 'arrow-forward', roundabout: 'sync', ferry: 'boat', arrive: 'flag',
};
const LEAN: Partial<Record<Turn, string>> = { 'slight-left': '-35deg', 'slight-right': '35deg', 'exit-left': '45deg', 'exit-right': '-45deg' };

/**
 * Nearly all map: your vehicle from behind, one large next turn, and a small line with what's left. It is
 * spoken too. While the car moves there is nothing to press; the buttons come back when it stops.
 * (Test builds only.)
 */
export default function Guide() {
  const t = useTheme(), insets = useSafeAreaInsets(), { height } = useWindowDimensions(), poster = useGuidePoster(), muted = useMuted();
  useLightStatusBar();
  const g = useGuidance(), v = g?.view, done = v?.phase === 'arrived', going = !!g && !done;
  useEffect(() => () => { endGuidance(); hush(); }, []);
  useEffect(() => { if (!going) return; stayAwake(); return sleepAgain; }, [going]);
  // spoken once each, in time to act on; by the screen reader instead when somebody uses one
  useEffect(() => {
    const line = g?.line;
    if (!line) return;
    AccessibilityInfo.isScreenReaderEnabled().catch(() => false).then((on) => { if (on) AccessibilityInfo.announceForAccessibility(line); else say(line); });
  }, [g?.lines]);
  if (!g || !v) return (
    <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 28, gap: 16 }}>
      <T center>Directions aren’t running.</T>
      <Button title="Back to the map" onPress={() => router.dismissTo('/')} />
    </View>
  );
  const { look } = poster, back = look.night ? look.travelEdge : look.skyText, ink = look.night ? look.text : '#FFF6E6';
  const turning = v.phase === 'following' && !!v.next;
  const words = done ? thereWords(g)
    : v.phase === 'off' ? (g.again === 'asking' ? 'Finding a new way' : 'Off the route')
      : v.next ? turnWords(v.next) : v.phase === 'waiting' ? 'Head to the marked route' : 'Follow the marked route';
  const doubt = g.problem ?? (v.gps === 'none' ? 'Waiting for GPS' : v.gps === 'poor' ? 'Weak GPS: this may be out of date'
    : v.gps === 'stale' ? `No GPS for ${v.age != null && v.age < 120 ? `${v.age} seconds` : 'some time'}: this is where you last were` : null);
  const note = v.phase === 'off' && g.again !== 'asking' ? (g.again === 'failed' ? (g.offline ? `${onPhone() ? 'The road map for here isn’t on the phone' : 'No reception'}. Your old route is still on the map.` : 'No new route found. Your old one is still on the map.') : 'Your route is still on the map.') : null;
  const extra = doubt ?? note ?? (v.ahead[0] ? noticeWords(v.ahead[0], Date.now()) : v.then && v.phase === 'following' ? `Then: ${turnWords(v.then)}` : null);
  const card = { backgroundColor: back, borderRadius: 26, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8 } as const;
  return (
    <View style={{ flex: 1, backgroundColor: look.land }}>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents={g.moving ? 'none' : 'auto'}>
        <GuideMap poster={poster} plan={g.plan} to={g.trip.to} walk={!!g.trip.walk} live={{ nav: g.nav, view: v, fix: g.fix }} height={height} under={insets.bottom + 92} />
      </View>
      <View pointerEvents="box-none" style={{ flex: 1, justifyContent: 'space-between', paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12, paddingHorizontal: 12 }}>
        <ScrollView style={[card, { flexGrow: 0, maxHeight: height * 0.42 }]} contentContainerStyle={{ padding: 16, gap: 8 }}>
          <Row gap={16} style={{ alignItems: 'center' }}>
            {turning || done ? <Ionicons name={done ? 'flag' : ICON[v.next!.turn]} size={68} color={look.sun} style={turning && LEAN[v.next!.turn] ? { transform: [{ rotate: LEAN[v.next!.turn]! }] } : undefined} /> : null}
            <View style={{ flex: 1 }}>
              {turning && v.toNext != null ? <T variant="displayLg" color={ink}>{awayWords(v.toNext)}</T> : null}
              <T variant="title" color={ink}>{words}</T>
            </View>
          </Row>
          {extra ? <Row gap={8} style={{ alignItems: 'center' }}>{doubt ? <Ionicons name="warning" size={20} color={look.sun} /> : null}<T color={ink} style={{ flex: 1, fontWeight: '700' }}>{extra}</T></Row> : null}
        </ScrollView>
        <View style={{ gap: 10 }} pointerEvents="box-none">
          <Row gap={10} style={{ alignItems: 'flex-end' }}>
            {!done ? <View accessible style={[card, { flexShrink: 1, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 }]}><T color={ink} style={{ fontWeight: '800' }}>{fmtDuration(v.leftSec * 1000)} · {fmtKm(v.left)}</T></View> : null}
            <View style={{ flex: 1 }} />
            {v.limit != null ? (
              <View accessible accessibilityLabel={`Speed limit ${limitWords(v.limit)}, says the map. It may be wrong.`} style={[card, { alignItems: 'center', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6 }]}>
                <T variant="title" color={ink}>{limitWords(v.limit)}</T><T variant="small" color={ink}>may be wrong</T>
              </View>
            ) : null}
          </Row>
          {g.moving ? null : (
            <View style={[card, { padding: 12, gap: 10, backgroundColor: t.card }]}>
              {canAsk(g) ? <Button title="Find a new way from here" icon="refresh" onPress={() => askAgain()} /> : null}
              {canAsk(g) && !onPhone() ? <T variant="small">This tells {g.plan.route.by} where you are now.</T> : null}
              {done ? <Button title="Done" icon="checkmark" size="lg" onPress={() => { endGuidance(); router.back(); }} /> : (
                <>
                  <Row gap={10}>
                    <View style={{ flex: 1 }}><Button title={muted ? 'Voice off' : 'Voice on'} icon={muted ? 'volume-mute' : 'volume-high'} kind="secondary" onPress={() => setMuted(!muted)} /></View>
                    <View style={{ flex: 1 }}><Button title="End" icon="close" onPress={() => { endGuidance(); router.back(); }} /></View>
                  </Row>
                  <Button title="Use Waze, Google or Apple" icon="open-outline" kind="ghost" size="sm" onPress={() => { openDirections(g.trip.to, { ask: true, elsewhere: true, walk: g.trip.walk, names: [g.trip.name] }); }} />
                </>
              )}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
