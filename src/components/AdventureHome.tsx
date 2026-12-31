import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Place, PlaceKind } from '../core/places';
import { personOf } from '../core/feedWords';
import { Spotlight, whereLine } from '../core/spotlight';
import { directionsTo } from '../services/placeActions';
import { photoFailed } from '../services/spotlight';
import { useTheme } from '../theme';
import { BrandLockup } from './brand';
import { usePanelBottom } from './tabBar';
import { Avatar, BigTitle, Button, T } from './ui';
import { trace } from '../services/trace';

const regionOf = (s: Spotlight) => whereLine(s.place).slice(s.place.name.length).replace(/^,\s*/, '');
/** The place in a featured photo, for its page and for the way there. */
export const spotlightPlace = (s: Spotlight): Place => ({ id: s.place.id, name: s.place.name, kind: s.place.kind as PlaceKind, lonlat: s.place.lonlat, source: 'osm', info: {} });

/**
 * The photo of the week: the picture by itself, with nothing on it, and under it where it is, who took it and the way there.
 * It opens from its card on Home, and is Home itself where the map can't be: no poster map, or a phone held sideways (the
 * picture and its words are side by side then). Press the picture to read about the place.
 */
export function AdventureHome({ photo, onBack, autoLine, onOpenMap, onPlace }: {
  photo: Spotlight | null;
  /** opened from its card on Home: back to the roads */ onBack?: () => void;
  autoLine: { label: string; warn: boolean };
  onOpenMap: () => void;
  onPlace: (p: Place) => void;
}) {
  const t = useTheme();
  const bottom = usePanelBottom();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const aside = width > height, room = (aside ? width / 2 : width) - 40;
  useEffect(() => { trace('home-shown'); }, []);
  const place = photo ? spotlightPlace(photo) : null;
  const member = photo?.kind === 'member', by = photo ? (member ? `${personOf(photo.sharedBy ?? photo.author)}${photo.pretend ? ' (made\u2011up)' : ''}` : photo.author) : '';
  // somebody who shared one of the app's own photos didn't take it: the photographer is named under them
  const did = member && photo!.author !== photo!.sharedBy ? 'Shared by' : 'Photo by';
  // a member's own photo needs no licence; one of ours keeps its licence and where it came from, in small print
  const licence = photo && (!member || photo.author !== photo.sharedBy) ? (member ? `Photo: ${photo.author}, ${photo.licence}` : `${photo.licence}, Wikimedia Commons`) : null;
  const round = { width: 48, height: 48, borderRadius: 24, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' } as const;

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.bg, zIndex: 50, elevation: 50, paddingTop: insets.top, flexDirection: aside ? 'row' : 'column' }}>
      {photo && place ? (
        <Pressable onPress={() => onPlace(place)} accessibilityRole="button" accessibilityLabel={`Photo of the week: ${whereLine(photo.place)}. Opens the place`} style={{ flex: 1, minHeight: aside ? undefined : height * 0.25, marginBottom: aside ? bottom + 10 : 0 /* the floating bar isn't on the picture either */, backgroundColor: t.cardAlt }}>
          <Image source={photo.asset ?? { uri: photo.uri! }} style={{ flex: 1 }} contentFit="cover" cachePolicy="disk" transition={200} onError={() => photoFailed(photo.postId)} />
        </Pressable>
      ) : null}
      {/* as tall as its words; with very large text it scrolls, and the picture keeps its share */}
      <ScrollView style={aside ? { flex: 1 } : { flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: bottom + 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {photo ? <T cap={1.5} color={t.accentText} style={{ fontSize: 16, lineHeight: 21, fontWeight: '800', flex: 1 }}>Photo of the week</T> : <View style={{ flex: 1 }}><BrandLockup color={t.text} size={36} /></View>}
          <Pressable onPress={onBack ?? (() => router.dismissTo('/profile'))} accessibilityRole="button" accessibilityLabel={onBack ? 'Back to your roads' : 'Menu and settings'} style={round}>
            <Ionicons name={onBack ? 'close' : 'menu'} size={26} color={t.text} />
          </Pressable>
        </View>
        {/* only when something needs doing: how it is going otherwise is under More on the map, and in Profile */}
        {autoLine.warn ? (
          <Pressable onPress={() => router.push('/auto-recording')} accessibilityRole="button" style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="alert-circle" size={20} color={t.danger} /><T cap={1.5} style={{ fontWeight: '700', flexShrink: 1 }}>{autoLine.label}</T>
          </Pressable>
        ) : null}
        {photo && place ? (
          <>
            <BigTitle width={room} max={46} lines={2} style={{ marginTop: 2 }}>{photo.place.name.replace(/, (\S{2,3})$/, ',\u00A0$1')}</BigTitle>
            {regionOf(photo) ? <T cap={1.5} style={{ fontSize: 18, lineHeight: 24, fontWeight: '700' }}>{regionOf(photo)}</T> : null}
            <Pressable disabled={!photo.link} onPress={() => photo.link && Linking.openURL(photo.link)} accessibilityRole={photo.link ? 'link' : undefined}
              accessibilityLabel={`${did} ${by}${licence ? `. ${licence}` : ''}${photo.link ? '. Opens the photo’s own page' : ''}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, marginTop: 4, marginBottom: 10 }}>
              {/* only somebody in the app has a picture here: a photographer from outside gets a camera, never a made-up face */}
              {member ? <Avatar name={by} color={t.primary} size={36} />
                : <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="camera" size={19} color={t.text} /></View>}
              <View style={{ flexShrink: 1 }}>
                <T cap={1.5} numberOfLines={2} style={{ fontSize: 15, lineHeight: 19, fontWeight: '700' }}>{`${did} ${by}`}</T>
                {licence ? <T cap={1.5} color={t.muted} numberOfLines={2} style={{ fontSize: 12, lineHeight: 16 }}>{licence}</T> : null}
              </View>
            </Pressable>
            <Button testID="photo-go" title="Take me there" kind="cta" size="xl" icon="navigate" onPress={() => directionsTo(place)} />
          </>
        ) : null}
        <Button testID="home-map" title="Open my map" kind={photo ? 'secondary' : 'cta'} size={photo ? 'md' : 'xl'} icon="map" onPress={onOpenMap} style={{ marginTop: 10 }} />
      </ScrollView>
    </View>
  );
}
