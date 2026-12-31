import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useEffect } from 'react';
import { GestureResponderEvent, Pressable, View, useWindowDimensions } from 'react-native';
import { LonLat } from '../core/geo';
import { Spotlight, whereLine } from '../core/spotlight';
import { photoFailed } from '../services/spotlight';
import { useUnlit } from '../services/unlit';
import { trace } from '../services/trace';
import { useApp } from '../state/store';
import { useTheme } from '../theme';
import { UnlitCard } from './UnlitCard';
import { Button, T } from './ui';

/**
 * What stands in front of the glowing roads on Home: today's unlit road when there is one, the photo of the week (a small
 * button then, a card of its own otherwise), and the way into the map. Kept low, so the roads are the thing to look at.
 */
export function HomeCards({ photo, credit, here, fresh, onRoad, short, warn, onPhoto, onOpenMap, onStart }: {
  photo: Spotlight | null; onPhoto: () => void;
  /** a short phone: with a road to offer, the page keeps the photo at the top instead, so the map has room */ short?: boolean;
  /** where they are, if it is known: today's road is near it */ here: LonLat | null;
  /** there is a road to light up today, or not */ onRoad: (yes: boolean) => void;
  /** something that needs doing about recording by itself */ warn?: string | null;
  /** no roads yet: beginning is the thing to do, and the map can wait */ fresh?: boolean;
  /** the colour to say who made the map in; null: there is no map to credit */ credit: string | null;
  onOpenMap: () => void; onStart: (e: GestureResponderEvent) => void;
}) {
  const t = useTheme(), { width } = useWindowDimensions(), { today } = useUnlit(here), road = today?.state === 'dark' || today?.state === 'lit';
  useEffect(() => { trace('home-shown'); }, []);
  useEffect(() => { onRoad(road); }, [road, onRoad]);
  // Red Earth's button is the red of its own ground: a pale edge makes it a button again
  const edge = useApp((s) => s.palette) === 'earth' ? { borderWidth: 3, borderColor: '#FFF3DE' } : null;
  const card = { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, backgroundColor: t.card } as const;
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: credit ? 8 : 14, gap: 10 }}>
      {warn ? (
        <Pressable onPress={() => router.push('/auto-recording')} accessibilityRole="button" style={{ ...card, minHeight: 48, paddingHorizontal: 14, paddingVertical: 6 }}>
          <Ionicons name="alert-circle" size={22} color={t.danger} /><T cap={1.5} style={{ fontWeight: '700', flex: 1 }}>{warn}</T><Ionicons name="chevron-forward" size={18} color={t.muted} />
        </Pressable>
      ) : null}
      {photo && road && !short ? (
        <Pressable onPress={onPhoto} accessibilityRole="button" accessibilityLabel={`Photo of the week: ${whereLine(photo.place)}. Opens the photo`}
          style={({ pressed }) => [{ ...card, gap: 8, alignSelf: 'flex-start', minHeight: 48, borderRadius: 24, paddingLeft: 5, paddingRight: 16 }, pressed && { opacity: 0.8 }]}>
          <Image source={photo.asset ?? { uri: photo.uri! }} style={{ width: 38, height: 38, borderRadius: 19 }} contentFit="cover" cachePolicy="disk" onError={() => photoFailed(photo.postId)} />
          <T cap={1.4} style={{ fontWeight: '700', fontSize: 15, lineHeight: 20 }}>Photo of the week</T>
        </Pressable>
      ) : null}
      {road ? <UnlitCard width={width - 32} origin={here} /> : null}
      {photo && !road ? (
        <Pressable onPress={onPhoto} accessibilityRole="button" accessibilityLabel={`Photo of the week: ${whereLine(photo.place)}. Opens the photo`}
          style={({ pressed }) => [{ ...card, padding: 6, paddingRight: 14 }, pressed && { opacity: 0.8 }]}>
          <Image source={photo.asset ?? { uri: photo.uri! }} style={{ width: 76, height: 64, borderRadius: 13 }} contentFit="cover" cachePolicy="disk" onError={() => photoFailed(photo.postId)} />
          <View style={{ flex: 1 }}>
            <T cap={1.4} color={t.muted} style={{ fontWeight: '700', fontSize: 14, lineHeight: 18 }}>Photo of the week</T>
            <T cap={1.3} variant="displaySm" numberOfLines={3} style={{ fontSize: 19, lineHeight: 23 }}>{photo.place.name}</T>
          </View>
          <Ionicons name="chevron-forward" size={20} color={t.muted} />
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {fresh ? <Button testID="home-start" title="Start an adventure" kind="cta" size="xl" icon="play" onPress={onStart} style={[{ flex: 1 }, edge]} />
          : <Button testID="home-map" title="Open my map" kind="cta" size="xl" icon="map" onPress={onOpenMap} style={[{ flex: 1 }, edge]} />}
        {/* the other one, smaller: to begin without going into the map first, or to look round it before beginning */}
        <Pressable testID={fresh ? 'home-map' : 'home-start'} onPress={fresh ? onOpenMap : onStart} accessibilityRole="button" accessibilityLabel={fresh ? 'Open my map' : 'Start an adventure'}
          style={({ pressed }) => [{ minWidth: 76, borderRadius: 18, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 }, pressed && { opacity: 0.8 }]}>
          <Ionicons name={fresh ? 'map' : 'play'} size={24} color={t.accentText} /><T cap={1.3} style={{ fontWeight: '800', fontSize: 14, lineHeight: 18 }}>{fresh ? 'Map' : 'Start'}</T>
        </Pressable>
      </View>
      {/* on the plain ground under the buttons: no name, road or figure is ever behind it, and it is one line on any phone */}
      {credit ? <T cap={1.1} color={credit} center numberOfLines={1} style={{ fontSize: 11, lineHeight: 14, marginTop: -3 }}>© OpenStreetMap, OpenMapTiles, OpenFreeMap</T> : null}
    </View>
  );
}
