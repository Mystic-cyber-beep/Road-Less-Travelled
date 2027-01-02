import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { Sheet } from '../../components/PinButton';
import { MapLightChips } from '../../components/PosterPicker';
import { dayWords, whenWords } from '../../components/TripParts';
import { DayDot, TripWayMap } from '../../components/TripWayMap';
import { Button, SquareButton, T, ToggleRow } from '../../components/ui';
import { legsOf, tripPlan, tripWords } from '../../core/bigTrip';
import { fmtDuration } from '../../core/outings';
import { pinLabel } from '../../core/pins';
import { boardPins, usePins } from '../../services/pins';
import { toShare } from '../../services/sharedBoards';
import { useStory } from '../../services/tripStories';
import { canFindWays, useExtras, useWay } from '../../services/trips';
import { toast } from '../../state/store';
import { fmtKm, useTheme } from '../../theme';

const NONE: never[] = [];
/** The whole trip on one map, from the first day to the last. */
export default function TripWay() {
  const t = useTheme(), { width, height } = useWindowDimensions(), { id } = useLocalSearchParams<{ id: string }>(), s = usePins(), extras = useExtras(id), { story } = useStory(id), board = s.boards.find((b) => b.id === id) ?? null;
  const pins = useMemo(() => boardPins(s, id), [s.pins, s.entries, id]), days = useMemo(() => (board ? tripPlan(board, s.days, s.entries, pins, story?.legs ?? NONE, extras.stays).days : NONE), [board, s.days, s.entries, pins, story?.legs, extras.stays]);
  const legs = useMemo(() => (extras.ready ? legsOf(days) : NONE), [days, extras.ready]), way = useWay(legs), known = legs.length > 0 && !way.looking && way.lines.every(Boolean);
  const [send, setSend] = useState(false), [stays, setStays] = useState(false), [travel, setTravel] = useState(false), [light, setLight] = useState(false), [hold, setHold] = useState(false);
  if (!board) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  const go = async () => {
    setSend(false);
    const words = tripWords(board.name, whenWords(board.startsAt, board.endsAt), days, (p) => toShare(p)?.place.name ?? null, { stays, travel });
    setTimeout(() => { Share.share({ message: words }).catch(() => toast('It couldn’t be sent.', 'alert-circle-outline')); }, 350);
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView scrollEnabled={!hold} contentContainerStyle={{ paddingBottom: 20 }}>
        <View onTouchStart={() => setHold(true)} onTouchEnd={() => setHold(false)} onTouchCancel={() => setHold(false)}><TripWayMap days={days} legs={legs} way={way} width={width} height={Math.round(Math.min(height * 0.5, width * 1.02))} /></View>
        <View style={{ paddingHorizontal: 20, paddingTop: 6, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><T style={{ flex: 1, fontSize: 20, lineHeight: 26, fontWeight: '800' }}>{way.looking ? `Finding the roads, ${way.known} of ${legs.length}` : known ? `${fmtKm(way.metres, 0)}, about ${fmtDuration(Math.round(way.seconds / 60))} of driving` : 'Dots are where we don’t know the road yet'}</T><SquareButton icon="layers-outline" label="Day or night map" onPress={() => setLight(true)} /></View>
          {!way.looking && !known && canFindWays() ? <Button title="Look again" icon="refresh" kind="secondary" onPress={way.again} /> : null}
          {days.map((d, i) => (d.pins.length ? (
            <View key={i} accessible style={{ flexDirection: 'row', gap: 12 }}>
              <DayDot n={i + 1} />
              <View style={{ flex: 1 }}><T style={{ fontWeight: '800', fontSize: 17, lineHeight: 23 }}>{d.pins.map((p) => pinLabel(p).split(',')[0]).join(', ')}</T>{d.date != null ? <T variant="small">{dayWords(d.date)}</T> : null}</View>
            </View>) : null))}
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16 }}><Button title="Send the plan" icon="share-outline" kind="cta" size="lg" onPress={() => (extras.stays.length || days.some((d) => d.legs.length) ? setSend(true) : go())} /></View>
      <Sheet visible={light} onClose={() => setLight(false)} title="Map"><View style={{ paddingHorizontal: 20, paddingBottom: 12 }}><MapLightChips /></View></Sheet>
      <Sheet visible={send} onClose={() => setSend(false)} title="Send the plan">
        <View style={{ paddingHorizontal: 20, paddingBottom: 12, gap: 10 }}>
          <T>The places and days go as a message. These only if you switch them on.</T>
          {extras.stays.length ? <ToggleRow title="Where we’re staying" value={stays} onChange={setStays} /> : null}
          {days.some((d) => d.legs.length) ? <ToggleRow title="Planes and buses" value={travel} onChange={setTravel} /> : null}
          <Button title="Send" kind="cta" size="lg" onPress={go} />
        </View>
      </Sheet>
    </View>
  );
}
