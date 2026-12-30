import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Media, StoryStop } from '../core/tripStory';
import { clockAt, dayAt, dayLabel, zoneLabel } from '../core/tripTime';
import { isPhotosCard } from '../services/tripStories';
import { deviceLocale, fmtDuration, radius, useTheme } from '../theme';
import { Button, IconButton, Row, T } from './ui';

/** "Fri 5 Jun, 07:31 to 07:43 · Makassar time (UTC+8)" in the time of the place. */
export function stopWhen(s: StoryStop): string {
  if (isPhotosCard(s)) return 'Added to this journey. Not placed at a stop.';
  if (s.start == null) return 'Time not recorded';
  const d = dayLabel(dayAt(s.start, s.tz), deviceLocale()), end = s.end != null && s.end > s.start ? ` to ${clockAt(s.end, s.tz)}` : '';
  return `${d}, ${clockAt(s.start, s.tz)}${end} · ${zoneLabel(s.tz, s.start)}`;
}

/** Playing halts here. Photos to swipe (or step with the big arrows), then Carry on, from exactly the same spot. */
export function TripStopCard({ stop, n, of, wide, width, height, onCarryOn, onEdit, last }: { stop: StoryStop; n: number; of: number; wide: boolean; width: number; height: number; onCarryOn: () => void; onEdit?: () => void; last: boolean }) {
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
  useEffect(() => { setI(0); setFull(null); }, [stop.id]);
  const m = stop.media, mins = stop.start != null && stop.end != null ? Math.round((stop.end - stop.start) / 60_000) : 0;
  const { fontScale } = useWindowDimensions(), said = m.some((x) => x.caption || x.credit);
  const cardW = wide ? Math.min(width - 48, 980) : width - 24, picW = wide ? Math.round(cardW * 0.6) : cardW - 24, picH = wide ? height - 52 - (said ? 66 * Math.min(fontScale, 1.5) : 0) : Math.min(picW * 0.75, height * 0.42);
  // upright, the way on stays in reach however long the words are
  const buttons = (
    <View style={{ gap: 8, marginTop: 6 }}>
      {onEdit ? <Button title={m.length ? 'Change this stop' : 'Add a photo or name'} icon="create-outline" kind="secondary" size="sm" onPress={onEdit} /> : null}
      <Button title={last ? 'Finish' : 'Carry on'} icon={last ? 'checkmark' : 'play'} kind="cta" size="lg" onPress={onCarryOn} />
    </View>
  );
  const words = (
    <View style={{ flex: wide ? 1 : undefined, gap: 6, justifyContent: 'center' }}>
      {isPhotosCard(stop) ? null : <T variant="eyebrow" color={t.accentText}>{`Stop ${n} of ${of}`}</T>}
      <T variant="display">{stop.name ?? 'A stop'}</T>
      <T variant="small" color={t.text}>{stopWhen(stop)}</T>
      {stop.note ? <T>{stop.note}</T> : null}
      {!m.length ? <T variant="small">{mins ? `${fmtDuration(mins * 60_000)} here. No photos were chosen for this stop.` : 'No photos were chosen for this stop.'}</T> : null}
      {wide ? buttons : null}
    </View>
  );
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#00000066', alignItems: 'center', justifyContent: wide ? 'center' : 'flex-end', padding: 12, paddingBottom: 12 + (wide ? 0 : insets.bottom) }} accessibilityViewIsModal>
      <View style={{ width: cardW, maxHeight: height - 24, borderRadius: radius.lg, backgroundColor: t.card, overflow: 'hidden' }}>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ padding: 12, gap: 14, flexDirection: wide ? 'row' : 'column' }}>
        {m.length ? <Gallery media={m} width={picW} height={picH} index={i} onIndex={setI} onOpen={setFull} />
          : <View style={{ width: wide ? 120 : undefined, alignItems: 'center', justifyContent: 'center', paddingVertical: 18 }}><View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="cafe-outline" size={34} color={t.primary} /></View></View>}
        {words}
      </ScrollView>
      {wide ? null : <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>{buttons}</View>}
      </View>
      {full != null ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }}>
          <Gallery media={m} width={width} height={height} index={full} onIndex={(k) => { setFull(k); setI(k); }} black />
          <IconButton icon="close" label="Close the photo" size={56} onPress={() => setFull(null)} style={{ position: 'absolute', top: insets.top + 12, right: insets.right + 16 }} />
        </View>
      ) : null}
    </View>
  );
}

function Gallery({ media, width, height, index, onIndex, onOpen, black }: { media: Media[]; width: number; height: number; index: number; onIndex: (i: number) => void; onOpen?: (i: number) => void; black?: boolean }) {
  const t = useTheme();
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const go = (i: number) => { list.current?.scrollTo({ x: i * width, animated: true }); onIndex(i); };
  useEffect(() => { list.current?.scrollTo({ x: index * width, animated: false }); }, [width]);
  const m = media[index];
  return (
    <View style={{ width }}>
      <View style={{ width, height, borderRadius: black ? 0 : radius.md, overflow: 'hidden', backgroundColor: black ? '#000' : t.cardAlt }}>
        <ScrollView ref={list} horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: index * width, y: 0 }} scrollEnabled={media.length > 1}
          onMomentumScrollEnd={(e) => onIndex(Math.max(0, Math.min(media.length - 1, Math.round(e.nativeEvent.contentOffset.x / width))))}>
          {media.map((x, i) => (
            <Pressable key={x.id} onPress={onOpen ? () => onOpen(i) : undefined} disabled={!onOpen || x.missing} accessibilityRole={onOpen ? 'button' : 'image'} accessibilityLabel={`Photo ${i + 1} of ${media.length}${x.caption ? `: ${x.caption}` : ''}${onOpen ? '. Open full screen' : ''}`} style={{ width, height }}>
              {Math.abs(i - index) <= 1 ? <Pic media={x} width={width} height={height} black={black} /> : null}
            </Pressable>
          ))}
        </ScrollView>
        {media.length > 1 ? (
          <Row style={{ position: 'absolute', left: 8, right: 8, bottom: 8, justifyContent: 'space-between' }}>
            <IconButton icon="chevron-back" label="Photo before" size={52} onPress={() => go(Math.max(0, index - 1))} style={index ? undefined : { opacity: 0.4 }} />
            <View style={{ backgroundColor: '#000000B3', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 5 }}><T cap={1.4} color="#fff" style={{ fontWeight: '700', fontSize: 14 }}>{`${index + 1} of ${media.length}`}</T></View>
            <IconButton icon="chevron-forward" label="Next photo" size={52} onPress={() => go(Math.min(media.length - 1, index + 1))} style={index < media.length - 1 ? undefined : { opacity: 0.4 }} />
          </Row>
        ) : null}
      </View>
      {!black && m && (m.caption || m.credit) ? (
        <Pressable disabled={!m.creditUrl} onPress={() => m.creditUrl && Linking.openURL(m.creditUrl).catch(() => {})} accessibilityRole={m.creditUrl ? 'link' : undefined} style={{ paddingTop: 6 }}>
          {m.caption ? <T variant="small" cap={1.5} color={t.text} numberOfLines={3}>{m.caption}</T> : null}
          {m.credit ? <T variant="small" cap={1.5}>{`Photo: ${m.credit}`}</T> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

function Pic({ media, width, height, black }: { media: Media; width: number; height: number; black?: boolean }) {
  const t = useTheme();
  const [bad, setBad] = useState(false);
  if (bad || media.missing || media.uri == null || media.kind === 'video') return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 }}>
      <Ionicons name="image-outline" size={40} color={black ? '#fff' : t.muted} />
      <T variant="small" center color={black ? '#fff' : undefined}>{media.kind === 'video' ? 'This version can’t play videos yet.' : typeof media.uri === 'string' && media.uri.startsWith('http') ? 'This picture needs the internet.' : 'This photo isn’t on this phone any more.'}</T>
    </View>
  );
  return <Image source={typeof media.uri === 'number' ? media.uri : { uri: media.uri }} style={{ width, height }} contentFit={black ? 'contain' : 'cover'} onError={() => setBad(true)} />;
}
