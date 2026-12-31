import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect } from 'react';
import { Keyboard, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PostcardMaker } from '../components/PostcardMaker';
import { BigTitle, Button, T } from '../components/ui';
import { useGoing } from '../hooks/useGoing';
import { useTheme } from '../theme';

/** A finished trip's postcard: made here, and sent only by the person whose trip it is. Moving off, it gives way; what they wrote is kept. */
export default function Postcard() {
  const { journey, lead } = useLocalSearchParams<{ journey?: string; lead?: string }>(), t = useTheme(), insets = useSafeAreaInsets(), going = useGoing();
  useEffect(() => { if (going) Keyboard.dismiss(); }, [going]);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={going ? { display: 'none' } : { flex: 1 }}><PostcardMaker journey={journey} lead={lead === 'map' || lead === 'photo' ? lead : undefined} /></View>
      {going ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: insets.top + 24, gap: 14 }}>
          <BigTitle max={56}>Eyes on the road.</BigTitle>
          <T style={{ fontSize: 18, lineHeight: 26, fontWeight: '600' }}>Your postcard will be here when you’ve parked.</T>
          <Button title="Back to the map" kind="secondary" size="lg" onPress={() => router.dismissTo('/')} />
        </ScrollView>
      ) : null}
    </View>
  );
}
