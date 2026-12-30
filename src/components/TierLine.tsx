import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Place, THEMED_KINDS, accessSentence } from '../core/places';
import { VERDICT_LABEL } from '../core/verification';
import { accessRead } from '../services/catalogue';
import { closureFor, openCheck } from '../services/closures';
import { checkedVerdict } from '../services/recommend';
import { useTheme } from '../theme';
import { T } from './ui';

/** How well checked this place is (the recommendation gate, core/verification.ts), on every place and stop card. */
export function TierLine({ p }: { p: Place }) {
  const t = useTheme();
  const v = checkedVerdict(p);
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

/**
 * Parking, hours and warnings: read on the place's own official page when someone has, else what we have noted. Never cut
 * short: some are about safety or respect. Then when that page was last read, and what can close it. A closed place says
 * so in ClosedNote, above this.
 */
export function VisitNote({ p }: { p: Place }) {
  const t = useTheme();
  const note = accessRead(p) ?? accessSentence(p), shut = !!closureFor(p), checks = openCheck(p).filter((c) => !shut || !/^(Last|Check it)/.test(c.text)); // ClosedNote has the date
  return (
    <>
      {note ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
          <Ionicons name="information-circle-outline" size={15} color={t.muted} style={{ marginTop: 2 }} />
          <T variant="small" color={t.text} style={{ flex: 1 }}>{note}</T>
        </View>
      ) : null}
      {checks.map((c) => (
        <Pressable key={c.text} disabled={!c.page} onPress={() => c.page && Linking.openURL(c.page).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${c.text} Opens its official page`} hitSlop={6}
          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, minHeight: 32 }}>
          <Ionicons name={c.text.startsWith('It’s fire') ? 'flame-outline' : 'calendar-outline'} size={15} color={t.muted} style={{ marginTop: 2 }} />
          <T variant="small" color={t.muted} style={{ flex: 1 }}>{c.text} <T variant="small" color={t.primary} style={{ fontWeight: '800' }}>Its page</T></T>
        </Pressable>
      ))}
    </>
  );
}
