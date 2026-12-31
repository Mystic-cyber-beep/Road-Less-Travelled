import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { TripPlan, legsOf } from '../core/bigTrip';
import { useTimeline } from '../services/longTrip';
import { canMakeFilm } from '../services/tripFilm';
import { TripStory } from '../services/tripStories';
import { useWay } from '../services/trips';
import { useApp } from '../state/store';
import { useTheme } from '../theme';
import { EmptyState } from './EmptyState';
import { NotReady } from './NotReady';
import { MediaThumb } from './TripClip';
import { TripWayMap } from './TripWayMap';
import { Button, T } from './ui';

const NONE: TripPlan['days'] = [];
/** Watch it all play out: the replay of what was recorded, with the photos. Until there is something, the plan lights up instead. */
export function TripWatchTab({ id, story, plan, width }: { id: string; story: TripStory; plan: TripPlan | null; width: number }) {
  const t = useTheme(), recording = useApp((s) => !!s.recording), line = useTimeline(story), tl = line.is, days = plan?.days ?? NONE, legs = useMemo(() => legsOf(days), [days]), w = width - 40;
  const can = !!tl && (tl.items.length > 0 || tl.stops.length > 0), way = useWay(legs, true), media = [...story.stops.flatMap((s) => s.media), ...story.loose].slice(0, 3), size = Math.floor((w - 20) / 3);
  if (line.failed) return <NotReady again={line.again} />;
  if (!tl) return null;
  return (
    <View style={{ gap: 14 }}>
      {legs.length ? <View style={{ gap: 6 }}><View style={{ borderRadius: 18, overflow: 'hidden' }}><TripWayMap days={days} legs={legs} way={way} width={w} height={Math.round(w * 0.9)} /></View><T cap={1.5} color={t.muted} style={{ fontSize: 12, lineHeight: 16, textAlign: 'right' }}>Map © OpenStreetMap</T></View>
        : !can ? <EmptyState page="trip" figure="vehicle" /> : null}
      {can && media.length ? <View style={{ flexDirection: 'row', gap: 10 }}>{media.map((m) => <MediaThumb key={m.id} media={m} size={size} />)}</View> : null}
      {can ? <>
        <Button title="Play this trip" icon="play" kind="cta" size="xl" disabled={recording} onPress={() => router.push({ pathname: '/trip/play', params: { id } })} />
        {canMakeFilm() ? <Button title="Save as a video" icon="film-outline" kind="secondary" disabled={recording} onPress={() => router.push({ pathname: '/trip/film', params: { id } })} /> : null}
        {recording ? <T center>You can play it once this trip is finished.</T> : null}
      </> : <T center style={{ fontSize: 17, lineHeight: 24 }}>{legs.length ? 'This is the plan. Once you’re going, your trips and photos play here.' : 'Once you’re going, your trips and photos play here.'}</T>}
    </View>
  );
}
