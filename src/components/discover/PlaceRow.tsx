import { Image } from 'expo-image';
import React, { ReactNode, memo } from 'react';
import { Pressable, View } from 'react-native';
import { PICTURE_CREDIT } from '../../core/spotMap';
import type { Spot } from '../../services/discoverMap';
import { openDirections } from '../../services/navigation';
import { directionsTo } from '../../services/placeActions';
import { CREDIT, radius, useTheme } from '../../theme';
import { PinButton } from '../PinButton';
import { usePage } from '../PosterPage';
import { Button, T } from '../ui';
import { SpotPicture, openSpot } from './OnePlace';
import { Words, keepSign, srcOf } from './parts';

export const goTo = (s: Spot) => (s.place ? directionsTo(s.place, false, s.foot) : openDirections(s.lonlat, { names: [s.name] }));

/** One place in the list under the map: its photo, its name, how far, and the way there. The page's one yellow button is above, so this one is quiet. */
export const PlaceRow = memo(function PlaceRow({ s, width, onFailed, onOpen = openSpot, onGo = goTo, picture, note, n }: { s: Spot; width: number; onFailed: (id: string) => void; /** when it opens, or is driven to, some other way */ onOpen?: (s: Spot) => void; onGo?: (s: Spot) => void; /** instead of its map */ picture?: ReactNode; /** to know before going, under how far it is */ note?: string; /** its number on the map over the list */ n?: ReactNode }) {
  const c = usePage(), t = useTheme(), h = Math.round(Math.min(280, width * 0.6));
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 30, gap: 10 }}>
      <Pressable testID="discover-row" disabled={!s.place} onPress={() => onOpen(s)} accessibilityRole="button" accessibilityLabel={[s.name, s.shut?.label, s.how, note, s.why, s.photo?.credit].filter(Boolean).join('. ')} accessibilityHint="Opens it" style={({ pressed }) => ({ gap: 4, opacity: pressed ? 0.92 : 1 })}>
        <View style={{ height: h, borderRadius: radius.photo, overflow: 'hidden', backgroundColor: c.soft }}>
          {/* until its picture is there, its name stands in for it; the picture covers it */}
          <View style={{ position: 'absolute', left: 16, right: 16, top: 14 }}><T cap={1.3} color={t.muted} numberOfLines={2} style={{ fontSize: 17, lineHeight: 22, fontWeight: '800' }}>{s.name}</T></View>
          {s.photo ? <Image source={srcOf(s.photo)} style={{ flex: 1 }} contentFit="cover" transition={150} onError={() => onFailed(s.id)} accessible={false} /> : picture ?? <SpotPicture s={s} open />}{n ? <View style={{ position: 'absolute', left: 12, top: 12 }}>{n}</View> : null}</View>
        <T cap={1.3} color={t.muted} style={s.photo ? CREDIT.photo : CREDIT.map}>{keepSign(s.photo ? s.photo.short : PICTURE_CREDIT)}</T>
        <Words size={22} cap={1.4}>{s.name}</Words>
        <T cap={1.6} color={s.shut ? t.accentText : t.muted} style={{ fontSize: 16, lineHeight: 21, fontWeight: s.shut ? '800' : '400' }}>{s.shut ? `${s.shut.label}. ${s.how}` : s.how}</T>
        {note ? <T cap={1.6} style={{ fontSize: 16, lineHeight: 21, fontWeight: '800' }}>{note}</T> : null}
        <T cap={1.6} style={{ fontSize: 16, lineHeight: 21 }}>{s.why}</T>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}><Button testID="discover-row-go" title={s.shut ? 'See what’s open' : 'Take me there'} label={s.shut ? `See what’s open near ${s.name}` : `Take me there, ${s.name}`} icon={s.shut ? 'compass-outline' : s.foot ? 'walk' : 'navigate'} kind="secondary" hint={s.shut ? 'Says why it’s closed, with places open near it' : `Opens directions to ${s.name}`} onPress={() => onGo(s)} /></View>
        {s.place ? <PinButton compact onLight source={{ kind: 'place', place: s.place }} style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: c.soft }} ink={c.ink} savedInk={t.accentText} /> : null}
      </View>
    </View>
  );
});
