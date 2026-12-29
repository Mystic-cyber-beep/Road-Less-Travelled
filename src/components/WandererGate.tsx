import { router } from 'expo-router';
import React, { ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { useWanderer } from '../services/wanderer';
import { Patch } from './art';
import { Button, Card, T } from './ui';

/** Shows a Wanderer feature to people who have it; otherwise says what it does and where to get it. */
export function WandererGate({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const on = useWanderer();
  if (on) return <>{children}</>;
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 24 }}>
        <Patch motif="compass" palette="gold" shape="hex" size={110} />
        <T variant="eyebrow">Part of Wanderer</T>
        <T variant="display" center>{title}</T>
        <T variant="small" center style={{ maxWidth: 320 }}>{text}</T>
        <Button title="See Wanderer" icon="compass" kind="cta" style={{ alignSelf: 'stretch', marginTop: 8 }} onPress={() => router.push('/wanderer')} />
        <T variant="small" center>Recording, your map and everything you’ve saved stay free.</T>
      </Card>
    </ScrollView>
  );
}
