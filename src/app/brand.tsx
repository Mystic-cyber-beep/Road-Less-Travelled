import React from 'react';
import { Image, ScrollView, View } from 'react-native';
import { BrandLockup, BrandMark } from '../components/brand';
import { Row, T } from '../components/ui';
import { BRAND, radius, useTheme } from '../theme';

/** The brand at a glance: lockups, the mark large, and the real app icon at launcher sizes. */
export default function BrandScreen() {
  const t = useTheme();
  const icon = require('../../assets/icon.png');
  const fg = require('../../assets/android-icon-foreground.png');
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 18 }}>
      <View style={{ backgroundColor: BRAND.forest, borderRadius: radius.lg, padding: 24, alignItems: 'center', gap: 18 }}>
        <BrandMark size={180} color={BRAND.ivory} />
        <BrandLockup color={BRAND.ivory} size={46} tagline />
      </View>
      <View style={{ backgroundColor: BRAND.ivory, borderRadius: radius.lg, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: t.border }}>
        <BrandLockup color={BRAND.forest} size={46} tagline />
      </View>
      <T variant="label">App icon as a phone shows it</T>
      <Row gap={18} style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
        {[96, 64, 48, 36].map((s) => (
          <View key={s} style={{ alignItems: 'center', gap: 4 }}>
            <View style={{ width: s, height: s, borderRadius: s / 2, overflow: 'hidden', backgroundColor: BRAND.forest, alignItems: 'center', justifyContent: 'center' }}>
              <Image source={fg} style={{ width: s * 1.5, height: s * 1.5 }} />
            </View>
            <T variant="small">{s} dp</T>
          </View>
        ))}
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Image source={icon} style={{ width: 64, height: 64, borderRadius: 14 }} />
          <T variant="small">iPhone</T>
        </View>
      </Row>
      <T variant="small">Android adaptive icons are masked to a circle or squircle by the phone; the mark sits in the safe zone.</T>
    </ScrollView>
  );
}
