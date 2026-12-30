import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { ReactNode, useEffect } from 'react';
import { GestureResponderEvent, Pressable, View } from 'react-native';
import { Spotlight, whereLine } from '../core/spotlight';
import { photoFailed } from '../services/spotlight';
import { trace } from '../services/trace';
import { useTheme } from '../theme';
import { Button, T } from './ui';

/**
 * What stands in front of the glowing roads on Home: today's card if there is one, the photo of the week, and the way into
 * the map. Kept low and quiet on purpose, so the roads are the thing to look at.
 */
export function HomeCards({ photo, today, warn, onPhoto, onOpenMap, onStart }: {
  photo: Spotlight | null; onPhoto: () => void;
  /** one card about today, above the photo of the week */ today?: ReactNode;
  /** something that needs doing about recording by itself */ warn?: string | null;
  onOpenMap: () => void; onStart: (e: GestureResponderEvent) => void;
}) {
  const t = useTheme();
  useEffect(() => { trace('home-shown'); }, []);
  const card = { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, backgroundColor: t.card } as const;
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 14, gap: 10 }}>
      {warn ? (
        <Pressable onPress={() => router.push('/auto-recording')} accessibilityRole="button" style={{ ...card, minHeight: 48, paddingHorizontal: 14, paddingVertical: 6 }}>
          <Ionicons name="alert-circle" size={22} color={t.danger} /><T cap={1.5} style={{ fontWeight: '700', flex: 1 }}>{warn}</T><Ionicons name="chevron-forward" size={18} color={t.muted} />
        </Pressable>
      ) : null}
      {today}
      {photo ? (
        <Pressable onPress={onPhoto} accessibilityRole="button" accessibilityLabel={`Photo of the week: ${whereLine(photo.place)}. Opens the photo`}
          style={({ pressed }) => [{ ...card, padding: 6, paddingRight: 14 }, pressed && { opacity: 0.8 }]}>
          <Image source={photo.asset ?? { uri: photo.uri! }} style={{ width: 76, height: 64, borderRadius: 13 }} contentFit="cover" cachePolicy="disk" onError={() => photoFailed(photo.postId)} />
          <View style={{ flex: 1 }}>
            <T cap={1.4} color={t.muted} style={{ fontWeight: '700', fontSize: 14, lineHeight: 18 }}>Photo of the week</T>
            <T cap={1.3} variant="displaySm" numberOfLines={2} style={{ fontSize: 19, lineHeight: 23 }}>{photo.place.name}</T>
          </View>
          <Ionicons name="chevron-forward" size={20} color={t.muted} />
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button testID="home-map" title="Open my map" kind="cta" size="xl" icon="map" onPress={onOpenMap} style={{ flex: 1 }} />
        {/* one press to begin, without going into the map first */}
        <Pressable testID="home-start" onPress={onStart} accessibilityRole="button" accessibilityLabel="Start an adventure"
          style={({ pressed }) => [{ minWidth: 76, borderRadius: 18, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 }, pressed && { opacity: 0.8 }]}>
          <Ionicons name="play" size={24} color={t.accentText} /><T cap={1.3} style={{ fontWeight: '800', fontSize: 14, lineHeight: 18 }}>Start</T>
        </Pressable>
      </View>
    </View>
  );
}
