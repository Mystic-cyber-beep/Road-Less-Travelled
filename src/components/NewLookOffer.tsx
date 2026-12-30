import React from 'react';
import { View } from 'react-native';
import { backToOld, putAway, tryNewLook, useOffer } from '../services/newLook';
import { useApp } from '../state/store';
import { NEW_PALETTE, PALETTES, radius, themeFor, useTheme } from '../theme';
import { Button, T } from './ui';

/** The new colours, offered once to somebody who has older ones; after a tap, the way back (services/newLook.ts). Nothing at all for everybody else. */
export function NewLookOffer() {
  const t = useTheme(), offer = useOffer(useApp((s) => s.palette)), v = themeFor(NEW_PALETTE, t.dark);
  if (!offer) return null;
  const trying = offer.step === 'try', old = offer.step === 'back' ? PALETTES.find((p) => p.id === offer.was)?.name ?? 'your colours' : '';
  return (
    <View style={{ marginTop: 10, borderRadius: radius.lg, padding: 14, gap: 10, backgroundColor: t.cardAlt }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: 58, height: 58, borderRadius: 14, overflow: 'hidden', backgroundColor: v.bg, justifyContent: 'space-between' }}>
          <View style={{ height: 24, backgroundColor: v.header }} /><View style={{ height: 14, margin: 8, borderRadius: 7, backgroundColor: v.cta }} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="displaySm">{trying ? 'There’s a new look' : 'This is the new look'}</T>
          <T>{trying ? 'Blue-green, sand and red. Yours stays unless you tap.' : 'Change it any time in Profile.'}</T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Button testID={trying ? 'look-try' : 'look-keep'} title={trying ? 'Try it' : 'Keep it'} kind="primary" onPress={() => { (trying ? tryNewLook() : putAway()).catch(() => {}); }} style={{ flexGrow: 1 }} />
        <Button testID={trying ? 'look-no' : 'look-back'} title={trying ? 'No thanks' : `Back to ${old}`} kind="ghost" onPress={() => { (trying ? putAway() : backToOld()).catch(() => {}); }} style={{ flexGrow: 1 }} />
      </View>
    </View>
  );
}
