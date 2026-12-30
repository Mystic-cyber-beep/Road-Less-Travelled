import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SHOW } from '../config/release';
import { walkedThrough } from '../core/chase';
import { StoryStop } from '../core/tripStory';
import { clockAt } from '../core/tripTime';
import { mediaWords } from '../core/tripVideo';
import { TripStop, TripStory, addToStop, isPhotosCard, storyFor, useStory } from '../services/tripStories';
import { canPlayVideos } from '../services/videoPlayer';
import { useApp } from '../state/store';
import { fmtDuration, radius, useTheme } from '../theme';
import { MediaThumb } from './TripClip';
import { Button, Row, T, holdsButtons, rowWords } from './ui';

/** "3 h 5 min here". Between two journeys that didn't meet, only what is known: how long until the next one. */
export const stopLasted = (s: StoryStop): string => { const ms = s.start != null && s.end != null ? s.end - s.start : 0; return ms < 60_000 ? '' : `${fmtDuration(ms)} ${s.parked === 'away' ? 'until the next journey' : 'here'}`; };
export const addWords = (more = false) => `Add ${more ? 'more' : canPlayVideos() ? 'photos or video' : 'photos'}`;

/** One stop: when, how long, its photos, and a place to put more. */
export function StopRow({ stop, board, demo, onOpen }: { stop: TripStop; board: string | null; demo?: boolean; onOpen: () => void }) {
  const t = useTheme(), recording = useApp((s) => !!s.recording), [busy, setBusy] = useState(false);
  const name = stop.name ?? 'A stop', pics = mediaWords(stop.media), label = `Stop: ${name}, ${pics || 'no photos'}`;
  const add = async () => { setBusy(true); try { await addToStop(board!, stop); } finally { setBusy(false); } };
  return (
    <Pressable disabled={demo || !board} onPress={onOpen} accessibilityRole="button" accessibilityLabel={label} {...holdsButtons}
      style={({ pressed }) => ({ gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.cardAlt, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.85 : 1 })}>
      <Row gap={12} style={{ minHeight: 38 }}>
        <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: t.primary }}><Ionicons name="location" size={20} color={t.primaryText} /></View>
        <View style={{ flex: 1 }} {...rowWords(label)}>
          <T style={{ fontWeight: '800' }}>{name}</T>
          <T variant="small">{[stop.start != null ? clockAt(stop.start, stop.tz) : '', stopLasted(stop)].filter(Boolean).join(' · ') || pics || 'no photos'}</T>
        </View>
        {demo ? null : <Ionicons name="chevron-forward" size={18} color={t.muted} />}
      </Row>
      {stop.media.length ? (
        <Row gap={6}>
          {stop.media.slice(0, 4).map((m) => <MediaThumb key={m.id} media={m} size={56} />)}
          {stop.media.length > 4 ? <T variant="small">{`+${stop.media.length - 4}`}</T> : null}
        </Row>
      ) : null}
      {demo || !board ? null : <Button title={busy ? 'Adding…' : addWords(stop.media.length > 0)} icon="images-outline" kind="secondary" size="sm" color={t.card} loading={busy} disabled={recording} onPress={add} style={{ alignSelf: 'flex-start', minHeight: 44 }} />}
    </Pressable>
  );
}

/** The stops of a story worth listing: not laps of a garden, not what was left out, not the card of photos nobody placed. */
export const stopsOf = (s: TripStory): TripStop[] => s.stops.filter((x) => !x.hidden && !isPhotosCard(x) && !walkedThrough(x, s.legs));

/** Stop by stop, on the page of one journey or of a day of them (also the time between two). Nothing where there were none. */
export function OutingStops({ id, before }: { id: string; before?: () => void }) {
  return SHOW.trips ? <Stops id={id} before={before} /> : null;
}
function Stops({ id, before }: { id: string; before?: () => void }) {
  const { story } = useStory(id), stops = story ? stopsOf(story) : [];
  if (!stops.length) return null;
  return (
    <View style={{ gap: 10 }}>
      <T variant="label">{stops.length === 1 ? 'Where you stopped' : 'Stops'}</T>
      {stops.map((s) => {
        const board = storyFor(id, story!.outing, s.journeyId);
        return <StopRow key={s.id} stop={s} board={board} onOpen={() => { before?.(); router.push({ pathname: '/trip/stop', params: { trip: board!, stop: s.id } }); }} />;
      })}
      <T variant="small">Only what you pick is used. It stays on this phone, with that stop.</T>
    </View>
  );
}
