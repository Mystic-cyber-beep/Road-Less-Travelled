import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { EmptyCard } from '../../components/EmptyCard';
import { Sheet } from '../../components/PinButton';
import { ZonePick } from '../../components/TripForms';
import { MediaThumb } from '../../components/TripClip';
import { TRAVEL_COLOR } from '../../components/TripMap';
import { Button, Chip, Row, Section, Stat, T } from '../../components/ui';
import { MODE_INFO, Media, StoryLeg, TRAVEL_LABEL, Travel, buildTimeline, howWords, inOrder, suggestStop, totals, travelOf } from '../../core/tripStory';
import { clockAt, dayAt, dayLabel } from '../../core/tripTime';
import { mediaNoun, mediaWords } from '../../core/tripVideo';
import { Candidate, TripStop, addJourneys, deleteTrip, journeysToOffer, movePhoto, pickPhotos, removePhoto, saveStop, setTrip, useStory } from '../../services/tripStories';
import { canMakeFilm } from '../../services/tripFilm';
import { canPlayVideos } from '../../services/videoPlayer';
import { toast, useApp } from '../../state/store';
import { deviceLocale, fmtDate, fmtDuration, fmtKm, radius, useTheme } from '../../theme';

const legWhen = (l: StoryLeg) => (l.missing ? 'This journey was deleted from Journeys, so it can’t be played' : [l.status === 'planned' ? 'Planned' : '', l.start == null ? '' : `${clockAt(l.start, l.startTz)}${l.end != null ? ` to ${clockAt(l.end, l.endTz)}` : ''}`, l.meters ? fmtKm(l.meters) : '', ...(l.parts ?? []).map((p) => `${howWords(p.mode, p.role).toLowerCase()} from ${clockAt(p.start, l.startTz)} to ${clockAt(p.end, l.startTz)}`), l.source === 'manual' ? 'entered by hand' : l.source === 'restored' ? 'from a backup' : ''].filter(Boolean).join(' · '));

/** One trip: play it, see what is in it, and put it right. */
export default function Trip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { story, ready } = useStory(id);
  const t = useTheme(), nav = useNavigation(), recording = useApp((s) => !!s.recording);
  const [offer, setOffer] = useState<Candidate[] | null>(null), [picked, setPicked] = useState<string[]>([]), [placing, setPlacing] = useState<string | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { nav.setOptions({ title: story?.board.name ?? 'Trip' }); }, [nav, story?.board.name]);
  const tl = useMemo(() => (story ? buildTimeline(story.legs, story.stops) : null), [story]);
  const sum = useMemo(() => (story ? totals(story.legs) : null), [story]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!story || !tl || !sum) return <View style={{ flex: 1, backgroundColor: t.bg, padding: 16 }}><EmptyCard icon="airplane-outline" title="This trip is no longer here" text="It may have been deleted on this phone. Your journeys are still in Journeys." /></View>;
  const { demo, board, info } = story;
  const rows = inOrder([...story.legs.map((l) => ({ ord: l.ord, start: l.start, l, s: null as TripStop | null })), ...story.stops.filter((s) => !s.hidden).map((s) => ({ ord: s.ord, start: s.start, l: null as StoryLeg | null, s }))]);
  const canPlay = tl.items.length > 0 || tl.stops.length > 0;
  let day = '';
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 56 }}>
      {demo ? <View style={{ backgroundColor: t.cardAlt, borderRadius: radius.md, padding: 12 }}><T style={{ fontWeight: '800' }}>Made up for testing</T><T variant="small" color={t.text}>Nobody took this trip. The lines, times and stops are invented; the pictures are credited ones already in the app.</T></View> : null}
      <Button title="Play this trip" icon="play" kind="cta" size="xl" disabled={!canPlay || recording} onPress={() => router.push({ pathname: '/trip/play', params: { id } })} />
      {canMakeFilm() && canPlay ? <Button title="Save as a video" icon="film-outline" kind="secondary" disabled={recording} onPress={() => router.push({ pathname: '/trip/film', params: { id } })} /> : null}
      {recording ? <T variant="small" center>You can play it once the journey being recorded is finished.</T> : !canPlay ? <T variant="small" center>Add a journey you recorded, or a flight you’ve taken, to play it.</T> : null}

      <Row style={{ flexWrap: 'wrap', alignItems: 'stretch' }} gap={10}>
        {(['driving', 'passenger', 'walking', 'cycling', 'flying'] as Travel[]).filter((k) => sum.meters[k] || sum.ms[k]).map((k) => (
          <Stat key={k} value={k === 'flying' ? fmtDuration(sum.ms[k]) : fmtKm(sum.meters[k])} label={`${TRAVEL_LABEL[k]}${k !== 'flying' && sum.ms[k] ? ` · ${fmtDuration(sum.ms[k])}` : k === 'flying' ? ' · times you entered' : ''}`} color={TRAVEL_COLOR[k]} />
        ))}
      </Row>
      {sum.gapMs >= 60_000 ? <T variant="small">{`Nothing was recorded for ${fmtDuration(sum.gapMs)} along the way. Those parts stay blank.`}</T> : null}
      {tl.repeated.length ? <T variant="small">Two recordings cover the same time, so it is played and counted once.</T> : null}

      <Section title="What’s in it">
        {rows.length ? null : <EmptyCard icon="map-outline" title="Nothing here yet" text="Before you go, add the flights you’ve booked. Once you’re travelling, record as usual, then add those journeys here." />}
        <View style={{ gap: 8 }}>
          {rows.map(({ l, s, start }) => {
            const tz = l?.startTz ?? s!.tz, d = start == null ? day : dayAt(start, tz), head = d !== day;
            day = d;
            const k = l ? travelOf(l.mode, l.role) : null;
            return (
              <View key={(l ?? s)!.id} style={{ gap: 8 }}>
                {head ? <T variant="displaySm" style={{ marginTop: 6 }}>{dayLabel(d, deviceLocale())}</T> : null}
                <Pressable disabled={demo} accessibilityRole="button" accessibilityLabel={l ? `${l.title || MODE_INFO[l.mode].label}, ${MODE_INFO[l.mode].label}, ${TRAVEL_LABEL[k!]}, ${legWhen(l)}` : `Stop: ${s!.name ?? 'A stop'}, ${mediaWords(s!.media) || 'no photos'}`} onPress={() => (s ? router.push({ pathname: '/trip/stop', params: { trip: id, stop: s.id } }) : router.push({ pathname: '/trip/leg', params: { trip: id, leg: l!.id } }))}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, padding: 12, borderRadius: radius.md, backgroundColor: s ? t.cardAlt : t.card, borderWidth: 1, borderColor: t.border, borderStyle: l?.status === 'planned' ? 'dashed' : 'solid', opacity: pressed ? 0.85 : 1 })}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: k ? TRAVEL_COLOR[k] : t.primary }}><Ionicons name={(l ? MODE_INFO[l.mode].icon : 'location') as any} size={20} color={k ? '#fff' : t.primaryText} /></View>
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '800' }}>{l ? l.title || MODE_INFO[l.mode].label : s!.name ?? 'A stop'}</T>
                    <T variant="small">{l ? `${MODE_INFO[l.mode].label} · ${legWhen(l)}` : [s!.start != null ? clockAt(s!.start, tz) : '', s!.start != null && s!.end != null ? fmtDuration(s!.end - s!.start) : '', mediaWords(s!.media) || 'no photos'].filter(Boolean).join(' · ')}</T>
                  </View>
                  {s?.media[0]?.uri && !s.media[0].missing ? <MediaThumb media={s.media[0]} size={52} /> : null}
                  {demo ? null : <Ionicons name="chevron-forward" size={18} color={t.muted} />}
                </Pressable>
              </View>
            );
          })}
        </View>
      </Section>
      {demo ? null : (
        <>
          <Button title="Add journeys you recorded" icon="git-merge-outline" kind="secondary" onPress={async () => { setPicked([]); setOffer(await journeysToOffer(id)); }} />
          <Button title="Add a flight, bus or other leg" icon="airplane-outline" kind="secondary" onPress={() => router.push({ pathname: '/trip/leg', params: { trip: id } })} />
          <Button title="Add a stop that was missed" icon="location-outline" kind="secondary" onPress={() => router.push({ pathname: '/trip/stop', params: { trip: id } })} />
          <Button title={busy ? 'Adding…' : canPlayVideos() ? 'Add photos or videos' : 'Add photos'} icon="images-outline" kind="secondary" loading={busy} disabled={recording} onPress={async () => { setBusy(true); try { await pickPhotos(id, null, info.tz); } finally { setBusy(false); } }} />

          {story.loose.length ? (
            <Section title={story.loose.some((p) => p.kind === 'video') ? 'Photos and videos to place' : 'Photos to place'}>
              <T variant="small">Tap one to choose its stop. Until then it isn’t in the story.</T>
              <Row style={{ flexWrap: 'wrap', marginTop: 8 }} gap={8}>
                {story.loose.map((p) => (
                  <Pressable key={p.id} onPress={() => setPlacing(p.id)} accessibilityRole="button" accessibilityLabel={`Choose a stop for this ${mediaNoun(p)}`}>
                    <MediaThumb media={p} size={88} />
                  </Pressable>
                ))}
              </Row>
            </Section>
          ) : null}

          <Section title="This trip">
            <View style={{ gap: 12 }}>
              <Row style={{ flexWrap: 'wrap' }} gap={8}>
                <T variant="small" style={{ flexBasis: '100%' }}>Find stops of at least</T>
                {([10, 20] as const).map((n) => <Chip key={n} label={`${n} minutes`} selected={info.stopMin === n} onPress={() => setTrip(id, { stopMin: n })} />)}
              </Row>
              <ZonePick tz={info.tz} onChange={(tz) => setTrip(id, { tz })} label="Show times in" />
              {!info.startedAt ? <Button title="We’re off: start the trip" icon="flag-outline" kind="secondary" size="sm" onPress={() => setTrip(id, { startedAt: Date.now(), finishedAt: null })} />
                : <><T variant="small">{`Started ${fmtDate(info.startedAt, true)}${info.finishedAt ? `, finished ${fmtDate(info.finishedAt, true)}` : ''}. This only decides which journeys are offered; it doesn’t record.`}</T>
                  {info.finishedAt ? null : <Button title="We’re home: finish the trip" icon="home-outline" kind="secondary" size="sm" onPress={() => setTrip(id, { finishedAt: Date.now() })} />}</>}
              <Button title="Places to go and days" icon="albums-outline" kind="secondary" size="sm" onPress={() => router.push(`/pins/${id}`)} />
              <T variant="small">Private to you, on this phone. “Export all my data” keeps this trip’s list, stops and flights, but not the photos and videos themselves: keep your originals.</T>
              <Button title="Remove this story" icon="trash-outline" kind="ghost" size="sm" onPress={() => Alert.alert(`Remove the story of “${board.name}”?`, 'Its stops, flights and its copies of photos and videos go. Your journeys, the originals in your photo library and the board all stay.', [
                { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: async () => { await deleteTrip(id); toast('Story removed. Your journeys are all still here.', 'checkmark-circle'); router.back(); } }])} />
            </View>
          </Section>
        </>
      )}

      <Sheet visible={!!offer} onClose={() => setOffer(null)} title="Which journeys belong to it?" subtitle="They stay in Journeys exactly as they are.">
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 16, gap: 8 }}>
          {offer?.length ? null : <T>{board.startsAt || info.startedAt ? 'No other journeys were recorded in this trip’s dates.' : 'There are no finished journeys to add yet.'}</T>}
          {offer?.map((j) => {
            const yes = picked.includes(j.id);
            return (
              <Pressable key={j.id} onPress={() => setPicked((x) => (yes ? x.filter((y) => y !== j.id) : [...x, j.id]))} accessibilityRole="checkbox" accessibilityState={{ checked: yes }} accessibilityLabel={`${j.title ?? (j.activity === 'walk' ? 'Walk' : 'Drive')}, ${fmtDate(j.started_at, true)}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, padding: 10, borderRadius: radius.md, borderWidth: 1.5, borderColor: yes ? t.primary : t.border, backgroundColor: t.card }}>
                <Ionicons name={yes ? 'checkbox' : 'square-outline'} size={26} color={yes ? t.primary : t.muted} />
                <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{j.title ?? (j.activity === 'walk' ? 'Walk' : 'Drive')}</T><T variant="small">{`${fmtDate(j.started_at, true)} · ${fmtKm(j.distance_m)}${j.purpose === 'work' ? ' · Work' : ''}`}</T></View>
              </Pressable>
            );
          })}
        </ScrollView>
        {offer?.length ? <Button title={picked.length ? `Add ${picked.length} ${picked.length === 1 ? 'journey' : 'journeys'}` : 'Choose some first'} disabled={!picked.length} style={{ marginHorizontal: 16 }} onPress={async () => { await addJourneys(id, picked); setOffer(null); }} /> : null}
      </Sheet>
      <PlaceIt boardId={id} tz={info.tz} photo={story.loose.find((p) => p.id === placing) ?? null} stops={story.stops.filter((s) => !s.hidden)} onClose={() => setPlacing(null)} />
    </ScrollView>
  );
}

/** Where does this photo or video go? Its own time only suggests; you choose. */
function PlaceIt({ boardId, tz, photo, stops, onClose }: { boardId: string; tz: string; photo: Media | null; stops: TripStop[]; onClose: () => void }) {
  const t = useTheme();
  const guess = photo ? suggestStop(photo.takenAt, stops) : null;
  const put = async (s: TripStop) => { await movePhoto(photo!.id, s.kept ? s.id : await saveStop(boardId, s, {})); onClose(); };
  const at = (ms: number, z: string) => `${dayLabel(dayAt(ms, z), deviceLocale())} ${clockAt(ms, z)}`;
  return (
    <Sheet visible={!!photo} onClose={onClose} title="Which stop is this from?" subtitle={photo ? (photo.takenAt != null ? `Taken ${at(photo.takenAt, tz)}, by the ${photo.kind === 'video' ? 'video' : 'picture'}’s own clock${photo.takenZoneAssumed ? ' (time zone assumed)' : ''}` : `Added ${fmtDate(photo.importedAt, true)}. The ${photo.kind === 'video' ? 'video' : 'picture'} doesn’t say when it was taken.`) : undefined}>
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 16, gap: 8 }}>
        {stops.length ? null : <T>There are no stops yet. Add one first, then come back.</T>}
        {(guess ? [guess, ...stops.filter((s) => s !== guess)] : stops).map((s) => (
          <Button key={s.id} kind={s === guess ? 'primary' : 'secondary'} title={`${s.name ?? 'A stop'}${s.start != null ? ` · ${at(s.start, s.tz)}` : ''}${s === guess ? ' (its time fits)' : ''}`} onPress={() => put(s)} />
        ))}
        <Button title={`Take this ${mediaNoun(photo ?? undefined)} out`} kind="ghost" icon="trash-outline" onPress={async () => { await removePhoto(photo!.id); onClose(); }} />
        <T variant="small" color={t.muted}>Your original stays in your photo library.</T>
      </ScrollView>
    </Sheet>
  );
}
