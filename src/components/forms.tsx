import React from 'react';
import { Switch, TextInput, View } from 'react-native';
import { Row, T } from './ui';
import { radius, useTheme } from '../theme';

export function Field({ label, value, onChange, max, multiline }: { label: string; value: string; onChange: (s: string) => void; max: number; multiline?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}><T variant="eyebrow">{label}</T><T variant="small">{value.length}/{max}</T></Row>
      <TextInput value={value} onChangeText={onChange} maxLength={max} multiline={multiline} accessibilityLabel={label}
        style={{ backgroundColor: t.card, color: t.text, borderRadius: radius.md, padding: 12, fontSize: 16, minHeight: multiline ? 96 : undefined, textAlignVertical: multiline ? 'top' : 'center', borderWidth: 1, borderColor: t.border }} />
    </View>
  );
}

export function Consent({ value, onChange, text }: { value: boolean; onChange: (v: boolean) => void; text: string }) {
  const t = useTheme();
  return (
    <Row gap={10} style={{ alignItems: 'flex-start' }}>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: t.primary, false: t.border }} thumbColor="#fff" accessibilityLabel={text} />
      <T variant="small" style={{ flex: 1 }}>{text}</T>
    </Row>
  );
}
