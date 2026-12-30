import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { LonLat } from '../core/geo';
import { Closer, closerPlaces } from '../services/closer';
import { useApp } from '../state/store';
import { radius, useTheme } from '../theme';
import { PictureBehind, Shown, WordShade, useBehind } from './PlacePicture';
import { spotAbove } from '../core/placePoster';
import { BigTitle, T } from './ui';

/** The way in, on Discover: the nearest place that isn't on their map yet, as big as it deserves, and a street to try. */
export function CloserCard({ origin }: { origin: LonLat | null }) {
  const t = useTheme(), { width, height } = useWindowDimensions(), version = useApp((s) => s.dataVersion);
  const [first, setFirst] = useState<Closer | null>(null);
  const [shown, setShown] = useState<Shown>('photo'), [box, setBox] = useState({ w: width - 32, h: 300 });
  const at = origin ? `${origin[0].toFixed(3)},${origin[1].toFixed(3)}` : '';
  useEffect(() => {
    let live = true;
    if (!origin) { setFirst(null); return; }
    closerPlaces(origin).then((a) => { if (live) setFirst(a.list[0] ?? null); }).catch(() => {});
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, version]);
  const c = first, [words, setWords] = useState(150), b = useBehind(c?.photo ?? null, shown), name = c?.place.name ?? '';
  return (
    <View style={{ gap: 12 }}>
      <Pressable onLayout={(e) => setBox({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })} onPress={() => router.push('/closer')} accessibilityRole="button" accessibilityLabel={c ? `Closer than you think. ${name}. ${c.when}. Not on your map yet` : 'Closer than you think. Places near you to see'}
        style={({ pressed }) => [{ minHeight: c ? Math.round(Math.min(380, Math.max(250, height * 0.42))) : 0, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.header, justifyContent: 'flex-end' }, pressed && { opacity: 0.9 }]}>
        {c ? <PictureBehind key={c.place.id} place={c.place} photo={c.photo} width={box.w} height={box.h} spot={spotAbove(box.h, words)} onShown={setShown} /> : null}
        {c ? <WordShade shade={b.shade} shown={shown} height={box.h} words={words} /> : null}
        <View onLayout={(e) => setWords(Math.round(e.nativeEvent.layout.height))} style={{ marginTop: c ? 130 : 0, padding: 18, gap: 4 }}>
          {c ? <T cap={1.4} style={{ color: '#fff', fontWeight: '800', fontSize: 15.5 }}>Closer than you think</T> : null}
          <BigTitle color={c ? '#fff' : t.headerText} max={50} width={box.w - 36}>{name || 'Closer than you think'}</BigTitle>
          <T cap={1.6} style={{ color: c ? '#fff' : t.headerText, fontWeight: '700', fontSize: 16 }}>{c ? `${c.when}. Not on your map yet` : 'Places near you that aren’t on your map yet'}</T>
          {c ? <T cap={1.4} style={{ color: '#fff', fontSize: 11.5, marginTop: 4 }}>{b.credit}</T> : null}
        </View>
      </Pressable>
      <Pressable onPress={() => router.push('/new-street')} accessibilityRole="button" accessibilityLabel="Find a street you’ve never been down" accessibilityHint="On foot or a short drive, from where you are"
        style={({ pressed }) => [{ minHeight: 64, borderRadius: radius.lg, backgroundColor: t.cta, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 12 }, pressed && { opacity: 0.9 }]}>
        <Ionicons name="footsteps" size={24} color={t.ctaText} />
        <T cap={1.4} style={{ flex: 1, color: t.ctaText, fontFamily: 'Barlow_700Bold', fontSize: 19, lineHeight: 24 }}>A street you’ve never been down</T>
        <Ionicons name="chevron-forward" size={22} color={t.ctaText} />
      </Pressable>
    </View>
  );
}
