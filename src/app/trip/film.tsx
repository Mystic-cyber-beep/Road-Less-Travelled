import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, TextInput, View, useWindowDimensions } from 'react-native';
import { KeyboardScroll } from '../../components/KeyboardScroll';
import { NotReady } from '../../components/NotReady';
import { Clip, newClips } from '../../components/TripClip';
import { Button, Chip, Row, T, ToggleRow } from '../../components/ui';
import { FILM, Film, FILM_TITLE, HIDE_CHOICES, Hide, filmSteps, hasOwnWords } from '../../core/tripFilm';
import { LOOKS, LookId } from '../../core/posterMap';
import { holdAwake } from '../../services/keepAwake';
import { myPrivateSpots } from '../../services/gems';
import { useSteps, useTimeline } from '../../services/longTrip';
import { usePoster } from '../../services/posterMap';
import { canMakeFilm, dropFilms, keepFilm, makeFilm, sendFilm, stopFilm } from '../../services/tripFilm';
import { storyPauses } from '../../services/tripEnds';
import { TripStory, useStory } from '../../services/tripStories';
import { hideSecret } from '../../services/hideSecret';
import { canPlayVideos } from '../../services/videoPlayer';
import { toast, useApp } from '../../state/store';
import { deviceLocale, fmtDuration, fmtKm, useTheme } from '../../theme';

/** A story as a video file, made on this phone. The person sees what will be left out before, and the video itself after, and only then decides where it goes. */
export default function FilmScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { story, ready, failed, again } = useStory(id), t = useTheme(), recording = useApp((s) => !!s.recording);
  const [secret, setSecret] = useState<string | null | undefined>();
  useEffect(() => { let on = true; hideSecret().then((x) => { if (on) setSecret(x); }, () => { if (on) setSecret(null); }); return () => { on = false; }; }, []);
  const [spots, setSpots] = useState<[number, number][] | null | 'unknown'>(null);
  useEffect(() => { let on = true; myPrivateSpots().then((x) => { if (on) setSpots(x); }, () => { if (on) setSpots('unknown'); }); return () => { on = false; }; }, []);
  // where its trips stood for long: without an answer there is no video with its ends hidden
  const [pauses, setPauses] = useState<Pauses | null>(null);
  useEffect(() => { let on = true; if (story) { setPauses(null); storyPauses([...new Set(story.legs.flatMap((l) => (l.journeyId ? [l.journeyId] : [])))]).then((x) => { if (on) setPauses(x); }, () => { if (on) setPauses({ stood: [], unsure: true }); }); } return () => { on = false; }; }, [story]);
  const say = (x: string) => <View style={{ flex: 1, backgroundColor: t.bg, padding: 16 }}><T>{x}</T></View>;
  if (!canMakeFilm()) return say('Saving a video isn’t ready on this phone yet. You can still play the story here.');
  if (failed) return <NotReady again={again} />;
  if (!ready || spots === null || secret === undefined) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!story) return say('This story is no longer here.');
  if (!pauses) return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  if (!secret) return say('Home couldn’t be hidden just now, so no video can be made. Please close the app, open it and try again.');
  if (recording) return say('You can make a video once the journey being recorded is finished.');
  return <Maker story={story} pauses={pauses} secret={secret} spots={spots === 'unknown' ? [] : spots} unsure={spots === 'unknown'} />;
}

type Pauses = Awaited<ReturnType<typeof storyPauses>>;
const HIDE_WORDS: Record<Hide, string> = { 500: '500 m', 1000: '1 km', 2000: '2 km', 0: 'Hide nothing' };

function Maker({ pauses, story, spots, unsure, secret }: { pauses: Pauses; secret: string; story: TripStory; spots: [number, number][]; unsure: boolean }) {
  const t = useTheme(), clips = useRef(newClips()), w = Math.min(300, useWindowDimensions().width - 32), tall = Math.round((w * FILM.h) / FILM.w);
  const [title, setTitle] = useState(FILM_TITLE), [ownWords, setOwnWords] = useState(false), wrote = !story.demo && hasOwnWords(story.legs, story.stops), [hide, setHide] = useState<Hide>(500), [part, setPart] = useState<number | null>(null), [file, setFile] = useState<string | null>(null), [kept, setKept] = useState(false);
  // the look of the map they are using; Gulf, or After dark at night, when that is the everyday one
  const poster = usePoster(), [picked, setLook] = useState<LookId | null>(null), look = picked ?? poster?.look.id ?? (t.dark ? 'dark' : 'gulf');
  const line = useTimeline(story, () => ({ legs: !!story.outing })), { is: tl, now: told } = line;
  const cut = useSteps<Film | null>(() => tl && filmSteps(tl, { title, ownWords: ownWords || story.demo, hide, spots, ...pauses, secret, tz: story.info.tz, locale: deviceLocale(), look, distance: (m) => fmtKm(m), minutes: fmtDuration, demo: story.demo }), [story, tl, title, ownWords, hide, pauses, spots, look]);
  const { is: film, now } = cut, wrong = line.failed || cut.failed;
  const planned = told && now; // what they have just changed is in it
  const alive = useRef(true), making = part != null;
  useEffect(() => () => { alive.current = false; stopFilm(); dropFilms(); }, []);
  useEffect(() => (making ? holdAwake() : undefined), [making]);
  // Android may pause the work in the background: said plainly instead of leaving a broken file
  useEffect(() => { if (!making) return; const s = AppState.addEventListener('change', (x) => { if (x === 'background') { stopFilm(); toast('The video stopped because the app was left. Nothing was saved.', 'information-circle'); } }); return () => s.remove(); }, [making]);
  const change = (f: () => void) => { f(); setFile(null); setKept(false); };
  const make = async () => {
    if (!film || !planned) return;
    setPart(0); setFile(null); setKept(false);
    const r = await makeFilm(film, (k) => { if (alive.current) setPart(k); });
    if (!alive.current) return;
    setPart(null);
    if (r.ok) setFile(r.uri);
    else if (r.why === 'map') toast('The map couldn’t be drawn. Try again with better reception.', 'cloud-offline');
    else if (r.why === 'failed') toast('This phone couldn’t make the video. Your story is unchanged.', 'alert-circle');
  };
  const left = film ? [
    film.hidden.stops ? `${film.hidden.stops} ${film.hidden.stops === 1 ? 'stop' : 'stops'}` : '', film.hidden.photos ? `${film.hidden.photos} ${film.hidden.photos === 1 ? 'photo or video' : 'photos and videos'}` : '',
  ].filter(Boolean).join(' and ') : '';
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 18, paddingBottom: 56 }} keyboardShouldPersistTaps="handled">
      <T variant="small" color={t.text}>Your phone makes the video. It is free, nothing is uploaded, and nobody sees it unless you share it.</T>
      <View style={{ gap: 8 }}>
        <T variant="label">Title on the video</T>
        <TextInput accessibilityLabel="Title on the video" value={title} maxLength={60} editable={!making} onChangeText={(x) => change(() => setTitle(x))} style={{ minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, color: t.text, paddingHorizontal: 14, fontSize: 17 }} />
        {story.board.name && title !== story.board.name ? <Row style={{ flexWrap: 'wrap' }}><Chip label={`Call it “${story.board.name}”`} onPress={() => { if (!making) change(() => setTitle(story.board.name.slice(0, 60))); }} /></Row> : null}
        {wrote ? <ToggleRow title="Show what I wrote" subtitle="What you called the places, and your words on photos. Left out unless you turn this on." value={ownWords} onChange={(x) => { if (!making) change(() => setOwnWords(x)); }} /> : null}
      </View>
      <View style={{ gap: 8 }}>
        <T variant="label">Look</T>
        <Row style={{ flexWrap: 'wrap' }} gap={8}>{LOOKS.map((l) => <Chip key={l.id} label={l.name} selected={look === l.id} onPress={() => { if (!making) change(() => setLook(l.id)); }} />)}</Row>
      </View>
      <View style={{ gap: 8 }}>
        <T variant="label">Hide near the start, the end and home</T>
        <Row style={{ flexWrap: 'wrap' }} gap={8}>{HIDE_CHOICES.map((h) => <Chip key={h} label={HIDE_WORDS[h]} selected={hide === h} onPress={() => { if (!making) change(() => setHide(h)); }} />)}</Row>
        <T variant="small" color={hide ? t.text : t.danger}>{hide
          ? `Left out: the route, stops and photos at least ${HIDE_WORDS[hide]} around where this starts and ends, and around places you often start or finish.${left ? ` Here that hides ${left}.` : ''}`
          : 'The video will show exactly where this starts and ends. If that is your home, anyone you send it to will know where you live.'}</T>
        {unsure && hide ? <T variant="small" color={t.danger}>The places you often start or finish couldn’t be checked, so only this story’s own start and end are hidden.</T> : null}
      </View>
      {wrong ? (
        <View style={{ backgroundColor: t.cardAlt, borderRadius: 14, padding: 14, gap: 10 }}>
          <T style={{ fontWeight: '800' }}>The video isn’t ready to make</T>
          <T variant="small" color={t.text}>Something went wrong while planning it. Your trip is still safe on this phone.</T>
          <Button title="Try again" icon="refresh" kind="secondary" onPress={() => { if (line.failed) line.again(); if (cut.failed) cut.again(); }} />
        </View>
      ) : !film && !(tl && planned) ? null : !film ? (
        <View style={{ backgroundColor: t.cardAlt, borderRadius: 14, padding: 14, gap: 4 }}>
          <T style={{ fontWeight: '800' }}>Nothing left to show</T>
          <T variant="small" color={t.text}>{hide && pauses.unsure ? 'One of these trips stopped somewhere for a while, and where isn’t on this phone any more, so none of it is shown. You can still play it here, or choose to hide nothing.' : hide ? 'All of this is close to where it starts or ends, so it is all hidden. You can still play it here, or choose to hide less.' : 'The phone recorded too few places to draw.'}</T>
        </View>
      ) : (
        <View style={{ backgroundColor: t.cardAlt, borderRadius: 14, padding: 14, gap: 4 }}>
          <T style={{ fontWeight: '800' }}>{`About ${Math.round(film.ms / 1000)} seconds, upright, without sound`}</T>
          <T variant="small" color={t.text}>{`It shows the map, your route, ${ownWords || story.demo ? 'the names of stops, ' : ''}the days and ${film.scenes.some((x) => x.kind === 'photo') ? 'a few of your photos, cropped to fill the screen, with their credits' : 'how far you went'}. It ends with a postcard.${film.leftOut.videos ? ' Your videos appear as a still picture.' : ''}${film.leftOut.photos ? ` ${film.leftOut.photos} more ${film.leftOut.photos === 1 ? 'photo isn’t' : 'photos aren’t'} included.` : ''}${film.leftOut.parts ? ` ${film.leftOut.parts} shorter ${film.leftOut.parts === 1 ? 'part is' : 'parts are'} only on the opening map.` : ''} It doesn’t show clock times. Check the photos yourself: they may show a house, a number plate or other people.`}</T>
        </View>
      )}
      {making ? (
        <View style={{ gap: 10 }}>
          <View accessibilityRole="progressbar" accessibilityLabel="Making the video" accessibilityValue={{ min: 0, max: 100, now: Math.round(part! * 100) }} style={{ height: 12, borderRadius: 6, backgroundColor: t.cardAlt, overflow: 'hidden' }}><View style={{ height: 12, width: `${Math.round(part! * 100)}%`, backgroundColor: t.cta }} /></View>
          <T variant="small" center>{`${part! < 0.35 ? 'Drawing the map' : 'Making the video'}, ${Math.round(part! * 100)}%. Keep the app open.`}</T>
          <Button title="Stop" kind="secondary" onPress={stopFilm} />
        </View>
      ) : file ? (
        <View style={{ gap: 12 }}>
          <T variant="label">Watch it before you share it</T>
          {canPlayVideos() ? <View style={{ alignSelf: 'center', width: w, height: tall, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000' }}><Clip key={file} media={{ id: file, kind: 'video', uri: file, importedAt: 0, takenAt: null }} n="1 of 1" width={w} height={tall} black active clips={clips.current} edge={{ top: 10, left: 10 }} /></View> : <T variant="small" color={t.text}>This version of the app can’t play it here. Save it, then watch it in your gallery.</T>}
          <Button title={kept ? 'Saved in your gallery' : 'Save to my gallery'} icon={kept ? 'checkmark-circle' : 'download-outline'} kind="cta" size="lg" disabled={kept} onPress={async () => { if (await keepFilm(file, title)) { setKept(true); toast('Saved in your gallery, under Road Less Travelled.', 'checkmark-circle'); } else await sendFilm(file).catch(() => toast('It couldn’t be saved. Try Share instead.', 'alert-circle')); }} />
          <Button title="Share" icon="share-outline" kind="secondary" onPress={() => { sendFilm(file).catch(() => toast('Sharing didn’t open. Try again.', 'alert-circle')); }} />
          <T variant="small" center>A copy you save or share is yours to delete: the app can’t take it back.</T>
        </View>
      ) : <Button title="Make the video" icon="film-outline" kind="cta" size="lg" disabled={!film || !planned} onPress={make} />}
    </KeyboardScroll>
  );
}
