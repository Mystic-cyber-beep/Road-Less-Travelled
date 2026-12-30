import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { AccessibilityInfo, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ExploreMap } from '../../components/ExploreMap';
import { useLightStatusBar } from '../../components/brand';
import { Button, Row, T } from '../../components/ui';
import { Turn, awayWords, limitWords, noticeWords, turnWords } from '../../core/navigation';
import { askAgain, canAsk, endGuidance, onPhone, thereWords, useGuidance } from '../../services/guidance';
import { openDirections } from '../../services/navigation';
import { fmtDuration, fmtKm, useTheme } from '../../theme';

const ICON: Record<Turn, React.ComponentProps<typeof Ionicons>['name']> = {
  start: 'arrow-up', straight: 'arrow-up', 'slight-left': 'arrow-up', left: 'arrow-back', 'sharp-left': 'arrow-back', 'slight-right': 'arrow-up', right: 'arrow-forward', 'sharp-right': 'arrow-forward',
  'u-turn': 'return-down-back', merge: 'git-merge', 'exit-left': 'arrow-back', 'exit-right': 'arrow-forward', roundabout: 'sync', ferry: 'boat', arrive: 'flag',
};
const LEAN: Partial<Record<Turn, string>> = { 'slight-left': '-35deg', 'slight-right': '35deg', 'exit-left': '45deg', 'exit-right': '-45deg' };

/** The next turn, large, over the map. While the car moves there is nothing to press. (Test builds only. No voice yet: what one would say is shown, and a screen reader says it.) */
export default function Guide() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  useLightStatusBar();
  const g = useGuidance();
  useEffect(() => () => endGuidance(), []);
  const v = g?.view;
  const words = !g || !v ? '' : v.phase === 'arrived' ? thereWords(g)
    : v.phase === 'off' ? (g.again === 'asking' ? 'Off the route. Finding a new way' : 'Off the route')
      : v.next ? turnWords(v.next) : v.phase === 'waiting' ? 'Head to the marked route' : 'Follow the marked route';
  // a screen reader hears what a voice would say: each thing once, in time to act on it
  useEffect(() => { if (g?.line) AccessibilityInfo.announceForAccessibility(g.line); }, [g?.lines]);
  if (!g || !v) return (
    <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: 'center', padding: 28, gap: 16 }}>
      <T center>Directions aren’t running.</T>
      <Button title="Back to the map" onPress={() => router.dismissTo('/')} />
    </View>
  );
  const doubt = g.problem ?? (v.gps === 'none' ? 'Waiting for GPS.' : v.gps === 'poor' ? 'Weak GPS. This may be out of date.'
    : v.gps === 'stale' ? `No GPS for ${v.age != null && v.age < 120 ? `${v.age} seconds` : 'some time'}. This is where you last were.` : null);
  const note = v.phase === 'off' && g.again !== 'asking' ? (g.again === 'failed' ? (g.offline ? `${onPhone() ? 'The road map for here isn’t on the phone' : 'No reception'}, so no new route yet. The one you had is still on the map.${g.auto ? ' It will try again.' : ''}` : 'No new route was found. The one you had is still on the map.') : 'The route you had is still on the map.') : null;
  const done = v.phase === 'arrived';
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView style={{ maxHeight: height * 0.45, flexGrow: 0, backgroundColor: t.header }} contentContainerStyle={{ paddingTop: insets.top + 12, padding: 16, gap: 8 }}>
        <Row gap={14} style={{ alignItems: 'center' }}>
          {v.next && v.phase === 'following' ? <Ionicons name={ICON[v.next.turn]} size={56} color={t.headerText} style={LEAN[v.next.turn] ? { transform: [{ rotate: LEAN[v.next.turn]! }] } : undefined} /> : null}
          <View style={{ flex: 1 }}>
            {v.next && v.phase === 'following' && v.toNext != null ? <T variant="displayLg" color={t.headerText}>{awayWords(v.toNext)}</T> : null}
            <T variant="title" color={t.headerText}>{words}</T>
          </View>
        </Row>
        {v.then && v.phase === 'following' ? <T color={t.headerText}>Then: {turnWords(v.then)}</T> : null}
        {doubt ? <Row gap={8}><Ionicons name="warning" size={20} color={t.headerText} /><T color={t.headerText} style={{ flex: 1, fontWeight: '800' }}>{doubt}</T></Row> : null}
        {note ? <T color={t.headerText}>{note}</T> : null}
        {v.ahead[0] ? <T color={t.headerText}>{noticeWords(v.ahead[0], Date.now())}</T> : null}
      </ScrollView>
      <View style={{ flex: 1 }} pointerEvents={g.moving ? 'none' : 'auto'}>
        <ExploreMap follow={!done} route={g.plan.route.line} destination={g.trip.to} prefetchRoads={false} showExplored={false} initial={{ center: g.plan.route.line[0], zoom: 16 }} />
      </View>
      <View style={{ padding: 16, paddingBottom: insets.bottom + 16, gap: 10 }}>
        {!done ? <T variant="title">About {fmtKm(v.left)} · about {fmtDuration(v.leftSec * 1000)} to go</T> : null}
        {v.limit != null ? <T>Limit on the map: {limitWords(v.limit)}. It may be wrong: go by the signs.</T> : null}
        {g.line && !done ? <T variant="small">A voice would say: “{g.line}”</T> : null}
        <T variant="small">Test only: never tried on a road. Signs and road rules come first.</T>
        {g.moving ? <T style={{ fontWeight: '800' }}>The buttons come back when you stop.</T> : (
          <View style={{ gap: 10 }}>
            {canAsk(g) ? <Button title="Find a new way from here" icon="refresh" onPress={() => askAgain()} /> : null}
            {canAsk(g) ? <T variant="small">{onPhone() ? 'Worked out on this phone. Nobody is told where you are.' : `This tells ${g.plan.route.by} where you are now.`}</T> : null}
            <Button title={done ? 'Done' : 'End directions'} icon="close" size="lg" onPress={() => { endGuidance(); router.back(); }} />
            {!done ? <Button title="Open in Waze, Google or Apple" icon="open-outline" kind="secondary" onPress={() => { openDirections(g.trip.to, { told: true, ask: true, elsewhere: true, walk: g.trip.walk, names: [g.trip.name] }); }} /> : null}
          </View>
        )}
      </View>
    </View>
  );
}
