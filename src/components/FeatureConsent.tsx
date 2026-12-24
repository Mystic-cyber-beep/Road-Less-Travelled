import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from '../theme';
import { Row, T } from './ui';

export interface FeatureChoice { feature: boolean; rights: boolean }

/**
 * The two optional "Photo of the week" choices when posting a photo: off unless the author ticks
 * them, and the second only matters once the first is ticked. Either can be taken back later
 * (withdrawing the post removes it from the feature too).
 */
export function FeatureConsent({ value, onChange }: { value: FeatureChoice; onChange: (v: FeatureChoice) => void }) {
  const t = useTheme();
  const box = (on: boolean, label: string, sub: string, press: () => void, disabled = false) => (
    <Pressable onPress={press} disabled={disabled} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled }} accessibilityLabel={label}
      style={{ paddingVertical: 6, opacity: disabled ? 0.5 : 1 }}>
      <Row gap={10} style={{ alignItems: 'flex-start' }}>
        <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={t.primary} />
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '700' }}>{label}</T>
          <T variant="small" color={t.muted}>{sub}</T>
        </View>
      </Row>
    </Pressable>
  );
  return (
    <View>
      {box(value.feature, 'Consider this photo for Photo of the week (optional)',
        'A moderator may feature it on the Home screen for a week, credited to your explorer name with the place. Never for competitions or prizes.',
        () => onChange({ feature: !value.feature, rights: value.feature ? false : value.rights }))}
      {box(value.rights, 'I took this photo or have the right to let the app feature and credit it',
        'It shows no one’s home, no close-up faces of strangers or children, and nothing unsafe or private. Withdraw the post to remove it at any time.',
        () => onChange({ ...value, rights: !value.rights }), !value.feature)}
    </View>
  );
}
