import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { radius, useTheme } from '../theme';
import { IconName, T } from './ui';

/**
 * The one empty state used across My Pins, a board, the Feed and the photo gallery, so an empty
 * screen looks like the same app everywhere: a card with the brand's round icon, a small eyebrow,
 * a short headline in the display face, one honest sentence and (optionally) what to do next.
 */
export function EmptyCard({ icon, eyebrow, title, text, action, style, tone = 'card' }: {
  icon: IconName;
  eyebrow?: string;
  title: string;
  text: string;
  action?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 'card' on the page background; 'dashed' for an empty slot inside a list */
  tone?: 'card' | 'dashed';
}) {
  const t = useTheme();
  return (
    <View accessible={!action} accessibilityLabel={!action ? `${title}. ${text}` : undefined}
      style={[{
        alignItems: 'center', gap: 8, paddingVertical: 24, paddingHorizontal: 20, borderRadius: radius.lg,
        backgroundColor: tone === 'card' ? t.card : 'transparent', borderWidth: tone === 'card' ? (t.dark ? 1 : 0) : 1.5,
        borderStyle: tone === 'dashed' ? 'dashed' : 'solid', borderColor: t.border,
      }, style]}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: t.primary + '1A', alignItems: 'center', justifyContent: 'center', marginBottom: 2 }}>
        <Ionicons name={icon} size={26} color={t.primary} />
      </View>
      {eyebrow ? <T variant="eyebrow" center>{eyebrow}</T> : null}
      <T variant="displaySm" center>{title}</T>
      <T variant="small" center style={{ maxWidth: 320 }}>{text}</T>
      {action ? <View style={{ marginTop: 6, alignSelf: 'stretch', alignItems: 'center' }}>{action}</View> : null}
    </View>
  );
}
