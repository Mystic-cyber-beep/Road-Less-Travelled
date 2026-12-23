import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Place } from '../core/places';
import { TIERS, placeTier } from '../core/quality';
import { curatedPhoto } from '../services/placeGallery';
import { useTheme } from '../theme';
import { T } from './ui';
import { View } from 'react-native';

/** How well checked this place is (see core/quality.ts), on every place and stop card. */
export function TierLine({ p }: { p: Place }) {
  const t = useTheme();
  const tier = placeTier(p, !!curatedPhoto(p));
  const m = TIERS[tier];
  const c = tier === 'reviewed' ? t.primary : tier === 'mapped' ? t.muted : t.text;
  return (
    <View accessible accessibilityLabel={`${m.label}. ${m.detail}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <Ionicons name={m.icon as any} size={13} color={c} />
      <T variant="small" color={c} style={{ fontWeight: '700' }}>{m.label}</T>
    </View>
  );
}
