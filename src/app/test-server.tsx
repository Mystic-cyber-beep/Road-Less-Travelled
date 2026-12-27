import { Redirect, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { T } from '../components/ui';
import { setCloudConfig, signUp } from '../services/cloud';
import { checkLive } from '../services/live';

/** Emulator walkthrough only (EXPO_PUBLIC_SAMPLE_DATA): use the throwaway test server and a made-up account. */
const TEST_BUILD = process.env.EXPO_PUBLIC_SAMPLE_DATA === '1';
export default function TestServer() {
  const p = useLocalSearchParams<{ url?: string; key?: string; email?: string }>();
  const [said, setSaid] = useState('Connecting…');
  useEffect(() => {
    if (!TEST_BUILD || !p.url || !p.key || !p.email) return;
    (async () => {
      await setCloudConfig({ url: p.url!, anonKey: p.key! });
      await signUp(p.email!, 'correct-horse-1');
      setSaid(`Test server ready: ${await checkLive(true)}`);
    })().catch((e) => setSaid(`Test server failed: ${String(e?.message ?? e)}`));
  }, [p.url, p.key, p.email]);
  if (!TEST_BUILD) return <Redirect href="/" />;
  return <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}><T center>{said}</T></View>;
}
