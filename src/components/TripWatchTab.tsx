import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SHOW } from '../config/release';
import { TripPlan, dayNo, legsOf, samePhoneDay } from '../core/bigTrip';
import type { Day } from '../core/journeyDays';
import { dayLabel } from '../core/tripTime';
import { useTimeline } from '../services/longTrip';
import { canMakeFilm } from '../services/tripFilm';
import { TripStory } from '../services/tripStories';
import { useTripDays, useWay } from '../services/trips';
import { useApp } from '../state/store';
import { EmptyState } from './EmptyState';
import { DayFeature } from './JourneyDays';
import { NotReady } from './NotReady';
import { MediaThumb } from './TripClip';
import { TripWayMap } from './TripWayMap';
import { Sheet } from './PinButton';
import { BigRow, Button, T } from './ui';
import { deviceLocale, fmtKm } from '../theme';

const NONE: TripPlan['days'] = [], ON_TIME: ReadonlySet<string> = new Set();
/** Watch it all play out: the replay of what was recorded, the photos, and the days one after another, each lit up where they went. Until there is something, the plan. */
export function TripWatchTab({ id, story, plan, width }: { id: string; story: TripStory; plan: TripPlan | null; width: number }) {
  const recording = useApp((s) => !!s.recording), line = useTimeline(story), tl = line.is, days = plan?.days ?? NONE, legs = useMemo(() => legsOf(days), [days]), w = width - 40;
  const can = !!tl && (tl.items.length > 0 || tl.stops.length > 0), way = useWay(id, legs), media = [...story.stops.flatMap((s) => s.media), ...story.loose].slice(0, 3), size = Math.floor((w - 20) / 3), been = useTripDays(story), dates = been.map((d) => d.date), [open, setOpen] = useState<{ date: string; day: Day } | null>(null);
  if (line.failed) return <NotReady again={line.again} />;
  if (!tl) return null;
  if (!can) return (
    <View style={{ gap: 14 }}>
      {legs.length ? <View pointerEvents="none" style={{ borderRadius: 18, overflow: 'hidden' }}><TripWayMap days={days} legs={legs} way={way} width={w} height={Math.round(w * 0.9)} quiet /></View> : <EmptyState page="trip" figure="vehicle" />}
      {legs.length ? <T center style={{ fontSize: 17, lineHeight: 24 }}>The plan. It lights up once you’re going.</T> : null}
    </View>
  );
  return (
    <View style={{ gap: 14 }}>
      <Button title="Play this trip" icon="play" kind="cta" size="xl" disabled={recording} onPress={() => router.push({ pathname: '/trip/play', params: { id } })} />
      {canMakeFilm() ? <Button title="Save as a video" icon="film-outline" kind="secondary" disabled={recording} onPress={() => router.push({ pathname: '/trip/film', params: { id } })} /> : null}
      {recording ? <T center>You can play it once this trip is finished.</T> : null}
      {media.length ? <View style={{ flexDirection: 'row', gap: 10 }}>{media.map((m) => <MediaThumb key={m.id} media={m} size={size} />)}</View> : null}
      {been.map(({ date, day }) => { const n = dayNo(story.board, dates, date); return <DayFeature key={date} day={day} width={w} late={ON_TIME} name={n ? `Day ${n}` : dayLabel(date, deviceLocale())} onOpen={(d) => {
        const at = samePhoneDay(date, d.items.map((j) => j.started_at));
        if (d.items.length < 2) router.push(`/journey/${d.items[0].id}`); else if (SHOW.today && at != null) router.push({ pathname: '/life', params: { period: 'day', at: String(at) } }); else setOpen({ date, day: d });
      }} />; })}
      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open ? dayLabel(open.date, deviceLocale()) : ''}>
        <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}>
          {open?.day.items.map((j) => <BigRow key={j.id} icon={j.activity === 'walk' ? 'walk-outline' : 'car-outline'} title={j.title ?? (j.activity === 'walk' ? 'Walk' : 'Drive')} sub={j.distance_m ? fmtKm(j.distance_m) : undefined} onPress={() => { setOpen(null); router.push(`/journey/${j.id}`); }} />)}
        </ScrollView>
      </Sheet>
    </View>
  );
}
