import { router } from 'expo-router';
import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { LETS_GO } from '../config/release';
import type { Place } from '../core/places';
import { placeParam } from '../services/placeGallery';
import { Button } from './ui';

/** "Let's go": from any place to a postcard of it. Not there at all unless the build has it (config/release.ts). */
export function LetsGoButton({ place, saved, size = 'md', kind = 'cta', style, onBefore }: { /** close what this is shown in, before going */ onBefore?: () => void; place?: Place; saved?: string; size?: 'sm' | 'md' | 'lg'; kind?: 'cta' | 'secondary' | 'ghost'; style?: StyleProp<ViewStyle> }) {
  if (!LETS_GO) return null;
  return <Button title="Let’s go" icon="paper-plane" size={size} kind={kind} style={style}
    onPress={() => { onBefore?.(); router.push({ pathname: '/lets-go', params: saved ? { saved } : place ? { p: placeParam(place) } : {} }); }} />;
}
