import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';
import { driveSaid } from '../core/driveEstimate';
import { Outing, OutingStop, fmtDuration } from '../core/outings';
import { accessSentence, kindsLabel, placeLabel } from '../core/places';
import { stopWarning } from '../core/stopWarnings';
import { accessRead } from '../services/catalogue';
import { closureFor } from '../services/closures';
import { useTheme } from '../theme';
import { ClosedNote } from './ClosedNote';
import { Num } from './PlanMap';
import { IconName, Row, T } from './ui';

/** What could change whether to go, in one line with its icon. The full words are one level down. */
export function WarningLine({ texts }: { texts: (string | null | undefined)[] }) {
  const t = useTheme(), w = stopWarning(texts);
  if (!w) return null;
  return <Row gap={6} style={{ alignItems: 'flex-start', marginTop: 3 }}><Ionicons name={w.icon} size={17} color={t.accentText} style={{ marginTop: 1 }} /><T color={t.accentText} style={{ flex: 1, fontSize: 14.5, lineHeight: 20, fontWeight: '700' }}>{w.text}</T></Row>;
}
export const stopWords = (st: OutingStop) => [accessRead(st.place) ?? accessSentence(st.place), ...st.cautions];

/** "Your location" in the middle of a sentence. */
export const whereName = (name: string) => (name === 'Your location' ? 'where you are now' : name);

/** A plan's stops in driving order, from the start to the end of the day. */
export function PlanStops({ o, start, been, open }: { o: Outing; start: string; been?: Record<string, number>; open?: (st: OutingStop) => void }) {
  return (
    <View>
      <End icon="home-outline" text={start} />
      {o.stops.map((st, i) => <StopRow key={st.place.id} st={st} n={i + 1} been={!!been?.[st.place.id]} onPress={open && (() => open(st))} />)}
      <End icon={o.finish ? 'flag-outline' : 'home-outline'} text={`${o.finish ? `Finish at ${o.finish.name}` : o.startName ? `Back to ${whereName(o.startName)}` : 'Home'}, ${driveSaid(o.homeMin)} drive`} />
    </View>
  );
}

function End({ icon, text }: { icon: IconName; text: string }) {
  const t = useTheme();
  return <Row gap={14} style={{ minHeight: 48 }}><View style={{ width: 34, alignItems: 'center' }}><Ionicons name={icon} size={22} color={t.muted} /></View><T style={{ flex: 1 }}>{text}</T></Row>;
}

/** One stop: its number, its name, what it is, and what to know before going. */
function StopRow({ st, n, been, onPress }: { st: OutingStop; n: number; been: boolean; onPress?: () => void }) {
  const t = useTheme(), shut = !!closureFor(st.place), warn = stopWarning(stopWords(st));
  const line = `${kindsLabel(st.place)}, ${driveSaid(st.legMin)} drive${onPress || !st.visitMin ? '' : `, ${fmtDuration(st.visitMin)} there`}${st.extra ? '. An extra close by, not on your board' : ''}`;
  const row = (
    <>
      {been ? <Ionicons name="checkmark-circle" size={34} color={t.primary} /> : <Num n={n} />}
      <View style={{ flex: 1 }}>
        <T variant="displaySm">{placeLabel(st.place)}</T>
        <T variant="small">{line}</T>
        <WarningLine texts={stopWords(st)} />
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={20} color={t.muted} /> : null}
    </>
  );
  const look = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 14, paddingVertical: 10, minHeight: 72 };
  const said = `Stop ${n}. ${placeLabel(st.place)}. ${line}${warn ? `. Know before you go: ${warn.text}` : ''}${been ? '. You’ve been' : ''}${shut ? '. Closed, see below' : ''}`;
  return (
    <View>
      {onPress ? <Pressable testID={`plan-stop-${n}`} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${said}. Open this stop`} style={({ pressed }) => [look, pressed && { opacity: 0.6 }]}>{row}</Pressable>
        : <View accessible accessibilityLabel={said} style={look}>{row}</View>}
      {shut ? <View style={{ marginLeft: 48, marginBottom: 10 }}><ClosedNote place={st.place} brief /></View> : null}
    </View>
  );
}
