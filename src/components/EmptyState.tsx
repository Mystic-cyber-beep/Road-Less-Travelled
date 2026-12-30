import React from 'react';
import { Pressable, StyleProp, View, ViewStyle, useWindowDimensions } from 'react-native';
import { EMPTY, EmptyPage } from '../core/firstRun';
import { walkerOf } from '../core/vehicleMarkers';
import { useLook } from '../services/mapLook';
import { useApp } from '../state/store';
import { radius } from '../theme';
import { LittleScene, usePoster } from './LittleScene';
import { IconName, T } from './ui';
import { BigButton } from './BigButton';

/**
 * A page with nothing on it yet: your own little person at the start of a road, big plain words, and
 * one small thing to do. Give it a `page` for the shared words, or your own title and text.
 *
 *   <EmptyState page="journeys" onPress={openMapToStart} />
 *   <EmptyState page="pins" onPress={openSomewhereClose} also={{ title: 'Add from a link', onPress: … }} />
 */
export function EmptyState({ page, title, text, action, icon, onPress, also, figure = 'person', style }: {
  page?: EmptyPage; title?: string; text?: string; action?: string; icon?: IconName; onPress?: () => void;
  /** one quieter second choice, at most */
  also?: { title: string; onPress: () => void };
  figure?: 'person' | 'vehicle';
  style?: StyleProp<ViewStyle>;
}) {
  const c = usePoster(), look = useLook(), color = useApp((s) => s.me.color);
  const { width: screen, fontScale } = useWindowDimensions();
  const [w, setW] = React.useState(Math.min(screen, 640) - 32);
  const words = page ? EMPTY[page] : null;
  const go = action ?? words?.action;
  const marker = figure === 'vehicle' ? look.drive : walkerOf(look);
  const head = title ?? words?.title ?? '';
  // the words sit in the sky, so the sky grows with them
  const sky = Math.round((w < 330 ? 98 : 88) * Math.min(1.4, Math.max(1, fontScale))) + 26;
  return (
    <View onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={[{ borderRadius: 26, overflow: 'hidden', backgroundColor: c.panel }, style]}>
      <LittleScene width={w} height={sky + 176} horizon={(sky - 4) / (sky + 176)} marker={marker === 'dot' ? 'walk' : marker} color={color} size={figure === 'vehicle' ? 190 : 176} feet={0.94} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 20, right: 20, top: 16 }}>
        <T header style={{ fontFamily: 'Barlow_700Bold', fontSize: 32, lineHeight: 36, letterSpacing: -0.7, textShadowColor: c.glow, textShadowRadius: 10, textShadowOffset: { width: 0, height: 1 } }} color={c.onSky}>{head}</T>
      </View>
      <View style={{ padding: 20, paddingTop: 16, gap: 14 }}>
        <T color={c.ink} style={{ fontSize: 17, lineHeight: 24, fontWeight: '600' }}>{text ?? words?.text}</T>
        {go && onPress ? <BigButton title={go} icon={icon} onPress={onPress} /> : null}
        {also ? (
          <Pressable onPress={also.onPress} accessibilityRole="button" accessibilityLabel={also.title} style={({ pressed }) => ({ minHeight: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <T center color={c.ink} style={{ fontWeight: '800', textDecorationLine: 'underline' }}>{also.title}</T>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
