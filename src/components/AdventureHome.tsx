import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PAPER } from '../core/bigType';
import { Place, PlaceKind } from '../core/places';
import { personOf } from '../core/feedWords';
import { Spotlight, whereLine } from '../core/spotlight';
import { directionsTo } from '../services/placeActions';
import { photoFailed } from '../services/spotlight';
import { useTheme } from '../theme';
import { BrandLockup } from './brand';
import { BIG } from './PosterPage';
import { usePanelBottom } from './tabBar';
import { Avatar, Button, T } from './ui';
import { trace } from '../services/trace';

const WHITE = '#FFFFFF';
const regionOf = (s: Spotlight) => whereLine(s.place).slice(s.place.name.length).replace(/^,\s*/, '');
/** The place in a featured photo, for its page and for the way there. */
export const spotlightPlace = (s: Spotlight): Place => ({ id: s.place.id, name: s.place.name, kind: s.place.kind as PlaceKind, lonlat: s.place.lonlat, source: 'osm', info: {} });

/**
 * Home: the photo of the week, filling the screen, with where it is and who took it, and one big button to the map,
 * where recording, wandering and your numbers are. Press the photo to read about the place.
 */
export function AdventureHome({ photo, bold, today, autoLine, onOpenMap, onPlace }: {
  photo: Spotlight | null;
  /** Kara's choice pending (services/tryouts.ts): the place's name big, one bright button */ bold?: boolean;
  /** room above the button for a card about today (the steps team's unlit road) */ today?: React.ReactNode;
  autoLine: { label: string; warn: boolean };
  onOpenMap: () => void;
  onPlace: (p: Place) => void;
}) {
  const t = useTheme();
  const bottom = usePanelBottom();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const big = width < 350 || (photo?.place.name.length ?? 0) > 26 ? 36 : 46;
  const h = height; // the photo goes on under the floating bar; its words stay above it
  useEffect(() => { trace('home-shown'); }, []);
  const [wordsH, setWordsH] = useState(220);
  const place = photo ? spotlightPlace(photo) : null;
  const member = photo?.kind === 'member', by = photo ? (member ? `${personOf(photo.sharedBy ?? photo.author)}${photo.pretend ? ' (made\u2011up)' : ''}` : photo.author) : '';
  // somebody who shared one of the app's own photos didn't take it: the photographer is named under them
  const did = member && photo!.author !== photo!.sharedBy ? 'Shared by' : 'Photo by';
  // a member's own photo needs no licence; one of ours keeps its licence and where it came from, in small print
  const licence = photo && (!member || photo.author !== photo.sharedBy) ? (member ? `Photo: ${photo.author}, ${photo.licence}` : `${photo.licence}, Wikimedia Commons`) : null;

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: t.header, zIndex: 50, elevation: 50 }}>
      <View style={{ height: h, overflow: 'hidden' }}>
        {photo && place ? (
          <Pressable onPress={() => onPlace(place)} accessibilityRole="button" accessibilityLabel={`Photo of the week: ${whereLine(photo.place)}. Opens the place`}>
            <Image source={photo.asset ?? { uri: photo.uri! }} style={{ width, height: h }} contentFit="cover" cachePolicy="disk" transition={200} onError={() => photoFailed(photo.postId)} />
          </Pressable>
        ) : null}
        <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: Math.max(130, h * 0.22) }} />
        {/* as tall as the words need, so they can be read on any photo however big the text is */}
        <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.82)']} locations={[0, 0.34, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.min(h, wordsH + bottom + 14 + 110) }} />

        <View pointerEvents="box-none" style={{ position: 'absolute', left: 20, right: 12, top: insets.top + 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <BrandLockup color={WHITE} size={36} />
          <Pressable onPress={() => router.dismissTo('/profile')} accessibilityRole="button" accessibilityLabel="Menu and settings"
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="menu" size={30} color={WHITE} />
          </Pressable>
        </View>
        {/* only when something needs doing: how it is going otherwise is under More on the map, and in Profile */}
        {autoLine.warn ? (
          <Pressable onPress={() => router.push('/auto-recording')} accessibilityRole="button"
            style={{ position: 'absolute', left: 20, top: insets.top + 68, minHeight: 48, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: PAPER.bg, flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: width - 40 }}>
            <Ionicons name="alert-circle" size={20} color="#B3261E" />
            <T cap={1.5} style={{ color: PAPER.ink, fontWeight: '700', flexShrink: 1 }}>{autoLine.label}</T>
          </Pressable>
        ) : null}

        <View pointerEvents="box-none" onLayout={(e) => setWordsH(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 20, right: 20, bottom: bottom + 14 }}>
          {photo && place ? (
            <>
              <Pressable onPress={() => onPlace(place)} accessible={false}>
                <T cap={1.5} style={{ color: '#FFD98A', fontSize: 15, lineHeight: 20, fontWeight: '800' }}>Photo of the week</T>
                <T cap={1.5} style={bold ? { ...BIG, color: WHITE, fontSize: big, lineHeight: big * 1.02, letterSpacing: -1.6, marginTop: 4, marginBottom: 6 } : { color: WHITE, fontSize: 19, lineHeight: 25, fontWeight: '800', marginTop: 1 }}>{(bold ? photo.place.name : whereLine(photo.place)).replace(/, (\S{2,3})$/, ',\u00A0$1')}</T>
                {bold && regionOf(photo) ? <T cap={1.5} style={{ color: WHITE, fontSize: 18, lineHeight: 24, fontWeight: '700' }}>{regionOf(photo)}</T> : null}
              </Pressable>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, marginBottom: 12 }}>
                <Pressable disabled={!photo.link} onPress={() => photo.link && Linking.openURL(photo.link)} accessibilityRole={photo.link ? 'link' : undefined}
                  accessibilityLabel={`${did} ${by}${licence ? `. ${licence}` : ''}${photo.link ? '. Opens the photo’s own page' : ''}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, flexShrink: 1 }}>
                  {/* only somebody in the app has a picture here: a photographer from outside gets a camera, never a made-up face */}
                  {member ? <Avatar name={by} color={PAPER.bg} size={38} />
                    : <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: PAPER.bg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="camera" size={20} color={PAPER.ink} /></View>}
                  <View style={{ flexShrink: 1 }}>
                    <T cap={1.5} numberOfLines={2} style={{ color: WHITE, fontSize: 15, lineHeight: 19, fontWeight: '700' }}>{`${did} ${by}`}</T>
                    {licence ? <T cap={1.5} numberOfLines={2} style={{ color: WHITE, fontSize: 12, lineHeight: 16 }}>{licence}</T> : null}
                  </View>
                </Pressable>
                <Pressable onPress={() => directionsTo(place)} accessibilityRole="button" accessibilityLabel="Take me there"
                  style={({ pressed }) => [{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6 }, pressed && { opacity: 0.6 }]}>
                  <Ionicons name="navigate" size={16} color={WHITE} />
                  <T cap={1.5} style={{ color: WHITE, fontSize: 15, lineHeight: 20, fontWeight: '800' }}>Take me there</T>
                </Pressable>
              </View>
            </>
          ) : null}
          {today}
          <Button testID="home-map" title="Open my map" kind={bold ? 'cta' : 'paper'} size="xl" icon="map" onPress={onOpenMap} />
        </View>
      </View>
    </View>
  );
}
