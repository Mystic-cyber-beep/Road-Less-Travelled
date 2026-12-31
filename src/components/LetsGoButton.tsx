import { router } from 'expo-router';
import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { LETS_GO } from '../config/release';
import type { Place } from '../core/places';
import { placeParam } from '../services/placeGallery';
import { BigRow, Button } from './ui';

/** "Let's go": from any place to a postcard of it. Not there at all unless the build has it (config/release.ts). */
export function LetsGoButton({ place, saved, size = 'md', kind = 'cta', style, onBefore, row }: { /** a line among others, instead of a button */ row?: boolean; /** close what this is shown in, before going */ onBefore?: () => void; place?: Place; saved?: string; size?: 'sm' | 'md' | 'lg'; kind?: 'cta' | 'secondary' | 'ghost'; style?: StyleProp<ViewStyle> }) {
  if (!LETS_GO) return null;
  const go = () => { onBefore?.(); router.push({ pathname: '/lets-go', params: saved ? { saved } : place ? { p: placeParam(place) } : {} }); };
  return row ? <BigRow icon="paper-plane-outline" title="Let’s go" onPress={go} /> : <Button title="Let’s go" icon="paper-plane" size={size} kind={kind} style={style} onPress={go} />;
}
