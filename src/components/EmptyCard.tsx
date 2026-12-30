import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { radius, useTheme } from '../theme';
import { IconName, T } from './ui';

/**
 * The one empty state used across My Pins, a board, the Feed and the photo gallery, so an empty
 * screen looks like the same app everywhere: a round icon, a small eyebrow,
 * a short headline in the display face, one honest sentence and (optionally) what to do next.
 */
export function EmptyCard({ icon, eyebrow, title, text, action, style, tone = 'card' }: {
  icon: IconName;
  eyebrow?: string;
  title: string;
  text: string;
  action?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 'card' straight on the page; 'dashed' for an empty slot inside a list */
  tone?: 'card' | 'dashed';
}) {
  const t = useTheme();
  return (
    <View accessible={!action} accessibilityLabel={!action ? `${title}. ${text}` : undefined}
      style={[{
        alignItems: 'center', gap: 8, paddingVertical: 30, paddingHorizontal: 12, borderRadius: radius.lg,
        ...(tone === 'dashed' ? { borderWidth: 2, borderStyle: 'dashed' as const, borderColor: t.border } : {}),
      }, style]}>
      <View style={{ width: 68, height: 68, borderRadius: 34, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center', marginBottom: 2 }}>
        <Ionicons name={icon} size={30} color={t.text} />
      </View>
      {eyebrow ? <T variant="eyebrow" center>{eyebrow}</T> : null}
      <T variant="display" center>{title}</T>
      <T center style={{ maxWidth: 340 }}>{text}</T>
      {action ? <View style={{ marginTop: 6, alignSelf: 'stretch', alignItems: 'center' }}>{action}</View> : null}
    </View>
  );
}
