import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { OpenInvite } from '../components/OpenInvite';

/** Older invitation links: roadlesstravelled://join?code=…(&url=…&key=… for a self-hosted server) */
export default function Join() {
  const p = useLocalSearchParams<{ code?: string; url?: string; key?: string }>();
  return <OpenInvite code={p.code} url={p.url} keyParam={p.key} />;
}
