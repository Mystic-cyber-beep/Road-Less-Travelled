import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Media, StoryStop } from '../core/tripStory';
import { clockAt, dayAt, dayLabel, zoneLabel } from '../core/tripTime';
import { mediaNoun, startsItself } from '../core/tripVideo';
import { isPhotosCard } from '../services/tripStories';
import { cardShadow, deviceLocale, radius, useTheme } from '../theme';
import { Clip, ClipSession } from './TripClip';
import { addWords, stopLasted } from './TripStops';
import { TV_EDGE } from './TripTv';
import { Button, IconButton, Row, T } from './ui';

/** "Fri 5 Jun, 07:31 to 07:43 · Makassar time (UTC+8)" in the time of the place. */
export function stopWhen(s: StoryStop): string {
  if (isPhotosCard(s)) return 'Added to this journey. Not placed at a stop.';
  if (s.start == null) return 'Time not recorded';
  const d = dayLabel(dayAt(s.start, s.tz), deviceLocale()), end = s.end != null && s.end > s.start ? ` to ${clockAt(s.end, s.tz)}` : '';
  return `${d}, ${clockAt(s.start, s.tz)}${end} · ${zoneLabel(s.tz, s.start)}`;
}

/** A place arriving: its picture grows into view, a breath too large, and settles. Slow and even, like the camera; nothing at all with reduced motion. */
function useArrive(id: string, still: boolean) {
  const [k] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    if (still) { k.setValue(1); return; }
    k.setValue(0);
    const a = Animated.timing(k, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [id]);
  return {
    card: { opacity: k.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }), transform: [{ translateY: k.interpolate({ inputRange: [0, 0.6, 1], outputRange: [36, 0, 0] }) }] },
    picture: { transform: [{ scale: k.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.7, 1.035, 1] }) }] },
  };
}

/** How long a stop is shown before the replay goes on by itself: enough to read it and press the button, and each photo in turn. */
const WAIT = { empty: 6_000, photo: 4_000, after: 1_500 };

/**
 * Playing halts here. Photos and videos to swipe (or step with the big arrows), then on from exactly the same spot: by itself after
 * a moment when `auto` (watching the whole thing through), unless the card is touched.
 * `quiet`: reduced motion or a screen reader, so no video starts by itself. `tv`: big, for across a room.
 */
export function TripStopCard({ stop, n, of, wide, width, height, onCarryOn, onEdit, last, clips, quiet, tv, onLeaveTv, auto, onAdd, adding }: { auto?: boolean; /** straight to the phone's chooser */ onAdd?: () => void; adding?: boolean; stop: StoryStop; n: number; of: number; wide: boolean; width: number; height: number; onCarryOn: () => void; onEdit?: () => void; last: boolean; clips: ClipSession; quiet: boolean; tv?: boolean; onLeaveTv?: () => void }) {
  const t = useTheme();
  const [full, setFull] = useState<number | null>(null);
  const [i, setI] = useState(0);
  const insets = useSafeAreaInsets(), open = full != null;
  // the phone's own Back closes the photo first, not the whole player
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setFull(null); return true; });
    return () => sub.remove();
  }, [open]);
  // decided once, as the stop opens: a video that comes first may start by itself, silently
  const opened = useRef<string | null>(null);
  if (opened.current !== stop.id) { opened.current = stop.id; clips.going = stop.media[0] && startsItself({ ...stop.media[0], index: 0, still: quiet, reader: false }) ? stop.media[0].id : null; }
  useEffect(() => { setI(0); setFull(null); }, [stop.id]);
  const turn = (k: number) => { if (k !== i) clips.going = null; setI(k); if (full != null) setFull(k); }; // a video left behind doesn't start again by itself
  const come = useArrive(stop.id, quiet);
  const m = stop.media, lasted = stopLasted(stop);
  const [held, setHeld] = useState<string | null>(null), hold = () => setHeld(stop.id), going = !!auto && !quiet && !adding && !open && held !== stop.id;
  const step = !m.length ? WAIT.empty : m[i]?.kind === 'video' && i === 0 && !m[i].missing ? (m[i].durationMs ?? 10_000) + WAIT.after : WAIT.photo;
  const next = useRef(() => {}); next.current = () => (i < m.length - 1 ? turn(i + 1) : onCarryOn());
  useEffect(() => { if (!going) return; const id = setTimeout(() => next.current(), step); return () => clearTimeout(id); }, [going, stop.id, i, step]);
  const { fontScale } = useWindowDimensions(), said = m.some((x) => x.caption || x.credit);
  const cardW = wide ? Math.min(width - 48, 980) : width - 24, picW = wide ? Math.round(cardW * 0.6) : cardW - 24, picH = wide ? height - 52 - (m.length > 1 ? STEPS : 0) - (said ? 66 * Math.min(fontScale, 1.5) : 0) : Math.min(picW * 0.75, height * 0.42);
  // upright, the way on stays in reach however long the words are
  const buttons = (
    <View style={{ gap: 8, marginTop: 6 }}>
      {onAdd ? <Button title={adding ? 'Adding…' : addWords(m.length > 0)} icon="images-outline" kind="secondary" size={m.length ? 'md' : 'lg'} loading={adding} onPress={onAdd} /> : null}
      <Button title={last ? 'Finish' : 'Carry on'} icon={last ? 'checkmark' : 'play'} kind="cta" size="lg" onPress={onCarryOn} />
      {going ? <Going key={`${stop.id}${i}`} ms={step} last={last} more={i < m.length - 1} /> : null}
      {onEdit ? <Button title={stop.name ? 'Change this stop' : 'Name this stop'} kind="ghost" size="sm" onPress={onEdit} style={{ minHeight: 44 }} /> : null}
    </View>
  );
  const words = (
    <View style={{ flex: wide ? 1 : undefined, gap: 6, justifyContent: 'center' }}>
      {isPhotosCard(stop) ? null : <T variant="eyebrow" color={t.accentText}>{`Stop ${n} of ${of}`}</T>}
      <T variant="display">{stop.name ?? 'A stop'}</T>
      {lasted ? <T style={{ fontWeight: '800', fontSize: 18, lineHeight: 24 }}>{lasted}</T> : null}
      <T variant="small" color={t.text}>{stopWhen(stop)}</T>
      {stop.note ? <T>{stop.note}</T> : null}
      {wide ? buttons : null}
    </View>
  );
  if (tv) return <TvStop stop={stop} index={i} onIndex={turn} width={width} height={height} last={last} clips={clips} onCarryOn={onCarryOn} onLeave={onLeaveTv!} onTouch={hold} come={come} />;
  // with nothing to look at yet it is a small card, and the place itself stays in view
  return (
    <View onTouchStart={hold} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: m.length ? '#00000066' : '#0000001F', alignItems: 'center', justifyContent: wide ? 'center' : 'flex-end', padding: 12, paddingBottom: 12 + (wide ? 0 : insets.bottom) }} accessibilityViewIsModal>
      <Animated.View style={[{ width: cardW, maxHeight: height - 24, borderRadius: radius.lg, backgroundColor: t.card, overflow: 'hidden' }, come.card]}>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ padding: 12, gap: 14, flexDirection: wide ? 'row' : 'column' }}>
        {m.length ? <Animated.View style={come.picture}><Gallery media={m} width={picW} height={picH} index={i} onIndex={turn} onOpen={setFull} clips={clips} resting={open} /></Animated.View>
          : null}
        {words}
      </ScrollView>
      {wide ? null : <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>{buttons}</View>}
      </Animated.View>
      {full != null ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }}>
          <Gallery media={m} width={width} height={height} index={full} onIndex={turn} clips={clips} black edge={{ top: insets.top + 12, left: insets.left + 16 }} />
          <IconButton icon="close" label={`Close the ${mediaNoun(m[full])}`} size={56} onPress={() => setFull(null)} style={{ position: 'absolute', top: insets.top + 12, right: insets.right + 16 }} />
        </View>
      ) : null}
    </View>
  );
}

/** The stop from across the room: the photo or video fills the screen, with the place's name over it. With neither, the map stays and the name is on it. */
function TvStop({ stop, index, onIndex, width, height, last, clips, onCarryOn, onLeave, onTouch, come }: { come: ReturnType<typeof useArrive>; onTouch: () => void; stop: StoryStop; index: number; onIndex: (i: number) => void; width: number; height: number; last: boolean; clips: ClipSession; onCarryOn: () => void; onLeave: () => void }) {
  const t = useTheme(), insets = useSafeAreaInsets(), m = stop.media, now = m[index], pics = m.length > 0, wide = width > height;
  const when = isPhotosCard(stop) || stop.start == null ? '' : `${dayLabel(dayAt(stop.start, stop.tz), deviceLocale())} · ${clockAt(stop.start, stop.tz)}`, ink = pics ? '#fff' : t.text;
  const said = [now?.caption, now?.credit ? `${now.kind === 'video' ? 'Video' : 'Photo'}: ${now.credit}` : ''].filter(Boolean).join(' · ') || (pics ? '' : stop.note);
  const bar = (
    <View style={[{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'flex-end' : 'stretch', gap: 14, paddingHorizontal: Math.max(TV_EDGE, insets.left + 8), paddingBottom: Math.max(16, insets.bottom + 8), paddingTop: pics ? 40 : 16 },
      pics ? null : [{ margin: TV_EDGE, paddingHorizontal: 20, paddingBottom: 16, borderRadius: radius.lg, backgroundColor: t.card }, cardShadow(t)]]}>
      {pics ? <LinearGradient pointerEvents="none" colors={['#00000000', '#000000B3', '#000000E6']} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} /> : null}
      <View accessible style={{ flex: wide ? 1 : undefined }}>
        <T cap={1.15} color={ink} numberOfLines={2} style={{ fontFamily: 'Barlow_700Bold', fontSize: 36, lineHeight: 42 }}>{stop.name ?? 'A stop'}</T>
        {when ? <T cap={1.15} color={ink} style={{ fontSize: 22, lineHeight: 28, fontWeight: '700' }}>{when}</T> : null}
        {said ? <T cap={1.15} color={ink} numberOfLines={2} style={{ fontSize: 14, lineHeight: 18 }}>{said}</T> : null}
      </View>
      <Row gap={10} style={{ justifyContent: 'flex-end' }}>
        {m.length > 1 ? (
          <>
            <IconButton icon="chevron-back" label="The one before" size={56} onPress={() => onIndex(Math.max(0, index - 1))} style={index ? undefined : { opacity: 0.4 }} />
            <T cap={1.15} color={ink} style={{ fontSize: 18, fontWeight: '800' }}>{`${index + 1} of ${m.length}`}</T>
            <IconButton icon="chevron-forward" label="The next one" size={56} onPress={() => onIndex(Math.min(m.length - 1, index + 1))} style={index < m.length - 1 ? undefined : { opacity: 0.4 }} />
          </>
        ) : null}
        <Button title={last ? 'Finish' : 'Carry on'} icon={last ? 'checkmark' : 'play'} kind="cta" size="lg" onPress={onCarryOn} />
      </Row>
    </View>
  );
  return (
    <View onTouchStart={onTouch} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end', backgroundColor: pics ? '#000' : undefined }} accessibilityViewIsModal pointerEvents={pics ? 'auto' : 'box-none'}>
      {pics ? <Animated.View style={[{ position: 'absolute', top: 0, left: 0, opacity: come.card.opacity }, come.picture]}><Gallery media={m} width={width} height={height} index={index} onIndex={onIndex} clips={clips} black arrows={false} edge={{ top: Math.max(16, insets.top + 8), left: Math.max(TV_EDGE, insets.left + 8) }} /></Animated.View> : null}
      {bar}
      <IconButton icon="close" label="Leave TV view" size={56} onPress={onLeave} style={{ position: 'absolute', top: Math.max(16, insets.top + 8), right: Math.max(TV_EDGE, insets.right + 8) }} />
    </View>
  );
}

/** Says that it goes on by itself, and how to stay. A quiet line, no counting down. */
function Going({ ms, last, more }: { ms: number; last: boolean; more: boolean }) {
  const t = useTheme(), k = useRef(new Animated.Value(0)).current;
  useEffect(() => { const a = Animated.timing(k, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }); a.start(); return () => a.stop(); }, []);
  return (
    <View style={{ gap: 6, paddingTop: 2 }} pointerEvents="none">
      <View style={{ height: 3, borderRadius: 2, backgroundColor: t.border, overflow: 'hidden' }}><Animated.View style={{ height: 3, backgroundColor: t.cta, transformOrigin: 'left', transform: [{ scaleX: k }] }} /></View>
      <T variant="small" center>{`${more ? 'Shows the next one' : last ? 'Finishes' : 'Carries on'} by itself. Touch to stay.`}</T>
    </View>
  );
}

/** The row under a card's picture: its arrows and "1 of 2". */
const STEPS = 54;
/** `resting`: another gallery is open over this one, so its videos have no player. `arrows`: false when somebody else has them. */
function Gallery({ media, width, height, index, onIndex, onOpen, black, clips, resting, arrows = true, edge = { top: 8, left: 8 } }: { media: Media[]; width: number; height: number; index: number; onIndex: (i: number) => void; onOpen?: (i: number) => void; black?: boolean; clips: ClipSession; resting?: boolean; arrows?: boolean; edge?: { top: number; left: number } }) {
  const t = useTheme();
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const was = useRef(width), go = onIndex, only = media.every((x) => x.kind === 'photo');
  useEffect(() => { list.current?.scrollTo({ x: index * width, animated: was.current === width }); was.current = width; }, [width, index]);
  const m = media[index], quiet = black ? undefined : t.cardAlt;
  // which one this is, and the way to the others: under the picture on the card, over the black edge when it fills the screen
  const steps = media.length > 1 && arrows ? (
    <View pointerEvents="box-none" style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, black ? { position: 'absolute', left: 8, right: 8, bottom: 8 } : { height: STEPS, paddingTop: 6 }]}>
      <IconButton icon="chevron-back" label={only ? 'Photo before' : 'The one before'} size={black ? 52 : 48} bg={quiet} onPress={() => go(Math.max(0, index - 1))} style={index ? undefined : { opacity: 0.4 }} />
      <View style={black ? { backgroundColor: '#000000B3', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 5 } : undefined}><T cap={1.4} color={black ? '#fff' : t.text} style={{ fontWeight: '700', fontSize: 14 }}>{`${index + 1} of ${media.length}`}</T></View>
      <IconButton icon="chevron-forward" label={only ? 'Next photo' : 'The next one'} size={black ? 52 : 48} bg={quiet} onPress={() => go(Math.min(media.length - 1, index + 1))} style={index < media.length - 1 ? undefined : { opacity: 0.4 }} />
    </View>
  ) : null;
  return (
    <View style={{ width }}>
      <View style={{ width, height, borderRadius: black ? 0 : radius.md, overflow: 'hidden', backgroundColor: black ? '#000' : t.cardAlt }}>
        <ScrollView ref={list} horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: index * width, y: 0 }} scrollEnabled={media.length > 1}
          onMomentumScrollEnd={(e) => onIndex(Math.max(0, Math.min(media.length - 1, Math.round(e.nativeEvent.contentOffset.x / width))))}>
          {media.map((x, i) => x.kind === 'video' ? (
            <View key={x.id} style={{ width, height }}>
              {Math.abs(i - index) <= 1 ? <Clip media={x} n={`${i + 1} of ${media.length}`} width={width} height={height} black={black} active={i === index && !resting} clips={clips} edge={edge} onExpand={onOpen ? () => onOpen(i) : undefined} /> : null}
            </View>
          ) : (
            <Pressable key={x.id} onPress={onOpen ? () => onOpen(i) : undefined} disabled={!onOpen || x.missing} accessibilityRole={onOpen ? 'button' : 'image'} accessibilityLabel={`Photo ${i + 1} of ${media.length}${x.caption ? `: ${x.caption}` : ''}${onOpen ? '. Open full screen' : ''}`} style={{ width, height }}>
              {Math.abs(i - index) <= 1 ? <Pic media={x} width={width} height={height} black={black} /> : null}
            </Pressable>
          ))}
        </ScrollView>
        {black ? steps : null}
      </View>
      {black ? null : steps}
      {!black && m && (m.caption || m.credit) ? (
        <Pressable disabled={!m.creditUrl} onPress={() => m.creditUrl && Linking.openURL(m.creditUrl).catch(() => {})} accessibilityRole={m.creditUrl ? 'link' : undefined} style={{ paddingTop: 6 }}>
          {m.caption ? <T variant="small" cap={1.5} color={t.text} numberOfLines={3}>{m.caption}</T> : null}
          {m.credit ? <T variant="small" cap={1.5}>{`${m.kind === 'video' ? 'Video' : 'Photo'}: ${m.credit}`}</T> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

function Pic({ media, width, height, black }: { media: Media; width: number; height: number; black?: boolean }) {
  const t = useTheme();
  const [bad, setBad] = useState(false);
  if (bad || media.missing || media.uri == null) return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 }}>
      <Ionicons name="image-outline" size={40} color={black ? '#fff' : t.muted} />
      <T variant="small" center color={black ? '#fff' : undefined}>{typeof media.uri === 'string' && media.uri.startsWith('http') ? 'This picture needs the internet.' : 'This photo isn’t on this phone any more.'}</T>
    </View>
  );
  return <Image source={typeof media.uri === 'number' ? media.uri : { uri: media.uri }} style={{ width, height }} contentFit={black ? 'contain' : 'cover'} onError={() => setBad(true)} />;
}
