import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { GestureResponderEvent, Linking, Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { LonLat, haversine } from '../../core/geo';
import { Place } from '../../core/places';
import { Spotlight, whereLine } from '../../core/spotlight';
import { photoFailed } from '../../services/spotlight';
import { useApp } from '../../state/store';
import { BIG_FONT, fmtKm, useTheme } from '../../theme';
import { Button, T } from '../ui';

export interface HomeProps {
  photo: Spotlight; here: LonLat | null;
  /** something that needs doing about recording by itself */ warn: string | null;
  /** no roads yet: beginning is the thing to do */ fresh: boolean;
  onOpenMap: () => void; onStart: (e: GestureResponderEvent) => void; onPlace: (p: Place) => void;
}
export const regionOf = (s: Spotlight) => whereLine(s.place).slice(s.place.name.length).replace(/^,\s*/, '');

/** Commons keeps a bigger copy at the same address: across a whole page, on a sharp screen, the everyday one looks soft. */
export const bigger = (uri: string) => uri.replace(/(\/thumb\/.+\/)960px-/, '$11920px-');
/** The photo by itself. Nothing is ever drawn on it. Press it to read about the place. */
export function ThePhoto({ photo, onPress, style }: { photo: Spotlight; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const small = photo.uri ?? '', [big, setBig] = useState(true), uri = big ? bigger(small) : small;
  useEffect(() => { setBig(true); }, [small]);
  return (
    <Pressable testID="home-photo" onPress={onPress} accessibilityRole="button" accessibilityLabel={`Photo of the week: ${whereLine(photo.place)}. Opens the place`} style={style}>
      <Image source={photo.asset ?? { uri }} placeholder={photo.asset ? undefined : { uri: small }} placeholderContentFit="cover" style={{ flex: 1 }} contentFit="cover" cachePolicy="disk" transition={200} onError={() => { if (big && uri !== small) setBig(false); else photoFailed(photo.postId); }} />
    </Pressable>
  );
}
/** Who took it, small, and never on the photo. Press it for the photo's own page. */
export function Credit({ photo, color, right }: { photo: Spotlight; color: string; right?: boolean }) {
  const member = photo.kind === 'member', own = member && photo.author === photo.sharedBy;
  const words = own ? `Photo by ${photo.author}` : `Photo: ${photo.author}, ${photo.licence}${member && photo.sharedBy ? `. Shared by ${photo.sharedBy}` : ''}`;
  return (
    <Pressable disabled={!photo.link} onPress={() => photo.link && Linking.openURL(photo.link).catch(() => {})} hitSlop={{ top: 12, bottom: 12 }} accessibilityRole={photo.link ? 'link' : undefined} accessibilityLabel={`${words}${photo.link ? '. Opens the photo’s own page' : ''}`} style={{ alignSelf: right ? 'flex-end' : 'flex-start' }}>
      <T cap={1.3} color={color} numberOfLines={2} style={{ fontSize: 12, lineHeight: 16 }}>{words}</T>
    </Pressable>
  );
}
/** "Adelaide, SA. 86 km away": where it is, and how far in a straight line when we know where they are. */
export function Where({ s, here, color, stacked }: { s: Spotlight; here: LonLat | null; color?: string; /** where, then how far, on a line each */ stacked?: boolean }) {
  const far = here ? `${fmtKm(haversine(here, s.place.lonlat), 0)} away`.replace(/ /g, '\u00a0') : '';
  return <T cap={1.35} color={color} style={{ fontWeight: '700', fontSize: 16, lineHeight: 22 }}>{[regionOf(s), far].filter(Boolean).join(stacked ? '\n' : '. ')}</T>;
}
export function Name({ s, color, size = 34, style }: { s: string; color: string; size?: number; style?: any }) {
  const long = s.length > 22 ? 0.78 : s.length > 15 ? 0.9 : 1, z = Math.round(size * long);
  return <T header cap={1.2} color={color} style={[{ fontFamily: BIG_FONT, fontSize: z, lineHeight: Math.round(z * 1.08), letterSpacing: -0.6 }, style]}>{s}</T>;
}
/** The one main button, and Start beside it. Somebody with no roads yet gets them the other way round. */
export function Foot({ fresh, warn, onOpenMap, onStart, sideColor }: Pick<HomeProps, 'fresh' | 'warn' | 'onOpenMap' | 'onStart'> & { sideColor?: string }) {
  const t = useTheme(), edge = useApp((s) => s.palette) === 'earth' ? { borderWidth: 3, borderColor: '#FFF3DE' } : null;
  return (
    <View style={{ gap: 10 }}>
      {warn ? (
        <Pressable onPress={() => router.push('/auto-recording')} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, backgroundColor: sideColor ?? t.card, minHeight: 48, paddingHorizontal: 14, paddingVertical: 6 }}>
          <Ionicons name="alert-circle" size={22} color={t.danger} /><T cap={1.5} style={{ fontWeight: '700', flex: 1 }}>{warn}</T><Ionicons name="chevron-forward" size={18} color={t.muted} />
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {fresh ? <Button testID="home-start" title="Start an adventure" kind="cta" size="xl" icon="play" onPress={onStart} style={[{ flex: 1 }, edge]} />
          : <Button testID="home-map" title="Open my map" kind="cta" size="xl" icon="map" onPress={onOpenMap} style={[{ flex: 1 }, edge]} />}
        <Pressable testID={fresh ? 'home-map' : 'home-start'} onPress={fresh ? onOpenMap : onStart} accessibilityRole="button" accessibilityLabel={fresh ? 'Open my map' : 'Start an adventure'}
          style={({ pressed }) => [{ minWidth: 76, borderRadius: 18, backgroundColor: sideColor ?? t.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 }, pressed && { opacity: 0.8 }]}>
          <Ionicons name={fresh ? 'map' : 'play'} size={24} color={t.accentText} /><T cap={1.3} style={{ fontWeight: '800', fontSize: 14, lineHeight: 18 }}>{fresh ? 'Map' : 'Start'}</T>
        </Pressable>
      </View>
    </View>
  );
}
