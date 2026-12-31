import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme';
import { EmptyCard } from './EmptyCard';
import { Button } from './ui';

/** What every page of a trip says when it couldn't be put together. */
export const NOT_READY = { title: 'That didn’t open', text: 'Something went wrong while putting this trip together. It’s still safe on this phone.' };

/** Instead of a page that would stay empty: what happened, another try, and a way back. */
export function NotReady({ again }: { again: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, padding: 16 }}>
      <EmptyCard icon="refresh" title={NOT_READY.title} text={NOT_READY.text} action={
        <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 8 }}>
          <Button title="Try again" icon="refresh" size="lg" onPress={again} />
          <Button title="Back" icon="arrow-back" kind="secondary" size="lg" onPress={() => router.back()} />
        </View>
      } />
    </View>
  );
}
