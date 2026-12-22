import { router } from 'expo-router';
import React, { ReactNode } from 'react';
import { View } from 'react-native';
import { setWandererPreview, useWanderer } from '../services/wanderer';
import { useTheme } from '../theme';
import { Patch } from './art';
import { StatusTag } from './brand';
import { Button, Card, Row, T } from './ui';

/** Shows Wanderer features only with the (test) preview on; otherwise explains them honestly. */
export function WandererGate({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const t = useTheme();
  const on = useWanderer();
  if (on) return <>{children}</>;
  return (
    <View style={{ padding: 16, gap: 16 }}>
      <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 24 }}>
        <Patch motif="compass" palette="gold" shape="hex" size={110} />
        <Row gap={8}><T variant="eyebrow">Wanderer</T><StatusTag kind="preview" /></Row>
        <T variant="display" center>{title}</T>
        <T variant="small" center style={{ maxWidth: 320 }}>{text}</T>
        <Button title="Preview it free (test build)" icon="sparkles" style={{ alignSelf: 'stretch', marginTop: 8 }} onPress={() => setWandererPreview(true)} />
        <Button title="What’s in Wanderer" kind="ghost" onPress={() => router.push('/wanderer')} />
        <T variant="small" center color={t.muted}>No payment exists in this app. The preview only unlocks these screens for testing.</T>
      </Card>
    </View>
  );
}
