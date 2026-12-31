import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { When, WhenInput, readWhen, whenOf } from '../../components/TripForms';
import { Foot, useSaid } from '../../components/WorkForms';
import { BigRow, Button, Card, Divider, T, ToggleRow } from '../../components/ui';
import { isZone, phoneZone } from '../../core/tripTime';
import { fmtKm } from '../../core/units';
import { Span, dur, partsNow, privateNow, timeAt } from '../../core/workReport';
import { hidePart, reportPrefs, tripParts } from '../../services/workReport';
import { useTheme } from '../../theme';

/** One trip in the parts it falls into: switch a part to private, or say from when to when. */
export default function PrivateParts() {
  const { id } = useLocalSearchParams<{ id: string }>(), t = useTheme();
  const [trip, setTrip] = useState<Awaited<ReturnType<typeof tripParts>> | undefined>(undefined), [hidden, setHidden] = useState<Span[]>([]), [said, say] = useSaid(), [tz, setTz] = useState('UTC');
  const [times, setTimes] = useState(false), [from, setFrom] = useState<When>({ day: '', clock: '' }), [to, setTo] = useState<When>({ day: '', clock: '' });
  const turn = useRef(0), list = useRef<ReturnType<typeof privateNow> | null>(null);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    const [x, p] = await Promise.all([tripParts(id), reportPrefs()]), zone = p.trips?.[id]?.startTz ?? (isZone(p.tz) ? p.tz! : phoneZone());
    if (mine !== turn.current) return; // something has been switched since: what was measured is from before it
    setTz(zone); setTrip(x);
    if (x) { (list.current ??= privateNow(x.row)).read(x.hidden); setHidden(list.current.now()); setFrom((w) => (w.day ? w : whenOf(x.row.started_at, zone))); setTo((w) => (w.day ? w : whenOf(x.row.ended_at, zone))); }
  }, [id]);
  useEffect(() => { load().catch(() => setTrip(null)); return () => { turn.current++; }; }, [load]);
  if (trip === undefined) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!trip || !trip.parts.length) return <View style={{ padding: 24 }}><T>{trip ? 'This trip came back from a backup without its details, so it can’t be split. You can leave the whole trip out instead.' : 'This trip isn’t one of your work trips now.'}</T></View>;

  const start = trip.row.started_at, end = trip.row.ended_at!;
  // shown at once, and saved from what is saved by then: this page's own list may still be being measured
  const put = async (span: Span, hide: boolean) => {
    const mine = list.current!, done = mine.press(span, hide);
    turn.current++; setHidden(mine.now());
    const saved = await hidePart(trip.row, span, hide).then(() => true, () => false);
    done(saved); setHidden(mine.now());
    if (!saved) say('That didn’t save. Please try again.');
    load().catch(() => { if (saved) say('That’s saved, but the parts couldn’t be measured just now.'); });
  };
  // a typed minute means the recorded moment when it is the same minute, so an end left alone is really the end
  const time = (w: When, was: number) => { const x = whenOf(was, tz); return x.day === w.day && x.clock === w.clock ? was : readWhen(w, tz); };
  const a = time(from, start), b = time(to, end), wrong = a != null && b != null && (b <= a || b <= start || a >= end);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }} keyboardShouldPersistTaps="handled">
        <T>Switch on any part that was yours. Its kilometres, time and places go, and the report doesn’t say something was taken out.</T>
        <Card style={{ paddingVertical: 4 }}>
          {partsNow(trip.parts, hidden).map((p, i) => (
            <View key={p.span[0]}>
              {i ? <Divider /> : null}
              <ToggleRow icon={p.hidden ? 'eye-off-outline' : 'briefcase-outline'} title={`${timeAt(p.span[0], tz)} to ${timeAt(p.span[1], tz)}`} value={p.hidden} onChange={(v) => put(p.span, v)}
                subtitle={[p.hidden ? 'Private' : 'Work', p.meters == null ? 'measuring' : fmtKm(p.meters, 1), p.stoppedMs >= 60_000 ? `stopped ${dur(p.stoppedMs)}` : null, p.pausedMs >= 60_000 ? `paused ${dur(p.pausedMs)}` : null].filter(Boolean).join(' · ')} />
            </View>
          ))}
        </Card>
        {times ? (
          <View style={{ gap: 14 }}>
            <WhenInput label="Private from" value={from} onChange={setFrom} bad={a === undefined} />
            <WhenInput label="Until" value={to} onChange={setTo} bad={b === undefined} />
            {wrong ? <T color={t.danger}>{`This trip was from ${timeAt(start, tz)} to ${timeAt(end, tz)}. The end needs to be after the start.`}</T> : null}
            <Button title="Make that private" icon="eye-off-outline" kind="secondary" disabled={a == null || b == null || wrong} onPress={() => { setTimes(false); put([a!, b!], true); }} />
          </View>
        ) : <BigRow icon="time-outline" title="Choose the times myself" sub="When it wasn’t at a stop" onPress={() => setTimes(true)} />}
      </KeyboardScroll>
      <Foot said={said}><Button title="Done" icon="checkmark" kind="cta" size="lg" onPress={() => router.back()} /></Foot>
    </View>
  );
}
