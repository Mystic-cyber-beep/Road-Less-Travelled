import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { dayNo } from '../core/bigTrip';
import { PURPOSES } from '../core/purpose';
import { MODE_INFO, Media, StoryLeg, TRAVEL_LABEL, Travel, Totals, howWords, inOrder, suggestStop, totalsSteps, travelOf } from '../core/tripStory';
import { clockAt, dayAt, dayLabel } from '../core/tripTime';
import { mediaNoun } from '../core/tripVideo';
import { useSteps, useTimeline } from '../services/longTrip';
import { Candidate, TripStop, TripStory, addJourneys, deleteTrip, journeysToOffer, movePhoto, pickPhotos, removePhoto, saveStop, setTrip } from '../services/tripStories';
import { canPlayVideos } from '../services/videoPlayer';
import { toast, useApp } from '../state/store';
import { deviceLocale, fmtDate, fmtDuration, fmtKm, radius, useTheme } from '../theme';
import { useWords } from './CloseWithPage';
import { EmptyState } from './EmptyState';
import { NotReady } from './NotReady';
import { Sheet } from './PinButton';
import { MediaThumb } from './TripClip';
import { ZonePick } from './TripForms';
import { TRAVEL_COLOR } from './TripMap';
import { StopRow } from './TripStops';
import { BigRow, Button, Chip, Row, Section, Stat, T } from './ui';

const legWhen = (l: StoryLeg) => (l.missing ? 'This journey was deleted from Journeys, so it can’t be played' : [l.status === 'planned' ? 'Planned' : '', l.start == null ? '' : `${clockAt(l.start, l.startTz)}${l.end != null ? ` to ${clockAt(l.end, l.endTz)}` : ''}`, l.meters ? fmtKm(l.meters) : '', ...(l.parts ?? []).map((p) => `${howWords(p.mode, p.role).toLowerCase()} from ${clockAt(p.start, l.startTz)} to ${clockAt(p.end, l.startTz)}`), l.source === 'manual' ? 'entered by hand' : l.source === 'restored' ? 'from a backup' : ''].filter(Boolean).join(' · '));

/** The trip as it happens: what was recorded, the stops, and your photos. Journeys in its dates are offered here by themselves; one press puts them in. */
export function TripGoingTab({ id, story }: { id: string; story: TripStory }) {
  const t = useTheme(), recording = useApp((s) => !!s.recording);
  const [offer, setOffer] = useState<Candidate[] | null>(null), [picked, setPicked] = useState<string[]>([]), [placing, setPlacing] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Candidate[]>([]), [more, setMore] = useState(false), [about, setAbout] = useState(false), [adding, setAdding] = useState(false), putting = useRef(false);
  useWords(!!offer && picked.length > 0);
  const dated = !!(story.board.startsAt || story.info.startedAt);
  useEffect(() => { let on = true; if (!story.demo && dated) journeysToOffer(id).then((r) => { if (on) setFound(r); }, () => {}); return () => { on = false; }; }, [story]);
  const line = useTimeline(story), { is: tl } = line, added = useSteps<Totals>(() => totalsSteps(story.legs), [story]), { is: sum } = added;
  if (line.failed || added.failed) return <NotReady again={() => { if (line.failed) line.again(); if (added.failed) added.again(); }} />;
  if (!tl || !sum) return null;
  const { demo, board, info } = story, happened = (l: StoryLeg | null) => !l || l.source !== 'manual' || l.status !== 'planned';
  const rows = inOrder([...story.legs.map((l) => ({ ord: l.ord, start: l.start, l, s: null as TripStop | null })), ...story.stops.filter((s) => !s.hidden).map((s) => ({ ord: s.ord, start: s.start, l: null as StoryLeg | null, s }))]);
  const all = rows.flatMap(({ l, s, start }) => (start == null || !happened(l) ? [] : [dayAt(start, l?.startTz ?? s!.tz)]));
  const photos = async () => { setBusy(true); try { await pickPhotos(id, null, info.tz); } finally { setBusy(false); } };
  const away = (f: () => void) => { setMore(false); setTimeout(f, 350); };
  let day = '';
  return (
    <View style={{ gap: 14 }}>
      {found.length ? <Button title={`Put in ${found.length === 1 ? 'the trip you recorded' : `${found.length} trips you recorded`}`} icon="add-circle" kind="secondary" size="lg" onPress={() => { setPicked([]); setOffer(found); }} /> : null}
      <Row style={{ flexWrap: 'wrap', alignItems: 'stretch' }} gap={10}>
        {(['driving', 'passenger', 'walking', 'cycling', 'flying'] as Travel[]).filter((k) => sum.meters[k] || sum.ms[k]).map((k) => (
          <Stat key={k} value={k === 'flying' || !sum.meters[k] ? fmtDuration(sum.ms[k]) : fmtKm(sum.meters[k])} label={`${TRAVEL_LABEL[k]}${k !== 'flying' && sum.meters[k] && sum.ms[k] ? ` · ${fmtDuration(sum.ms[k])}` : k === 'flying' ? ' · times you entered' : ''}`} color={TRAVEL_COLOR[k]} />
        ))}
      </Row>
      {sum.gapMs >= 60_000 ? <T variant="small">{`Nothing was recorded for ${fmtDuration(sum.gapMs)} along the way. Those parts stay blank.`}</T> : null}
      {tl.repeated.length ? <T variant="small">Two recordings cover the same time, so it is played and counted once.</T> : null}

      <View>
        {rows.length ? null : <EmptyState page="trip" figure="vehicle"  />}
        <View style={{ gap: 8 }}>
          {rows.map(({ l, s, start }) => {
            const tz = l?.startTz ?? s!.tz, d = start == null ? day : dayAt(start, tz), head = d !== day;
            day = d;
            const k = l ? travelOf(l.mode, l.role) : null;
            return (
              <View key={(l ?? s)!.id} style={{ gap: 8 }}>
                {head && d ? <DayHead n={dayNo(board, all, d)} day={d} /> : null}
                {s ? <StopRow stop={s} board={id} demo={demo} onOpen={() => router.push({ pathname: '/trip/stop', params: { trip: id, stop: s.id } })} /> : l ? <Pressable disabled={demo} accessibilityRole="button" accessibilityLabel={`${l.title || MODE_INFO[l.mode].label}, ${MODE_INFO[l.mode].label}, ${TRAVEL_LABEL[k!]}, ${legWhen(l)}`} onPress={() => router.push({ pathname: '/trip/leg', params: { trip: id, leg: l.id } })}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border, borderStyle: l.status === 'planned' ? 'dashed' : 'solid', opacity: pressed ? 0.85 : 1 })}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: TRAVEL_COLOR[k!] }}><Ionicons name={MODE_INFO[l.mode].icon as any} size={20} color="#fff" /></View>
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '800' }}>{l.title || MODE_INFO[l.mode].label}</T>
                    <T variant="small">{`${MODE_INFO[l.mode].label} · ${legWhen(l)}`}</T>
                  </View>
                  {demo ? null : <Ionicons name="chevron-forward" size={18} color={t.muted} />}
                </Pressable> : null}
              </View>
            );
          })}
        </View>
      </View>
      {demo ? null : (
        <>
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

          <Row gap={10}>
            <Button title={busy ? 'Adding…' : canPlayVideos() ? 'Add photos or videos' : 'Add photos'} icon="images-outline" kind="cta" size="lg" style={{ flex: 1 }} loading={busy} disabled={recording} onPress={photos} />
          </Row>
          <Button title="More" icon="ellipsis-horizontal" kind="ghost" onPress={() => setMore(true)} />
        </>
      )}
      <Sheet visible={more} onClose={() => setMore(false)} title={board.name}>
        <View style={{ paddingHorizontal: 20 }}>
          <BigRow icon="git-merge-outline" title="Add trips you recorded" onPress={() => away(async () => { setPicked([]); try { setOffer(await journeysToOffer(id)); } catch { toast('They couldn’t be read. Try again.', 'alert-circle-outline'); } })} />
          <BigRow icon="airplane-outline" title="Add a flight, bus or other leg" onPress={() => away(() => router.push({ pathname: '/trip/leg', params: { trip: id } }))} />
          <BigRow icon="location-outline" title="Add a stop that was missed" onPress={() => away(() => router.push({ pathname: '/trip/stop', params: { trip: id } }))} />
          <BigRow icon="options-outline" title="About this trip" sub="Stops, times, and removing it" onPress={() => away(() => setAbout(true))} />
        </View>
      </Sheet>
      <Sheet visible={about} onClose={() => setAbout(false)} title="About this trip">
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 12 }}>
            <View style={{ gap: 12 }}>
              <Row style={{ flexWrap: 'wrap' }} gap={8}>
                <T variant="small" style={{ flexBasis: '100%' }}>Find stops of at least</T>
                {([10, 20] as const).map((n) => <Chip key={n} label={`${n} minutes`} selected={info.stopMin === n} onPress={() => setTrip(id, { stopMin: n })} />)}
              </Row>
              <ZonePick tz={info.tz} onChange={(tz) => setTrip(id, { tz })} label="Show times in" />
              {!info.startedAt ? <Button title="We’re off: start the trip" icon="flag-outline" kind="secondary" size="sm" onPress={() => setTrip(id, { startedAt: Date.now(), finishedAt: null })} />
                : <><T variant="small">{`Started ${fmtDate(info.startedAt, true)}${info.finishedAt ? `, finished ${fmtDate(info.finishedAt, true)}` : ''}. This only decides which journeys are offered; it doesn’t record.`}</T>
                  {info.finishedAt ? null : <Button title="We’re home: finish the trip" icon="home-outline" kind="secondary" size="sm" onPress={() => setTrip(id, { finishedAt: Date.now() })} />}</>}
              <T variant="small">Private to you, on this phone. “Export all my data” keeps this trip, with its photos and videos if you choose them.</T>
              <Button title="Remove this story" icon="trash-outline" kind="ghost" size="sm" onPress={() => Alert.alert(`Remove the story of “${board.name}”?`, 'Its stops, flights, places to stay, who is coming, and its copies of photos and videos go. Your journeys, the originals in your photo library and the board all stay.', [
                { text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: async () => { try { await deleteTrip(id); } catch { toast('It couldn’t be removed. Try again.', 'alert-circle-outline'); return; } toast('Story removed. Your journeys are all still here.', 'checkmark-circle'); router.dismissTo('/trip'); } }])} />
            </View>
        </ScrollView>
      </Sheet>
      <Sheet visible={!!offer} onClose={() => setOffer(null)} title="Which journeys belong to it?" subtitle="They stay in Journeys exactly as they are.">
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 16, gap: 8 }}>
          {offer?.length ? null : <T>{board.startsAt || info.startedAt ? 'No other journeys were recorded in this trip’s dates.' : 'There are no finished journeys to add yet.'}</T>}
          {offer?.map((j) => {
            const yes = picked.includes(j.id);
            return (
              <Pressable key={j.id} onPress={() => setPicked((x) => (yes ? x.filter((y) => y !== j.id) : [...x, j.id]))} accessibilityRole="checkbox" accessibilityState={{ checked: yes }} accessibilityLabel={`${j.title ?? (j.activity === 'walk' ? 'Walk' : 'Drive')}, ${fmtDate(j.started_at, true)}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, padding: 10, borderRadius: radius.md, borderWidth: 1.5, borderColor: yes ? t.primary : t.border, backgroundColor: t.card }}>
                <Ionicons name={yes ? 'checkbox' : 'square-outline'} size={26} color={yes ? t.primary : t.muted} />
                <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{j.title ?? (j.activity === 'walk' ? 'Walk' : 'Drive')}</T><T variant="small">{`${fmtDate(j.started_at, true)}${j.distance_m ? ` · ${fmtKm(j.distance_m)}` : ''}${j.purpose === 'work' ? ` · ${PURPOSES.work.label}` : ''}`}</T></View>
              </Pressable>
            );
          })}
        </ScrollView>
        {offer?.length ? <Button title={picked.length ? `Add ${picked.length} ${picked.length === 1 ? 'journey' : 'journeys'}` : 'Choose some first'} disabled={!picked.length} style={{ marginHorizontal: 16 }} loading={adding} onPress={async () => { if (putting.current) return; putting.current = true; setAdding(true); try { await addJourneys(id, picked); setOffer(null); } catch { toast('They couldn’t be added. Try again.', 'alert-circle-outline'); } putting.current = false; setAdding(false); }} /> : null}
      </Sheet>
      <PlaceIt boardId={id} tz={info.tz} photo={story.loose.find((p) => p.id === placing) ?? null} stops={story.stops.filter((s) => !s.hidden)} onClose={() => setPlacing(null)} />
    </View>
  );
}

/** "Day 3", and its date. */
function DayHead({ n, day }: { n: number | null; day: string }) {
  const t = useTheme(), date = dayLabel(day, deviceLocale());
  return <View accessible accessibilityRole="header" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10, marginTop: 6 }}><T variant="display">{n ? `Day ${n}` : date}</T>{n ? <T color={t.muted} style={{ fontWeight: '700' }}>{date}</T> : null}</View>;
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
