import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';
import { Place, THEMED_KINDS } from '../core/places';
import { VERDICT_LABEL } from '../core/verification';
import { verdictFor } from '../services/recommend';
import { useTheme } from '../theme';
import { T } from './ui';

/** How well checked this place is (the recommendation gate, core/verification.ts), on every place and stop card. */
export function TierLine({ p }: { p: Place }) {
  const t = useTheme();
  const v = verdictFor(p);
  const themed = THEMED_KINDS.includes(p.kind) && v !== 'rejected';
  const label = themed ? 'From the map: check hours and access' : v === 'verified' ? 'Verified' : v === 'type-confirmed' ? 'Type confirmed · access not reviewed' : v === 'unverified' ? 'Map only · not verified' : 'Reported or not a public place';
  const icon = v === 'verified' ? 'shield-checkmark' : v === 'type-confirmed' ? 'checkmark-circle-outline' : v === 'rejected' ? 'eye-off-outline' : 'help-circle-outline';
  const c = v === 'verified' ? t.primary : v === 'type-confirmed' ? t.text : t.accentText;
  return (
    <View accessible accessibilityLabel={themed ? label : VERDICT_LABEL[v]} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <Ionicons name={icon as any} size={13} color={c} />
      <T variant="small" color={c} style={{ fontWeight: '700' }}>{label}</T>
    </View>
  );
}
